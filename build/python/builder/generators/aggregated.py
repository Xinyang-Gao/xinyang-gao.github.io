#!/usr/bin/env python3

"""
聚合生成器：一次性生成统计 JSON、RSS、站点地图、列表页、子目录页面、复制静态资源。
"""

import json
from collections import Counter
from datetime import datetime, timedelta, timezone
from html import escape
from pathlib import Path
from urllib.parse import quote
from xml.etree import ElementTree as ET

from ..build_context import BuildContext
from ..common import (
    ASSETS_DIR,
    DIST_ROOT,
    JSON_OUTPUT_DIR,
    PROJECT_ROOT,
    RSS_OUTPUT,
    SITE_URL,
    SITEMAP_OUTPUT,
    format_date_iso,
    get_current_date_iso,
    get_current_datetime_iso,
    is_known_date,
    load_json,
    log_error,
    log_info,
    log_warning,
    save_json,
)
from ..config import BuildConfig
from ..seo import json_ld_webpage, seo_head_tags
from ..static_assets import PAGE_TEMPLATES, static_sources_hash, sync_static_assets
from .base import OutputGenerator

# ==================== RSS 时间格式 ====================

# RSS 2.0 要求 pubDate / lastBuildDate 遵循 RFC 822。
# 站点面向中文读者，统一用东八区（+0800）而不是 GMT/UTC 字面量 ——
# 标成 GMT 但实际写的是本地时间，会让订阅器把时间算错 8 小时。
SITE_TZ = timezone(timedelta(hours=8))

# strftime 的 %a / %b 依赖进程 locale：中文 locale 下会输出「周四」「十月」，
# 那就不是 RFC 822 了。这里固定用英文缩写表，保证任何环境下输出一致。
_WD = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
_MON = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def rfc822(dt: datetime) -> str:
    """把 datetime 格式化成 RFC 822（如 Wed, 01 Oct 2026 00:00:00 +0800）。

    朴素时间视为东八区；带时区的时间先转换到东八区再输出。
    """
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=SITE_TZ)
    else:
        dt = dt.astimezone(SITE_TZ)
    off = dt.utcoffset() or timedelta(0)
    total = int(off.total_seconds())
    sign = "+" if total >= 0 else "-"
    total = abs(total)
    # 用 f-string 而不是 % 格式化：位置参数太多，% 写法一旦顺序写错很难看出来
    return (
        f"{_WD[dt.weekday()]}, {dt.day:02d} {_MON[dt.month - 1]} {dt.year:04d} "
        f"{dt.hour:02d}:{dt.minute:02d}:{dt.second:02d} "
        f"{sign}{total // 3600:02d}{(total % 3600) // 60:02d}"
    )
# 输出路径
ARTICLES_LIST_HTML = DIST_ROOT / "articles" / "index.html"
WORKS_LIST_HTML = DIST_ROOT / "works" / "index.html"
NOJS_HTML = DIST_ROOT / "nojs.html"
OFFLINE_HTML = DIST_ROOT / "offline.html"
STATISTICS_JSON = JSON_OUTPUT_DIR / "statistics.json"

