#!/usr/bin/env python3

"""
InputLoader：从文件系统加载文章、作品、友链、版本等，返回 BuildContext 对象。
支持增强 Markdown 语法（任务列表、Admonition、选项卡、高亮、上/下标、删除线等），
并自动将 GitHub 风格的 [!NOTE] 警告块转换为标准 admonition 语法。
"""

import html
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote

# 导入数据结构
from .build_context import Article, BuildContext, Friend, Work

# 导入公共模块
from .common import (
    ARTICLES_OUTPUT_DIR,
    ASSETS_DIR,
    ASSETS_SOURCE_DIR,
    CHANGELOG_FILE,
    JSON_OUTPUT_DIR,
    PROJECT_ROOT,
    UNKNOWN_DATE_TEXT,
    WORKS_SRC_DIR,
    calculate_read_time,
    compute_content_hash,
    compute_file_hash,
    compute_object_hash,
    count_words,
    ensure_dir,
    env_int,
    format_date,
    format_date_iso,
    get_current_date_iso,
    get_current_datetime_iso,
    get_relative_path,
    is_known_date,
    load_json,
    log_error,
    log_info,
    log_warning,
    save_json,
    slugify,
)
from .content_schema import (
    ContentSchemaError,
    validate_article_frontmatter,
    validate_friends_payload,
    validate_work_metadata,
)

# SEO <head> 片段（canonical / OG / Twitter Card / RSS 自动发现 / JSON-LD）
from .seo import json_ld_webpage, seo_head_tags

# ---------- Markdown 解析依赖检查 ----------
try:
    import markdown
except ImportError:
    log_error("请安装依赖: uv sync --frozen --all-groups")
    sys.exit(1)

try:
    import yaml
    HAS_YAML = True
except ImportError:
    HAS_YAML = False
    log_warning("PyYAML 未安装，将使用简易 frontmatter 解析")

# 检测 pymdownx 扩展是否可用（可选，但强烈推荐）
# 用 find_spec 而非直接 import：只做可用性探测，不需要引入模块命名空间
try:
    import importlib.util as _importlib_util
    HAS_PYMDOWN = _importlib_util.find_spec("pymdownx") is not None
    if not HAS_PYMDOWN:
        raise ImportError("pymdownx not found")
except ImportError:
    HAS_PYMDOWN = False
    log_warning("pymdown-extensions 未安装，部分高级语法将不可用。建议: uv sync --frozen --all-groups")

# 图片懒加载占位符
LAZY_PLACEHOLDER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'%3E%3C/svg%3E"

# ---------- 版本日志解析 ----------
# 更新日志位于仓库根目录 `CHANGELOG.md`，格式遵循 Keep a Changelog 1.1.0：
#   ## [8.45.7] - 2026-09-30   正式版本（可追加撤回标记，如 ` [YANKED]`）
#   ## 2025-12-06               旧日志：只有日期、没有版本号（is_old=True）
#   ### 修复                    变更类型小节（新增 / 变更 / 弃用 / 移除 / 修复 / 安全，
#                               也允许自定义小节，小节名会原样作为条目的 type）
#   - 描述                      一条变更；其后以空白缩进的行为该条目的续行
# 顶部的 `## [Unreleased]` 用于收集尚未发布的改动，构建时整体忽略——
# 它既没有发布日期，也不该出现在 version.json 的“最新版本”里。
VERSION_PATTERN = re.compile(
    r'^(?:#{1,3})\s+\[?\s*(?P<version>[\w.]+(?:-[\w.]+)?)\s*\]?\s*-\s*(?P<date>\d{4}-\d{2}-\d{2})'
    r'(?:\s*~\s*\d{4}-\d{2}-\d{2})?'      # 兼容日期区间写法，取起始日期
    r'(?:\s*\[\s*(?P<flag>[A-Za-z]+)\s*\])?\s*$'
    r'|'
    r'^(?:#{1,3})\s+v(?P<legacy>[\w.]+(?:-[\w.]+)?)\s*\(\s*(?P<legacy_date>\d{4}-\d{2}-\d{2})'  # 旧格式 `## v8.45.7 (2026-09-30)`
    r'(?:\s*~\s*\d{4}-\d{2}-\d{2})?\s*\)\s*$'
    r'|'
    r'^(?:#{1,3})\s+(?P<old_date>\d{4}-\d{2}-\d{2})\s*$'
)

#: `## [Unreleased]`：未发布区块，显式关闭当前版本后忽略其内容
UNRELEASED_PATTERN = re.compile(r'^#{1,3}\s+\[\s*unreleased\s*\]\s*$', re.IGNORECASE)

#: 变更类型小节（恰好三级标题，正文里的 `#### xxx` 等不当作小节）
SECTION_PATTERN = re.compile(r'^###\s+(?P<section>\S.*?)\s*$')

#: 变更条目：`- 描述`（`-` 单独成行时描述为空）
CHANGE_PATTERN = re.compile(r'^-(?:\s+|$)')


