/**
 * Pagefind 索引标注。
 *
 * 由 build/node/minify-assets.mjs 在压缩 HTML **之前**调用，因此最终产物是
 * 「带标注的压缩态」：压缩报告的字节数准确，重复压缩也保持幂等。
 *
 * Pagefind 的规则是：只要站内任一页面出现 data-pagefind-body，所有未标注的
 * 页面就不会进索引。正好用它来排除 404 / nojs / offline / 页脚片段 / 隐藏文章，
 * 比维护一份长长的文件白名单更稳。
 *
 * 作品详情页来自 src/works 子模块，不方便改源码，所以统一在 dist 产物上标注。
 */

/** dist 内由后续步骤生成的目录，压缩 / 校验都应跳过 */
export const GENERATED_DIRS = /^(?:pagefind|_search)\//;

/** 明确不进索引的页面 */
const EXCLUDED = [
  /^404\.html$/,
  /^nojs\.html$/,
  /^offline\.html$/,
  /^footer\.html$/,
  /^articles\/\.hidden\//,
];

export function isIndexable(rel) {
  if (GENERATED_DIRS.test(rel)) return false;
  return !EXCLUDED.some((re) => re.test(rel));
}

function pageType(rel) {
  if (rel.startsWith('articles/') && rel !== 'articles/index.html') return '文章';
  if (rel.startsWith('works/') && rel !== 'works/index.html') return '作品';
  if (rel.startsWith('timeline/')) return '时间线';
  if (rel === 'index.html') return '首页';
  return '页面';
}

/**
 * 给页面主内容容器加标注。幂等：已有 data-pagefind-body 时原样返回。
 * 优先挂在 #router-view（SPA 主内容），独立页面退化为 <main>，最后才是 <body>。
 */
export function annotateHtml(rel, html) {
  if (!isIndexable(rel) || html.includes('data-pagefind-body')) return html;
  const attrs = ` data-pagefind-body data-pagefind-meta="type:${pageType(rel)}"`;

  const view = /<div\s+id="router-view"([^>]*)>/i;
  if (view.test(html)) {
    return html.replace(view, (_, rest) => `<div id="router-view"${rest}${attrs}>`);
  }
  const main = /<main\b([^>]*)>/i;
  if (main.test(html)) {
    return html.replace(main, (_, rest) => `<main${rest}${attrs}>`);
  }
  const body = /<body\b([^>]*)>/i;
  if (body.test(html)) {
    return html.replace(body, (_, rest) => `<body${rest}${attrs}>`);
  }
  return html;
}
