#!/usr/bin/env python3
"""内容 schema：文章 frontmatter、作品 metadata.json、友链字段的构建期校验。

前端框架里的 Content Collections 会在构建期用 schema 校验 frontmatter，
这里做的是同一件事，只是校验发生在 Python 内容侧。校验失败会汇进
`input_loader` 的 failures，严格模式下让整个构建失败，避免「日期写错被
悄悄降级成未指定日期」「tag 混进非字符串」这类问题只在上线后才暴露。

设计成「校验 + 规整」而不是「强制一堆必填」：现有内容已经很规整，
缺的字段仍由后面的解析逻辑给默认值，schema 只保证出现过的值类型正确。
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from datetime import date, datetime
from typing import Any

from .common import UNKNOWN_DATE_TEXT, log_warning

__all__ = [
    'ContentSchemaError',
    'validate_article_frontmatter',
    'validate_work_metadata',
    'validate_friend',
    'validate_friends_payload',
]


class ContentSchemaError(ValueError):
    """一条内容的 schema 校验失败，可能包含多个问题。"""

    def __init__(self, source: str, issues: Iterable[str]):
        self.source = source
        self.issues = list(issues)
        super().__init__(f'{source}: ' + '；'.join(self.issues))


# YAML 会把 `2026-01-01` 读成 date 对象，统一成字符串再校验
_DATE_ISO = re.compile(r'^\d{4}-\d{1,2}-\d{1,2}$')
_DATE_CN = re.compile(r'^\d{4}年\d{1,2}月\d{1,2}日$')
_TAG_SPLIT = re.compile(r'[,，\s]+')
_BOOLISH = {'true', '1', 'yes', 'y', 'on', 'false', '0', 'no', 'n', 'off'}


def _text(value: Any) -> str:
    if value is None:
        return ''
    if isinstance(value, (date, datetime)):
        return value.strftime('%Y-%m-%d')
    return str(value).strip()


def _check_date(value: Any, field: str, issues: list[str], *, required: bool) -> str:
    text = _text(value)
    if not text or text == UNKNOWN_DATE_TEXT:
        if required:
            issues.append(f"字段 '{field}' 缺失或为空")
        return ''
    if _DATE_ISO.match(text):
        try:
            return datetime.strptime(text, '%Y-%m-%d').strftime('%Y-%m-%d')
        except ValueError:
            issues.append(f"字段 '{field}' 不是有效日期: {text}")
            return text
    if _DATE_CN.match(text):
        try:
            return datetime.strptime(text, '%Y年%m月%d日').strftime('%Y-%m-%d')
        except ValueError:
            issues.append(f"字段 '{field}' 不是有效日期: {text}")
            return text
    issues.append(f"字段 '{field}' 应为 YYYY-MM-DD 或 YYYY年M月D日，实际为: {text}")
    return text


def _check_str(value: Any, field: str, issues: list[str], *, required: bool) -> str:
    if isinstance(value, (list, dict, tuple)):
        issues.append(f"字段 '{field}' 应为字符串，实际为 {type(value).__name__}")
        return ''
    text = _text(value)
    if required and not text:
        issues.append(f"字段 '{field}' 缺失或为空")
    return text


def _check_tags(value: Any, field: str, issues: list[str], *, required: bool) -> list[str]:
    if value is None:
        raw: list[Any] = []
    elif isinstance(value, str):
        raw = _TAG_SPLIT.split(value)
    elif isinstance(value, (list, tuple)):
        raw = list(value)
    else:
        issues.append(f"字段 '{field}' 应为字符串或字符串数组，实际为 {type(value).__name__}")
        return []

    tags: list[str] = []
    for item in raw:
        if not isinstance(item, (str, int, float)):
            issues.append(f"字段 '{field}' 含非字符串元素: {item!r}")
            continue
        text = str(item).strip()
        if text:
            tags.append(text)
    if required and not tags:
        issues.append(f"字段 '{field}' 缺失或为空")
    return tags


def _check_bool(value: Any, field: str, issues: list[str]) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    text = _text(value).lower()
    if text and text not in _BOOLISH:
        issues.append(f"字段 '{field}' 应为布尔值或 true/false/1/0/yes/no，实际为: {text}")
    return text in ('true', '1', 'yes', 'y', 'on')


def _unknown_keys(raw: dict, allowed: set[str], source: str) -> None:
    extra = sorted(set(raw) - allowed)
    if extra:
        log_warning(f'[schema] {source} 含未登记字段: {", ".join(extra)}（已忽略）')


def _finish(source: str, issues: list[str], data: dict) -> dict:
    if issues:
        raise ContentSchemaError(source, issues)
    return data


ARTICLE_FIELDS = {'title', 'date', 'last_updated', 'description', 'author', 'tag', 'category', 'cover'}
ARTICLE_REQUIRED = ('title', 'date', 'author', 'tag')

WORK_FIELDS = {'description', 'author', 'date', 'tag', 'link', 'cover', 'archived'}
WORK_REQUIRED = ('description', 'author', 'date', 'tag')

FRIEND_FIELDS = {'name', 'link', 'desc', 'avatar'}
FRIEND_REQUIRED = ('name', 'link', 'desc', 'avatar')


def validate_article_frontmatter(raw: dict, source: str, *, allow_empty: bool = False) -> dict:
    """校验文章 frontmatter，返回规整后的 metadata（键名保持不变）。

    `allow_empty` 给仓库根 README.md 用：它没有 frontmatter，标题走回退名。
    """
    if not isinstance(raw, dict):
        raise ContentSchemaError(source, ['frontmatter 应为键值映射'])
    _unknown_keys(raw, ARTICLE_FIELDS, source)
    if not raw and allow_empty:
        return {}

    issues: list[str] = []
    for name in ARTICLE_REQUIRED:
        if name not in raw:
            issues.append(f"缺少必填字段 '{name}'")

    data = dict(raw)
    for name in ('title', 'description', 'author', 'category', 'cover'):
        if name in data:
            data[name] = _check_str(data[name], name, issues, required=name == 'title')
    if 'date' in data:
        data['date'] = _check_date(data['date'], 'date', issues, required=True)
    if 'last_updated' in data:
        data['last_updated'] = _check_date(data['last_updated'], 'last_updated', issues, required=False)
    if 'tag' in data:
        data['tag'] = _check_tags(data['tag'], 'tag', issues, required=True)
    return _finish(source, issues, data)


def validate_work_metadata(raw: dict, source: str) -> dict:
    """校验 `src/works/<作品名>/metadata.json`。"""
    if not isinstance(raw, dict):
        raise ContentSchemaError(source, ['metadata.json 应为 JSON 对象'])
    _unknown_keys(raw, WORK_FIELDS, source)

    issues: list[str] = []
    for name in WORK_REQUIRED:
        if name not in raw:
            issues.append(f"缺少必填字段 '{name}'")

    data = dict(raw)
    for name in ('description', 'author', 'link', 'cover'):
        if name in data:
            data[name] = _check_str(data[name], name, issues, required=name in WORK_REQUIRED)
    if 'date' in data:
        data['date'] = _check_date(data['date'], 'date', issues, required=True)
    if 'tag' in data:
        data['tag'] = _check_tags(data['tag'], 'tag', issues, required=True)
    if 'archived' in data:
        data['archived'] = _check_bool(data['archived'], 'archived', issues)
    return _finish(source, issues, data)


def validate_friend(raw: dict, source: str) -> dict:
    """校验一条友链。"""
    if not isinstance(raw, dict):
        raise ContentSchemaError(source, ['友链条目应为 JSON 对象'])
    _unknown_keys(raw, FRIEND_FIELDS, source)

    issues: list[str] = []
    for name in FRIEND_REQUIRED:
        if name not in raw:
            issues.append(f"缺少必填字段 '{name}'")

    data = dict(raw)
    for name in FRIEND_REQUIRED:
        if name in data:
            data[name] = _check_str(data[name], name, issues, required=True)
    return _finish(source, issues, data)


def validate_friends_payload(data: Any, source: str) -> list[dict]:
    """校验 friends.json 的整体形状，返回友链条目列表。"""
    if isinstance(data, list):
        entries = data
    elif isinstance(data, dict):
        entries = data.get('friends', [])
    else:
        raise ContentSchemaError(source, ['friends.json 应为数组或含 friends 数组的对象'])
    if not isinstance(entries, list):
        raise ContentSchemaError(source, ["字段 'friends' 应为数组"])
    return [validate_friend(entry, f'{source}#{index}') for index, entry in enumerate(entries)]
