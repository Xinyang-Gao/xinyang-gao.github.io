// /js/ui/site-search.ts
// 站内搜索：只调用 Pagefind 的 JS API，界面完全自己写，不引入默认 UI。
//
// 两种入口，共用一套 SearchBox：
//   · 导航栏弹出面板（initSiteSearch）—— 不显示更新日志
//   · 页面内联搜索框（initInlineSearches）—— 时间线可勾选「搜索更新日志」，
//     404 页和导航栏一样默认不含更新日志
//
// 索引里仍保留更新日志条目，由前端按范围过滤。这样一个索引能服务两种范围，
// 时间线勾选后不需要再加载第二份索引。

import { Utils, onNavigation } from '/js/core/core.js';
import { DisposableStack } from '/js/core/disposable-stack.js';

const CSS_PATH = '/css/components/site-search.css';
const CHANGELOG_TYPE = '更新日志';
const RESULT_LIMIT = 12;
/** 过滤前先多取一些：更新日志条目较多，取少了会让有效结果被挤掉 */
const FETCH_LIMIT = 80;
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

interface SearchBoxConfig {
  /** 可隐藏的结果面板 */
  panel: HTMLElement;
  input: HTMLInputElement;
  status: HTMLElement;
  results: HTMLUListElement;
  /** 每次搜索时读取：是否把更新日志算进范围 */
  includeChangelog: () => boolean;
  /** 弹层模式下的开关按钮 */
  toggle?: HTMLButtonElement | null;
  closeBtn?: HTMLButtonElement | null;
  /** 打开时把焦点送进输入框（内联搜索框本来就常驻，不需要） */
  focusOnOpen?: boolean;
  /** 关闭时是否清空输入（弹层清空，内联保留） */
  clearOnClose?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
}

let navInitialized = false;
let instanceSeq = 0;
let apiPromise: Promise<PagefindAPI | null> | null = null;

/** 已挂载的内联实例，key 是模板里的挂载点，导航替换 DOM 后按 isConnected 回收 */
const inlineInstances = new Map<HTMLElement, () => void>();

