// /js/router/router.ts
// 无刷新导航

import { Utils } from '/js/core/core.js';
import type { PageManager } from '/js/core/page-manager.js';
import { closeCurrentModal } from '/js/core/modal-base.js';
import { initNavbar, refreshNavbarTitle, initNavigation } from '/js/ui/navbar-manager.js';
import type { NavbarManager } from '/js/ui/navbar-manager.js';
import { cleanupElementEntrance, stageElementEntrance } from '/js/ui/page-entrance.js';

// 保持对外的兼容 API：导航栏相关工具函数实际定义在 navbar-manager。
// 通过 re-export 保证旧引用路径继续可用，同时打破 router 与 navbar-manager 循环依赖。
export { initNavigation, initMobileMenuToggle } from '/js/ui/navbar-manager.js';

// ==================== 全局类型声明 ====================
declare global {
  interface Window {
    __currentPageManager?: PageManager | null;
  }
}

// ==================== 常量定义 ====================
const ROUTER_VIEW_ID = 'router-view';
const MAX_CACHE_SIZE = 50;
const CACHE_TTL = 600_000; // 10分钟
const SCROLL_DEBOUNCE_MS = 80;

// ==================== 类型定义 ====================
interface HistoryState {
  url: string;
  scroll: { x: number; y: number };
  timestamp: number;
  navId: number;
}

interface ExtractedContent {
  title: string;
  mainHtml: string;
  styles: (HTMLLinkElement | HTMLStyleElement)[];
  scripts: HTMLScriptElement[];
  pageName: string;
}

interface PageResponse {
  html: string;
  url: string;
}

/**
 * 页面管理器工厂。
 * 约定：工厂内部需完成 init（无论同步或异步），返回值即为已初始化的 manager。
 */
type PageManagerFactory = (refreshFn: () => void) => Promise<PageManager>;

// ==================== 全局状态单例 ====================
class RouterState {
  currentManager: PageManager | null = null;
  loadedStyles: Set<string> = new Set();
  loadedScripts: Set<string> = new Set();
  cache: Map<string, { content: ExtractedContent; timestamp: number }> = new Map();
  pendingRequests: Map<string, Promise<PageResponse>> = new Map();

  isProcessing = false;
  navigationId = 0;
  lastRenderedUrl: string | null = null;

  activeStyleIds: string[] = [];
  activeScriptIds: string[] = [];
}

const state = new RouterState();
let currentAbortController: AbortController | null = null;

// ==================== 滚动管理器 ====================
class ScrollManager {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }

    window.addEventListener('scroll', () => this.debouncedSave(), { passive: true });
    window.addEventListener('pagehide', () => this.saveImmediately());
  }

  private debouncedSave(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.saveImmediately(), SCROLL_DEBOUNCE_MS);
  }

  saveImmediately(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    const prev = history.state as Partial<HistoryState> | null;
    try {
      history.replaceState(
        {
          ...prev,
          url: location.href,
          scroll: { x: window.scrollX, y: window.scrollY },
          timestamp: Date.now(),
        } as HistoryState,
        document.title,
        location.href,
      );
    } catch {
      // 忽略跨域或特殊页面的错误
    }
  }

  restore(pos: { x: number; y: number } | null | undefined, smooth = false): void {
    const targetY = pos?.y ?? 0;
    const targetX = pos?.x ?? 0;

    requestAnimationFrame(() => {
      window.scrollTo({
        top: targetY,
        left: targetX,
        behavior: smooth ? 'smooth' : ('instant' as ScrollBehavior),
      });
    });
  }

  /**
   * 同步恢复滚动位置（同 `restore(pos, false)`，但不进 rAF）。
   *
   * View Transitions 专用：`startViewTransition` 的回调一返回就捕获新快照，
   * 而 rAF 里的 scrollTo 要等下一帧 —— 那样新快照拍到的是**旧滚动位置**的
   * 视口，转场结束快照一撤，页面再跳到目标位置，等于跳了两下。
   */
  restoreSync(pos: { x: number; y: number } | null | undefined): void {
    window.scrollTo({
      top: pos?.y ?? 0,
      left: pos?.x ?? 0,
      behavior: 'instant' as ScrollBehavior,
    });
  }
}

const scrollManager = new ScrollManager();