def parse_changelog(md_text: str) -> dict:
    """解析 `CHANGELOG.md`（Keep a Changelog 格式）。

    返回结构：
        {
          "v8.37.4":   {"date": "2026-09-24", "changes": [...], "is_old": False},
          "2025-12-06":{"date": "2025-12-06", "changes": [...], "is_old": True},
          ...
        }
    每个 change 形如 {"type": "修复", "description": "..."}：
      * `type` 取自条目所属的小节标题（`### 修复` -> `修复`），小节之外为空串；
      * `description` 为条目正文，缩进行原样保留在其中（多行 Markdown）。
    版本号保留 `v` 前缀写入（与历史 version.json 一致，前端可直接比较）；
    `## [Unreleased]` 及版本块之外的注记（引用块、文末链接定义等）不会进入数据。
    """
    version_map: dict[str, dict] = {}
    current_version: str | None = None
    current_date: str | None = None
    current_is_old: bool = False
    current_section: str = ""
    changes: list[dict] = []
    current_change: dict | None = None
    description_lines: list[str] = []
    in_fence: bool = False

    def flush_change() -> None:
        nonlocal current_change, description_lines
        if current_change is not None:
            current_change['description'] = '\n'.join(description_lines).strip()
            changes.append(current_change)
            current_change = None
            description_lines = []

    def flush_version() -> None:
        nonlocal current_version, current_date, current_is_old, current_section, changes
        nonlocal current_change, description_lines
        if current_version is not None:
            flush_change()
            if current_version not in version_map:
                version_map[current_version] = {
                    'date': current_date,
                    'changes': changes.copy(),
                    'is_old': current_is_old,
                }
        # 状态复位，准备接收下一个版本块
        current_version = None
        current_date = None
        current_is_old = False
        current_section = ""
        changes = []
        current_change = None
        description_lines = []

    for line in md_text.splitlines():
        # 0) 围栏代码块内不解析结构，只随当前条目透传
        if line.lstrip().startswith('```'):
            in_fence = not in_fence
            if current_change is not None:
                description_lines.append(line.rstrip())
            continue
        if in_fence:
            if current_change is not None:
                description_lines.append(line.rstrip())
            continue

        # 1) 版本标题
        m = VERSION_PATTERN.match(line)
        if m:
            flush_version()
            if m.group('version'):
                # ## [8.45.7] - 2026-09-30（可选 [YANKED] 等标记，此处仅存日期）
                current_version = f"v{m.group('version')}"
                current_date = m.group('date')
            elif m.group('legacy'):
                current_version = f"v{m.group('legacy')}"
                current_date = m.group('legacy_date')
            else:
                # 旧日志：## 2025-12-06
                current_version = m.group('old_date')
                current_date = m.group('old_date')
                current_is_old = True
            continue

        # 2) 未发布区块：关闭上一个版本，其内容不计入任何版本
        if UNRELEASED_PATTERN.match(line):
            flush_version()
            continue

        # 3) 版本标题之前（文件头说明等）的内容忽略
        if current_version is None:
            continue

        # 4) 变更类型小节
        m = SECTION_PATTERN.match(line)
        if m:
            flush_change()
            current_section = m.group('section').strip()
            continue

        # 5) 新的变更条目
        if CHANGE_PATTERN.match(line):
            flush_change()
            current_change = {'type': current_section, 'description': ''}
            description_lines.append(line[1:].strip())
            continue

        # 6) 空行：保持当前条目开启（条目内部允许空行）
        if not line.strip():
            continue

        # 7) 缩进行：上一个条目的续行
        if line[0] in ' \t':
            if current_change is not None:
                description_lines.append(line.rstrip())
            continue

        # 8) 0 缩进的其它文本（引用块、文末链接定义……）：视为注记，结束当前条目
        flush_change()

    flush_version()
    return version_map

# ---------- 版本日志分片配置 ----------
# 更新日志只会越积越多，全部塞进单个 version.json 会拖慢首屏下载。
# 这里按固定条数切片：version.json 退化为「索引」，正文落在 version/version-N.json。
VERSION_SHARD_SIZE = 40                    # 单个分片最多包含的版本数
VERSION_SHARD_DIRNAME = "version"          # JSON_OUTPUT_DIR 下的分片目录名
VERSION_SHARD_URL_PREFIX = "/json/version/"  # 前端访问前缀（需与目录名对应）
VERSION_SHARD_FILE_PATTERN = re.compile(r'^version-(\d+)\.json$')


def sort_versions(version_strings: list[str]) -> list[str]:
    """排序版本号列表。

    规则：
      - 旧日志（纯日期，例如 "2025-12-06"）按日期升序排列，整体排在版本号之前；
      - 带版本号的条目（"v8.37.4"）按语义化版本升序排列。
    """
    old_ones = sorted(v for v in version_strings if not v.startswith('v'))
    new_ones = [v for v in version_strings if v.startswith('v')]

    try:
        from packaging import version as _pkg_version

        def _key(v: str):
            try:
                return _pkg_version.parse(v.lstrip('v'))
            except Exception:
                return _pkg_version.parse('0')

        new_ones.sort(key=_key)
    except ImportError:
        log_warning("packaging.version 未安装，版本号排序可能不准确")
        new_ones.sort()

    return old_ones + new_ones


def _version_shard_size() -> int:
    """分片大小（可用环境变量 VERSION_SHARD_SIZE 覆盖，最小 1）。"""
    return max(1, env_int("VERSION_SHARD_SIZE", VERSION_SHARD_SIZE))


def _shard_path(shard_dir: Path, index: int) -> Path:
    return shard_dir / f"version-{index}.json"


def _shard_url(index: int) -> str:
    return f"{VERSION_SHARD_URL_PREFIX}version-{index}.json"


def _build_shard_payload(index: int, entries: list[dict]) -> dict:
    """构造单个分片的数据（含内容哈希，供增量跳过写入）。"""
    payload = {
        "index": index,
        "count": len(entries),
        "start_id": entries[0]["id"],
        "end_id": entries[-1]["id"],
        "versions": entries,
    }
    payload["hash"] = compute_object_hash({"index": index, "versions": entries})
    return payload


def write_version_shards(version_list: list[dict], shard_dir: Path) -> list[dict]:
    """把版本列表切成多个分片写入磁盘，返回分片索引元信息。

    - 分片内容未变化时跳过写入（哈希比对），避免无谓的磁盘 IO；
    - 版本数减少导致分片变少时，清理残留的旧分片文件。
    """
    ensure_dir(shard_dir)
    size = _version_shard_size()
    metas: list[dict] = []

    for start in range(0, len(version_list), size):
        entries = version_list[start:start + size]
        idx = start // size + 1
        payload = _build_shard_payload(idx, entries)
        path = _shard_path(shard_dir, idx)

        old = load_json(path, None)
        if not isinstance(old, dict) or old.get("hash") != payload["hash"]:
            save_json(payload, path)

        dates = [str(e.get("date", "")) for e in entries if e.get("date")]
        metas.append({
            "index": idx,
            "url": _shard_url(idx),
            "count": len(entries),
            "start_id": payload["start_id"],
            "end_id": payload["end_id"],
            "first_version": entries[0].get("version", ""),
            "last_version": entries[-1].get("version", ""),
            "start_date": min(dates) if dates else "",
            "end_date": max(dates) if dates else "",
            "hash": payload["hash"],
        })

    keep = {m["index"] for m in metas}
    for path in sorted(shard_dir.glob("version-*.json")):
        m = VERSION_SHARD_FILE_PATTERN.match(path.name)
        if not m or int(m.group(1)) not in keep:
            try:
                path.unlink()
            except OSError as e:
                log_warning(f"删除残留版本分片失败 {path}: {e}")

    return metas


