// /js/ui/navbar-manager.ts
// 职责：DOM 生成、入场动画、标题替换、滚动状态、移动菜单无障碍、SPA 复用
// 移动菜单与导航高亮逻辑
// 资源清理统一走 DisposableStack

import { CONFIG, Utils, onNavigation } from '/js/core/core.js';
import { DisposableStack } from '/js/core/disposable-stack.js';
import { initThemeToggle } from '/js/ui/theme.js';
import { flyBrand, mountStaticBrand } from '/js/ui/logo-handoff.js';
import { initSiteSearch } from '/js/ui/site-search.js';

const SITE_NAME = 'GaoXinYang';
const CSS_PATH = '/css/components/navbar.css';
const SCROLL_THRESHOLD = 24;
/**
 * 隐藏判定的滚动步长阈值（px）。
 * 只有当累计位移超过它才切换状态，避免触控板/惯性滚动的抖动让导航栏反复开合。
 */
const COLLAPSE_DELTA = 8;
/**
 * 顶部「安全区」：滚动量在此以内时导航栏始终展开。
 * 首屏不该被一条收走的导航栏打断，也不该让用户为了看菜单特意往上翻。
 */
const HIDE_AFTER = 180;
/** 屏幕顶部唤回热区高度（px）：隐藏后鼠标靠近顶边即自动展开 */
const REVEAL_ZONE = 56;
const DESKTOP_BREAKPOINT = CONFIG.BREAKPOINTS.MOBILE;

const NAV_LINKS: ReadonlyArray<{ href: string; page: string; text: string }> = [
  { href: '/', page: 'index', text: '首页' },
  { href: '/about/', page: 'about', text: '关于' },
  { href: '/articles/', page: 'articles', text: '文章' },
  { href: '/works/', page: 'works', text: '作品' },
  { href: '/friends/', page: 'friends', text: '友链' },
  { href: '/contact/', page: 'contact', text: '留言板' },
  { href: '/timeline/', page: 'timeline', text: '时间线' },
];

interface NavbarElements {
  navbar: HTMLElement | null;
  nav: HTMLElement | null;
  navItems: HTMLElement | null;
  placeholder: HTMLElement | null;
  titlePlaceholder: HTMLElement | null;
  titleScroll: HTMLElement | null;
}

export class NavbarManager {
  private initialized = false;
  private entrancePlayed = false;
  private titleMode = false;
  private scrollTicking = false;
  private resizeTicking = false;
  /** 顶部热区唤回后的一段保护期，避免鼠标停在顶边时「唤回→立刻又收走」抖动 */
  private revealHoldUntil = 0;
  /** 交错入场 class 的清理定时器 */
  private entranceTimer: number | undefined;
  /** 上一次判定折叠时的滚动位置（用于累计方向位移） */
  private lastCollapseY = 0;
  /** 当前是否整条隐藏。初值 false：首屏默认展开 */
  private hidden = false;
  private titleHoverTimer: number | undefined;

  /** 统一资源清理栈 */
  private stack = new DisposableStack();

  /** LOGO 是否已交接进导航栏 / 交接动画是否正在进行 */
  private logoTransferred = false;
  private logoTransferring = false;

  private elements: NavbarElements = {
    navbar: null,
    nav: null,
    navItems: null,
    placeholder: null,
    titlePlaceholder: null,
    titleScroll: null,
  };

  /* ================= DOM 生成 ================= */