// ==================== 资源管理器 ====================
class ResourceManager {
  async loadStyles(styles: (HTMLLinkElement | HTMLStyleElement)[]): Promise<string[]> {
    const ids: string[] = [];
    const promises = styles.map(async (s) => {
      if (s.tagName === 'LINK') {
        const href = s.getAttribute('href') || (s as HTMLLinkElement).href;
        if (!href || state.loadedStyles.has(href)) return;

        if (document.querySelector(`link[href="${CSS.escape(href)}"]`)) {
          state.loadedStyles.add(href);
          return;
        }

        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        const id = `dyn-style-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        link.dataset.routerId = id;

        document.head.appendChild(link);
        state.loadedStyles.add(href);
        ids.push(id);
      } else {
        const text = (s.textContent || '').trim();
        if (!text) return;

        const id = `dyn-inline-style-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        if (document.getElementById(id)) return;

        const el = document.createElement('style');
        el.id = id;
        el.dataset.routerId = id;
        el.textContent = text;
        document.head.appendChild(el);
        ids.push(id);
      }
    });

    await Promise.all(promises);
    return ids;
  }

  async loadScripts(scripts: HTMLScriptElement[]): Promise<string[]> {
    const ids: string[] = [];

    for (const script of scripts) {
      if (script.src) {
        const src = script.getAttribute('src') || script.src;
        if (!src || state.loadedScripts.has(src)) continue;

        if (document.querySelector(`script[src="${CSS.escape(src)}"]`)) {
          state.loadedScripts.add(src);
          continue;
        }

        const el = document.createElement('script');
        if (script.type) el.type = script.type;
        el.src = src;
        el.async = true;

        const id = `dyn-script-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        el.dataset.routerId = id;
        el.onerror = () => console.warn('[Router] 脚本加载失败:', src);

        document.head.appendChild(el);
        ids.push(id);
        state.loadedScripts.add(src);
      } else {
        try {
          const inline = document.createElement('script');
          if (script.type) inline.type = script.type;
          inline.textContent = script.textContent || '';

          const id = `dyn-inline-script-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          inline.dataset.routerId = id;

          const tmp = document.createElement('div');
          tmp.appendChild(inline);
          document.head.appendChild(tmp);
          tmp.remove();

          ids.push(id);
        } catch (e) {
          console.error('[Router] 内联脚本执行异常:', e);
        }
      }
    }
    return ids;
  }

  unload(styleIds: string[], scriptIds: string[]): void {
    styleIds.forEach((id) => {
      const el = document.querySelector(`[data-router-id="${id}"]`) as HTMLElement;
      if (el) {
        if (el.tagName === 'LINK') {
          const href = el.getAttribute('href');
          if (href) state.loadedStyles.delete(href);
        }
        el.remove();
      }
    });

    scriptIds.forEach((id) => {
      const el = document.querySelector(`[data-router-id="${id}"]`) as HTMLElement;
      if (el) {
        if (el.tagName === 'SCRIPT' && el.hasAttribute('src')) {
          const src = el.getAttribute('src');
          if (src) state.loadedScripts.delete(src);
        }
        el.remove();
      }
    });
  }
}

const resourceManager = new ResourceManager();

// ==================== 页面管理器注册中心 ====================
class PageManagerRegistry {
  private static factories = new Map<string | RegExp, PageManagerFactory>();

  static register(pattern: string | RegExp, factory: PageManagerFactory): void {
    this.factories.set(pattern, factory);
  }

  /**
   * 按 name（字符串模式）或 pathname（正则模式）匹配工厂。
   * 字符串模式仅与 pageName 比较；正则模式与 location.pathname 匹配。
   * 遍历顺序即优先级，靠前注册者优先命中。
   *
   * 约定：factory 内部完成 init，create 不再额外调用 mgr.init()。
   */
  static async create(
    name: string,
    path: string,
    refreshFn: () => void,
  ): Promise<PageManager | null> {
    for (const [pattern, factory] of this.factories) {
      const matched = typeof pattern === 'string' ? pattern === name : pattern.test(path);
      if (!matched) continue;

      try {
        return await factory(refreshFn);
      } catch (e) {
        console.error(`[Router] 页面管理器创建失败 [${String(pattern)}]:`, e);
        return null;
      }
    }
    return null;
  }
}

export function registerPageManager(pattern: string | RegExp, factory: PageManagerFactory): void {
  PageManagerRegistry.register(pattern, factory);
}