def read_version_shards(shard_dir: Path, index_data: dict) -> list[dict] | None:
    """按索引从磁盘读回全部分片，重建完整版本列表。

    任一分片缺失/损坏/哈希不匹配时返回 None，由调用方重新生成。
    """
    versions: list[dict] = []
    for meta in index_data.get("shards", []):
        try:
            idx = int(meta.get("index"))
        except (TypeError, ValueError):
            return None
        data = load_json(_shard_path(shard_dir, idx), None)
        if not isinstance(data, dict):
            return None
        entries = data.get("versions")
        if not isinstance(entries, list):
            return None
        if meta.get("hash") and data.get("hash") != meta.get("hash"):
            return None
        versions.extend(entries)
    return versions


def load_version(force: bool = False) -> dict:
    changelog_path = CHANGELOG_FILE
    version_json_path = JSON_OUTPUT_DIR / "version.json"
    shard_dir = JSON_OUTPUT_DIR / VERSION_SHARD_DIRNAME

    if not force and version_json_path.exists():
        old_data = load_json(version_json_path, {})
        stored_hash = old_data.get("changelog_hash", "")
        current_hash = compute_file_hash(changelog_path)
        if stored_hash == current_hash and isinstance(old_data, dict):
            # 索引命中：仍需把分片内容读回内存（统计生成器需要完整 versions）
            cached_versions = read_version_shards(shard_dir, old_data)
            if cached_versions is not None:
                log_info(
                    f"更新日志未变化，复用已有分片（{len(old_data.get('shards', []))} 个）"
                )
                result = dict(old_data)
                result["versions"] = cached_versions
                return result
        log_info("更新日志已变化，重新生成版本分片")

    if not changelog_path.exists():
        log_error(f"更新日志文件不存在: {changelog_path}")
        return {}

    with open(changelog_path, encoding='utf-8') as f:
        md_content = f.read()

    version_map = parse_changelog(md_content)
    if not version_map:
        log_error("未解析到任何版本")
        return {}

    sorted_versions = sort_versions(list(version_map.keys()))
    old_count = sum(1 for v in version_map.values() if v.get('is_old'))
    log_info(
        f"共解析到 {len(sorted_versions)} 个版本"
        f"（其中旧日志 {old_count} 个，均已分配 id）"
    )

    version_list = []
    for idx, ver_str in enumerate(sorted_versions, start=1):
        data = version_map[ver_str]
        version_list.append({
            'id': idx,
            'version': ver_str,
            'date': data['date'],
            'changes': data['changes'],
            'is_old': data.get('is_old', False),
        })

    shards_meta = write_version_shards(version_list, shard_dir)

    # version.json 只做索引，正文在各分片中，首屏无需下载全量
    output_data = {
        "generated_at": get_current_datetime_iso(),
        "total_versions": len(version_list),
        "changelog_hash": compute_file_hash(changelog_path),
        "shard_size": _version_shard_size(),
        "shard_count": len(shards_meta),
        "latest_version": version_list[-1].get("version", "") if version_list else "",
        "latest_date": version_list[-1].get("date", "") if version_list else "",
        "shards": shards_meta,
    }

    save_json(output_data, version_json_path)
    log_info(
        f"版本索引已写入 {version_json_path.name}（{len(shards_meta)} 个分片，"
        f"每片最多 {_version_shard_size()} 个版本）"
    )

    # 内存中的上下文仍携带完整列表，供统计等生成器使用
    result = dict(output_data)
    result["versions"] = version_list
    return result

# ---------- 文章加载（包含 Markdown 处理及 HTML 生成） ----------
def _extract_headings(content: str) -> list[dict]:
    headings = []
    seen = {}
    lines = content.split('\n')
    i = 0
    in_fence = False
    while i < len(lines):
        line = lines[i]

        # 围栏代码块内的 `#` 是注释或示例文本，不是标题：
        # 若被当成标题，目录会多出假条目，并让其后所有真实标题的锚点错位。
        stripped = line.lstrip()
        if stripped.startswith('```') or stripped.startswith('~~~'):
            in_fence = not in_fence
            i += 1
            continue
        if in_fence:
            i += 1
            continue

        m = re.match(r'^\s*(#{1,4})\s+(.+?)\s*$', line)
        if m:
            level = len(m.group(1))
            text = m.group(2).strip()
            base_id = slugify(text)
            cnt = seen.get(base_id, 0)
            hid = f"{base_id}-{cnt}" if cnt else base_id
            seen[base_id] = cnt + 1
            headings.append({'level': level, 'text': text, 'id': hid})
            i += 1
            continue
        if i + 1 < len(lines):
            next_line = lines[i + 1].strip()
            if re.match(r'^={3,}$', next_line):
                level = 1
                text = line.strip()
                if text:
                    base_id = slugify(text)
                    cnt = seen.get(base_id, 0)
                    hid = f"{base_id}-{cnt}" if cnt else base_id
                    seen[base_id] = cnt + 1
                    headings.append({'level': level, 'text': text, 'id': hid})
                    i += 2
                    continue
            elif re.match(r'^-{3,}$', next_line):
                level = 2
                text = line.strip()
                if text:
                    base_id = slugify(text)
                    cnt = seen.get(base_id, 0)
                    hid = f"{base_id}-{cnt}" if cnt else base_id
                    seen[base_id] = cnt + 1
                    headings.append({'level': level, 'text': text, 'id': hid})
                    i += 2
                    continue
        i += 1
    return headings

