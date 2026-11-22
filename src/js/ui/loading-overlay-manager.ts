// /js/ui/loading-overlay-manager.ts
// 加载覆盖层：版本检测、数据预加载、更新提示
//
// 布局约定：
//  - LOGO 居中；左侧 .loading-log 显示最近 5 行日志（新的在上）。
//  - 右侧 .loading-done 显示最近 5 条已完成项（绿色）。
//  - 溢出（第 6 条）时，触发与 tooltip 完全一致的淡出：
//      每个字符独立随机 delay(0~200ms) / duration(300~600ms) / translateY(30~80px)
//  - 进入更新态 / 关闭覆盖层前，两栏所有字符统一执行相同淡出。

import { CONFIG, storageController, Utils } from '/js/core/core.js';
import { dataService } from '/js/core/data-service.js';
import { mountStaticBrand } from '/js/ui/logo-handoff.js';

interface VersionEntry {
  id: number;
  version: string;
  date?: string;
  changes?: Array<{ type: string; description: string }>;
}

interface VersionInfo {
  allVersions: VersionEntry[];
  latestWebVersion: string | null;
  storedVersion: string | null;
  lastVisit: number | null;
  needUpdate: boolean;
}

/** 更新内容入场后，等待其稳定多久才开始淡出（毫秒） */
const LOG_FADE_DELAY_MS = 3000;

/**
 * 更新提示最多回溯的版本数。
 * 更新日志已分片存储，这里只取最近的若干条，避免每次进入都下载全量。
 */
const UPDATE_NOTICE_VERSION_LIMIT = 10;

/** 左栏最多显示行数 */
const MAX_LOG_LINES = 5;
/** 右栏最多显示条数 */
const MAX_DONE_ITEMS = 5;

/**
 * 与 TooltipManager.hide() 完全一致的退出节奏：
 *   延迟 0~200ms，时长 300~600ms，向下位移 30~80px。
 * 每个字符独立采样一次随机参数 → 多个字符的动画自然重叠。
 */
const FADE_DELAY_MAX = 200;
const FADE_DURATION_BASE = 300;
const FADE_DURATION_RANGE = 300;
const FADE_DISTANCE_BASE = 30;
const FADE_DISTANCE_RANGE = 50;

/** 逐字入场节拍（毫秒/字符），与 tooltip 的 typeTimer 对齐 */
const CHAR_TYPE_INTERVAL = 18;

/** 单个数据请求的超时（毫秒）：弱网下不让 Promise.allSettled 无限等 */
const FETCH_TIMEOUT_MS = 6000;

/**
 * 欢迎动画最短展示时长（毫秒）。
 * 勾边 1s + 填充 0.5s ≈ 1.45s，数据再快也不该把动画掐断。
 */
const MIN_SPLASH_MS = 1500;
/** SVG 从挂载到「实心完成」的时长（毫秒），留冗余确保 LOGO 长实了才起飞 */
const BRAND_ANIM_MS = 1650;
/** LOGO 飞向落点的总时长（毫秒），与 CSS 的 0.95s 过渡对齐 */
const MORPH_DURATION_MS = 1000;

/**
 * 覆盖层整体硬超时（毫秒）：
 * 无论数据请求、版本比对哪一环挂起，到点强制进入页面，
 * 杜绝"黑屏永远进不去"（JS 报错/请求挂起时的最终兜底）。
 * 注意：硬超时只负责让流程「可以继续」，LOGO 交接动画本身另计。
 */
const OVERLAY_HARD_TIMEOUT_MS = 8000;