// 页面注册
function registerDefaultPages(): void {
  PageManagerRegistry.register('index', async () => {
    const { initHomePage } = await import('/js/pages/home-manager.js');
    return await initHomePage();
  });

  PageManagerRegistry.register('articles', async (fn) => {
    const { initSearchPage } = await import('/js/pages/search-render.js');
    return initSearchPage('articles', fn) as any;
  });

  PageManagerRegistry.register('works', async (fn) => {
    const { initSearchPage } = await import('/js/pages/search-render.js');
    return initSearchPage('works', fn) as any;
  });

  PageManagerRegistry.register(/^\/articles\/[^/]+\/?$/, async () => {
    const { initArticlePage } = await import('/js/pages/article.js');
    return await initArticlePage();
  });

  PageManagerRegistry.register('timeline', async (fn) => {
    const { initTimelinePage } = await import('/js/pages/timeline.js');
    return initTimelinePage(fn) as any;
  });

  PageManagerRegistry.register('stats', async () => {
    const { StatsManager } = await import('/js/pages/stats-manager.js');
    const mgr = new StatsManager();
    await mgr.init();
    return mgr;
  });

  PageManagerRegistry.register('friends', async () => {
    const { FriendsPageManager } = await import('/js/pages/friends-manager.js');
    const mgr = new FriendsPageManager();
    await mgr.init();
    return mgr;
  });

  PageManagerRegistry.register('about', async () => {
    const { AboutPageManager } = await import('/js/pages/about.js');
    const mgr = new AboutPageManager();
    await mgr.init();
    return mgr;
  });

  PageManagerRegistry.register('contact', async () => {
    const { initTwikoo, resetTwikooContainer } = await import('/js/core/twikoo-manager.js');
    const c = document.querySelector<HTMLElement>('#twikoo-comments');
    if (c) await initTwikoo(c);

    return {
      init: () => {},
      destroy: () => {
        const el = document.querySelector<HTMLElement>('#twikoo-comments');
        if (el) resetTwikooContainer(el);
      },
    } as PageManager;
  });
}
registerDefaultPages();

// ==================== 核心工具函数 ====================

function extractPageContent(html: string, url: string): ExtractedContent {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const routerView = doc.querySelector(`#${ROUTER_VIEW_ID}`);

  return {
    title: doc.querySelector('title')?.textContent || document.title,
    mainHtml: routerView?.outerHTML || '',
    styles: Array.from(
      doc.querySelectorAll<HTMLLinkElement | HTMLStyleElement>(
        'head link[rel="stylesheet"], head style',
      ),
    ),
    scripts: Array.from(doc.querySelectorAll<HTMLScriptElement>('body script')),
    pageName: Utils.getPageNameFromPath(new URL(url, location.href).pathname),
  };
}

/**
 * 浏览器是否支持**同文档** View Transitions。
 *
 * 注意区分：跨文档（`@view-transition { navigation: auto }`）要求更高
 * （Chrome 126+ / Safari 18.2+），这里是站内软导航走的
 * `document.startViewTransition()`，Chrome 111+ / Safari 18+ / Firefox 144+ 即可。
 */