  static createNavbarDOM(): HTMLElement {
    const navbar = document.createElement('div');
    navbar.className = 'navbar initial';

    const logo = document.createElement('a');
    logo.href = '/';
    logo.className = 'nav-logo';
    logo.setAttribute('aria-label', '返回首页');

    // 品牌 SVG：默认隐藏，加载覆盖层消失后由 AppInitializer 触发勾边
    const logoMark = document.createElement('span');
    logoMark.className = 'nav-logo-mark';
    logoMark.setAttribute('aria-hidden', 'true');

    // SVG 未就绪时的降级文案（就绪后被视觉隐藏，仅供读屏器）
    const logoText = document.createElement('span');
    logoText.className = 'logo-text';
    logoText.textContent = SITE_NAME;
    logo.append(logoMark, logoText);
    navbar.appendChild(logo);

    const nav = document.createElement('nav');
    nav.setAttribute('aria-label', '主导航');
    const navItems = document.createElement('div');
    navItems.className = 'nav-items';
    navItems.id = 'navbarNav';
    for (const { href, page, text } of NAV_LINKS) {
      const a = document.createElement('a');
      a.href = href;
      a.className = 'nav-item';
      a.dataset.page = page;
      a.textContent = text;
      navItems.appendChild(a);
    }
    // 激活项下划线改成一条可滑动的指示器：SPA 切换时从旧项滑到新项，
    // 而不是各自 ::after 的一隐一现
    const indicator = document.createElement('span');
    indicator.className = 'nav-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    navItems.appendChild(indicator);
    nav.appendChild(navItems);
    navbar.appendChild(nav);

    const actions = document.createElement('div');
    actions.className = 'nav-actions';

    const searchToggle = document.createElement('button');
    searchToggle.type = 'button';
    searchToggle.className = 'nav-search-toggle';
    searchToggle.setAttribute('aria-label', '打开全站搜索');
    searchToggle.setAttribute('aria-controls', 'siteSearchPanel');
    searchToggle.setAttribute('aria-expanded', 'false');
    const searchIcon = document.createElement('i');
    searchIcon.className = 'fas fa-search';
    searchIcon.setAttribute('aria-hidden', 'true');
    searchToggle.appendChild(searchIcon);

    const themeSwitch = document.createElement('label');
    themeSwitch.className = 'theme-switch';
    const themeInput = document.createElement('input');
    themeInput.type = 'checkbox';
    themeInput.id = 'theme-toggle-checkbox';
    themeInput.setAttribute('aria-label', '切换明暗主题');
    const slider = document.createElement('span');
    slider.className = 'slider';
    themeSwitch.append(themeInput, slider);

    const mobileToggle = document.createElement('div');
    mobileToggle.className = 'mobile-toggle';
    mobileToggle.setAttribute('role', 'button');
    mobileToggle.setAttribute('tabindex', '0');
    mobileToggle.setAttribute('aria-controls', 'navbarNav');
    mobileToggle.setAttribute('aria-expanded', 'false');
    mobileToggle.setAttribute('aria-label', '打开导航菜单');
    for (let i = 0; i < 3; i++) mobileToggle.appendChild(document.createElement('span'));

    actions.append(searchToggle, themeSwitch, mobileToggle);
    navbar.appendChild(actions);
    return navbar;
  }