def _preprocess_github_alerts(md_text: str) -> str:
    """
    将 GitHub 风格的 [!NOTE] 等警告块转换为标准 admonition 语法（!!! note）。
    支持类型：NOTE, TIP, IMPORTANT, WARNING, CAUTION
    注意：生成的 !!! 块必须从行首开始，且内容缩进 4 个空格。
    此函数处理块引用 > 语法。
    """
    alert_map = {
        'NOTE': 'note',
        'TIP': 'tip',
        'IMPORTANT': 'important',
        'WARNING': 'warning',
        'CAUTION': 'caution',
    }
    lines = md_text.splitlines()
    output = []
    i = 0
    while i < len(lines):
        line = lines[i]
        # 匹配以 > 开头的块引用，后跟 [ALERT] 类型（可能带空格）
        m = re.match(r'^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$', line, re.IGNORECASE)
        if m:
            alert_type = m.group(1).upper()
            admonition_type = alert_map.get(alert_type, 'note')
            # 标题内容：如果后面有文本，则作为标题；否则用类型名
            title_part = m.group(2).strip()
            if not title_part:
                title_part = alert_type.capitalize()
            # 生成 !!! 块头部，从行首开始
            output.append(f'!!! {admonition_type} "{title_part}"')
            i += 1
            # 收集后续所有以 > 开头的行作为内容，直到遇到非 > 行或空行
            content_lines = []
            while i < len(lines) and lines[i].strip().startswith('>'):
                # 去掉 > 和可能的前导空格（保留一个空格用于缩进）
                content_line = lines[i].lstrip('>').lstrip()
                if content_line:
                    content_lines.append(content_line)
                else:
                    # 空行也保留，但缩进处理
                    content_lines.append('')
                i += 1
            # 如果 content_lines 非空，则缩进 4 个空格输出
            if content_lines:
                # 去除首尾空行（但保留中间空行）
                while content_lines and not content_lines[0].strip():
                    content_lines.pop(0)
                while content_lines and not content_lines[-1].strip():
                    content_lines.pop()
                for cline in content_lines:
                    output.append(f'    {cline}')
            else:
                # 如果没有内容，添加一个空行占位（缩进 4 个空格）
                output.append('    ')
            # 继续处理下一行（i 已经指向非 > 行）
            continue
        else:
            output.append(line)
            i += 1
    return '\n'.join(output)

def _convert_markdown_to_html(md_content: str, headings: list[dict]) -> str:
    """
    将 Markdown 转换为 HTML，使用增强扩展。
    支持：任务列表、Admonition、选项卡、高亮、上标/下标、删除线、代码高亮等。
    预处理将 GitHub 警告块转换为标准 admonition 语法。
    """
    # 预处理 GitHub 风格的 [ALERT] 块
    md_content = _preprocess_github_alerts(md_content)

    # 基础扩展（使用内置 admonition 替代 pymdownx.details，避免兼容性问题）
    extensions = [
        'extra',               # 表格、围栏代码、脚注等
        'admonition',          # 内置 admonition 扩展，支持 !!! 语法
        'codehilite',          # 代码高亮
        'pymdownx.tasklist',
        'pymdownx.superfences',
        'pymdownx.tabbed',
        'pymdownx.betterem',
        'pymdownx.caret',
        'pymdownx.mark',
        'pymdownx.tilde',
    ]

    extension_configs = {
        'codehilite': {
            'css_class': 'highlight',
            'guess_lang': False,
            'linenums': False,
        },
        'pymdownx.tasklist': {
            'clickable_checkbox': False,
            'custom_checkbox': True,
        },
        # 其他扩展使用默认配置
    }

    md = markdown.Markdown(
        extensions=extensions,
        extension_configs=extension_configs,
        tab_length=2,
        lazy_ol=False,
        output_format='html5'
    )

    html_content = md.convert(md_content)

    # 图片懒加载处理（decoding=async 让解码不阻塞主线程渲染）
    html_content = re.sub(
        r'<img\s+([^>]*?)src=(["\'])([^"\']+)\2([^>]*)>',
        lambda m: f'<img {m.group(1)}data-src={m.group(2)}{m.group(3)}{m.group(2)} src="{LAZY_PLACEHOLDER}" class="lazy-image" decoding="async" {m.group(4)}>',
        html_content
    )

    # 为标题添加 id（增强兼容性）
    if headings:
        pattern = re.compile(r'(<h([1-4])([^>]*?)>)', re.IGNORECASE)
        idx = 0
        def replacer(match):
            nonlocal idx
            if idx >= len(headings):
                return match.group(0)
            level = int(match.group(2))
            existing_attrs = match.group(3)
            hid = headings[idx]['id']
            idx += 1
            if re.search(r'\sid=["\'][^"\']*["\']', existing_attrs):
                new_attrs = re.sub(r'\sid=["\'][^"\']*["\']', f' id="{hid}"', existing_attrs)
            else:
                new_attrs = f'{existing_attrs} id="{hid}"'
            return f'<h{level}{new_attrs}>'
        html_content = pattern.sub(replacer, html_content)

    return html_content

# ---------- TOC 渲染 ----------
def _render_toc_html(headings: list[dict]) -> str:
    if not headings:
        return ''

    def build_tree(items):
        root = {'children': []}
        stack = [{'node': root, 'level': 0}]
        for h in items:
            new_node = {'id': h['id'], 'level': h['level'], 'text': h['text'], 'children': []}
            while len(stack) > 0 and stack[-1]['level'] >= h['level']:
                stack.pop()
            parent = stack[-1]['node']
            parent['children'].append(new_node)
            stack.append({'node': new_node, 'level': h['level']})
        return root['children']

    def render_children(children):
        if not children:
            return ''
        html_out = '<ul class="toc-list">'
        for node in children:
            html_out += f'<li data-id="{node["id"]}" class="toc-depth-{node["level"]}">'
            html_out += f'<a href="#{node["id"]}" class="toc-link">{html.escape(node["text"])}</a>'
            html_out += render_children(node['children'])
            html_out += '</li>'
        html_out += '</ul>'
        return html_out

    tree = build_tree(headings)
    return render_children(tree)