function supportsViewTransitions(): boolean {
  return typeof document.startViewTransition === 'function';
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/**
 * 页面切换：用浏览器原生的 View Transitions API。
 *
 * 旧实现是手写高度动画（收缩 → 换 DOM → 扩张）加内容渐变，两套时序靠
 * setTimeout 串起来，主线程的任何抖动都会让它掉帧。现在交给浏览器：
 * 合成器驱动、不占主线程，而且#router-view 前后尺寸不同时会自动 morph。
 *
 * @param afterSwap 紧跟在 DOM 替换之后、**同步**执行的收尾动作。
 *   必须同步：View Transitions 在回调返回后立即捕获新快照，
 *   任何异步（哪怕一个 rAF）的动作都会落在快照之后，转场结束才生效 ——
 *   滚动恢复就属于这一类，放在外面会让页面转场完再跳一下。
 */
function replaceContentWithTransition(mainHtml: string, afterSwap?: () => void): Promise<boolean> {
  const currentView = document.getElementById(ROUTER_VIEW_ID);
  if (!currentView || !mainHtml) return Promise.resolve(false);

  const tmpDiv = document.createElement('div');
  tmpDiv.innerHTML = mainHtml;
  const newView = tmpDiv.querySelector(`#${ROUTER_VIEW_ID}`);
  if (!newView) return Promise.resolve(false);

  const newEl = newView as HTMLElement;
  const update = (): void => {
    currentView.replaceWith(newEl);
    afterSwap?.();
  };

  // 降级：浏览器不支持，或用户偏好减少动效 —— 直接换 DOM，不做动画。
  // （降低动效偏好下"瞬间切换"是符合规范的行为，不需要退化成渐变）
  if (!supportsViewTransitions() || prefersReducedMotion()) {
    update();
    return Promise.resolve(true);
  }

  /**
   * 快照捕获前把关键视觉块拆成独立快照层：每个块按文档顺序错峰进场
   * （PPT 式切换）。必须在回调内同步做 —— 回调一返回浏览器就拍新快照。
   */
  const transition = document.startViewTransition(() => {
    update();
    stageElementEntrance();
  });

  /**
   * 转场被跳过时（典型场景：上一次转场还没结束就又点了别的链接），
   * `ready` / `updateCallbackDone` / `finished` **三个** promise 都会 reject。
   * 只处理 finished 的话，另外两个会变成 unhandled rejection，控制台刷
   * "Transition was skipped. New ViewTransition started"。这里一并吞掉 ——
   * 那一刻 DOM 其实已经换好了，跳过动画不影响结果。
   * settle 后都要摘除快照层命名：残留的名字会让下一次转场把旧元素
   * 拆成独立层，交叉淡化露馅。
   */
  transition.ready.catch(() => {});
  transition.updateCallbackDone.catch(() => {});

  return transition.finished.then(
    () => {
      cleanupElementEntrance();
      return true;
    },
    () => {
      cleanupElementEntrance();
      return true;
    },
  );
}

/** 页面导航请求超时（毫秒）：弱网下到点走错误弹窗，而非无限转圈 */
const PAGE_FETCH_TIMEOUT_MS = 12000;

/**
 * HTTP 错误（4xx/5xx）：携带状态码，供上层区分"页面不存在"与"网络抖动"。
 * 404 重试没有意义——原实现对 404 也无退避重试 2 次，白等两轮才报错。
 */
class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    statusText: string,
  ) {
    super(`HTTP ${status}: ${statusText}`);
    this.name = 'HttpStatusError';
  }
}

async function fetchPageContent(url: string, signal: AbortSignal): Promise<PageResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), PAGE_FETCH_TIMEOUT_MS);
  // 外层导航 abort 时同步取消内层超时控制器
  const onAbort = (): void => controller.abort();
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetch(url, { credentials: 'same-origin', signal: controller.signal });
    if (!res.ok) throw new HttpStatusError(res.status, res.statusText);
    return { html: await res.text(), url };
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError' && !signal.aborted) {
      // 内层超时触发（外层并未取消）→ 转成普通错误走重试/弹窗
      throw new Error(`页面请求超时（>${PAGE_FETCH_TIMEOUT_MS}ms）`);
    }
    throw e;
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener('abort', onAbort);
  }
}

async function destroyCurrentManager(): Promise<void> {
  if (state.currentManager?.destroy) {
    try {
      await state.currentManager.destroy();
    } catch (e) {
      console.warn('[Router] 页面销毁过程出错:', e);
    }
  }
  state.currentManager = null;
  window.__currentPageManager = null;
}

function refreshUIEffects(): void {
  const inst = (window as any).scrollRevealInstance;
  if (inst) {
    inst.refresh();
  } else {
    void import('/js/ui/ui-effects.js')
      .then(({ ensureScrollReveal }) => ensureScrollReveal()?.refresh())
      .catch(console.warn);
  }
  void import('/js/ui/image-manager.js')
    .then(({ LazyImageLoader }) => LazyImageLoader.refresh())
    .catch(console.warn);
}

// ==================== 核心导航逻辑 ====================

