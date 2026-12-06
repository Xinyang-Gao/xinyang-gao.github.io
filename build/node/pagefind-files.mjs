/**
 * Pagefind 自带的默认 UI 资源。本站只用 pagefind.search() 的纯 JS API，
 * 这些文件一个都不引用，构建后由 build/node/pagefind-build.mjs 删除，
 * 并由 build/node/verify-minified.mjs 守住「不许悄悄回来」。
 *
 * 保留：pagefind.js、pagefind-worker.js、wasm、index/、fragment/、
 * pagefind-entry.json、*.pf_meta。
 */
export const DEFAULT_UI_FILES = [
  'pagefind-ui.js',
  'pagefind-ui.css',
  'pagefind-modular-ui.js',
  'pagefind-modular-ui.css',
  'pagefind-component-ui.js',
  'pagefind-component-ui.css',
  'pagefind-highlight.js',
];