# ---------- 生成完整的文章 HTML ----------
# KaTeX 注入的判定：正文含数学公式才加载（三件套约 300KB，
# 绝大多数文章无公式，无条件加载纯属浪费 —— 审计 P1-28）
#
# 在 **转换前的 Markdown 源** 上判定，而非渲染后的 HTML：
# 缩进代码块、围栏代码块渲染后都只是普通 <p>/<pre>，无法可靠区分，
# 而其中的 `$`（如 PHP 的 $json、价格 $1.2）会被误判成行内公式。
_FENCED_CODE_RE = re.compile(r'```.*?```|~~~.*?~~~', re.DOTALL)
_INDENTED_CODE_RE = re.compile(r'(?m)^(?: {4}|\t)\S.*(?:\n(?: {4}|\t).*)*')
_INLINE_CODE_RE = re.compile(r'`[^`\n]*`')
_MATH_HINT_RE = re.compile(r'\$\$.+?\$\$|\\begin\{|\\end\{|[^\n$]*\$[^$\n]+\$')


def _has_math(md_source: str) -> bool:
    """启发式判断 Markdown 源是否含 KaTeX 公式。

    依次剔除围栏代码块、缩进代码块、行内代码，再匹配：
    $$..$$ 显示公式、\\begin{...} LaTeX 环境、同行成对 $..$ 行内公式。
    误判方向是"多加载"（与旧的无条件加载行为一致），不会漏掉公式。
    """
    text = _FENCED_CODE_RE.sub('', md_source)
    text = _INDENTED_CODE_RE.sub('', text)
    text = _INLINE_CODE_RE.sub('', text)
    return bool(_MATH_HINT_RE.search(text))


def _create_html_page(title, date, content_html, headings_json, description, tags, author,
                      word_count, read_time_str, category, last_updated, modify_count,
                      page_path=None, noindex=False, has_math=False):
    formatted_date = format_date(date)
    formatted_last_updated = format_date(last_updated) if last_updated else ""

    # 缓存版本号，用于静态资源
    cache_buster = datetime.now().strftime("%Y%m%d%H%M%S")

    footer_tags_html = ""
    if tags:
        tag_links = []
        for tag in tags:
            tag_raw = tag.strip()
            if not tag_raw:
                continue
            display = f"#{html.escape(tag_raw)}"
            href = f"/articles/?tags={quote(tag_raw, safe='')}"
            tag_links.append(f'<a class="tag" href="{href}">{display}</a>')
        footer_tags_html = f'<div class="article-tags">{" ".join(tag_links)}</div>'

    meta_html = f'''
    <div class="article-meta-line">
        <span class="meta-item"><i class="fas fa-calendar-alt"></i> {formatted_date}</span>
        <span class="meta-item"><i class="fas fa-user"></i> {author if author else "高新炀"}</span>
        <span class="meta-item"><i class="fas fa-folder-open"></i> {html.escape(category) if category else "未分类"}</span>
        <span class="meta-item"><i class="fas fa-file-alt"></i> {word_count} 字</span>
        <span class="meta-item"><i class="fas fa-clock"></i> {read_time_str}</span>
    </div>
    '''
    if formatted_last_updated:
        meta_html += f'<div class="article-meta-line article-meta-updated"><span class="meta-item"><i class="fas fa-edit"></i> 更新于 {formatted_last_updated}</span></div>'

    meta_description = description if description else f"{title} - 高新炀的小站"

    # 生成 TOC HTML
    headings = json.loads(headings_json) if headings_json else []
    toc_html = _render_toc_html(headings)

    # SEO：canonical / OG / Twitter Card / RSS 自动发现 / JSON-LD
    # 隐藏文章不在列表/站点地图中，标 noindex 避免被单独收录
    seo_block = ""
    if page_path:
        seo_block = seo_head_tags(
            title=title, description=meta_description, path=page_path,
            page_type="article",
        ) + "\n    " + json_ld_webpage(
            name=title, description=meta_description, path=page_path,
            page_type="Article",
        )
    robots_meta = '<meta name="robots" content="noindex, nofollow">' if noindex else ''

    # KaTeX：仅正文含公式时才注入三件套（CSS + 2 个 JS 约 300KB）。
    # has_math 由调用方在 Markdown 源上判定（见 _has_math 的说明）
    katex_block = ''
    if has_math:
        katex_block = '''    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css">
    <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.js"></script>
    <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.getElementById('articleBody'), {delimiters: [{left: '$$', right: '$$', display: true}, {left: '$', right: '$', display: false}]});"></script>'''

    return f'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <meta name="description" content="{meta_description}">
    <meta name="author" content="{author if author else '高新炀'}">
    {f'<meta name="keywords" content="{", ".join(tags) if tags else ""}">' if tags else ''}
    {robots_meta}
    <title>{title} · 高新炀的小站</title>
    {seo_block}
    <noscript><style>#loading-overlay{{display:none!important}}</style></noscript>
    <link rel="stylesheet" href="/css/core.css?v={cache_buster}">
    <link rel="stylesheet" href="/css/components/loading-overlay.css?v={cache_buster}">
    <link rel="stylesheet" href="/css/components/tooltip.css?v={cache_buster}">
    <link rel="stylesheet" href="/css/pages/article.css?v={cache_buster}">
    <link rel="stylesheet" href="/css/components/comments.css?v={cache_buster}">
    <script src="https://kit.fontawesome.com/a3c3c05703.js" crossorigin="anonymous" defer></script>