async function processContent(
  content: ExtractedContent,
  url: string,
  pushState: boolean,
  scrollData: { x: number; y: number } | null,
  ac: AbortController,
  isPopState: boolean,
  navId: number,
): Promise<boolean> {
  const isStale = () => ac.signal.aborted || navId !== state.navigationId;

  // 1. 清理旧资源
  resourceManager.unload(state.activeStyleIds, state.activeScriptIds);
  state.activeStyleIds = [];
  state.activeScriptIds = [];

  // 1.5 导航即关闭打开中的模态框（设置面板 / 外链确认 / 详情弹窗等）：
  //     否则遮罩 + 容器 + document 级 keydown 监听会跨页残留，
  //     新页面在遮罩之下被替换，点不动也关不掉（只能 Esc）
  closeCurrentModal();

  // 2. 销毁旧页面逻辑
  await destroyCurrentManager();
  if (isStale()) return false;

  // 3. 历史记录处理
  if (pushState && !isPopState) {
    scrollManager.saveImmediately();
    history.pushState(
      { url, scroll: { x: 0, y: 0 }, timestamp: Date.now(), navId } as HistoryState,
      content.title,
      url,
    );
  }

  /**
   * 4. DOM 替换与动画。
   *
   * 滚动恢复必须**塞进转场回调里同步做**（`restoreSync` 而非 `restore`）：
   * View Transitions 在回调返回那一刻捕获新快照，晚一帧的滚动就拍不进去，
   * 于是转场全程展示旧位置、结束时才跳到新位置。
   *
   * popstate 回到历史位置；新导航一律先到顶部（锚点滚动见第 6 步，
   * 它是平滑滚动，本就不该被快照捕获）。
   */
  const savedPos = isPopState ? (scrollData ?? (history.state as HistoryState)?.scroll) : null;

  // 文章卡片展开：目标不是文章页（点了别的链接/返回列表）时，
  // 立即摘除来源卡片的登记，不让形变命名泄到无关转场里
  if (articleExpandSource && !/^\/articles\/.+\.html$/.test(new URL(url, location.href).pathname)) {
    articleExpandSource = null;
  }
  // 快照捕获前挂名：旧快照里卡片带名称，形变才会从卡片开始；
  // 来源卡片已脱离 DOM（被之前的导航换掉）则放弃本次形变，只做普通转场
  if (articleExpandSource && !articleExpandSource.isConnected) {
    articleExpandSource = null;
  }
  if (articleExpandSource) {
    articleExpandSource.style.viewTransitionName = ARTICLE_EXPAND_NAME;
  }

  await replaceContentWithTransition(content.mainHtml, () => {
    scrollManager.restoreSync(savedPos);
    // DOM 已替换、新快照尚未捕获：给文章纸面挂上同名，本次转场即「卡片 → 文章」
    if (articleExpandSource) {
      document
        .querySelector<HTMLElement>('.article-card')
        ?.style.setProperty('view-transition-name', ARTICLE_EXPAND_NAME);
    }
  });

  // 转场结束（或降级直换、或被判定过期）后一律摘除命名：
  // 留着会让后续转场把卡片/文章纸面拆成独立快照层，交叉淡化会露馅
  if (articleExpandSource) {
    articleExpandSource.style.viewTransitionName = '';
    articleExpandSource = null;
    document
      .querySelector<HTMLElement>('.article-card')
      ?.style.removeProperty('view-transition-name');
  }
  if (isStale()) return false;

  // 5. 更新元数据
  document.title = content.title;
  refreshNavbarTitle();
  initNavigation();

  // 6. 锚点滚动：平滑滚动放在转场之后，让"页面已经就位"再开始滚
  if (!isPopState) {
    const hash = new URL(url, location.href).hash.slice(1);
    if (hash) {
      const el = document.getElementById(hash);
      if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth' }));
    }
  }

  // 7. 异步加载新资源
  // 注意：即使本次导航已被判为 stale，已经插入 DOM 的 link/script 也必须登记到
  // activeStyleIds / activeScriptIds。原来用 `if (!isStale())` 直接丢弃 ids，
  // 下一次导航的 unload() 就找不到它们 → 样式与脚本永久泄漏在 head 里。
  resourceManager
    .loadStyles(content.styles)
    .then((ids) => {
      if (ids.length) state.activeStyleIds = state.activeStyleIds.concat(ids);
    })
    .catch((e) => console.error('[Router] 样式加载失败:', e));

  resourceManager
    .loadScripts(content.scripts)
    .then((ids) => {
      if (ids.length) state.activeScriptIds = state.activeScriptIds.concat(ids);
    })
    .catch((e) => console.error('[Router] 脚本加载失败:', e));

  // 8. 初始化新页面管理器
  const mgr = await initPageManager(content.pageName, refreshUIEffects);
  if (isStale()) {
    if (mgr?.destroy)
      try {
        await mgr.destroy();
      } catch {
        /* ignore */
      }
    return false;
  }

  if (mgr) {
    state.currentManager = mgr;
    window.__currentPageManager = mgr;
  }

  // 9. 触发动画刷新
  refreshUIEffects();

  // 10. 派发事件
  window.dispatchEvent(
    new CustomEvent('ajax:navigation', {
      detail: { url, page: content.pageName },
    }),
  );

  // 统一存绝对地址：popstate 的比较基准必须能和 location.href / history.state.url 对齐
  state.lastRenderedUrl = new URL(url, location.href).href;
  return true;
}

