/**
 * 把 JS 动态渲染的时间线内容落成 Pagefind 能索引的静态页面。
 *
 * 文章列表、作品列表、时间线三处的条目都在浏览器里由 /json/*.json 渲染，
 * 静态 HTML 里没有正文，Pagefind 抓不到。这里在构建期读同一批 JSON，
 * 为每条内容生成一个极小的 HTML，放在 dist/_search/：
 *   - 带 data-pagefind-body，正文就是标题 + 简介 + 标签 / 变更内容；
 *   - 带 noindex，不会被搜索引擎收录；
 *   - 用自定义 meta `target` 记下真实链接，前端结果面板据此跳转，
 *     不依赖 Pagefind 结果自身的 url（那样会指向 _search/ 下的索引页）。
 *
 * 这些页面不进 sitemap、不挂导航，只服务于索引。每次构建先清空目录，
 * 避免删除过的文章 / 版本留下陈旧索引。
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIST = join(ROOT, 'dist');
const OUT = join(DIST, '_search');

function readJson(rel) {
  try {
    return JSON.parse(readFileSync(join(DIST, rel), 'utf8'));
  } catch {
    return null;
  }
}

/** 兼容「顶层数组」与「{ articles: [] } / { works: [] }」两种形态 */
function itemsFrom(payload, key) {
  if (Array.isArray(payload)) return payload;
  return Array.isArray(payload?.[key]) ? payload[key] : [];
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function tagsOf(item) {
  const tags = item.tag ?? item.tags ?? [];
  return Array.isArray(tags) ? tags.join(' ') : String(tags);
}

function buildPage({ title, type, date, target, body }) {
  const meta = [
    `<span data-pagefind-meta="type:${esc(type)}"></span>`,
    `<span data-pagefind-meta="target:${esc(target)}"></span>`,
  ];
  if (date) meta.push(`<span data-pagefind-meta="date:${esc(date)}"></span>`);
  return (
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="robots" content="noindex,nofollow"><title>' +
    esc(title) +
    '</title></head><body><main data-pagefind-body><h1>' +
    esc(title) +
    '</h1><p>' +
    esc(body) +
    '</p>' +
    meta.join('') +
    '</main></body></html>\n'
  );
}

function collectArticles() {
  return itemsFrom(readJson('json/articles.json'), 'articles')
    .filter((item) => !item.hidden)
    .map((item, index) => ({
      file: `timeline-article-${index}.html`,
      title: item.title || '无标题文章',
      type: '文章',
      date: item.date || item.last_updated || '',
      target: item.url || item.link || '/articles/',
      body: [item.description, tagsOf(item)].filter(Boolean).join(' '),
    }));
}

function collectWorks() {
  return itemsFrom(readJson('json/works.json'), 'works').map((item, index) => ({
    file: `timeline-work-${index}.html`,
    title: item.title || '无题作品',
    type: '作品',
    date: item.date || '',
    target: item.link || item.url || '/works/',
    body: [item.description, tagsOf(item)].filter(Boolean).join(' '),
  }));
}

function collectVersions() {
  const dir = join(DIST, 'json', 'version');
  let shards = [];
  try {
    shards = readdirSync(dir)
      .filter((name) => /^version-\d+\.json$/.test(name))
      .sort();
  } catch {
    return [];
  }
  const pages = [];
  for (const name of shards) {
    const versions = itemsFrom(readJson(`json/version/${name}`), 'versions');
    for (const version of versions) {
      const id = version.id ?? pages.length;
      const changes = (version.changes || [])
        .map((change) => `${change.type || ''} ${change.description || ''}`.trim())
        .filter(Boolean)
        .join(' ');
      pages.push({
        file: `timeline-version-${id}.html`,
        title: `版本 ${version.version || id}`,
        type: '更新日志',
        date: version.date || '',
        // 每条日志带独立锚点：否则搜索结果按 target 去重后只剩一条
        target: `/timeline/#version-${id}`,
        body: changes || version.description || '',
      });
    }
  }
  return pages;
}

function main() {
  const pages = [...collectArticles(), ...collectWorks(), ...collectVersions()];
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  for (const page of pages) {
    writeFileSync(join(OUT, page.file), buildPage(page), 'utf8');
  }
  const counts = {
    articles: pages.filter((p) => p.type === '文章').length,
    works: pages.filter((p) => p.type === '作品').length,
    versions: pages.filter((p) => p.type === '更新日志').length,
  };
  console.log(
    `[pagefind] 生成 ${pages.length} 个索引页（文章 ${counts.articles} / 作品 ${counts.works} / 更新日志 ${counts.versions}）: dist/_search/`,
  );
}

main();