</head>
<body>
<div id="loading-overlay" role="status" aria-label="页面加载中"><div class="loading-glow"></div><div id="loading-content"><span class="loading-title">GaoXinYang</span></div></div>
    <div id="navbar-placeholder"></div>

    <div id="router-view">
        <div id="reading-progress" class="reading-progress-bar">
            <div id="progress-bar" class="progress-bar"></div>
        </div>

        <main class="article-grid">
            <article class="article-main" data-ppt>
                <div class="article-card">
                    <h1 class="article-title">{title}</h1>
                    {f'<p class="article-subtitle">{description}</p>' if description else ''}
                    {meta_html}

                    <div class="article-body" id="articleBody">{content_html}</div>

                    {footer_tags_html}
                </div>

                <div class="comments-card">
                    <h2>评论</h2>
                    <div id="twikoo-comments"></div>
                </div>
            </article>

            <aside class="article-sidebar" data-ppt>
                <div class="sidebar-card toc-card">
                    <div class="toc-header">
                        <i class="fas fa-list-ul"></i>
                        <span>目录</span>
                    </div>
                    <nav class="toc-nav" id="toc-list-container" aria-label="文章目录">
                        {toc_html}
                    </nav>
                </div>

                <div class="sidebar-card info-card">
                    <div class="info-item">
                        <i class="fas fa-chart-line"></i>
                        <div>
                            <span class="info-label">阅读量</span>
                            <span class="info-value" id="vercount_value_page_pv">加载中…</span>
                        </div>
                    </div>
                    <div class="info-item">
                        <i class="fas fa-users"></i>
                        <div>
                            <span class="info-label">访客数</span>
                            <span class="info-value" id="vercount_value_page_uv">加载中…</span>
                        </div>
                    </div>
                    {f'<div class="info-item"><i class="fas fa-code-branch"></i><div><span class="info-label">修订次数</span><span class="info-value">{modify_count}</span></div></div>' if modify_count is not None else ''}
                </div>
            </aside>
        </main>

        <div id="imageModal" class="image-modal" role="dialog" aria-label="图片预览" aria-modal="true">
            <button type="button" class="close" aria-label="关闭图片预览">&times;</button>
            <img id="modalImage" src="" alt="">
        </div>
    </div>

    <div id="footer-placeholder"></div>

    <script>window.ARTICLE_HEADINGS = {headings_json};</script>
    <script src="/js/vendor/vercount.min.js" defer></script>
    <script src="/js/entry/main.js?v={cache_buster}" type="module"></script>
    <script src="/js/pages/article.js?v={cache_buster}" type="module"></script>
{katex_block}
</body>
</html>'''

def _clean_text(value: Any) -> str:
    """frontmatter / JSON 里的标量字段统一转成去空白的字符串（None -> ''）。"""
    if value is None:
        return ''
    return str(value).strip()


def _parse_bool(value: Any) -> bool:
    """把 True / "true" / "1" / "yes" 等写法统一转成布尔值。"""
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    return str(value).strip().lower() in ('true', '1', 'yes', 'y', 'on')


def _process_markdown_file(md_file_path: Path, old_article: dict | None = None, category: str = None,
                           title_fallback: str = '未命名文章', *,
                           allow_empty_frontmatter: bool = False) -> Article:
    with open(md_file_path, encoding='utf-8') as f:
        md_content = f.read()

    current_hash = compute_content_hash(md_content)
    rel_path = get_relative_path(md_file_path)

    # ---------- 初始化元数据 ----------
    metadata = {}
    cleaned = md_content

    # ---------- 提取 frontmatter ----------
    frontmatter_pattern = r'^\s*---\s*\n([\s\S]+?)\n\s*---\s*\n([\s\S]*)$'
    match = re.match(frontmatter_pattern, md_content, re.MULTILINE)
    if match:
        meta_text = match.group(1)
        cleaned = match.group(2)
        if HAS_YAML:
            try:
                yaml_data = yaml.safe_load(meta_text)
            except yaml.YAMLError as e:
                raise ContentSchemaError(rel_path, [f'frontmatter YAML 解析失败: {e}']) from e
            if yaml_data is not None and not isinstance(yaml_data, dict):
                raise ContentSchemaError(rel_path, ['frontmatter 应为键值映射'])
            metadata = yaml_data or {}
        else:
            # 简易解析
            for line in meta_text.split('\n'):
                line = line.strip()
                if not line or ':' not in line:
                    continue
                key, value = line.split(':', 1)
                key = key.strip()
                value = value.strip()
                if key == 'tag':
                    tags = []
                    bracket = re.findall(r'\[([^\[\]]+)\]', value)
                    if bracket:
                        for m in bracket:
                            tags.extend([t.strip() for t in re.split(r'[,\s]+', m) if t.strip()])
                    else:
                        tags = [t.strip() for t in re.split(r'[,\s]+', value) if t.strip()]
                    metadata[key] = tags
                else:
                    metadata[key] = value

    # 构建期 schema 校验：类型、必填字段与日期格式在这里一次性挡住，
    # 避免 format_date_iso 把写错的日期静默降级成「未指定日期」。
    metadata = validate_article_frontmatter(
        metadata, rel_path, allow_empty=allow_empty_frontmatter
    )

    # ---------- 类别处理 ----------
    if 'category' in metadata and metadata['category']:
        final_category = metadata['category']
    elif category:
        final_category = category
    else:
        final_category = md_file_path.parent.name if md_file_path.parent != ASSETS_SOURCE_DIR else "未分类"

    # ---------- 标题、日期等基本信息 ----------
    # 无 frontmatter title 时用调用方给定的回退名（如根 README → "README"），
    # 必须在生成 HTML 之前确定——写盘后无法再改 <title>/<h1>
    title = metadata.get('title') or title_fallback
    date_iso = format_date_iso(_clean_text(metadata.get('date', '')))
    date_updated_iso = format_date_iso(_clean_text(metadata.get('last_updated', '')))
    # date 为 HTML 展示用格式（xxxx年xx月xx日），date_iso 为列表/排序使用的 ISO 格式
    date = format_date(date_iso) if is_known_date(date_iso) else UNKNOWN_DATE_TEXT

    description = metadata.get('description', '')
    author = metadata.get('author', '高新炀')
    tags = metadata.get('tag', [])
    if isinstance(tags, str):
        tags = [t.strip() for t in tags.split(',') if t.strip()]
    cover = _clean_text(metadata.get('cover', ''))

    # ---------- 核心：last_updated 优先使用 frontmatter，否则自动 ----------
    manual_last_updated = date_updated_iso if is_known_date(date_updated_iso) else ''
    if old_article:
        last_updated = old_article.get('last_updated', '')
        modify_count = old_article.get('modify_count', 0)
    else:
        last_updated = ''
        modify_count = 0

    today = get_current_date_iso()

    if manual_last_updated:
        last_updated = manual_last_updated
        if not old_article:
            modify_count = 1
    else:
        if not old_article:
            last_updated = today
            modify_count = 1
        elif current_hash != old_article.get('hash', ''):
            last_updated = today
            modify_count += 1

    # ---------- 字数、阅读时间、目录 ----------
    word_count = count_words(cleaned)
    read_time = calculate_read_time(word_count)
    headings = _extract_headings(cleaned)
    content_html = _convert_markdown_to_html(cleaned, headings)
    headings_json = json.dumps(headings, ensure_ascii=False)

    # ---------- 隐藏判断 ----------
    hidden = "隐藏" in tags
    output_filename = md_file_path.stem + '.html'
    if hidden:
        output_path = ARTICLES_OUTPUT_DIR / ".hidden" / output_filename
        output_path.parent.mkdir(exist_ok=True)
    else:
        output_path = ARTICLES_OUTPUT_DIR / output_filename

    # ---------- 生成完整 HTML ----------
    full_html = _create_html_page(
        title, date, content_html, headings_json,
        description, tags, author, word_count, read_time,
        category=final_category, last_updated=last_updated, modify_count=modify_count,
        page_path=f'/articles/{output_filename}',
        noindex=hidden,
        # 在 Markdown 源（cleaned，已去 frontmatter）上判定公式，
        # 此时代码块/行内代码仍可辨识，渲染后再判会把 PHP 的 $var 当公式
        has_math=_has_math(cleaned),
    )
    with open(output_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(full_html)

    # ---------- 返回 Article 对象 ----------
    return Article(
        relative_path=rel_path,
        hash=current_hash,
        last_updated=last_updated,
        modify_count=modify_count,
        hidden=hidden,
        title=title,
        date=date_iso,
        description=description,
        author=author,
        tags=tags,
        category=final_category,
        url=f'/articles/{output_filename}' if not hidden else f'/articles/.hidden/{output_filename}',
        word_count=word_count,
        read_time=read_time,
        cover=cover
    )


def load_articles(force_refresh: bool = False, strict: bool = True) -> list[Article]:
    """加载全部文章。

    :param strict: 为 True 时，任何一篇解析失败都会让整个构建失败。
        此前失败只 log_error 后继续——CI 绿灯发布"缺文章"的站点（审计 H1）。
    """
    old_articles = load_json(JSON_OUTPUT_DIR / "articles.json", {})
    old_dict = {a['relative_path']: a for a in old_articles.get('articles', [])}
    new_articles = []
    changed_count = 0
    failures: list[str] = []

    if ASSETS_SOURCE_DIR.exists():
        for category_dir in ASSETS_SOURCE_DIR.iterdir():
            if not category_dir.is_dir():
                continue
            cat_name = category_dir.name
            for md_file in category_dir.glob('*.md'):
                rel = get_relative_path(md_file)
                old = old_dict.get(rel)
                with open(md_file, encoding='utf-8') as f:
                    current_hash = compute_content_hash(f.read())
                if not force_refresh and old and old.get('hash') == current_hash \
                        and is_known_date(old.get('date')):
                    # 缓存可用才走快捷分支：旧 JSON 里被降级成“未指定日期”的记录会重新解析，实现自愈
                    article = Article(
                        relative_path=rel,
                        hash=old['hash'],
                        last_updated=old['last_updated'],
                        modify_count=old['modify_count'],
                        hidden=old.get('hidden', False),
                        title=old['title'],
                        date=old['date'],
                        description=old.get('description', ''),
                        author=old.get('author', '高新炀'),
                        tags=old.get('tags', []),
                        category=old.get('category', cat_name),
                        url=old['url'],
                        word_count=old.get('word_count', 0),
                        read_time=old.get('read_time', ''),
                        cover=old.get('cover', '')
                    )
                    new_articles.append(article)
                    continue
                try:
                    article = _process_markdown_file(md_file, old, category=cat_name)
                    new_articles.append(article)
                    changed_count += 1
                    if article.hidden:
                        log_info(f"文章 '{article.title}' 含有“隐藏”标签")
                except Exception as e:
                    failures.append(f"{md_file.name}: {e}")
                    log_error(f"处理失败 {md_file.name}: {e}")
    else:
        failures.append(f"文章源目录不存在: {ASSETS_SOURCE_DIR}")
        log_error(f"文章源目录不存在: {ASSETS_SOURCE_DIR}")

    # 处理 README.md
    readme_path = PROJECT_ROOT / "README.md"
    if readme_path.exists():
        rel = get_relative_path(readme_path)
        old = old_dict.get(rel)
        with open(readme_path, encoding='utf-8') as f:
            current_hash = compute_content_hash(f.read())
        if not force_refresh and old and old.get('hash') == current_hash \
                and is_known_date(old.get('date')):
            article = Article(
                relative_path=rel,
                hash=old['hash'],
                last_updated=old['last_updated'],
                modify_count=old['modify_count'],
                hidden=old.get('hidden', False),
                title=old.get('title', 'README'),
                date=old['date'],
                description=old.get('description', ''),
                author=old.get('author', '高新炀'),
                tags=old.get('tags', []),
                category=old.get('category', 'README文档自动构建'),
                url=old['url'],
                word_count=old.get('word_count', 0),
                read_time=old.get('read_time', ''),
                cover=old.get('cover', '')
            )
            new_articles.append(article)
        else:
            try:
                article = _process_markdown_file(readme_path, old, category="README文档自动构建",
                                                  title_fallback="README",
                                                  allow_empty_frontmatter=True)
                new_articles.append(article)
                changed_count += 1
            except Exception as e:
                failures.append(f"README.md: {e}")
                log_error(f"处理 README.md 失败: {e}")

    existing_rels = {a.relative_path for a in new_articles}
    for rel, old in old_dict.items():
        if rel not in existing_rels:
            log_info(f"移除已删除文章: {old.get('title', rel)}")

    # 解析失败必须在写盘前拦截：若照常写入 articles.json，增量缓存会认为
    # "这些文章本来就没有"，下次构建也不会重试 → 缺文章被永久固化（审计 H1）
    if failures:
        summary = f"{len(failures)} 篇文章解析失败：\n  - " + "\n  - ".join(failures)
        if strict:
            raise RuntimeError(summary)
        log_error(f"（宽容模式，继续构建）{summary}")

    articles_data = {
        'generated_at': get_current_datetime_iso(),
        'total_articles': len([a for a in new_articles if not a.hidden]),
        'total_word_count': sum(a.word_count for a in new_articles if not a.hidden),
        'articles': [{
            'relative_path': a.relative_path,
            'hash': a.hash,
            'last_updated': a.last_updated,
            'modify_count': a.modify_count,
            'hidden': a.hidden,
            'title': a.title,
            'date': a.date,
            'description': a.description,
            'author': a.author,
            'tags': a.tags,
            'category': a.category,
            'url': a.url,
            'word_count': a.word_count,
            'read_time': a.read_time,
            'cover': a.cover
        } for a in new_articles]
    }
    save_json(articles_data, JSON_OUTPUT_DIR / "articles.json")

    _prune_stale_article_html(new_articles)

    log_info(f"共加载 {len(new_articles)} 篇文章（含隐藏），其中变动 {changed_count} 篇")
    return new_articles


def _prune_stale_article_html(articles: list[Article]) -> None:
    """清理没有对应源文件的文章 HTML。

    此前删除源 md 只打一行日志，HTML 永久残留并继续被部署；隐藏标签来回
    切换也会在 `articles/` 与 `articles/.hidden/` 各留一份。dist 每次全新
    检出的 CI 侥幸没事，本地/自建部署必然越积越多。

    只删除 `articles/` 目录下的 `.html`（不动 `index.html` 与子目录资源），
    且仅在对应源确实不存在（或该文章已换到另一目录）时删除。
    """
    if not ARTICLES_OUTPUT_DIR.exists():
        return

    # 当前所有文章应有的产物路径（含 .hidden/）
    expected: set[Path] = set()
    for a in articles:
        expected.add(ARTICLES_OUTPUT_DIR / Path(a.url).name if not a.hidden
                     else ARTICLES_OUTPUT_DIR / ".hidden" / Path(a.url).name)

    removed = 0
    for html_file in ARTICLES_OUTPUT_DIR.glob("*.html"):
        if html_file.name == "index.html":
            continue
        if html_file not in expected:
            try:
                html_file.unlink()
                removed += 1
                log_info(f"清理陈旧文章产物: {html_file.name}")
            except OSError as e:
                log_warning(f"无法删除陈旧产物 {html_file.name}: {e}")

    hidden_dir = ARTICLES_OUTPUT_DIR / ".hidden"
    if hidden_dir.is_dir():
        for html_file in hidden_dir.glob("*.html"):
            if html_file not in expected:
                try:
                    html_file.unlink()
                    removed += 1
                    log_info(f"清理陈旧隐藏文章产物: .hidden/{html_file.name}")
                except OSError as e:
                    log_warning(f"无法删除陈旧产物 .hidden/{html_file.name}: {e}")

    if removed:
        log_info(f"共清理 {removed} 个陈旧文章产物")

# ---------- 作品加载 ----------
def load_works(strict: bool = True) -> list[Work]:
    works_list = []
    failures: list[str] = []
    works_root = WORKS_SRC_DIR
    if not works_root.exists():
        log_warning(f"作品目录不存在: {works_root}")
        return works_list

    for subdir in works_root.iterdir():
        if not subdir.is_dir():
            continue
        title = subdir.name
        metadata_path = subdir / "metadata.json"
        description = ""
        author = ""
        date = ""
        tag = []
        link = ""
        cover = ""
        archived = False
        if metadata_path.exists():
            meta = load_json(metadata_path, {})
            try:
                meta = validate_work_metadata(meta, str(metadata_path.relative_to(PROJECT_ROOT)))
            except ContentSchemaError as e:
                failures.append(str(e))
                log_error(str(e))
                continue
            description = meta.get("description", "") or ""
            author = meta.get("author", "") or ""
            date = meta.get("date", "") or ""
            tag = meta.get("tag", [])
            link = meta.get("link", "") or ""
            cover = meta.get("cover", "") or ""
            archived = _parse_bool(meta.get("archived", False))
        if isinstance(tag, str):
            tag = [t.strip() for t in re.split(r'[,\s，、]+', tag) if t.strip()]
        elif not isinstance(tag, list):
            tag = [str(tag)] if tag else []
        date = format_date_iso(str(date))
        cover = str(cover).strip()
        if not link.strip():
            link = f"/works/{title}/"
        if "隐藏" in tag:
            log_info(f"作品 '{title}' 含有“隐藏”标签，已排除")
            continue
        works_list.append(Work(
            title=title,
            description=description,
            author=author,
            date=date,
            tag=tag,
            link=link,
            cover=cover,
            archived=archived
        ))

    if failures:
        summary = f"{len(failures)} 个作品元数据校验失败：\n  - " + "\n  - ".join(failures)
        if strict:
            raise RuntimeError(summary)
        log_error(f"（宽容模式，继续构建）{summary}")

    works_list.sort(key=lambda x: x.date, reverse=True)
    log_info(f"加载到 {len(works_list)} 个作品")
    return works_list

# ---------- 友链加载 ----------
def load_friends(strict: bool = True) -> list[Friend]:
    friends_src = ASSETS_DIR / "friends.json"
    data = load_json(friends_src, {})
    source = str(friends_src.relative_to(PROJECT_ROOT))
    try:
        friends_data = validate_friends_payload(data, source)
    except ContentSchemaError as e:
        if strict:
            raise RuntimeError(f"友链数据校验失败：{e}") from e
        log_error(f"（宽容模式，继续构建）友链数据校验失败：{e}")
        friends_data = []
    friends = [Friend(
        name=f["name"],
        link=f["link"],
        desc=f["desc"],
        avatar=f["avatar"],
    ) for f in friends_data]
    log_info(f"加载到 {len(friends)} 条友链")
    return friends

# ---------- 全量加载 ----------
def load_all(force_articles: bool = False, force_version: bool = False, strict: bool = True) -> BuildContext:
    log_info("开始加载所有输入数据...")
    ctx = BuildContext()
    ctx.articles = load_articles(force_refresh=force_articles, strict=strict)
    ctx.works = load_works(strict=strict)
    ctx.friends = load_friends(strict=strict)
    ctx.version = load_version(force=force_version)
    log_info("所有数据加载完成")
    return ctx