function ensureCSS(): void {
  if (document.querySelector(`link[href="${CSS_PATH}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = CSS_PATH;
  document.head.appendChild(link);
}

/**
 * /pagefind/pagefind.js 只在生产构建后存在，dev 预览会 404。
 * 用变量 + @vite-ignore 让 Vite 保留运行时的动态 import，并优雅降级。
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
 * 这里只处理裸尖括号；若对 `&amp;` 再完整转义，页面会把 `&` 显示成字面量 `&amp;`。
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

class SearchBox {
  private readonly stack = new DisposableStack();
  private readonly seq = ++instanceSeq;
  private token = 0;
  private activeIndex = -1;
  private items: ViewItem[] = [];

  constructor(private readonly config: SearchBoxConfig) {
    const resultsId = `siteSearchResults-${this.seq}`;
    config.results.id = resultsId;
    config.input.setAttribute('aria-controls', resultsId);
    this.bind();
  }

  dispose(): void {
    this.stack.dispose();
  }

  get isOpen(): boolean {
    return !this.config.panel.hidden;
  }

  private optionId(index: number): string {
    return `siteSearchOption-${this.seq}-${index}`;
  }

  private setStatus(text: string): void {
    this.config.status.textContent = text;
  }

  private resetResults(): void {
    this.items = [];
    this.activeIndex = -1;
    this.config.results.innerHTML = '';
    this.config.input.removeAttribute('aria-activedescendant');
    this.setStatus('');
  }

  private renderResults(): void {
    this.activeIndex = -1;
    this.config.input.removeAttribute('aria-activedescendant');
    this.config.results.innerHTML = this.items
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
        return `<li class="site-search-result" role="option" id="${this.optionId(index)}" aria-selected="false">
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
  }

  private async runSearch(query: string): Promise<void> {
    const current = ++this.token;
    if (!query.trim()) {
      this.resetResults();
      return;
    }

    const api = await loadPagefind();
    if (current !== this.token || !this.isOpen) return;
    if (!api) {
      this.resetResults();
      this.setStatus('搜索索引尚未生成。发布构建会自动生成，dev 预览请先运行 npm run build。');
      return;
    }

    const includeChangelog = this.config.includeChangelog();
    try {
      const response = await api.search(query.trim());
      if (current !== this.token || !this.isOpen) return;
      const raw = await Promise.all(
        (response?.results ?? []).slice(0, FETCH_LIMIT).map((result) => result.data()),
      );
      if (current !== this.token || !this.isOpen) return;

      // 正文页与 _search/ 索引页可能指向同一地址，按最终跳转地址去重
      const seen = new Set<string>();
      const next: ViewItem[] = [];
      for (const data of raw) {
        if (!includeChangelog && data.meta?.type === CHANGELOG_TYPE) continue;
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

      this.items = next;
      this.renderResults();
      this.setStatus(next.length ? `找到 ${next.length} 条结果` : '没有找到相关内容，换个词试试');
    } catch (error) {
      if (current !== this.token) return;
      console.warn('[site-search] 搜索失败:', error);
      this.setStatus('搜索暂时不可用，请稍后再试');
    }
  }

  open(): void {
    if (this.isOpen) return;
    this.config.panel.hidden = false;
    this.config.toggle?.classList.add('active');
    this.config.toggle?.setAttribute('aria-expanded', 'true');
    this.config.input.setAttribute('aria-expanded', 'true');
    this.config.onOpen?.();
    if (this.config.focusOnOpen) this.config.input.focus();
    // 提前预热索引加载器，用户输入第一个字时不必再等
    void loadPagefind();
  }

  close(): void {
    if (!this.isOpen && !this.config.input.value) return;
    this.config.panel.hidden = true;
    this.config.toggle?.classList.remove('active');
    this.config.toggle?.setAttribute('aria-expanded', 'false');
    this.config.input.setAttribute('aria-expanded', 'false');
    this.token += 1;
    if (this.config.clearOnClose) this.config.input.value = '';
    this.resetResults();
    this.config.onClose?.();
  }

  /** 范围开关变化时，有输入就立刻重搜 */
  refresh(): void {
    if (!this.config.input.value.trim()) return;
    void this.runSearch(this.config.input.value);
  }

  private moveActive(delta: number): void {
    if (!this.items.length) return;
    this.activeIndex = (this.activeIndex + delta + this.items.length) % this.items.length;
    this.config.results
      .querySelectorAll<HTMLElement>('.site-search-result')
      .forEach((el, index) => {
        const selected = index === this.activeIndex;
        el.classList.toggle('is-active', selected);
        el.setAttribute('aria-selected', String(selected));
      });
    const active = document.getElementById(this.optionId(this.activeIndex));
    this.config.input.setAttribute('aria-activedescendant', active?.id ?? '');
    active?.scrollIntoView({ block: 'nearest' });
  }

  private bind(): void {
    const { config } = this;

    if (config.toggle) {
      this.stack.addEventListener(config.toggle, 'click', () => {
        if (this.isOpen) this.close();
        else this.open();
      });
    }
    if (config.closeBtn) {
      this.stack.addEventListener(config.closeBtn, 'click', () => {
        this.close();
        config.toggle?.focus();
      });
    }

    const debouncedRun = Utils.debounce(() => {
      void this.runSearch(config.input.value);
    }, DEBOUNCE_MS);

    this.stack.addEventListener(config.input, 'input', () => {
      if (!config.input.value.trim()) {
        this.token += 1;
        this.resetResults();
        if (!config.toggle) this.close(); // 内联：空输入时收起结果面板
        return;
      }
      this.open();
      this.setStatus('正在搜索…');
      debouncedRun();
    });

    // 内联模式：点外部只收起面板、不清输入；重新聚焦时把结果带回来
    if (!config.toggle) {
      this.stack.addEventListener(config.input, 'focus', () => {
        if (config.input.value.trim() && !this.isOpen) {
          this.open();
          this.refresh();
        }
      });
    }

    this.stack.addEventListener(config.input, 'keydown', ((event: KeyboardEvent) => {
      const { key } = event;
      if (key === 'Escape') {
        event.preventDefault();
        config.input.value = '';
        this.close();
        config.toggle?.focus();
        return;
      }
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault();
        this.moveActive(key === 'ArrowDown' ? 1 : -1);
        return;
      }
      if (key === 'Enter' && this.activeIndex >= 0) {
        event.preventDefault();
        config.results
          .querySelectorAll<HTMLAnchorElement>('.site-search-result-link')
          [this.activeIndex]?.click();
      }
    }) as EventListener);

    // 结果就是普通 <a>，同源链接由 router 的点击拦截接管，走 SPA 导航
    this.stack.addEventListener(config.results, 'click', ((event: MouseEvent) => {
      const link = (event.target as Element).closest('a');
      if (link) window.setTimeout(() => this.close(), 0);
    }) as EventListener);

    this.stack.addEventListener(
      document,
      'pointerdown',
      ((event: PointerEvent) => {
        if (!this.isOpen) return;
        const target = event.target as Node;
        if (config.panel.contains(target) || config.input.contains(target)) return;
        if (config.toggle?.contains(target)) return;
        this.close();
      }) as EventListener,
      { passive: true },
    );
  }
}

function createPopupPanel(): HTMLElement {
  const panel = document.createElement('section');
  panel.className = 'site-search-panel';
  panel.id = 'siteSearchPanel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '全站搜索');
  panel.innerHTML = `
    <div class="site-search-box">
      <i class="fas fa-search site-search-icon" aria-hidden="true"></i>
      <input class="site-search-input" type="search"
             placeholder="搜索文章、作品与站内页面…" autocomplete="off" spellcheck="false"
             role="combobox" aria-expanded="false" aria-autocomplete="list" aria-label="全站搜索关键词">
      <button class="site-search-close" type="button" aria-label="关闭搜索">
        <i class="fas fa-xmark" aria-hidden="true"></i>
      </button>
    </div>
    <p class="site-search-status" role="status" aria-live="polite"></p>
    <ul class="site-search-results" role="listbox" aria-label="搜索结果"></ul>
    <div class="site-search-foot"><span>↑↓ 选择 · Enter 打开 · Esc 关闭</span><span>全站搜索</span></div>
  `;
  return panel;
}

/** 导航栏搜索：范围固定不含更新日志；同时接管站内所有内联搜索框的挂载 */
export function initSiteSearch(navbar: HTMLElement): void {
  if (navInitialized) return;
  navInitialized = true;
  ensureCSS();

  // 首次挂载 + 每次 SPA 导航后重新扫描（router-view 会被整体替换）
  onNavigation(initInlineSearches);
  initInlineSearches();

  const toggle = navbar.querySelector<HTMLButtonElement>('.nav-search-toggle');
  if (!toggle) return;

  const panel = createPopupPanel();
  navbar.appendChild(panel);

  const box = new SearchBox({
    panel,
    input: panel.querySelector<HTMLInputElement>('.site-search-input')!,
    status: panel.querySelector<HTMLElement>('.site-search-status')!,
    results: panel.querySelector<HTMLUListElement>('.site-search-results')!,
    toggle,
    closeBtn: panel.querySelector<HTMLButtonElement>('.site-search-close'),
    includeChangelog: () => false,
    focusOnOpen: true,
    clearOnClose: true,
  });

  // Ctrl/Cmd + K 唤起导航栏那个搜索框
  document.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) return;
    event.preventDefault();
    if (box.isOpen) box.close();
    else box.open();
  });

  onNavigation(() => box.close());
}