export class LoadingOverlayManager {
  private overlay: HTMLElement | null = null;
  private content: HTMLElement | null = null;
  private logContainer: HTMLElement | null = null;
  private doneContainer: HTMLElement | null = null;
  /** 欢迎动画主角：品牌容器 / SVG 宿主 */
  private brand: HTMLElement | null = null;
  private logo: HTMLElement | null = null;
  /** show() 起始时刻，用于保证动画不被秒回的数据掐断 */
  private splashStartedAt = 0;
  /** SVG 动画播完的绝对时刻（0 表示降级为纯文字，无需等待） */
  private brandReadyAt = 0;
  private readonly reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** 更新态下「文字淡出」的定时器句柄，用户提前点击时必须清掉 */
  private fadeTimer: number | null = null;
  /** 覆盖层点击关闭回调，保证只绑定 / 解绑一次 */
  private dismissHandler: (() => void) | null = null;
  /** 键盘关闭回调（Enter/Space 确认、Escape 跳过），与 click 成对绑定 */
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  /** 整体硬超时句柄；流程正常结束时清掉 */
  private hardTimer: number | null = null;
  /** show() 的 resolve 是否已调用（点击 / 键盘 / 硬超时三方竞争，只能生效一次） */
  private settled = false;
  /** 待写入的远程版本号：用户关闭更新提示时持久化，避免下次重复弹 */
  private pendingVersion: string | null = null;

  /* ==================== 字符构建 ==================== */

  /**
   * 构建一行带逐字 span 的条目。
   * segments 允许传入多段文本（如时间/模块/消息），每段可指定 class 以继承配色。
   */
  private buildEntry(
    className: string,
    segments: Array<{ text: string; className?: string }>,
  ): HTMLElement {
    const root = document.createElement('div');
    root.className = className;

    for (const seg of segments) {
      const wrap = document.createElement('span');
      if (seg.className) wrap.className = seg.className;
      for (const ch of seg.text) {
        const span = document.createElement('span');
        span.className = 'char';
        span.textContent = ch === ' ' ? '\u00A0' : ch;
        span.style.opacity = '0';
        wrap.appendChild(span);
      }
      root.appendChild(wrap);
    }

    return root;
  }

  /** 逐字入场：每个字符按索引 i * CHAR_TYPE_INTERVAL 依次淡入 */
  private animateCharsIn(root: HTMLElement): void {
    const chars = root.querySelectorAll<HTMLElement>('.char');
    if (chars.length === 0) return;

    chars.forEach((ch, i) => {
      ch.style.transition = `opacity 0.15s ease ${i * CHAR_TYPE_INTERVAL}ms`;
    });

    // 强制一次 layout，确保 transition 被触发
    void root.offsetWidth;

    requestAnimationFrame(() => {
      chars.forEach((ch) => {
        ch.style.opacity = '1';
      });
    });
  }

  /**
   * 逐字退场：每个字符独立随机 delay/duration/distance。
   * 与 TooltipManager.hide() 的字符级淡出逻辑一致。
   * @returns 该行所有字符退场所需的最长耗时（毫秒）
   */
  private applyCharOut(root: HTMLElement): number {
    const chars = root.querySelectorAll<HTMLElement>('.char');
    let maxEnd = 0;

    chars.forEach((ch) => {
      const delay = Math.random() * FADE_DELAY_MAX;
      const duration = FADE_DURATION_BASE + Math.random() * FADE_DURATION_RANGE;
      const distance = FADE_DISTANCE_BASE + Math.random() * FADE_DISTANCE_RANGE;
      maxEnd = Math.max(maxEnd, delay + duration);

      ch.style.transition =
        `transform ${duration}ms cubic-bezier(0.2, 0.9, 0.4, 1) ${delay}ms, ` +
        `opacity ${duration}ms ease ${delay}ms`;
      ch.style.transform = `translateY(${distance}px)`;
      ch.style.opacity = '0';
    });

    return maxEnd;
  }

  /* ==================== 日志 / 完成项 ==================== */

  /** 追加一行日志（新的在上）；超出 MAX_LOG_LINES 的最旧行逐字退场。 */
  private log(module: string, msg: string): void {
    if (!this.logContainer) return;

    const line = this.buildEntry(`log-entry log-module-${module}`, [
      { text: `[${new Date().toLocaleTimeString()}]`, className: 'log-time' },
      { text: `[${module}]`, className: 'log-module-name' },
      { text: ' ' + msg },
    ]);

    this.logContainer.prepend(line);
    this.animateCharsIn(line);
    this.enforceLimit(this.logContainer, '.log-entry', MAX_LOG_LINES);
  }