class AggregatedGenerator(OutputGenerator):
    name = "aggregated"
    inputs = {"articles", "works", "friends", "version"}
    dependencies = frozenset({"friend_colors"})
    outputs = [
        RSS_OUTPUT, SITEMAP_OUTPUT, ARTICLES_LIST_HTML, WORKS_LIST_HTML, NOJS_HTML, OFFLINE_HTML,
        STATISTICS_JSON,
        JSON_OUTPUT_DIR / "code_analysis.json",
        JSON_OUTPUT_DIR / "works.json",
        JSON_OUTPUT_DIR / "friends.json",
        JSON_OUTPUT_DIR / "friend_colors.json",
    ] + [DIST_ROOT / f"{key}" / "index.html" for key in PAGE_TEMPLATES.values()] \
        + [DIST_ROOT / "friends" / "index.html"]

    # ---------- 增量判断增强 ----------
    def _compute_asset_hash(self) -> str:
        """静态资源源的组合哈希，用于判断是否需要重新同步 dist。

        直接由 :data:`STATIC_ASSET_RULES` 派生，新增规则自动纳入增量判断。
        前端源文件（src/js、src/css）不在此列——它们由 Vite 独立构建，
        变化不该触发内容侧重新生成 HTML / RSS / JSON。
        """
        return static_sources_hash()

    def is_up_to_date(self, context: BuildContext, state: dict) -> bool:
        if not super().is_up_to_date(context, state):
            return False
        old = state.get(self.name, {})
        return old.get("asset_hash") == self._compute_asset_hash()

    def build_state_entry(self, context: BuildContext) -> dict:
        """写入状态文件时额外记录静态资源哈希（增量判断依赖它）。

        注意：必须覆盖基类方法——引擎只调用 build_state_entry，
        重写 update_state 不会生效。
        """
        return {
            "input_hash": self.compute_input_hash(context),
            "asset_hash": self._compute_asset_hash(),
            "timestamp": datetime.now().isoformat(),
        }

    def update_state(self, state: dict, context: BuildContext) -> None:
        """兼容旧接口（手动维护状态时使用）。"""
        state[self.name] = self.build_state_entry(context)

    # ---------- 核心生成 ----------
    def generate(self, context: BuildContext, force: bool) -> bool:
        log_info("开始聚合生成...")
        cfg = self.get_config(context)
        try:
            self._build_statistics(context)
            self._generate_rss(context)
            self._generate_sitemap(context)
            self._generate_articles_page(context)
            self._generate_works_page(context)
            self._generate_nojs_index(context)
            self._sync_static_assets(cfg)
            self._generate_friends_page(context)
            self._generate_code_analysis()
            self._generate_works_json(context)
            log_info("聚合生成完成")
            return True
        except Exception as e:
            log_error(f"聚合生成失败: {e}")
            import traceback
            traceback.print_exc()
            return False

    def _generate_works_json(self, context: BuildContext) -> None:
        """生成 /dist/json/works.json"""
        works_data = []
        for work in context.works:
            works_data.append({
                "title": work.title,
                "description": work.description,
                "link": work.link,
                "date": format_date_iso(work.date),   # 强制转为 YYYY-MM-DD
                "tags": work.tag,
                "cover": work.cover,                  # 可选封面
                "archived": work.archived             # 已归档 / 不再维护
            })
        output = {"works": works_data}
        save_json(output, JSON_OUTPUT_DIR / "works.json")
        log_info(f"生成 works.json，共 {len(works_data)} 个作品")

    # ---------- 统计 ----------
    def _build_statistics(self, context: BuildContext) -> None:
        articles = [a for a in context.articles if not a.hidden]
        works = context.works

        # ---------- 收集所有来源的日期（文章 / 作品 / 版本日志） ----------
        all_dates = []

        for art in articles:
            if art.date and art.date != "未指定日期":
                all_dates.append(art.date[:10])

        for w in works:
            iso = format_date_iso(w.date)  # 统一归一化为 YYYY-MM-DD
            if iso and iso != "未指定日期":
                all_dates.append(iso[:10])

        for v in context.version.get("versions", []):
            vdate = v.get("date", "")
            if vdate and vdate != "未指定日期":
                all_dates.append(str(vdate)[:10])

        last_updated = max(all_dates) if all_dates else get_current_date_iso()

        total_articles = len(articles)
        total_word_count = sum(a.word_count for a in articles)
        avg_word = int(total_word_count / total_articles) if total_articles else 0

        article_tag_cnt = Counter()
        article_cat_cnt = Counter()
        article_author_cnt = Counter()
        for art in articles:
            for tag in art.tags:
                if tag:
                    article_tag_cnt[tag] += 1
            if art.category:
                article_cat_cnt[art.category] += 1
            if art.author:
                article_author_cnt[art.author] += 1

        work_tag_cnt = Counter()
        work_author_cnt = Counter()
        for w in works:
            for tag in w.tag:
                if tag:
                    work_tag_cnt[tag] += 1
            if w.author:
                work_author_cnt[w.author] += 1

        unique_authors = set(article_author_cnt.keys()) | set(work_author_cnt.keys())
        update_days = sorted(set(all_dates))

        versions = context.version.get("versions", [])
        if versions:
            latest = max(versions, key=lambda v: v.get('id', 0))
            version_id = latest.get('id', 0)
        else:
            version_id = 0

        def build_counted_list(counter):
            items = [{"name": name, "count": count} for name, count in counter.items()]
            items.sort(key=lambda x: (-x["count"], x["name"]))
            return items

        statistics = {
            "version": version_id,
            "last_updated": last_updated,
            "last_updated_full": get_current_datetime_iso(),
            "total_articles": total_articles,
            "total_word_count": total_word_count,
            "average_article_word_count": avg_word,
            "total_works": len(works),
            "total_article_categories": len(article_cat_cnt),
            "total_article_tags": len(article_tag_cnt),
            "total_work_tags": len(work_tag_cnt),
            "total_authors": len(unique_authors),
            "total_update_days": len(update_days),
            "article_tags": build_counted_list(article_tag_cnt),
            "article_categories": build_counted_list(article_cat_cnt),
            "work_tags": build_counted_list(work_tag_cnt),
            "article_tags_list": sorted(article_tag_cnt.keys()),
            "article_categories_list": sorted(article_cat_cnt.keys()),
            "work_tags_list": sorted(work_tag_cnt.keys())
        }
        save_json(statistics, STATISTICS_JSON)
        context.statistics = statistics
        log_info(f"统计完成: 文章 {total_articles} 篇, 总字数 {total_word_count}, "
                f"作品 {len(works)} 个, 最后更新 {last_updated}")

    # ---------- RSS ----------
    def _generate_rss(self, context: BuildContext) -> None:
        from xml.sax.saxutils import escape as xml_escape

        config = load_json(PROJECT_ROOT / "rss_config.json", {})
        site = config.get("site", {
            "title": "高新炀的个人网站",
            "link": SITE_URL,
            "description": "学生 · 开发者 · 写作者",
            "language": "zh-CN",
            "generator": "AggregatedGenerator"
        })
        base_url = site.get("link", SITE_URL).rstrip('/')

        def parse_date_rfc822(date_str):
            """把文章/作品里的日期文本解析成 RFC 822（东八区）。

            只有日期没有时间时按当天 00:00 处理；解析不出来返回 None，该条不进 RSS。
            """
            if not date_str or date_str == "未指定日期":
                return None
            dt = None
            try:
                from dateutil import parser
                dt = parser.parse(date_str, fuzzy=True)
            except (ValueError, TypeError, OverflowError):
                for fmt in ("%Y-%m-%d", "%Y年%m月%d日", "%Y-%m-%d %H:%M:%S", "%Y/%m/%d"):
                    try:
                        dt = datetime.strptime(date_str, fmt)
                        break
                    except ValueError:
                        continue
            if dt is None:
                return None
            # 统一按东八区解释，排序才和展示一致
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=SITE_TZ)
            return (rfc822(dt), dt.timestamp())

        items = []
        for art in context.articles:
            if art.hidden:
                continue
            # README 是构建文档，不作为文章推送
            if getattr(art, "category", "") == "README文档自动构建":
                continue
            pub = parse_date_rfc822(art.date)
            if not pub:
                continue
            link = base_url + art.url
            items.append({
                "title": art.title,
                "link": link,
                "description": art.description,
                "pubDate": pub[0],
                "sortKey": pub[1],
                "author": art.author,
                "categories": art.tags
            })
        for w in context.works:
            pub = parse_date_rfc822(w.date)
            if not pub:
                continue
            link = w.link if w.link.startswith(('http://','https://')) else base_url + w.link
            items.append({
                "title": w.title,
                "link": link,
                "description": w.description,
                "pubDate": pub[0],
                "sortKey": pub[1],
                "author": w.author,
                "categories": w.tag
            })

        # 按时间戳排，而不是按格式化后的字符串（后者会按星期名的字母序排，顺序全乱）
        items.sort(key=lambda x: x["sortKey"], reverse=True)
        max_items = config.get("filters", {}).get("max_items")
        if max_items and len(items) > max_items:
            items = items[:max_items]

        lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
            '  <channel>',
            f'    <title>{xml_escape(site["title"])}</title>',
            f'    <link>{xml_escape(base_url)}</link>',
            f'    <description>{xml_escape(site["description"])}</description>',
            f'    <lastBuildDate>{rfc822(datetime.now(SITE_TZ))}</lastBuildDate>',
            f'    <language>{xml_escape(site["language"])}</language>',
            f'    <generator>{xml_escape(site["generator"])}</generator>',
            f'    <atom:link href="{base_url}/rss.xml" rel="self" type="application/rss+xml" />'
        ]
        for it in items:
            lines.append('    <item>')
            lines.append(f'      <title>{xml_escape(it["title"])}</title>')
            lines.append(f'      <link>{xml_escape(it["link"])}</link>')
            lines.append(f'      <description><![CDATA[{it["description"]}]]></description>')
            lines.append(f'      <pubDate>{it["pubDate"]}</pubDate>')
            if it["author"]:
                lines.append(f'      <author>{xml_escape(it["author"])}</author>')
            for cat in it["categories"]:
                if cat:
                    lines.append(f'      <category>{xml_escape(cat)}</category>')
            lines.append('    </item>')
        lines.append('  </channel>')
        lines.append('</rss>')
        with open(RSS_OUTPUT, 'w', encoding='utf-8', newline='\n') as f:
            f.write("\n".join(lines))
        log_info(f"RSS 生成成功 ({len(items)} 条)")

    # ---------- 站点地图 ----------
    def _generate_sitemap(self, context: BuildContext) -> None:
        base_url = SITE_URL
        urlset = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
        added = set()

        def add_url(loc, lastmod, changefreq="weekly", priority="0.5"):
            if loc in added:
                return
            added.add(loc)
            elem = ET.SubElement(urlset, "url")
            # 中文文件名做百分号编码：sitemap 协议要求 URL 已转义
            ET.SubElement(elem, "loc").text = quote(loc, safe=":/@")
            ET.SubElement(elem, "lastmod").text = lastmod
            ET.SubElement(elem, "changefreq").text = changefreq
            ET.SubElement(elem, "priority").text = priority

        # 文章
        # README 是构建文档（category 特判），不属于站点内容，不进站点地图
        for art in context.articles:
            if art.hidden:
                continue
            if getattr(art, "category", "") == "README文档自动构建":
                continue
            lastmod = art.last_updated if art.last_updated else art.date
            if lastmod == "未指定日期":
                lastmod = get_current_date_iso()
            add_url(base_url + art.url, lastmod[:10], "weekly", "0.6")

        # 固定页面
        # 说明：此处只列 dist 中真实存在的页面
        default_pages = {
            "/": {"changefreq": "weekly", "priority": "1.0"},
            "/about/": {"changefreq": "weekly", "priority": "0.8"},
            "/articles/": {"changefreq": "daily", "priority": "0.8"},
            "/works/": {"changefreq": "weekly", "priority": "0.8"},
            "/timeline/": {"changefreq": "weekly", "priority": "0.7"},
            "/stats/": {"changefreq": "weekly", "priority": "0.6"},
            "/contact/": {"changefreq": "monthly", "priority": "0.5"},
            "/friends/": {"changefreq": "weekly", "priority": "0.7"},
            "/rss.xml": {"changefreq": "daily", "priority": "0.5"},
            "/sitemap.xml": {"changefreq": "monthly", "priority": "0.3"},
        }
        for rel, cfg in default_pages.items():
            add_url(base_url + rel, get_current_date_iso(), cfg["changefreq"], cfg["priority"])

        xml_str = '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(urlset, encoding="unicode", method="xml")
        with open(SITEMAP_OUTPUT, 'w', encoding='utf-8', newline='\n') as f:
            f.write(xml_str)
        log_info(f"站点地图生成成功 ({len(added)} 个 URL)")

    # ---------- 文章列表页 ----------
    def _generate_articles_page(self, context: BuildContext) -> None:
        articles = [a for a in context.articles if not a.hidden]
        html_content = self._render_list_page(
            items=articles,
            title="文章",
            desc="随手写的作文、随笔与技术记录，按时间或标签慢慢翻。",
            type_name="article",
            json_key="__STATIC_ARTICLES_DATA"
        )
        ARTICLES_LIST_HTML.parent.mkdir(parents=True, exist_ok=True)
        with open(ARTICLES_LIST_HTML, 'w', encoding='utf-8', newline='\n') as f:
            f.write(html_content)
        log_info(f"文章列表页生成: {ARTICLES_LIST_HTML}")

    # ---------- 作品列表页 ----------
    def _generate_works_page(self, context: BuildContext) -> None:
        works = context.works
        work_dicts = [{"title": w.title, "description": w.description, "date": w.date,
                      "tags": w.tag, "link": w.link, "author": w.author,
                      "cover": w.cover, "archived": w.archived} for w in works]
        html_content = self._render_list_page(
            items=work_dicts,
            title="作品",
            desc="自己动手做的小工具、小实验与课件，有些还在维护，有些已归档。",
            type_name="work",
            json_key="__STATIC_WORKS_DATA",
            is_work=True
        )
        WORKS_LIST_HTML.parent.mkdir(parents=True, exist_ok=True)
        with open(WORKS_LIST_HTML, 'w', encoding='utf-8', newline='\n') as f:
            f.write(html_content)
        log_info(f"作品列表页生成: {WORKS_LIST_HTML}")

    # ---------- 列表项片段（构建期 SSR 与前端 JS 渲染共用同一套结构） ----------
    @staticmethod
    def _cover_html(cover: str) -> str:
        """封面背景层，未配置封面时返回空串。"""
        cover = str(cover or "").strip()
        if not cover:
            return ''
        return (f'<div class="list-item-cover" aria-hidden="true" '
                f'style="background-image: url(\'{escape(cover, quote=True)}\')"></div>')

    @staticmethod
    def _archived_badge_html(archived: bool) -> str:
        """归档标记（仅作品使用）：卡片右上角 45° 浅红横条。"""
        if not archived:
            return ''
        return ('<div class="work-archived-badge" data-tooltip="该作品已归档，不再维护">已归档</div>')

    @staticmethod
    def _dates_html(date: str, last_updated: str) -> str:
        """发布日期 / 更新日期。日期不可用时不渲染，避免出现“未指定日期”。"""
        parts = []
        if is_known_date(date):
            parts.append(f'<span class="publish-date"><i class="far fa-calendar-plus" aria-hidden="true"></i>'
                         f' 发布于 {escape(str(date))}</span>')
        if is_known_date(last_updated) and str(last_updated)[:10] != str(date)[:10]:
            parts.append(f'<span class="update-date"><i class="far fa-pen-to-square" aria-hidden="true"></i>'
                         f' 更新于 {escape(str(last_updated)[:10])}</span>')
        return ''.join(parts)

    @staticmethod
    def _date_text(date: str) -> str:
        return escape(str(date)) if is_known_date(date) else ''

    def _render_list_page(self, items, title, desc, type_name, json_key, is_work=False):
        tag_counter = Counter()
        for item in items:
            tags = item.get("tags", []) if isinstance(item, dict) else item.tags
            for t in tags:
                if t:
                    tag_counter[t] += 1
        tags_html = ""
        if tag_counter:
            sorted_tags = sorted(tag_counter.items(), key=lambda x: x[0])
            btns = [f'<button type="button" class="tag-button" data-tag="{escape(tag)}">{escape(tag)} ({cnt})</button>' for tag, cnt in sorted_tags]
            clear_btn = '<button type="button" class="tag-button tag-button--clear">清除筛选</button>'
            tags_html = f'''
            <div id="{type_name}s-tags-filter" class="tags-filter">
                <span class="filter-label">按标签筛选：</span>
                {''.join(btns)}
                {clear_btn}
            </div>
            '''

        list_html = ""
        if not items:
            list_html = f'<div class="{type_name}s-list"><p>暂无{title}，敬请期待～</p></div>'
        else:
            list_items = []
            for idx, item in enumerate(items):
                if isinstance(item, dict):
                    t = item.get("title", "无标题")
                    url = item.get("url", "#")
                    desc_text = item.get("description", "暂无描述")
                    date = format_date_iso(item.get("date", ""))
                    last_updated = item.get("last_updated", "")
                    tags = item.get("tags", [])
                    author = item.get("author", "")
                    word_count = item.get("word_count", 0)
                    read_time = item.get("read_time", "")
                    cover = item.get("cover", "") or ""
                    archived = bool(item.get("archived", False))
                else:
                    t = item.title
                    url = item.url
                    desc_text = item.description
                    date = format_date_iso(item.date)
                    last_updated = getattr(item, "last_updated", "")
                    tags = item.tags
                    author = item.author
                    word_count = item.word_count
                    read_time = item.read_time
                    cover = getattr(item, "cover", "") or ""
                    archived = bool(getattr(item, "archived", False))

                cover_html = self._cover_html(cover)
                cover_class = " has-cover" if cover_html else ""
                archived_class = " has-archived" if archived else ""

                if is_work:
                    work_info = {"title": t, "description": desc_text, "link": item.get("link", "#"),
                                 "tags": tags, "archived": archived}
                    work_info_str = json.dumps(work_info, ensure_ascii=False)
                    date_html = f'<div class="list-item-meta"><span class="list-item-date">{self._date_text(date)}</span></div>' \
                        if self._date_text(date) else ''
                    list_items.append(f'''
                    <div class="list-item{cover_class}{archived_class}" data-work-info="{escape(work_info_str)}" data-type="{type_name}" data-index="{idx}">
                        {cover_html}
                        {self._archived_badge_html(archived)}
                        <div class="list-item-header"><h3 class="list-item-title">{escape(t)}</h3>{date_html}</div>
                        <p class="list-item-description">{escape(desc_text)}</p>
                        <div class="tags">{"".join(f'<span class="tag">{escape(tag)}</span>' for tag in tags)}</div>
                    </div>
                    ''')
                else:
                    dates_html = self._dates_html(date, last_updated)
                    meta_html = f'''
                    <div class="article-meta-info">
                        {f'<span class="article-author">{escape(author)}</span>' if author else ''}
                        {f'<span class="article-word-count">{word_count} 字</span>' if word_count else ''}
                        {f'<span class="article-read-time"><i class="far fa-clock" aria-hidden="true"></i> {escape(read_time)}</span>' if read_time else ''}
                        {dates_html}
                    </div>
                    '''
                    list_items.append(f'''
                    <div class="list-item{cover_class}" data-url="{url}" data-type="{type_name}" data-index="{idx}">
                        {cover_html}
                        <div class="list-item-header">
                            <h3 class="list-item-title"><a href="{url}">{escape(t)}</a></h3>
                        </div>
                        {meta_html}
                        <p class="list-item-description">{escape(desc_text)}</p>
                        <div class="tags">{"".join(f'<span class="tag">{escape(tag)}</span>' for tag in tags)}</div>
                    </div>
                    ''')
            list_html = f'<div class="{type_name}s-list">{"".join(list_items)}</div>'

        # 作品条目不含字数，排序控件不提供无意义的字数排序
        sort_options = [
            ('updated_desc', '按更新时间降序', True),
            ('updated_asc', '按更新时间升序', False),
            ('date_desc', '按发布日期降序', False),
            ('date_asc', '按发布日期升序', False),
        ]
        if not is_work:
            sort_options[2:2] = [
                ('wordcount_desc', '按字数降序', False),
                ('wordcount_asc', '按字数升序', False),
            ]
        sort_options_html = ''.join(
            f'<option value="{value}"{" selected" if selected else ""}>{label}</option>'
            for value, label, selected in sort_options
        )

        json_str = json.dumps(items, ensure_ascii=False, default=lambda o: o.__dict__ if hasattr(o, '__dict__') else str(o))
        page_path = "/works/" if is_work else "/articles/"
        seo_block = (
            seo_head_tags(title=title, description=desc, path=page_path)
            + "\n    "
            + json_ld_webpage(name=title, description=desc, path=page_path,
                              page_type="CollectionPage")
        )
        return f'''<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover"><meta name="description" content="{escape(desc, quote=True)}"><title>{title} · 高新炀的小站</title>
    {seo_block}
<noscript><style>#loading-overlay{{display:none!important}}</style></noscript>
<link rel="stylesheet" href="/css/core.css"><link rel="stylesheet" href="/css/components/loading-overlay.css"><link rel="stylesheet" href="/css/components/tooltip.css">
<script src="https://kit.fontawesome.com/a3c3c05703.js" crossorigin="anonymous" defer></script></head>
<body>
<div id="loading-overlay" role="status" aria-label="页面加载中"><div class="loading-glow"></div><div id="loading-content"><span class="loading-title">GaoXinYang</span></div></div>
<div id="navbar-placeholder"></div>
<div id="router-view">
    <div class="two-column-layout">
        <main class="main-content-area" data-ppt>
            <div class="container">
                <h1 class="page-title">{title}</h1>
                <p>{desc}</p>
                <div id="search-container"><label class="sr-only" for="search-input">搜索{title}</label><input type="text" id="search-input" placeholder="搜索{title}…"><label class="sr-only" for="search-field">搜索范围</label><select id="search-field"><option value="all">全部</option><option value="title">标题</option><option value="tag">标签</option><option value="date">日期</option></select></div>
                {tags_html}
                <div class="sort-controls"><label for="sort-order">排序方式：</label><select id="sort-order">{sort_options_html}</select></div>
                <div id="{type_name}s-list-container">{list_html}</div>
            </div>
        </main>
        <aside class="sidebar-profile" data-ppt>
            <div id="site-info-card-container"></div>
        </aside>
    </div>
</div>
<div id="footer-placeholder"></div>
<script>window.{json_key} = {json_str};</script>
<script src="/js/vendor/vercount.min.js" defer></script>
<script src="/js/entry/main.js" type="module"></script>
</body></html>'''

    # ---------- 无JS索引页 ----------
    def _generate_nojs_index(self, context: BuildContext) -> None:
        articles = [a for a in context.articles if not a.hidden]
        works = context.works
        friends = context.friends

        stats = {
            "total_articles": len(articles),
            "total_word_count": sum(a.word_count for a in articles),
            "total_works": len(works),
            "total_authors": len(set(a.author for a in articles if a.author) | set(w.author for w in works if w.author)),
            "last_updated": context.statistics.get("last_updated", get_current_date_iso()) if context.statistics else get_current_date_iso()
        }

        def render_articles():
            if not articles:
                return '<p>暂无文章。</p>'
            items = []
            for a in articles[:20]:
                tags_html = ''.join(f'<span class="tag">{escape(tag)}</span>' for tag in a.tags) if a.tags else ''
                items.append(f'''
                <div class="article-item">
                    <h3 class="item-title"><a href="{a.url}">{escape(a.title)}</a></h3>
                    <div class="item-meta"><span>日期：{a.date}</span><span>字数：{a.word_count}</span></div>
                    <p class="item-desc">{escape(a.description)}</p>
                    {f'<div class="tags">{tags_html}</div>' if tags_html else ''}
                </div>
                ''')
            return ''.join(items)

        def render_works():
            if not works:
                return '<p>暂无作品。</p>'
            items = []
            for w in works[:10]:
                tags_html = ''.join(f'<span class="tag">{escape(tag)}</span>' for tag in w.tag) if w.tag else ''
                items.append(f'''
                <div class="work-item">
                    <h3 class="item-title"><a href="{w.link}">{escape(w.title)}</a></h3>
                    <div class="item-meta"><span>日期：{w.date}</span></div>
                    <p class="item-desc">{escape(w.description)}</p>
                    {f'<div class="tags">{tags_html}</div>' if tags_html else ''}
                </div>
                ''')
            return ''.join(items)

        def render_friends():
            if not friends:
                return ''
            cards = []
            for f in friends:
                cards.append(f'''
                <a href="{f.link}" class="friend-card" target="_blank" rel="noopener noreferrer">
                    <div class="friend-name">{escape(f.name)}</div>
                    <p class="friend-desc">{escape(f.desc)}</p>
                    <div class="friend-url">{escape(f.link)}</div>
                </a>
                ''')
            return f'<div class="friends-grid">{"".join(cards)}</div>'

        html = f'''<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover"><title>高新炀的小站 · 静态镜像</title>
<link rel="stylesheet" href="/css/core.css">
<style>
.nojs-alert {{ background: var(--accent-color,#b45b63); color: white; text-align: center; padding: 8px; }}
.section-header {{ margin-top: 2rem; border-bottom: 2px solid var(--accent-color,#b45b63); display: inline-block; }}
.article-item, .work-item {{ margin-bottom: 1.8rem; border-bottom: 1px solid var(--border-color,#e8e2db); }}
.item-title {{ font-size: 1.3rem; margin: 0; }}
.item-title a {{ text-decoration: none; color: var(--accent-color,#b45b63); }}
.item-meta {{ font-size: 0.85rem; color: var(--text-secondary,#6b6b6b); display: flex; gap: 1rem; }}
.tags {{ display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }}
.tag {{ background: var(--tag-bg,#f0ebe5); padding: 4px 12px; border-radius: 20px; font-size: 0.75rem; }}
.friends-grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(260px,1fr)); gap: 1.2rem; }}
.friend-card {{ background: var(--surface-color-secondary,#f5f2ef); border: 1px solid var(--border-color,#e8e2db); border-radius: 16px; padding: 1rem; text-decoration: none; color: var(--text-color,#2c2c2c); }}
.friend-name {{ font-weight: 600; }}
.stats-row {{ display: flex; gap: 1.5rem; background: var(--surface-color-secondary,#f5f2ef); padding: 1rem; border-radius: 20px; }}
.stat-number {{ font-size: 2rem; font-weight: 700; color: var(--accent-color,#b45b63); }}
</style>
</head>
<body>
<div class="nojs-alert">[静态模式] 全部内容可直接访问。 <a href="/" style="color:white;">点击进入主站</a>。</div>
<nav style="max-width:1280px;margin:1rem auto 0;padding:0 20px;">
    <a href="/" style="margin-right:1.5rem;">[首页]</a>
    <a href="/articles/" style="margin-right:1.5rem;">[文章]</a>
    <a href="/works/" style="margin-right:1.5rem;">[作品]</a>
    <a href="/friends/" style="margin-right:1.5rem;">[友链]</a>
</nav>
<main class="container" style="margin-top:1rem;">
    <h1>高新炀的小站 · 静态镜像</h1>
    <div class="stats-row">
        <div><div class="stat-number">{stats["total_articles"]}</div><div>文章</div></div>
        <div><div class="stat-number">{stats["total_word_count"]:,}</div><div>总字数</div></div>
        <div><div class="stat-number">{stats["total_works"]}</div><div>作品</div></div>
    </div>
    <p>最后更新：{stats["last_updated"]}</p>

    <h2 class="section-header">[文章]</h2>
    {render_articles()}
    <h2 class="section-header">[作品]</h2>
    {render_works()}
    <h2 class="section-header">[友情链接]</h2>
    {render_friends()}
</main>
<footer style="margin-top:3rem;text-align:center;border-top:1px solid var(--border-color,#e8e2db);padding-top:1.5rem;">
    <p>© {datetime.now().year} 高新炀 · 静态镜像，无需 JavaScript</p>
</footer>
</body>
</html>'''
        with open(NOJS_HTML, 'w', encoding='utf-8', newline='\n') as f:
            f.write(html)
        log_info(f"无JS索引页生成: {NOJS_HTML}")
        self._generate_offline_page()

    def _generate_offline_page(self) -> None:
        """生成 /offline.html —— Service Worker 的离线降级页。

        sw.js 一直预缓存并回退到该文件，但此前从未生成过它（线上 404），
        页面必须自包含（内联样式），
        因为离线时拿不到任何外部 CSS。
        """
        year = datetime.now().year
        html = f'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>离线 · 高新炀的小站</title>