export async function fetchAndReplaceContent(
  url: string,
  pushState: boolean = true,
  scrollData: { x: number; y: number } | null = null,
  retryCount: number = 0,
  isPopState: boolean = false,
): Promise<boolean> {
  const navId = ++state.navigationId;
  const cacheKey = url.split('#')[0];

  /**
   * 目标页面已有在途请求时不要 abort。
   * 下面会复用 `state.pendingRequests` 里的 Promise，而它绑定的是**上一次导航**的
   * AbortController——先 abort 再复用，等于自己把自己取消掉，
   * 本次导航会收到 AbortError 并触发无意义的重试。
   */
  if (currentAbortController && !state.pendingRequests.has(cacheKey)) {
    currentAbortController.abort();
  }
  const ac = new AbortController();
  currentAbortController = ac;
  const signal = ac.signal;

  state.isProcessing = true;

  try {
    let content = state.cache.get(cacheKey)?.content;

    if (!content) {
      let resp: PageResponse;

      const pending = state.pendingRequests.get(cacheKey);
      if (pending) {
        resp = await pending;
      } else {
        const p = fetchPageContent(cacheKey, signal);
        state.pendingRequests.set(cacheKey, p);
        try {
          resp = await p;
        } finally {
          // 只有仍属于自己的登记时才删除：
          // 并发导航可能已经用同一个 cacheKey 覆盖了条目，无条件删会把别人的请求抹掉。
          if (state.pendingRequests.get(cacheKey) === p) {
            state.pendingRequests.delete(cacheKey);
          }
        }
      }

      if (signal.aborted || navId !== state.navigationId) return false;

      content = extractPageContent(resp.html, url);

      state.cache.set(cacheKey, { content, timestamp: Date.now() });
      cleanupCache();
    }

    if (signal.aborted || navId !== state.navigationId) return false;

    const target = new URL(url, location.href);
    /**
     * 同样要用「已渲染的 URL」作基准：popstate 调用本函数时 location.href
     * 已经是目标地址，用它比较会恒等，导致「跨页 + 锚点」的条目被误判成
     * 同页锚点跳转而被跳过，内容永远不替换。
     */
    const currentBase = (state.lastRenderedUrl ?? location.href).split('#')[0];
    const targetBase = target.href.split('#')[0];

    if (currentBase === targetBase && target.hash) {
      if (pushState) {
        scrollManager.saveImmediately();
        history.pushState(
          {
            url: target.href,
            scroll: { x: 0, y: 0 },
            timestamp: Date.now(),
            navId,
          } as HistoryState,
          document.title,
          target.href,
        );
      }
      const el = document.getElementById(target.hash.slice(1));
      if (el) el.scrollIntoView({ behavior: 'smooth' });
      state.isProcessing = false;
      return true;
    }

    return await processContent(content, url, pushState, scrollData, ac, isPopState, navId);
  } catch (e) {
    const err = e as Error;
    if (err.name === 'AbortError' || navId !== state.navigationId) return false;

    console.error('[Router] 导航异常:', err);

    // 404/410 等"页面确实不存在"：重试无意义，直接报错
    const isMissing =
      err instanceof HttpStatusError && err.status >= 400 && err.status < 500 && err.status !== 429;
    if (retryCount < 2 && !isMissing) {
      // 指数退避：原实现是无延迟连打 2 次，网络故障时只会让拥塞更糟
      const backoff = 300 * Math.pow(3, retryCount);
      console.log(`[Router] 正在重试 (${retryCount + 1}/2)，${backoff}ms 后…`);
      await new Promise((resolve) => window.setTimeout(resolve, backoff));
      if (navId !== state.navigationId) return false;
      return fetchAndReplaceContent(url, pushState, scrollData, retryCount + 1, isPopState);
    }

    const { showDetailDialog } = await import('/js/ui/detail-dialog.js');
    const { close } = showDetailDialog({
      title: '呜呜，好像出了点小问题…',
      htmlContent: `
      <p style="color: var(--text-secondary, #ccc); margin-bottom: 1.5rem;">
        ${Utils.escapeHtml(err.message || '未知网络错误')}
      </p>
      <div style="display: flex; gap: 1rem; justify-content: center; flex-wrap: wrap;">
        <button id="router-retry-btn" style="padding: 0.6rem 2rem; border: none; border-radius: 30px; background: var(--accent-color, #a55860); color: #fff; font-weight: bold; cursor: pointer;">重试</button>
        <button id="router-reload-btn" style="padding: 0.6rem 2rem; border: none; border-radius: 30px; background: #666; color: #fff; font-weight: bold; cursor: pointer;">刷新页面</button>
      </div>
    `,
      source: 'router',
    });

    const retryBtn = document.querySelector('#router-retry-btn');
    const reloadBtn = document.querySelector('#router-reload-btn');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        close();
        fetchAndReplaceContent(url, pushState, scrollData, 0, isPopState);
      });
    }
    if (reloadBtn) {
      reloadBtn.addEventListener('click', () => {
        location.href = url;
      });
    }

    return false;
  } finally {
    if (currentAbortController === ac) currentAbortController = null;
    if (navId === state.navigationId) state.isProcessing = false;
  }
}