  /** 追加一条已完成项（新的在上）；超出 MAX_DONE_ITEMS 的最旧项逐字退场。 */
  private done(msg: string): void {
    if (!this.doneContainer) return;

    const item = this.buildEntry('done-entry', [{ text: '✓ ' }, { text: msg }]);

    this.doneContainer.prepend(item);
    this.animateCharsIn(item);
    this.enforceLimit(this.doneContainer, '.done-entry', MAX_DONE_ITEMS);
  }

  /** 由于新项 prepend 到顶部，越靠后越旧；slice(max) 即为需要退场的项。 */
  private enforceLimit(container: HTMLElement, selector: string, max: number): void {
    const entries = Array.from(
      container.querySelectorAll<HTMLElement>(`${selector}:not(.is-leaving)`),
    );
    if (entries.length <= max) return;
    entries.slice(max).forEach((el) => this.removeEntry(el));
  }

  /** 单条退场：逐字下落 → 整行 DOM 移除。 */
  private removeEntry(el: HTMLElement): void {
    if (el.classList.contains('is-leaving')) return;
    el.classList.add('is-leaving');

    const maxEnd = this.applyCharOut(el);
    window.setTimeout(() => el.remove(), maxEnd + 60);
  }

  /**
   * 两栏所有活跃文字统一退场。
   * 用于：进入更新态 / 关闭覆盖层之前。
   */
  private fadeOutAllPanels(): Promise<void> {
    const targets: HTMLElement[] = [];

    const collect = (root: HTMLElement | null, selector: string): void => {
      if (!root) return;
      root.querySelectorAll<HTMLElement>(selector).forEach((el) => {
        if (!el.classList.contains('is-leaving')) targets.push(el);
      });
    };
    collect(this.logContainer, '.log-entry');
    collect(this.doneContainer, '.done-entry');

    if (targets.length === 0) return Promise.resolve();

    let maxEnd = 0;
    targets.forEach((el) => {
      el.classList.add('is-leaving');
      maxEnd = Math.max(maxEnd, this.applyCharOut(el));
    });

    return new Promise((resolve) => {
      window.setTimeout(() => {
        this.logContainer?.replaceChildren();
        this.doneContainer?.replaceChildren();
        resolve();
      }, maxEnd + 60);
    });
  }

  /* ==================== 数据抓取 ==================== */