<style>
  html {{ color-scheme: light dark; }}
  body {{
    margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    font-family: "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
    background: #f4f3f0; color: #23231f; text-align: center; padding: 24px;
  }}
  .card {{ max-width: 420px; }}
  h1 {{ font-size: 1.6rem; margin: 0 0 .6rem; }}
  p {{ line-height: 1.7; color: #6d6d66; margin: 0 0 1.4rem; }}
  .retry {{
    display: inline-block; padding: 10px 24px; border-radius: 999px; cursor: pointer;
    background: #b45b63; color: #fff; border: 0; font-size: 1rem;
  }}
  footer {{ margin-top: 2rem; font-size: .8rem; color: #9a9a92; }}
  @media (prefers-color-scheme: dark) {{
    body {{ background: #17171e; color: #e8e8e6; }}
    p {{ color: #9a9aa2; }}
  }}
</style>
</head>
<body>
  <main class="card">
    <h1>你现在处于离线状态</h1>
    <p>网络连接不可用，部分内容暂时无法加载。<br>恢复网络后点击下方按钮重试。</p>
    <button class="retry" type="button" onclick="location.reload()">重新加载</button>
    <footer>© {year} 高新炀的小站</footer>
  </main>
</body>
</html>
'''
        with open(OFFLINE_HTML, 'w', encoding='utf-8', newline='\n') as f:
            f.write(html)
        log_info(f"离线降级页生成: {OFFLINE_HTML}")

    # ---------- 静态资源同步 ----------
    def _sync_static_assets(self, cfg=None):
        """同步非构建资源（public / assets / works / 模板页 / 友链 JSON）。

        前端产物（dist/js、dist/css）由 Vite 负责，Python 不再触碰；
        规则集中在 builder/static_assets.py，新增资源无需改动生成器。
        """
        cfg = cfg or BuildConfig()
        stats = sync_static_assets(parallel=cfg.parallel)
        if not stats.ok and cfg.strict:
            raise RuntimeError(f"静态资源缺失: {stats.failed}")

    def _generate_friends_page(self, context: BuildContext) -> None:
        """全量生成友链页面"""
        data = load_json(ASSETS_DIR / "friends.json", {})
        friends_list = data.get("friends", [])
        external_list = data.get("external", [])

        color_map = load_json(ASSETS_DIR / "friend_colors.json", {})
        unique_colors = {}
        for link, rgb in color_map.items():
            norm = link.rstrip('/')
            if norm not in unique_colors:
                unique_colors[norm] = rgb

        cards_html = self._render_friend_cards(friends_list, unique_colors)
        ext_html = self._render_external_links(external_list)
        count_text = f"共 {len(friends_list)} 位小伙伴 · 随机排序"

        html = f'''<!DOCTYPE html>
    <html lang="zh-CN">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
        <meta name="description" content="友情链接 —— 互联网上志同道合的朋友们，双向奔赴的博客与小站。">
        <title>友情链接 · 高新炀的小站</title>
        {seo_head_tags(title="友情链接", description="互联网上志同道合的朋友们，双向奔赴的博客与小站。", path="/friends/")}
        {json_ld_webpage(name="友情链接", description="互联网上志同道合的朋友们，双向奔赴的博客与小站。", path="/friends/")}
        <noscript><style>#loading-overlay{{display:none!important}}</style></noscript>
        <link rel="stylesheet" href="/css/core.css">
        <link rel="stylesheet" href="/css/components/loading-overlay.css">
        <link rel="stylesheet" href="/css/components/tooltip.css">
        <link rel="stylesheet" href="/css/pages/friends.css">
        <link rel="stylesheet" href="/css/components/comments.css">
        <script src="https://kit.fontawesome.com/a3c3c05703.js" crossorigin="anonymous" defer></script>
    </head>
    <body>
    <div id="loading-overlay" role="status" aria-label="页面加载中"><div class="loading-glow"></div><div id="loading-content"><span class="loading-title">GaoXinYang</span></div></div>
        <div id="navbar-placeholder"></div>
        <div id="router-view">
            <div class="two-column-layout">
                <main class="main-content-area" data-ppt>
                    <div class="container">
                        <h1 class="page-title">我的朋友们</h1>
                        <div id="friends-stats-area" class="friends-stats">{count_text}</div>
                        <div class="friends-grid" id="friends-list-container-inner">
                            {cards_html}
                        </div>
                        <div class="external-links-section">
                            <h3 class="section-subtitle">本站用到的工具和服务</h3>
                            <div class="external-links-grid">
                                {ext_html}
                            </div>
                        </div>
                        <div class="info-card">
                            <div class="info-card-toggle" role="button" tabindex="0" aria-expanded="false" aria-controls="friend-info-content">
                                <span class="toggle-text">互换友链</span>
                                <span class="toggle-icon">▸</span>
                            </div>
                            <div class="info-card-content" id="friend-info-content" style="display: none;">
                                <div class="requirements-section">
                                    <h3 class="section-subtitle">申请要求</h3>
                                    <div class="requirements-grid">
                                        <div class="requirement-item">
                                            <div class="requirement-title">双向奔赴</div>
                                            <p class="requirement-desc">先在本站加上你的链接，再告诉我，我会尽快回访。</p>
                                        </div>
                                        <div class="requirement-item">
                                            <div class="requirement-title">让我认识你</div>
                                            <p class="requirement-desc">附上名称、简介与头像，方便彼此认识。</p>
                                        </div>
                                        <div class="requirement-item">
                                            <div class="requirement-title">做个好邻居</div>
                                            <p class="requirement-desc">以原创内容为主，友善交流，共同维护良好的链接环境。</p>
                                        </div>
                                        <div class="requirement-item">
                                            <div class="requirement-title">常来常往</div>
                                            <p class="requirement-desc">不定期更新就好，期待看到你的新内容。</p>
                                        </div>
                                    </div>
                                </div>
                                <div class="provide-info-section">
                                    <h3 class="section-subtitle">本站信息</h3>
                                    <div class="provide-info-text" id="provideInfoText">
                                        <!-- 主要信息 -->
                                        <div><span class="info-label">名称：</span><span class="info-value">高新炀的小站</span></div>
                                        <div><span class="info-label">地址：</span><span class="info-value">{SITE_URL}</span></div>
                                        <div><span class="info-label">头像：</span><span class="info-value">{SITE_URL}/assets/avatar.webp</span></div>
                                        <div><span class="info-label">描述：</span><span class="info-value">一个装着些稀奇古怪东西的个人小站，欢迎来逛逛。</span></div>
                                        <!-- 次要信息 -->
                                        <div class="info-secondary" data-tooltip="本站的小图标"><span class="info-label">图标：</span><span class="info-value">{SITE_URL}/favicon.ico</span></div>
                                        <div class="info-secondary" data-tooltip="网站截图"><span class="info-label">截图：</span><span class="info-value">https://s41.ax1x.com/2026/08/29/pnPVN6S.png</span></div>
                                        <div class="info-secondary" data-tooltip="一种内容订阅协议，让你在阅读器里自动聚合接收网站的最新更新，无需逐个访问网页\n一些网站的“朋友圈”可能会用到此文件"><span class="info-label">订阅：</span><span class="info-value">{SITE_URL}/rss.xml</span></div>
                                        <div class="info-secondary" data-tooltip="一个列出网站所有重要网址及其最后更新时间等信息的文件，旨在向搜索引擎爬虫清晰展示网站结构"><span class="info-label">站点地图：</span><span class="info-value">{SITE_URL}/sitemap.xml</span></div>
                                        <div class="info-secondary" data-tooltip="网站的未构建源代码开源，欢迎查看某个功能的实现方式"><span class="info-label">开源：</span><span class="info-value">https://github.com/Xinyang-Gao/xinyang-gao.github.io</span></div>
                                    </div>
                                    <div class="info-actions">
                                        <button class="info-btn" id="copyInfoBtn">复制信息</button>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div id="twikoo-comments" class="twikoo-container"></div>
                    </div>
                </main>
                <aside class="sidebar-profile" data-ppt>
                    <div id="site-info-card-container"></div>
                </aside>
            </div>
        </div>
        <div id="footer-placeholder"></div>
        <script>window.__STATIC_FRIENDS_DATA = {json.dumps(friends_list, ensure_ascii=False)};</script>
        <script src="/js/entry/main.js" type="module"></script>
        <script src="/js/vendor/vercount.min.js" defer></script>
    </body>
    </html>'''

        target_path = DIST_ROOT / "friends" / "index.html"
        target_path.parent.mkdir(parents=True, exist_ok=True)
        with open(target_path, 'w', encoding='utf-8', newline='\n') as f:
            f.write(html)
        log_info(f"友链页面生成: {target_path}")

    def _render_friend_cards(self, friends_list, color_map):
        cards = []
        for friend in friends_list:
            name = friend.get("name", "未知")
            link = friend.get("link", "#")
            desc = friend.get("desc", "")
            avatar = friend.get("avatar", "")
            norm_link = link.rstrip('/')
            rgb = color_map.get(norm_link, [200, 200, 200])
            bg_color = f"rgba({rgb[0]}, {rgb[1]}, {rgb[2]}, 0.24)"
            initial = name[0] if name else "友"

            avatar_html = f'''
                    <div class="friend-avatar">
                        <div class="avatar-wrapper">
                            <div class="avatar-placeholder" style="background: var(--accent-color);">{escape(initial)}</div>
                            <img class="avatar-img" src="{escape(avatar)}" alt="{escape(name)}的头像"
                                loading="lazy"
                                onload="this.style.opacity='1'; this.previousElementSibling.style.display='none';"
                                onerror="this.style.display='none'; this.previousElementSibling.style.display='flex';">
                        </div>
                    </div>
                    '''

            cards.append(f'''
                <a href="{escape(link)}" class="friend-card" target="_blank" rel="noopener noreferrer" style="background-color: {bg_color};">
                    {avatar_html}
                    <div class="friend-info">
                        <h3 class="friend-name">{escape(name)}</h3>
                        <p class="friend-desc">{escape(desc)}</p>
                        <div class="friend-url">{escape(link.replace('https://', '').replace('http://', ''))}</div>
                    </div>
                </a>
            ''')
        return ''.join(cards)

    def _render_external_links(self, external_list):
        items = []
        for ext in external_list:
            items.append(f'''
                <a href="{escape(ext.get('link', '#'))}" class="external-link-card" target="_blank" rel="noopener noreferrer"  data-tooltip="{escape(ext.get('desc', ''))}">
                    <span class="external-link-name">{escape(ext.get('name', ''))}</span>
                </a>
            ''')
        return ''.join(items)

    # ---------- dist 代码分析 ----------
    def _generate_code_analysis(self):
        log_info("开始生成 dist 代码分析...")
        result = self._analyze_directory(DIST_ROOT)
        save_json(result, JSON_OUTPUT_DIR / "code_analysis.json")
        log_info(f"dist 代码分析已保存至 {JSON_OUTPUT_DIR / 'code_analysis.json'}")

    def _analyze_directory(self, directory: Path):
        if not directory.exists():
            log_warning(f"目录不存在: {directory}")
            return {}

        by_ext = {}
        total_size = 0
        total_lines = 0
        non_empty_lines = 0
        total_files = 0

        for file_path in directory.rglob('*'):
            if not file_path.is_file():
                continue
            total_files += 1
            size = file_path.stat().st_size
            total_size += size

            ext = file_path.suffix or 'no_extension'
            lines = 0
            non_empty = 0
            try:
                with open(file_path, encoding='utf-8', errors='ignore') as f:
                    for line in f:
                        lines += 1
                        if line.strip():
                            non_empty += 1
            except Exception:
                pass

            if ext not in by_ext:
                by_ext[ext] = {
                    'count': 0,
                    'total_size_bytes': 0,
                    'total_lines': 0,
                    'non_empty_lines': 0
                }
            by_ext[ext]['count'] += 1
            by_ext[ext]['total_size_bytes'] += size
            by_ext[ext]['total_lines'] += lines
            by_ext[ext]['non_empty_lines'] += non_empty
            total_lines += lines
            non_empty_lines += non_empty

        ext_list = []
        for ext, data in by_ext.items():
            ext_list.append({
                'extension': ext,
                'count': data['count'],
                'total_size_bytes': data['total_size_bytes'],
                'total_lines': data['total_lines'],
                'non_empty_lines': data['non_empty_lines']
            })
        ext_list.sort(key=lambda x: x['extension'])

        result = {
            'generated_at': datetime.now().isoformat(),
            'root_dir': str(directory),
            'total_files': total_files,
            'total_size_bytes': total_size,
            'total_lines': total_lines,
            'non_empty_lines': non_empty_lines,
            'by_extension': ext_list
        }
        return result