// ==================== 文章卡片展开转场 ====================
// 点击文章列表卡片时，来源卡片会登记到下方（list-events 调 setArticleExpandSource）；
// 若目标是文章页，DOM 替换时给 .article-card 挂上同名 view-transition-name，
// 浏览器据同一名称做「卡片 → 文章纸面」的形变动画（曲线见 base.css 的 VT 段）。
const ARTICLE_EXPAND_NAME = 'article-expand';
let articleExpandSource: HTMLElement | null = null;

/** 由 list-events 在点击文章卡片时登记来源卡片 */
export function setArticleExpandSource(el: HTMLElement): void {
  articleExpandSource = el;
}

function cleanupCache(): void {
  const now = Date.now();
  for (const [k, v] of state.cache) {
    if (now - v.timestamp > CACHE_TTL) state.cache.delete(k);
  }
  if (state.cache.size >= MAX_CACHE_SIZE) {
    const oldest = [...state.cache.entries()].sort((a, b) => a[1].timestamp - b[1].timestamp)[0];
    if (oldest) state.cache.delete(oldest[0]);
  }
}

/**
 * 按 pageName + 当前 pathname 匹配页面管理器。
 * 页面识别（含文章详情路径）全部由注册表 pattern 完成。
 */
async function initPageManager(
  pageName: string,
  refreshFn: () => void,
): Promise<PageManager | null> {
  return PageManagerRegistry.create(pageName, location.pathname, refreshFn);
}

// ==================== 导航栏与交互 ====================

export function enableAjaxNavigation(): void {
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest('a');
    if (!link) return;

    const href = link.getAttribute('href');
    if (!href) return;

    if (
      link.target === '_blank' ||
      link.hasAttribute('download') ||
      href.startsWith('#') ||
      link.hasAttribute('data-no-ajax') ||
      !Utils.isSameOrigin(href) ||
      /^(mailto|tel|javascript|data):/i.test(href)
    ) {
      return;
    }

    e.preventDefault();
    const fullUrl = new URL(href, location.href).href;

    if (fullUrl === location.href) return;

    if (location.href.split('#')[0] === fullUrl.split('#')[0]) {
      scrollManager.saveImmediately();
      history.pushState(
        {
          url: fullUrl,
          scroll: { x: 0, y: 0 },
          timestamp: Date.now(),
          navId: state.navigationId,
        } as HistoryState,
        document.title,
        fullUrl,
      );
      const hash = new URL(fullUrl).hash;
      if (hash) {
        const el = document.getElementById(hash.slice(1));
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }

    fetchAndReplaceContent(fullUrl, true, null, 0, false);
  });
}

// ==================== 浏览器历史监听 (Popstate) ====================

let popstateBound = false;