function createInlineSearch(mount: HTMLElement): () => void {
  const hasChangelogToggle = mount.hasAttribute('data-include-changelog');
  const placeholder = hasChangelogToggle ? '搜索站内内容…' : '搜索站内内容，也许能找到你要的页面…';

  mount.innerHTML = `
    <div class="site-search-inline">
      <div class="site-search-box">
        <i class="fas fa-search site-search-icon" aria-hidden="true"></i>
        <input class="site-search-input" type="search" placeholder="${placeholder}"
               autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false"
               aria-autocomplete="list" aria-label="站内搜索关键词">
      </div>
      ${
        hasChangelogToggle
          ? `<label class="site-search-scope">
               <input type="checkbox" class="site-search-changelog"> 搜索更新日志
             </label>`
          : ''
      }
      <section class="site-search-panel is-inline" hidden role="dialog" aria-label="站内搜索结果">
        <p class="site-search-status" role="status" aria-live="polite"></p>
        <ul class="site-search-results" role="listbox" aria-label="搜索结果"></ul>
        <div class="site-search-foot"><span>↑↓ 选择 · Enter 打开 · Esc 关闭</span><span>站内搜索</span></div>
      </section>
    </div>
  `;

  const changelog = mount.querySelector<HTMLInputElement>('.site-search-changelog');
  const box = new SearchBox({
    panel: mount.querySelector<HTMLElement>('.site-search-panel')!,
    input: mount.querySelector<HTMLInputElement>('.site-search-input')!,
    status: mount.querySelector<HTMLElement>('.site-search-status')!,
    results: mount.querySelector<HTMLUListElement>('.site-search-results')!,
    includeChangelog: () => changelog?.checked ?? false,
    clearOnClose: false,
  });

  const listeners: Array<{ el: Element; type: string; fn: EventListener }> = [];
  const listen = (el: Element | null, type: string, fn: EventListener): void => {
    if (!el) return;
    el.addEventListener(type, fn);
    listeners.push({ el, type, fn });
  };

  if (changelog) {
    listen(changelog, 'change', () => box.refresh());
  }

  // 时间线的「重置」按钮顺手把搜索词也清掉
  const clearTarget = mount.dataset.clearOn
    ? document.querySelector<HTMLElement>(mount.dataset.clearOn)
    : null;
  listen(clearTarget, 'click', () => {
    const input = mount.querySelector<HTMLInputElement>('.site-search-input');
    if (!input) return;
    input.value = '';
    input.dispatchEvent(new Event('input'));
  });

  return () => {
    for (const { el, type, fn } of listeners) el.removeEventListener(type, fn);
    box.dispose();
  };
}

/**
 * 扫描模板里的 `[data-site-search]` 挂载点。
 * 时间线页带 data-include-changelog（默认不搜更新日志，勾选后才搜）；
 * 404 页不带，范围与导航栏一致。
 */
export function initInlineSearches(): void {
  for (const [mount, dispose] of inlineInstances) {
    if (!mount.isConnected) {
      dispose();
      inlineInstances.delete(mount);
    }
  }
  document.querySelectorAll<HTMLElement>('[data-site-search]').forEach((mount) => {
    if (inlineInstances.has(mount)) return;
    inlineInstances.set(mount, createInlineSearch(mount));
  });
}