  private async fetchData(keys: string[]): Promise<Record<string, any>> {
    const fetchMap: Record<string, () => Promise<any>> = {
      statistics: () => dataService.getStatistics(),
      articles: () => dataService.getArticles(),
      works: () => dataService.getWorks(),
      code: () => dataService.getCodeAnalysis(),
      friends: () => dataService.getFriends(),
      version: () => dataService.getRecentVersions(UPDATE_NOTICE_VERSION_LIMIT),
    };

    // 单请求超时：弱网时以 FETCH_TIMEOUT_MS 为上限拿到结果或失败，
    // 不让 Promise.allSettled 被某个挂起的请求无限拖住（配合整体硬超时双保险）
    const withTimeout = (promise: Promise<any>): Promise<any> => {
      let timer: number | null = null;
      const timeout = new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          () => reject(new Error(`加载超时（>${FETCH_TIMEOUT_MS}ms）`)),
          FETCH_TIMEOUT_MS,
        );
      });
      return Promise.race([promise, timeout]).finally(() => {
        if (timer !== null) clearTimeout(timer);
      });
    };

    const results = await Promise.allSettled(
      keys.map((key) =>
        withTimeout(fetchMap[key]?.() ?? Promise.reject(new Error(`Unknown key: ${key}`))),
      ),
    );

    const dataMap: Record<string, any> = {};
    results.forEach((result, idx) => {
      const key = keys[idx];
      if (result.status === 'fulfilled') {
        dataMap[key] = result.value;
      } else {
        console.warn(`[LoadingOverlay] ${key} 加载失败`, result.reason);
        dataMap[key] = null;
      }
    });
    return dataMap;
  }

  /* ==================== 品牌 LOGO 与首页交接 ==================== */

  /** 构建欢迎动画 DOM：把模板里已有的 .loading-title 作为降级层收进品牌容器 */
  private buildBrand(): void {
    const content = this.content;
    if (!content || content.querySelector('.loading-brand')) return;

    const brand = document.createElement('div');
    brand.className = 'loading-brand';

    const logo = document.createElement('div');
    logo.className = 'loading-logo';

    const existing = content.querySelector<HTMLElement>('.loading-title');
    if (existing) {
      logo.appendChild(existing);
    } else {
      const fallback = document.createElement('span');
      fallback.className = 'loading-title';
      fallback.textContent = 'GaoXinYang';
      logo.appendChild(fallback);
    }

    const tagline = document.createElement('p');
    tagline.className = 'loading-tagline';
    tagline.textContent = '高新炀 · 个人网站';

    const progress = document.createElement('div');
    progress.className = 'loading-progress';
    progress.setAttribute('aria-hidden', 'true');

    brand.append(logo, tagline, progress);
    content.prepend(brand);

    this.brand = brand;
    this.logo = logo;
  }

  /**
   * 内联挂载品牌 SVG 并启动勾边动画。
   * pathLength=1 让 stroke-dasharray/offset 归一化，不必逐条测量超长 path。
   * 失败时保留模板里的文字标识，不影响进站流程。
   */
  private async mountBrandSvg(): Promise<void> {
    const logo = this.logo;
    if (!logo) return;
    // 与首页标题、导航栏槽位共用同一份 SVG 母版（全站只请求一次）
    const svg = await mountStaticBrand(logo, 'splash-logo-svg');
    if (!svg) {
      console.warn('[LoadingOverlay] 品牌 SVG 未就绪，保留文字标识');
      return;
    }
    // 遮罩专属：给静态实心 path 加逐笔勾边 + 填充动画
    svg.querySelectorAll('path').forEach((path) => {
      path.setAttribute('pathLength', '1');
      path.removeAttribute('stroke');
      path.classList.add('brand-path');
    });
    logo.classList.add('is-ready');
    this.brandReadyAt = performance.now() + BRAND_ANIM_MS;
  }

  /** 欢迎动画最短展示兜底：数据秒回也把勾边 + 填充播完 */
  private async waitMinSplash(): Promise<void> {
    const now = performance.now();
    const rest = Math.max(MIN_SPLASH_MS - (now - this.splashStartedAt), this.brandReadyAt - now, 0);
    if (rest > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, rest));
  }

  /** 更新态由用户提前关闭时，也要等 LOGO 长实了再起飞 */
  private async waitBrandReady(): Promise<void> {
    const rest = this.brandReadyAt - performance.now();
    if (rest > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, rest));
  }

  /** 是否可以做「LOGO → 首页标题 [LOGO]」交接 */
  private canMorphToHeadline(): boolean {
    if (this.reduceMotion || !this.brand || !this.overlay) return false;
    return !!document.querySelector('#router-view .headline-logo');
  }

  /** 是否可以做「LOGO → 导航栏」交接（非首页） */
  private canMorphToNavbar(): boolean {
    if (this.reduceMotion || !this.brand || !this.overlay) return false;
    return !!document.querySelector('.navbar .nav-logo-mark');
  }

  /**
   * 首页：LOGO 沿非线性曲线落到标题的 [LOGO] 槽位，
   * 抬头区交叉淡入接管，组成「[LOGO]'s Website」。
   *
   * transform 保持 translate() + scale() 两段结构，与 .updated 态的
   * `translate(-50%, calc(-50% - 180px)) scale(0.55)` 可平滑插值，
   * 因此首次访问的更新态点击关闭后同样能完成交接。
   */
  private async morphToHeadline(): Promise<boolean> {
    const overlay = this.overlay;
    const brand = this.brand;
    const slot = document.querySelector<HTMLElement>('#router-view .headline-logo');
    const headline = document.querySelector<HTMLElement>('.sky-headline');
    if (!overlay || !brand || !slot || !this.canMorphToHeadline()) return false;

    // 更新态可能被用户提前关闭：先等勾边与填充播完，别让空心 LOGO 飞走
    await this.waitBrandReady();
    // 落位瞬间标题里必须已有同一个图形，否则会露出空槽
    await mountStaticBrand(slot, 'headline-logo-svg');

    const from = brand.getBoundingClientRect();
    const to = slot.getBoundingClientRect();
    if (!from.width || !from.height || !to.width || !to.height || !brand.offsetWidth) return false;

    const scale = Math.min(0.9, Math.max(0.18, (to.width / brand.offsetWidth) * 0.95));
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);

    // 飞行途中首页文字不抢戏；黑底渐退后由抬头区整体淡入接管
    headline?.classList.add('is-morph-target');
    overlay.classList.add('is-morphing');
    void brand.offsetWidth;
    requestAnimationFrame(() => {
      brand.style.transform =
        `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px)) ` +
        `scale(${scale.toFixed(3)})`;
    });

    await new Promise<void>((resolve) => window.setTimeout(resolve, MORPH_DURATION_MS * 0.45));
    headline?.classList.add('is-morph-visible');
    await new Promise<void>((resolve) => window.setTimeout(resolve, MORPH_DURATION_MS * 0.55));
    headline?.classList.remove('is-morph-target', 'is-morph-visible');
    return true;
  }

  /**
   * 非首页：LOGO 直接飞进导航栏槽位。
   * 导航栏原本要等遮罩消失才入场，这里提前让它显形，
   * 否则交接会落到一个透明的目标上。
   */
  private async morphToNavbar(): Promise<boolean> {
    const overlay = this.overlay;
    const brand = this.brand;
    const navbar = document.querySelector<HTMLElement>('.navbar');
    const mark = navbar?.querySelector<HTMLElement>('.nav-logo-mark');
    if (!overlay || !brand || !navbar || !mark || !this.canMorphToNavbar()) return false;

    await this.waitBrandReady();
    await mountStaticBrand(mark, 'nav-logo-svg');

    navbar.classList.remove('initial');
    navbar.classList.add('is-receiving-logo');
    void mark.offsetWidth; // 强制布局，保证槽位 rect 稳定

    const from = brand.getBoundingClientRect();
    const to = mark.getBoundingClientRect();
    if (!from.width || !from.height || !to.width || !to.height || !brand.offsetWidth) return false;

    const scale = Math.min(0.9, Math.max(0.1, (to.width / brand.offsetWidth) * 0.95));
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);

    overlay.classList.add('is-morphing');
    void brand.offsetWidth;
    requestAnimationFrame(() => {
      brand.style.transform =
        `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px)) ` +
        `scale(${scale.toFixed(3)})`;
    });

    await new Promise<void>((resolve) => window.setTimeout(resolve, MORPH_DURATION_MS * 0.5));
    navbar.classList.add('has-logo');
    navbar.classList.remove('is-receiving-logo');
    await new Promise<void>((resolve) => window.setTimeout(resolve, MORPH_DURATION_MS * 0.5));
    return true;
  }

  /* ==================== 公共 API ==================== */

  public show(): Promise<void> {
    return new Promise((resolve) => {
      this.overlay = document.getElementById('loading-overlay');
      if (!this.overlay) {
        console.warn('[LoadingOverlay] #loading-overlay 不存在，跳过');
        resolve();
        return;
      }

      document.body.style.overflow = 'hidden';
      this.content = document.getElementById('loading-content');
      this.splashStartedAt = performance.now();

      // 品牌 LOGO（所有模板共用同一套 DOM，由 JS 注入，避免逐页维护）
      this.buildBrand();
      void this.mountBrandSvg();

      // 左右两栏容器（不存在则创建并挂到 content 上；布局由 loading-overlay.css 控制）
      this.logContainer = this.ensurePanel('loading-log');
      this.doneContainer = this.ensurePanel('loading-done');

      // ---- 精简日志：只保留能传达"当前在做什么"的关键节点 ----
      this.log('System', '加载覆盖层已启动');
      this.done('初始化完成');

      this.log('Data', '开始并行请求关键数据');

      // 整体硬超时：流程卡死（请求挂起 / 未捕获异常）也保证能进站。
      // dismiss() 幂等，正常流程结束时会清掉该定时器。
      this.hardTimer = window.setTimeout(() => {
        this.hardTimer = null;
        console.warn(`[LoadingOverlay] 超过 ${OVERLAY_HARD_TIMEOUT_MS}ms 未完成，强制进入页面`);
        this.dismiss(resolve, /* userInitiated */ false);
      }, OVERLAY_HARD_TIMEOUT_MS);

      this.runFlow(resolve).catch((err) => {
        console.error('[LoadingOverlay] 流程执行失败', err);
        this.dismiss(resolve, /* userInitiated */ false);
      });
    });
  }

  /**
   * 统一收尾：幂等（点击 / Enter / Escape / 硬超时 / 异常多方竞争只会生效一次）。
   * 首页把 LOGO 送到标题的 [LOGO]，其余页面直接送到导航栏；两者都不成立才按原样淡出。
   * @param resolve show() 的 resolve
   * @param userInitiated true 表示用户主动关闭（写入访客记录并广播事件）
   */
  private dismiss(resolve: () => void, userInitiated: boolean): void {
    if (this.settled) return;
    this.settled = true;

    if (this.hardTimer !== null) {
      clearTimeout(this.hardTimer);
      this.hardTimer = null;
    }
    if (this.fadeTimer !== null) {
      clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (userInitiated) {
      this.persistVisitRecord(this.pendingVersion);
    }
    this.unbindDismiss();

    void this.finish(resolve, userInitiated);
  }

  /** 交接动画完成（或不需要交接）后，才真正放开页面 */
  private async finish(resolve: () => void, userInitiated: boolean): Promise<void> {
    // 首页交给标题 [LOGO]，其余页面直接交给导航栏
    const morphed = (await this.morphToHeadline()) || (await this.morphToNavbar());

    // 交接已把 LOGO 送到站名处，遮罩无需再播 0.8s 淡出拖尾
    if (morphed && this.overlay) this.overlay.style.transition = 'none';
    this.overlay?.classList.add('hidden');
    this.restoreScroll();
    if (userInitiated) {
      window.dispatchEvent(new CustomEvent('welcomeOverlayDismissed'));
    }
    resolve();
  }

  /** 解绑 click + keydown（两处监听成对出现，避免重复绑定与泄漏）。 */
  private unbindDismiss(): void {
    if (this.dismissHandler && this.overlay) {
      this.overlay.removeEventListener('click', this.dismissHandler);
    }
    if (this.keyHandler) {
      document.removeEventListener('keydown', this.keyHandler);
    }
    this.dismissHandler = null;
    this.keyHandler = null;
  }

  /* ==================== 内部流程 ==================== */

  private async runFlow(resolve: () => void): Promise<void> {
    const dataMap = await this.fetchData([
      'statistics',
      'articles',
      'works',
      'code',
      'friends',
      'version',
    ]);

    this.logDataSummary(dataMap);
    this.done('数据已就绪');

    const versionInfo = this.resolveVersionInfo(dataMap.version);
    const { allVersions, latestWebVersion, storedVersion, lastVisit, needUpdate } = versionInfo;

    this.log('Version', `本地 ${storedVersion || '无'} → 远程 ${latestWebVersion || '无'}`);
    this.done('版本比对完成');

    const awayText = this.buildAwayText(lastVisit);

    // ---- 版本一致：欢迎动画播完 → 首页走 LOGO 交接，其余走逐字淡出 ----
    if (!needUpdate) {
      this.log('System', '准备就绪，即将进入页面');
      this.done('准备就绪');
      this.persistVisitRecord(latestWebVersion);

      await this.waitMinSplash();
      if (!this.canMorphToHeadline() && !this.canMorphToNavbar()) await this.fadeOutAllPanels();
      this.dismiss(resolve, /* userInitiated */ false);
      return;
    }

    // ---- 需要更新：LOGO 先动，更新内容随后入场 ----
    this.pendingVersion = latestWebVersion;
    // 覆盖层已进入"等待用户确认"的可交互状态，硬超时的使命（防黑屏）已完成；
    // 此时再倒计时会把用户正在读的更新提示强行关掉，故解除。
    if (this.hardTimer !== null) {
      clearTimeout(this.hardTimer);
      this.hardTimer = null;
    }
    const { versionMsg, changesHTML } = this.buildUpdateContent(allVersions, storedVersion);
    this.log('Version', '发现新版本，正在渲染更新提示');
    this.done('更新内容已就绪');

    // 触发 .updated：LOGO 立即开始非线性上移+缩小（1s 完成）
    // .update-info 由 CSS 延迟 1s 后开始入场
    this.showUpdateContent(versionMsg, awayText, changesHTML);

    // 更新内容稳定 3s 后，两栏文字开始逐字下落淡出。
    // 句柄必须保存：用户提前关闭时若不清掉，定时器仍会对已隐藏的容器做 replaceChildren()
    this.fadeTimer = window.setTimeout(() => {
      this.fadeTimer = null;
      void this.fadeOutAllPanels();
    }, LOG_FADE_DELAY_MS);

    // 幂等：重复进入 runFlow 时不叠加第二组监听器
    this.unbindDismiss();

    const handler = (): void => {
      this.dismiss(resolve, /* userInitiated */ true);
    };
    this.dismissHandler = handler;
    this.overlay!.addEventListener('click', handler);

    // 键盘可达：Enter/Space 确认继续（等价点击），Escape 跳过更新提示。
    // 监听挂在 document 上——overlay 本身不可聚焦，键盘用户也能操作。
    this.keyHandler = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        handler();
      }
    };
    document.addEventListener('keydown', this.keyHandler);

    // 更新态下给覆盖层一个可聚焦的语义角色，配合 role=status 的播报
    this.overlay!.setAttribute('role', 'dialog');
    this.overlay!.setAttribute('aria-modal', 'true');
    this.overlay!.setAttribute('aria-label', '网站更新提示');
  }

  /* ==================== 数据摘要日志 ==================== */

  private logDataSummary(dataMap: Record<string, any>): void {
    const { statistics, articles, works, code, friends } = dataMap;

    if (statistics) {
      const articleCount = statistics.total_articles ?? articles?.articles?.length ?? 0;
      const workCount = statistics.total_works ?? works?.works?.length ?? 0;
      this.log(
        'Data',
        `统计: 版本 ${statistics.version ?? '—'} · 文章 ${articleCount} · 作品 ${workCount}`,
      );
    }

    if (code) {
      this.log(
        'Data',
        `代码: ${code.total_files ?? 0} 文件 · ${(code.non_empty_lines ?? 0).toLocaleString()} 行`,
      );
    }

    if (friends) {
      const count = Array.isArray(friends) ? friends.length : 0;
      this.log('Data', `友链: ${count} 个`);
    }
  }

  /* ==================== 更新内容渲染 ==================== */

  private showUpdateContent(versionMsg: string, awayText: string, changesHTML: string): void {
    if (!this.content) return;

    this.content.querySelector('.update-info')?.remove();

    const infoDiv = document.createElement('div');
    infoDiv.className = 'update-info';
    infoDiv.innerHTML = `
      <div class="version-badge">${Utils.escapeHtml(versionMsg)}</div>
      <div class="welcome-message">${Utils.escapeHtml(awayText)}</div>
      ${changesHTML}
      <div class="click-hint">点击任意位置继续</div>
    `;
    this.content.appendChild(infoDiv);

    requestAnimationFrame(() => this.content!.classList.add('updated'));
  }

  /* ==================== 版本处理 ==================== */

  private resolveVersionInfo(versionData: any): VersionInfo {
    let allVersions: VersionEntry[] = [];
    let latestWebVersion: string | null = null;

    if (Array.isArray(versionData?.versions)) {
      allVersions = versionData.versions.slice().sort((a: any, b: any) => a.id - b.id);
      if (allVersions.length > 0) {
        latestWebVersion = allVersions[allVersions.length - 1].version;
      }
    }

    let storedVersion: string | null = null;
    let lastVisit: number | null = null;
    if (storageController.isAllowed()) {
      const raw = storageController.getItem(CONFIG.STORAGE_KEYS.VISIT_RECORD);
      if (raw) {
        try {
          const record = JSON.parse(raw);
          storedVersion = record.version || null;
          lastVisit = record.lastVisit || null;
        } catch {
          /* ignore */
        }
      }
    }

    const needUpdate = !storedVersion || (!!latestWebVersion && storedVersion !== latestWebVersion);

    return { allVersions, latestWebVersion, storedVersion, lastVisit, needUpdate };
  }

  private buildAwayText(lastVisit: number | null): string {
    if (!lastVisit) return '欢迎首次访问本站';

    const seconds = Math.floor((Date.now() - lastVisit) / 1000);
    if (seconds < 60) return `你刚刚离开 ${seconds} 秒`;
    if (seconds < 3600) return `你已经离开 ${Math.floor(seconds / 60)} 分钟`;
    if (seconds < 86400) return `你已经离开 ${Math.floor(seconds / 3600)} 小时`;
    return `你已经离开 ${Math.floor(seconds / 86400)} 天`;
  }

  private buildUpdateContent(
    allVersions: VersionEntry[],
    storedVersion: string | null,
  ): { versionMsg: string; changesHTML: string } {
    let startIdx: number;
    if (storedVersion) {
      const foundIdx = allVersions.findIndex((v) => v.version === storedVersion);
      startIdx = foundIdx !== -1 ? foundIdx + 1 : Math.max(0, allVersions.length - 3);
    } else {
      startIdx = Math.max(0, allVersions.length - 1);
    }

    const sorted = allVersions.slice(startIdx).reverse();

    let versionMsg: string;
    if (!storedVersion) {
      versionMsg = sorted.length ? `当前是最新版本 ${sorted[0].version}` : '版本信息已就绪';
    } else if (sorted.length === 0) {
      versionMsg = '版本信息已就绪';
    } else if (sorted.length === 1) {
      versionMsg = `网站已更新到版本 ${sorted[0].version}`;
    } else {
      versionMsg = `网站已从版本 ${storedVersion} 更新到 ${sorted[0].version}，共 ${sorted.length} 个版本更新`;
    }

    const showVersionHeader = sorted.length > 1;

    const items = sorted
      .map((v) => {
        const label = v.version || `v${v.id}`;
        const changeItems = (v.changes || [])
          .slice(0, 8)
          .map(
            (c) =>
              `<li><span class="change-type">[${Utils.escapeHtml(c.type || '')}]</span> ${Utils.escapeHtml(c.description || '')}</li>`,
          )
          .join('');
        if (!changeItems) return '';

        const header = showVersionHeader
          ? `<div class="version-item-label">版本 ${Utils.escapeHtml(label)}</div>`
          : '';

        return `<div class="version-item">${header}<ul class="changes-list">${changeItems}</ul></div>`;
      })
      .filter(Boolean)
      .join('');

    const changesHTML = items
      ? `<div class="changes-container"><h4>更新内容</h4><div class="version-list">${items}</div></div>`
      : '';

    return { versionMsg, changesHTML };
  }

  /* ==================== 通用 ==================== */

  /** 保证 content 内存在指定类名的面板容器，并清空后返回。 */
  private ensurePanel(className: string): HTMLElement | null {
    if (!this.content) return null;
    let el = this.content.querySelector<HTMLElement>(`.${className}`);
    if (!el) {
      el = document.createElement('div');
      el.className = className;
      this.content.appendChild(el);
    } else {
      el.replaceChildren();
    }
    return el;
  }

  private persistVisitRecord(latestVersion: string | null): void {
    try {
      let record: any = {};
      if (storageController.isAllowed()) {
        const raw = storageController.getItem(CONFIG.STORAGE_KEYS.VISIT_RECORD);
        if (raw) {
          try {
            record = JSON.parse(raw);
          } catch {
            /* ignore */
          }
        }
      }
      record.lastVisit = Date.now();
      if (latestVersion) record.version = latestVersion;
      storageController.setItem(CONFIG.STORAGE_KEYS.VISIT_RECORD, JSON.stringify(record));
    } catch (e) {
      console.warn('[LoadingOverlay] 更新访客记录失败', e);
    }
  }

  private restoreScroll(): void {
    document.body.classList.remove('loading');
    document.body.style.overflow = '';
  }
}