export function initPopstate(): void {
  if (popstateBound) return;
  popstateBound = true;

  // 首屏：当前 DOM 就是 location.href 对应的内容，作为比较基准
  if (!state.lastRenderedUrl) state.lastRenderedUrl = location.href;

  if (!history.state || !(history.state as HistoryState).url) {
    history.replaceState(
      {
        url: location.href,
        scroll: { x: window.scrollX, y: window.scrollY },
        timestamp: Date.now(),
        navId: 0,
      } as HistoryState,
      document.title,
      location.href,
    );
  }

  window.addEventListener('popstate', (event: PopStateEvent) => {
    const targetState = event.state as HistoryState | null;
    const currentUrl = location.href;

    /**
     * popstate 触发时 location.href 已经变成目标地址，
     * 所以「当前地址」必须取 state.lastRenderedUrl（当前 DOM 实际渲染的页面），
     * 而不是 location.href——后者与 targetState.url 恒等，
     * 会让前进/后退永远命中下面的「仅哈希变化」分支，内容再也不会被替换。
     */
    const renderedUrl = state.lastRenderedUrl ?? currentUrl;
    // 缺少 url 的历史条目（如旧记录）退化为按当前地址导航，避免整页刷新
    const targetUrl = targetState?.url ?? currentUrl;

    if (renderedUrl.split('#')[0] === targetUrl.split('#')[0]) {
      const hash = new URL(currentUrl).hash;
      if (hash) {
        const el = document.getElementById(hash.slice(1));
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      } else {
        scrollManager.restore(targetState?.scroll, false);
      }
      // 同一文档内的锚点跳转也要同步，保证后续比较基准正确
      state.lastRenderedUrl = currentUrl;
      return;
    }

    fetchAndReplaceContent(currentUrl, false, targetState?.scroll ?? null, 0, true);
  });
}

// ==================== 辅助功能 ====================

export async function loadNavbar(): Promise<NavbarManager> {
  return initNavbar();
}

/**
 * 激活 innerHTML 注入的 <script>。
 * 通过 innerHTML 写入的脚本节点不会被执行，页脚里的统计挂件
 * （fakeicp widget.js）因此从未运行，访问量永远停在占位值 0。
 * 这里按原属性重建节点并替换占位节点，插入文档后即会正常加载执行。
 */
function reviveInjectedScripts(container: HTMLElement): void {
  container.querySelectorAll('script').forEach((stub) => {
    const script = document.createElement('script');
    // 原样搬运全部属性：widget.js 靠 data-site / data-target 定位容器
    for (const attr of Array.from(stub.attributes)) {
      script.setAttribute(attr.name, attr.value);
    }
    if (!script.src) script.textContent = stub.textContent || '';
    script.onerror = () => console.warn('[Router] 页脚脚本加载失败:', script.src || 'inline');
    stub.replaceWith(script);
  });
}

export async function loadFooter(): Promise<void> {
  try {
    const res = await fetch('/footer.html');
    if (!res.ok) throw new Error('Footer load failed');
    const html = await res.text();
    const ph = document.getElementById('footer-placeholder');
    if (!ph) return;
    ph.innerHTML = html;
    // 页脚脚本（统计挂件）需手动重建才会执行，必须在品牌 LOGO 初始化前完成
    reviveInjectedScripts(ph);
    const [{ initBrandLogos }, { bindPrivacyLinks }] = await Promise.all([
      import('/js/ui/brand-logo.js'),
      import('/js/ui/privacy-dialog.js'),
    ]);
    // 页脚品牌 LOGO：滚动进入视口后勾边并显示
    initBrandLogos(ph);
    // 「隐私政策」就地弹窗（页脚是 fetch 进来的，必须在这里绑定）
    bindPrivacyLinks(ph);
  } catch (e) {
    console.error('[Router] 页脚加载失败:', e);
  }
}

export async function initPageFeatures(pageName: string): Promise<unknown> {
  return initPageManager(pageName, refreshUIEffects);
}

export function getRouterStats(): Record<string, unknown> {
  return {
    cacheSize: state.cache.size,
    loadedStyles: state.loadedStyles.size,
    loadedScripts: state.loadedScripts.size,
    activePageManager: !!state.currentManager,
    pendingRequests: state.pendingRequests.size,
    isProcessing: state.isProcessing,
    navigationId: state.navigationId,
    lastRenderedUrl: state.lastRenderedUrl,
  };
}