  static ensureCSS(): void {
    if (document.querySelector(`link[href="${CSS_PATH}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = CSS_PATH;
    // 样式表是异步的：早于它加载完成量到的导航项宽度是裸样式尺寸，
    // 指示器会短一截并偏位，落地后必须重算一次。
    link.addEventListener('load', () => navbarManager.updateIndicator(), { once: true });
    document.head.appendChild(link);
  }

  /* ================= 入场与滚动状态 ================= */

  /**
   * 播放入场动画。
   *
   * 时机由 AppInitializer 在加载遮罩完全淡出后调用：initNavbar 阶段遮罩还盖着，
   * 那时播完等于没播。`.is-entering` 让子元素的交错入场跟着这一刻一起起跑，
   * 动画收尾后移除，避免 animation 的 backwards 填充长期锁住 transform。
   */
  playEntranceAnimation(): void {
    const navbar = this.elements.navbar;
    if (this.entrancePlayed || !navbar) return;
    this.entrancePlayed = true;

    window.clearTimeout(this.entranceTimer);
    navbar.classList.add('is-entering');
    // 强制回流：让浏览器把 .initial 的状态作为过渡起点
    void navbar.offsetWidth;
    navbar.classList.remove('initial');
    this.updateIndicator();
    this.entranceTimer = window.setTimeout(() => {
      navbar.classList.remove('is-entering');
    }, 900);
  }

  /* ================= 激活指示器 ================= */

  /**
   * 把下划线指示器挪到当前 .active 项下方。
   * 用 transform + width 过渡（合成属性优先），位置基于 navItems 的 padding box，
   * 因此窗口 resize、字体加载、LOGO 交接后都要重算一次。
   */
  updateIndicator(): void {
    const navItems = this.elements.navItems;
    if (!navItems) return;
    const indicator = navItems.querySelector<HTMLElement>('.nav-indicator');
    if (!indicator) return;

    const active = navItems.querySelector<HTMLElement>('.nav-item.active');
    // 标题模式（长文章标题）下菜单已隐藏，指示器也该收起
    const show = !!active && !this.titleMode && window.innerWidth >= DESKTOP_BREAKPOINT;
    if (!show) {
      if (indicator.classList.contains('visible')) indicator.classList.remove('visible');
      return;
    }
    // 只在值真的变化时才写：ResizeObserver / MutationObserver 都会回调到这里，
    // 无谓的属性写入既触发重排也可能引发观察器循环。
    const width = `${active.offsetWidth}px`;
    const transform = `translateX(${active.offsetLeft}px)`;
    if (indicator.style.width !== width) indicator.style.width = width;
    if (indicator.style.transform !== transform) indicator.style.transform = transform;
    if (!indicator.classList.contains('visible')) indicator.classList.add('visible');
  }

  /* ================= 品牌 LOGO 交接 ================= */

  /** 幂等挂载静态 LOGO；默认隐藏，由 .has-logo 决定是否显形 */
  private mountLogo(): void {
    const mark = this.elements.navbar?.querySelector<HTMLElement>('.nav-logo-mark');
    if (mark) void mountStaticBrand(mark, 'nav-logo-svg');
  }

  /**
   * 首页：标题里的 [LOGO] 即将滚出屏幕时，把它送进导航栏槽位。
   * 飞行期间导航栏保持展开（否则交接看不见），结束后重置滚动基准，
   * 避免累计位移突变让导航栏立刻收走。
   */
  private async handoffFromHeadline(): Promise<void> {
    const navbar = this.elements.navbar;
    const mark = navbar?.querySelector<HTMLElement>('.nav-logo-mark');
    const logo = document.querySelector<HTMLElement>('#router-view .headline-logo');
    if (!navbar || !mark || !logo) return;

    this.logoTransferring = true;
    navbar.classList.add('is-logo-handoff', 'is-receiving-logo');
    this.setHidden(false);
    // 跳过过渡让 transform 立即归位，才能量到槽位的最终布局位置
    const prev = navbar.style.transition;
    navbar.style.transition = 'none';
    void navbar.offsetWidth;
    navbar.style.transition = prev;

    await mountStaticBrand(mark, 'nav-logo-svg');
    logo.classList.add('is-logo-transferred');
    await flyBrand(logo, mark, {
      onSettle: () => {
        navbar.classList.add('has-logo');
        navbar.classList.remove('is-receiving-logo');
      },
    });
    navbar.classList.remove('is-logo-handoff');
    this.logoTransferred = true;
    this.logoTransferring = false;
    this.lastCollapseY = window.scrollY;
  }

  /** 回到首页顶部：LOGO 沿同一条曲线飞回标题，导航栏恢复文字标识 */
  private async returnLogoToHeadline(): Promise<void> {
    const navbar = this.elements.navbar;
    const mark = navbar?.querySelector<HTMLElement>('.nav-logo-mark');
    const logo = document.querySelector<HTMLElement>('#router-view .headline-logo');
    if (!navbar || !mark || !logo) return;

    this.logoTransferring = true;
    navbar.classList.add('is-logo-handoff');
    navbar.classList.remove('has-logo');
    await flyBrand(mark, logo, {
      onSettle: () => logo.classList.remove('is-logo-transferred'),
    });
    navbar.classList.remove('is-logo-handoff');
    this.logoTransferred = false;
    this.logoTransferring = false;
    this.lastCollapseY = window.scrollY;
  }

  private onScroll = (): void => {
    if (this.scrollTicking) return;
    this.scrollTicking = true;
    requestAnimationFrame(() => {
      this.scrollTicking = false;
      const y = window.scrollY;
      this.elements.navbar?.classList.toggle('scrolled', y > SCROLL_THRESHOLD);
      this.checkLogoHandoff(y);
      this.updateVisibility(y);
    });
  };

  /* ---------- 滚动期 DOM 缓存 ----------
     滚动回调以 rAF 频率触发，querySelector 每帧扫树是纯浪费；
     以下缓存在 SPA 导航后（ajax:navigation）失效重建 */
  private cachedLogo: HTMLElement | null = null;
  private logoCacheStale = true;
  private cachedSearchPanel: HTMLElement | null = null;
  private searchPanelCacheStale = true;

  /** 首页标题 [LOGO]（缓存，导航后失效） */
  private getHeadlineLogo(): HTMLElement | null {
    if (this.logoCacheStale) {
      this.cachedLogo = document.querySelector<HTMLElement>('#router-view .headline-logo');
      this.logoCacheStale = false;
    }
    return this.cachedLogo;
  }

  /** 导航栏内联搜索面板（缓存，导航后失效） */
  private getSearchPanel(): HTMLElement | null {
    if (this.searchPanelCacheStale) {
      this.cachedSearchPanel =
        this.elements.navbar?.querySelector<HTMLElement>('.site-search-panel') ?? null;
      this.searchPanelCacheStale = false;
    }
    return this.cachedSearchPanel;
  }

  private invalidateScrollCaches(): void {
    this.logoCacheStale = true;
    this.searchPanelCacheStale = true;
    this.cachedLogo = null;
    this.cachedSearchPanel = null;
  }

  /**
   * 首页标题 [LOGO] 即将滚出屏幕 → 交接给导航栏；回到顶部 → 交还。
   * 用标题 LOGO 的视口位置判定，不依赖导航栏当前是否被收起。
   */
  private checkLogoHandoff(y: number): void {
    const logo = this.getHeadlineLogo();
    if (!logo || this.logoTransferring) return;
    const top = logo.getBoundingClientRect().top;
    if (!this.logoTransferred && top <= 110 && y > 120) {
      void this.handoffFromHeadline();
    } else if (this.logoTransferred && top >= 190 && y < 160) {
      void this.returnLogoToHeadline();
    }
  }

  /**
   * 现代显示逻辑：
   *  - 顶部安全区内（含首屏）永远展开；
   *  - 越过安全区后，向下滚动且累计位移够大才整条隐藏，向上滚动立即恢复；
   *  - LOGO 交接动画期间保持展开，否则飞过去的 LOGO 看不见；
   *  - 菜单展开 / 导航项聚焦时一律不隐藏，避免用户正在操作时被抽走。
   *
   * 位移阈值避免触控板惯性滚动带来的开合闪烁。
   */
  private updateVisibility(y: number): void {
    const navbar = this.elements.navbar;
    if (this.logoTransferring) {
      this.setHidden(false);
      this.lastCollapseY = y;
      return;
    }
    const searchPanel = this.getSearchPanel();
    const busy =
      navbar?.classList.contains('active') ||
      (searchPanel ? !searchPanel.hidden : false) ||
      (navbar?.contains(document.activeElement) ?? false);

    if (y <= HIDE_AFTER || busy || performance.now() < this.revealHoldUntil) {
      this.setHidden(false);
      this.lastCollapseY = y;
      return;
    }

    const delta = y - this.lastCollapseY;
    if (Math.abs(delta) < COLLAPSE_DELTA) return;
    this.setHidden(delta > 0);
    this.lastCollapseY = y;
  }

  private setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    this.elements.navbar?.classList.toggle('is-hidden', hidden);
  }

  private onResize = (): void => {
    if (this.resizeTicking) return;
    this.resizeTicking = true;
    requestAnimationFrame(() => {
      this.resizeTicking = false;
      this.refreshNavbarTitle();
      this.updateIndicator();
    });
  };

  private bindShell(): void {
    // 顶部热区：隐藏后鼠标靠近屏幕顶边即唤回，不必先向上滚动
    this.stack.addEventListener(
      document,
      'pointermove',
      ((e: PointerEvent) => {
        if (!this.hidden || e.pointerType === 'touch') return;
        if (e.clientY <= REVEAL_ZONE) {
          this.setHidden(false);
          this.lastCollapseY = window.scrollY;
          this.revealHoldUntil = performance.now() + 1500;
        }
      }) as EventListener,
      { passive: true },
    );

    this.stack.addEventListener(window, 'scroll', this.onScroll, { passive: true });
    this.stack.addEventListener(window, 'resize', this.onResize, { passive: true });
    // SPA 换页后 router-view 里的 [LOGO] 是新元素，滚动缓存的查询结果全部失效
    this.stack.addEventListener(window, 'ajax:navigation', () => this.invalidateScrollCaches());
    // 字体、CSS、LOGO 交接或标题长度变化都会改变 navItems 的尺寸，
    // 观察容器尺寸比逐个猜时机更可靠。
    if (this.elements.navItems) {
      const ro = new ResizeObserver(() => this.updateIndicator());
      ro.observe(this.elements.navItems);
      this.stack.addObserver(ro);
    }
    this.observeMenuToggle();
    // 首屏默认展开；再跑一次判定以同步 scrolled 等初始状态
    this.setHidden(false);
    this.lastCollapseY = window.scrollY;
    this.onScroll();
  }

  /** 移动菜单按钮：键盘可操作 + aria 状态同步 */
  private observeMenuToggle(): void {
    const toggle = this.elements.navbar?.querySelector('.mobile-toggle');
    if (!toggle) return;

    this.stack.addEventListener(toggle, 'keydown', ((event: KeyboardEvent) => {
      const { key } = event;
      if (key === 'Enter' || key === ' ') {
        event.preventDefault();
        (toggle as HTMLElement).click();
      }
    }) as EventListener);

    const observer = new MutationObserver(() => {
      const open = toggle.classList.contains('active');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
    });
    observer.observe(toggle, { attributes: true, attributeFilter: ['class'] });
    this.stack.addObserver(observer);
  }

  /* ================= 标题替换 ================= */

  private createTitlePlaceholder(): void {
    const nav = this.elements.nav;
    if (!nav || this.elements.titlePlaceholder) return;

    const placeholder = document.createElement('div');
    placeholder.className = 'nav-title-placeholder';
    placeholder.setAttribute('aria-hidden', 'true');

    const scroll = document.createElement('span');
    scroll.className = 'title-scroll-container';
    placeholder.appendChild(scroll);
    nav.appendChild(placeholder);

    this.elements.titlePlaceholder = placeholder;
    this.elements.titleScroll = scroll;

    const resizeObserver = new ResizeObserver(() => this.measureTitle());
    resizeObserver.observe(placeholder);
    this.stack.addObserver(resizeObserver);
    this.bindTitleHover();
  }

  private resolvePageTitle(): string {
    const h1 = document.querySelector<HTMLElement>('main h1, article h1, h1');
    const fromH1 = h1?.textContent?.trim() ?? '';
    if (fromH1) return fromH1;
    return document.title.replace(new RegExp(`\\s*[|｜–—-]\\s*${SITE_NAME}\\s*$`), '').trim();
  }

  private enterTitleMode(title: string): void {
    const { navItems, nav } = this.elements;
    if (!navItems) return;

    if (!this.elements.titlePlaceholder || !this.elements.titleScroll) {
      this.createTitlePlaceholder();
    }
    const { titlePlaceholder, titleScroll } = this.elements;
    if (!titlePlaceholder || !titleScroll) return;

    if (titleScroll.textContent !== title) titleScroll.textContent = title;

    if (!this.titleMode) {
      this.titleMode = true;
      navItems.classList.add('title-mode-hidden');
      titlePlaceholder.classList.add('active');
      if (nav?.matches(':hover')) nav.classList.add('title-hovered');
    }
    this.measureTitle();
    this.updateIndicator();
  }

  private exitTitleMode(): void {
    if (!this.titleMode) return;
    this.titleMode = false;
    window.clearTimeout(this.titleHoverTimer);
    this.elements.nav?.classList.remove('title-hovered');
    this.elements.navItems?.classList.remove('title-mode-hidden');
    this.elements.titlePlaceholder?.classList.remove('active', 'scrolling');
    this.updateIndicator();
  }

  /** 标题超出容器 → 开启匀速 marquee，速度恒 ≈45px/s */
  private measureTitle(): void {
    const { titlePlaceholder, titleScroll } = this.elements;
    if (!titlePlaceholder || !titleScroll || !this.titleMode) return;

    const overflow = titleScroll.scrollWidth - titlePlaceholder.clientWidth;
    if (overflow > 8) {
      const distance = overflow + 48;
      const duration = Math.max(6, distance / 45);
      titlePlaceholder.style.setProperty('--scroll-distance', `-${distance}px`);
      titlePlaceholder.style.setProperty('--scroll-duration', `${duration.toFixed(1)}s`);
      titlePlaceholder.classList.add('scrolling');
    } else {
      titlePlaceholder.classList.remove('scrolling');
    }
  }

  /** 路由切换后刷新激活态与标题模式 */
  refreshNavbarTitle(): void {
    const { navItems } = this.elements;
    if (!navItems || !this.initialized) return;

    if (window.innerWidth < DESKTOP_BREAKPOINT) {
      this.exitTitleMode();
      return;
    }
    if (navItems.querySelector('.nav-item.active')) {
      this.exitTitleMode();
      return;
    }
    const title = this.resolvePageTitle();
    if (title) this.enterTitleMode(title);
    else this.exitTitleMode();
  }

  /** 监听 .active 与 <title> 变化 → 自动进出标题模式 */
  private observeNavState(): void {
    const observer = new MutationObserver((records) => {
      // 只响应导航项 / 容器自身的 class 变化。指示器位于 navItems 内部，
      // 它的 class 由 updateIndicator 写入；若不排除，就会形成
      // 「写 class → 触发 observer → 再写 class」的自激循环把主线程占死。
      const relevant = records.some(
        (r) =>
          r.target === this.elements.navItems ||
          (r.target instanceof Element && r.target.classList.contains('nav-item')),
      );
      if (!relevant) return;
      this.refreshNavbarTitle();
      this.updateIndicator();
    });

    if (this.elements.navItems) {
      observer.observe(this.elements.navItems, {
        subtree: true,
        attributes: true,
        attributeFilter: ['class'],
      });
    }
    const titleEl = document.querySelector('title');
    if (titleEl) {
      observer.observe(titleEl, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }
    this.stack.addObserver(observer);
  }

  /** 标题模式下悬停 nav 中部 → 唤回菜单；离开 300ms 后恢复标题 */
  private bindTitleHover(): void {
    const nav = this.elements.nav;
    if (!nav) return;

    this.stack.addEventListener(nav, 'mouseenter', () => {
      if (!this.titleMode) return;
      window.clearTimeout(this.titleHoverTimer);
      nav.classList.add('title-hovered');
    });

    this.stack.addEventListener(nav, 'mouseleave', () => {
      if (!this.titleMode) return;
      this.titleHoverTimer = window.setTimeout(() => {
        nav.classList.remove('title-hovered');
      }, 300);
    });
  }

  /* ================= 初始化入口 ================= */

  async initNavbar(placeholderId = 'navbar-placeholder'): Promise<void> {
    if (this.initialized) {
      this.refreshNavbarTitle();
      return;
    }

    NavbarManager.ensureCSS();

    let placeholder = document.getElementById(placeholderId);
    if (!placeholder) {
      placeholder = document.createElement('div');
      placeholder.id = placeholderId;
      document.body.prepend(placeholder);
    }

    let navbar = document.querySelector<HTMLElement>('.navbar');
    const fresh = !navbar;
    if (!navbar) {
      navbar = NavbarManager.createNavbarDOM();
      placeholder.appendChild(navbar);
    }

    this.elements = {
      navbar,
      nav: navbar.querySelector('nav'),
      navItems: navbar.querySelector('.nav-items'),
      placeholder,
      titlePlaceholder: null,
      titleScroll: null,
    };

    this.initialized = true;
    this.bindShell();
    this.observeNavState();

    initThemeToggle();
    initNavigation();
    initMobileMenuToggle();
    initSiteSearch(navbar);

    this.createTitlePlaceholder();
    this.mountLogo();

    // 入场刻意不在这里播：此刻加载遮罩还盖着，播完用户看不到。
    // AppInitializer 在遮罩淡出后调用 playEntranceAnimation()，
    // 容器过渡与子元素交错入场一起起跑。
    if (!fresh) {
      this.entrancePlayed = true;
      navbar.classList.remove('initial');
    }

    // 字体落地后导航项宽度会变，指示器要重新量一次
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => this.updateIndicator());
    }

    this.refreshNavbarTitle();
    this.updateIndicator();
    // 布局稳定后的最后一次兜底（前面几条路径谁先到都不影响结果）
    requestAnimationFrame(() => requestAnimationFrame(() => this.updateIndicator()));
  }

  /** 释放所有资源（一般只在测试或极端场景调用） */
  destroy(): void {
    this.stack.dispose();
    this.stack = new DisposableStack();
    window.clearTimeout(this.titleHoverTimer);
    window.clearTimeout(this.entranceTimer);
    this.elements.navbar?.classList.remove('is-entering');
    this.initialized = false;
    this.entrancePlayed = false;
    this.titleMode = false;
  }
}

/* ================= 单例导出 ================= */

export const navbarManager = new NavbarManager();

export async function initNavbar(placeholderId?: string): Promise<NavbarManager> {
  await navbarManager.initNavbar(placeholderId);
  return navbarManager;
}

/** 手动刷新标题替换状态（一般用不到，内置 observer 自动处理） */
export function refreshNavbarTitle(): void {
  navbarManager.refreshNavbarTitle();
}

/* ================= 导航相关（自 router 迁入，消除循环依赖） ================= */

/** 高亮当前激活导航项 */
export function initNavigation(): void {
  const items = document.querySelectorAll<HTMLAnchorElement>('.nav-item[data-page]');
  const cur = Utils.getPageNameFromPath(location.pathname);
  items.forEach((el) => el.classList.toggle('active', el.dataset.page === cur));
  navbarManager.updateIndicator();
}

let menuInit = false;

/** 移动端菜单开合（幂等） */
export function initMobileMenuToggle(): void {
  if (menuInit) return;
  menuInit = true;

  const toggle = document.querySelector('.mobile-toggle');
  const nav = document.getElementById('navbarNav');

  const closeMenu = (): void => {
    nav?.classList.remove('active');
    toggle?.classList.remove('active');
  };

  document.addEventListener('click', (e) => {
    const t = e.target as Element;

    // 点击开关
    if (t.closest('.mobile-toggle')) {
      e.preventDefault();
      nav?.classList.toggle('active');
      toggle?.classList.toggle('active');
      return;
    }

    // 点击菜单项关闭
    if (t.closest('.nav-item') && nav?.classList.contains('active')) {
      closeMenu();
      return;
    }

    // 点击遮罩或外部关闭
    if (nav?.classList.contains('active') && !t.closest('.nav-items')) {
      closeMenu();
    }
  });

  window.addEventListener('resize', () => {
    if (innerWidth >= DESKTOP_BREAKPOINT) closeMenu();
  });

  onNavigation(closeMenu);
}
