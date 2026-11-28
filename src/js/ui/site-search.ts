// /js/ui/site-search.ts
// 导航栏全站搜索：只调用 Pagefind 的 JS 搜索 API，UI 完全自己写。
// 不引入 pagefind-ui.js / pagefind-ui.css；输入框沿用站点原有的视觉规范，
// 结果列表复用站点的卡片、徽标与配色变量。

import { Utils, onNavigation } from '/js/core/core.js';
import { DisposableStack } from '/js/core/disposable-stack.js';

const CSS_PATH = '/css/components/site-search.css';
const RESULT_LIMIT = 12;
const DEBOUNCE_MS = 220;

interface SearchResultData {
  url: string;
  excerpt: string;
  meta?: {
    title?: string;
    type?: string;
    /** _search/ 索引页自带的真实跳转地址 */
    target?: string;
    date?: string;
  };
}

interface SearchResult {
  data: () => Promise<SearchResultData>;
}

interface PagefindAPI {
  init(): void;
  search(term: string): Promise<{ results: SearchResult[] } | null>;
}

interface ViewItem {
  url: string;
  title: string;
  type: string;
  date: string;
  excerpt: string;
}

let initialized = false;
let apiPromise: Promise<PagefindAPI | null> | null = null;

function ensureCSS(): void {
  if (document.querySelector(`link[href="${CSS_PATH}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = CSS_PATH;
  document.head.appendChild(link);
}

/**
 * /pagefind/pagefind.js 只在生产构建后存在，dev 预览会 404。
 * 这里用变量 + @vite-ignore 让 Vite 保留运行时的动态 import，并优雅降级。
 */
function loadPagefind(): Promise<PagefindAPI | null> {
  if (!apiPromise) {
    const specifier = '/pagefind/pagefind.js';
    apiPromise = import(/* @vite-ignore */ specifier)
      .then((mod) => {
        const api = mod as PagefindAPI;
        api.init();
        return api;
      })
      .catch(() => null);
  }
  return apiPromise;
}

function normalizeUrl(raw: string): string {
  if (!raw) return '';
  try {
    const url = new URL(raw, location.origin);
    // 外链作品保持完整地址，router 会跳过非同源链接
    if (url.origin !== location.origin) return url.href;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return raw.startsWith('/') ? raw : `/${raw}`;
  }
}

function cleanTitle(title: string): string {
  return title.replace(/\s*[-–—|｜]\s*高新炀的小站\s*$/, '').trim() || '未命名';
}

/**
 * Pagefind 的 excerpt 只插入 <mark>…</mark>，其余是已转义的 HTML 文本。
 * 因此这里只处理裸尖括号：若再对 `&amp;` 之类的实体做一次完整转义，
 * 页面上会把 `&` 显示成字面量 `&amp;`。
 */
function safeExcerpt(excerpt: string): string {
  const escapeText = (text: string): string => text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return excerpt
    .split(/(<mark>.*?<\/mark>)/g)
    .map((part) => {
      if (part.startsWith('<mark>') && part.endsWith('</mark>')) {
        return `<mark>${escapeText(part.slice(6, -7))}</mark>`;
      }
      return escapeText(part);
    })
    .join('');
}

function createPanel(): HTMLElement {
  const panel = document.createElement('section');
  panel.className = 'site-search-panel';
  panel.id = 'siteSearchPanel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '全站搜索');
  panel.innerHTML = `
    <div class="site-search-box">
      <i class="fas fa-search site-search-icon" aria-hidden="true"></i>
      <input class="site-search-input" id="siteSearchInput" type="search"
             placeholder="搜索文章、作品、更新日志…" autocomplete="off" spellcheck="false"
             role="combobox" aria-controls="siteSearchResults" aria-expanded="false"
             aria-autocomplete="list" aria-label="全站搜索关键词">
      <button class="site-search-close" type="button" aria-label="关闭搜索">
        <i class="fas fa-xmark" aria-hidden="true"></i>
      </button>
    </div>
    <p class="site-search-status" id="siteSearchStatus" role="status" aria-live="polite"></p>
    <ul class="site-search-results" id="siteSearchResults" role="listbox" aria-label="搜索结果"></ul>
    <div class="site-search-foot"><span>↑↓ 选择 · Enter 打开 · Esc 关闭</span><span>全站搜索</span></div>
  `;
  return panel;
}

/** 面板常驻导航栏内部，随 SPA 复用；站点卸载时由页面整体回收 */
export function initSiteSearch(navbar: HTMLElement): void {
  if (initialized) return;
  initialized = true;
  ensureCSS();

  const toggle = navbar.querySelector<HTMLButtonElement>('.nav-search-toggle');
  if (!toggle) return;

  const panel = createPanel();
  navbar.appendChild(panel);

  const input = panel.querySelector<HTMLInputElement>('#siteSearchInput')!;
  const closeBtn = panel.querySelector<HTMLButtonElement>('.site-search-close')!;
  const status = panel.querySelector<HTMLElement>('#siteSearchStatus')!;
  const results = panel.querySelector<HTMLUListElement>('#siteSearchResults')!;
  const stack = new DisposableStack();

  let token = 0;
  let activeIndex = -1;
  let items: ViewItem[] = [];

  const setStatus = (text: string): void => {
    status.textContent = text;
  };

  const resetResults = (): void => {
    items = [];
    activeIndex = -1;
    results.innerHTML = '';
    input.removeAttribute('aria-activedescendant');
    setStatus('');
  };

  const renderResults = (): void => {
    activeIndex = -1;
    input.removeAttribute('aria-activedescendant');
    results.innerHTML = items
      .map((item, index) => {
        const date = item.date
          ? `<span class="site-search-result-date">${Utils.escapeHtml(item.date.slice(0, 10))}</span>`
          : '';
        // 作品里有指向 GitHub 的外链，别让搜索结果把访客直接带离站点
        const external = /^https?:\/\//i.test(item.url);
        const linkAttrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
        const externalMark = external
          ? '<span class="site-search-result-external" aria-hidden="true" title="站外链接">↗</span>'
          : '';
        return `<li class="site-search-result" role="option" id="siteSearchOption-${index}" aria-selected="false">
          <a class="site-search-result-link" href="${Utils.escapeHtml(item.url)}"${linkAttrs}>
            <span class="site-search-result-head">
              <span class="site-search-result-type">${Utils.escapeHtml(item.type)}</span>${date}${externalMark}
            </span>
            <span class="site-search-result-title">${Utils.escapeHtml(item.title)}</span>
            <span class="site-search-result-excerpt">${safeExcerpt(item.excerpt)}</span>
          </a>
        </li>`;
      })
      .join('');
  };

  const runSearch = async (query: string): Promise<void> => {
    const current = ++token;
    if (!query.trim()) {
      resetResults();
      return;
    }

    const api = await loadPagefind();
    if (current !== token || panel.hidden) return;
    if (!api) {
      resetResults();
      setStatus('搜索索引尚未生成。发布构建会自动生成，dev 预览请先运行 npm run build。');
      return;
    }

    try {
      const response = await api.search(query.trim());
      if (current !== token || panel.hidden) return;
      const raw = await Promise.all(
        (response?.results ?? []).slice(0, RESULT_LIMIT * 3).map((result) => result.data()),
      );
      if (current !== token || panel.hidden) return;

      // 正文页与 _search/ 索引页可能指向同一地址，按最终跳转地址去重
      const seen = new Set<string>();
      const next: ViewItem[] = [];
      for (const data of raw) {
        const url = normalizeUrl(data.meta?.target || data.url);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        next.push({
          url,
          title: cleanTitle(data.meta?.title || data.url),
          type: data.meta?.type || '页面',
          date: data.meta?.date || '',
          excerpt: data.excerpt || '',
        });
        if (next.length >= RESULT_LIMIT) break;
      }

      items = next;
      renderResults();
      setStatus(next.length ? `找到 ${next.length} 条结果` : '没有找到相关内容，换个词试试');
    } catch (error) {
      if (current !== token) return;
      console.warn('[site-search] 搜索失败:', error);
      setStatus('搜索暂时不可用，请稍后再试');
    }
  };

  const open = (): void => {
    panel.hidden = false;
    toggle.classList.add('active');
    toggle.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-expanded', 'true');
    input.focus();
    // 提前预热索引加载器，用户输入第一个字时不必再等
    void loadPagefind();
  };

  const close = (): void => {
    if (panel.hidden) return;
    panel.hidden = true;
    toggle.classList.remove('active');
    toggle.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-expanded', 'false');
    token += 1;
    input.value = '';
    resetResults();
  };

  const moveActive = (delta: number): void => {
    if (!items.length) return;
    activeIndex = (activeIndex + delta + items.length) % items.length;
    results.querySelectorAll<HTMLElement>('.site-search-result').forEach((el, index) => {
      const selected = index === activeIndex;
      el.classList.toggle('is-active', selected);
      el.setAttribute('aria-selected', String(selected));
    });
    const active = document.getElementById(`siteSearchOption-${activeIndex}`);
    input.setAttribute('aria-activedescendant', active?.id ?? '');
    active?.scrollIntoView({ block: 'nearest' });
  };

  stack.addEventListener(toggle, 'click', () => {
    if (panel.hidden) open();
    else close();
  });

  stack.addEventListener(closeBtn, 'click', () => {
    close();
    toggle.focus();
  });

  const debouncedRun = Utils.debounce(() => {
    void runSearch(input.value);
  }, DEBOUNCE_MS);

  stack.addEventListener(input, 'input', () => {
    if (!input.value.trim()) {
      token += 1;
      resetResults();
      return;
    }
    setStatus('正在搜索…');
    debouncedRun();
  });

  stack.addEventListener(input, 'keydown', ((event: KeyboardEvent) => {
    const { key } = event;
    if (key === 'Escape') {
      event.preventDefault();
      close();
      toggle.focus();
      return;
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      moveActive(key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      results.querySelectorAll<HTMLAnchorElement>('.site-search-result-link')[activeIndex]?.click();
    }
  }) as EventListener);

  // 结果就是普通 <a>，同源链接由 router 的点击拦截接管，天然走 SPA 导航
  stack.addEventListener(results, 'click', ((event: MouseEvent) => {
    const link = (event.target as Element).closest('a');
    if (link) window.setTimeout(() => close(), 0);
  }) as EventListener);

  stack.addEventListener(
    document,
    'pointerdown',
    ((event: PointerEvent) => {
      if (panel.hidden) return;
      const target = event.target as Node;
      if (!panel.contains(target) && !toggle.contains(target)) close();
    }) as EventListener,
    { passive: true },
  );

  // Ctrl/Cmd + K 快速唤起
  stack.addEventListener(document, 'keydown', ((event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (panel.hidden) open();
      else close();
    }
  }) as EventListener);

  onNavigation(close);
}
