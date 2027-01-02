// /js/core/app-initializer.ts
// 应用启动编排器 + 全站导航后刷新入口
//
// 首屏只保留 shell 必需的同步依赖。装饰性、空闲时才用或只在导航后用的模块
// 一律按需 import，让 /js/entry/main.js 尽量薄；chunk 由 Rollup 切成
// /js/chunk/*.js，重复引用会自动合并成同一份缓存。

import { CONFIG, IS_DEV, scheduleIdle, onNavigation } from '/js/core/core.js';
import { Utils } from '/js/core/core.js';
import { themeController } from '/js/core/theme-controller.js';
import {
  loadNavbar,
  loadFooter,
  enableAjaxNavigation,
  initPageFeatures,
  initPopstate,
} from '/js/router/router.js';
import { initButtons, refreshButtonsOnNavigation } from '/js/ui/button-manager.js';
import { ensureGround } from '/js/ui/ground.js';
import { armFirstLoadEntrance, playFirstLoadEntrance } from '/js/ui/page-entrance.js';
import type { NavbarManager } from '/js/ui/navbar-manager.js';

/** 覆盖层模块与首屏并行预取，finalize 时直接 await，不额外等一轮网络 */
const overlayModule = import('/js/ui/loading-overlay-manager.js');

export class AppInitializer {
  private static navbarInstance: NavbarManager | null = null;

  /**
   * 启动应用。
   * 顶层按阶段编排；导航后的刷新统一注册在 initNavigationHandlers()。
   */
  public static async start(): Promise<void> {
    document.body.classList.add('loading');

    // 阶段 1：基础设施（同步，极快）
    this.initInfrastructure();

    // 阶段 2：页面骨架（等待导航栏）
    await this.initShell();

    // 阶段 3：空闲任务（不阻塞交互）
    this.scheduleDeferredTasks();

    // 阶段 4：收尾
    await this.finalizeAndReveal();

    // 阶段 5：注册全站导航后刷新（唯一入口）
    this.initNavigationHandlers();
  }

  // ---------- 阶段 1：基础设施 ----------

  private static initInfrastructure(): void {
    this.addOptimizationLinks();
    themeController.init();

    // 滚动揭示、渐变天空都是纯装饰：按需加载，不进首屏入口包
    void import('/js/ui/ui-effects.js')
      .then(({ ensureScrollReveal }) => ensureScrollReveal())
      .catch(console.warn);
    scheduleIdle(
      () => {
        void import('/js/ui/sky-backdrop.js')
          .then(({ initSkyBackdrop }) => initSkyBackdrop())
          .catch(console.warn);
      },
      { timeout: 100 },
    );
  }

  // ---------- 阶段 2：页面骨架 ----------

  private static async initShell(): Promise<void> {
    // 1. 加载导航栏（必须等待）
    this.navbarInstance = await loadNavbar();

    // shell 阶段必需的三个模块并行取回，避免一个等一个
    const [{ applyStoredSettings }, { startSiteAgeUpdater }, { renderSiteInfoCard }] =
      await Promise.all([
        import('/js/data/settings.js'),
        import('/js/core/page-runtime.js'),
        import('/js/ui/site-info-card.js'),
      ]);

    // 2. 应用所有本地设置（含字体大小、滚动揭示、背景图开关等）
    applyStoredSettings();

    // 3. 地面：地平线必须在页脚之前插入（页脚属于"地面之下"）
    ensureGround();

    // 4. 加载页脚（非阻塞）
    loadFooter().catch(console.warn);

    // 5. 渲染个人卡片
    renderSiteInfoCard();

    // 6. 站点年龄更新
    startSiteAgeUpdater(CONFIG.SITE_BIRTH);

    // 7. 浮动按钮
    initButtons();
  }

  // ---------- 阶段 3：空闲任务 ----------

  private static scheduleDeferredTasks(): void {
    // 无刷新导航和列表点击：导航绑定不等 chunk，列表点击模块按需取
    scheduleIdle(
      () => {
        enableAjaxNavigation();
        void import('/js/ui/list-events.js')
          .then(({ handleListItemClick }) => {
            document.addEventListener('click', handleListItemClick);
          })
          .catch(console.warn);
      },
      { timeout: 500 },
    );

    // 当前页面特性初始化（router 本身属于 shell 链，直接调用）
    scheduleIdle(
      () => {
        let currentPage = Utils.getPageNameFromPath(window.location.pathname) || 'index';
        if (
          document.querySelector('.article-page-container') ||
          document.getElementById('articleBody')
        ) {
          currentPage = 'article-detail';
        }
        initPageFeatures(currentPage).catch(console.warn);
      },
      { timeout: 800 },
    );

    // 其他非关键功能：一次性并行取回，再按原顺序执行
    scheduleIdle(
      () => {
        void Promise.all([
          import('/js/ui/ui-effects.js'),
          import('/js/ui/image-manager.js'),
          import('/js/core/data-service.js'),
          import('/js/core/page-runtime.js'),
          import('/js/data/site-state.js'),
        ])
          .then(([effects, images, service, runtime, state]) => {
            effects.initUIEffects();
            service.dataService.warmup();
            images.LazyImageLoader.init();
            images.GlobalImageManager.init();
            runtime.updateFooterUpdateTime().catch(console.warn);
            state.initFooterStats().catch(console.warn);
          })
          .catch(console.warn);
      },
      { timeout: 3000 },
    );

    // 音乐播放器（更晚，避免抢带宽）
    scheduleIdle(
      () => {
        import('/js/vendor/global-music-player.js').catch(() => {});
      },
      { timeout: 5000 },
    );
  }

  // ---------- 阶段 4：收尾 ----------

  private static async finalizeAndReveal(): Promise<void> {
    // 浏览器回退/前进支持
    initPopstate();

    // 加载覆盖层（等待用户交互或版本确认）
    const { LoadingOverlayManager } = await overlayModule;
    const overlayManager = new LoadingOverlayManager();
    await overlayManager.show();

    // 覆盖层还盖着时先布场：关键视觉块藏好并记下错峰延迟，
    // 揭幕（覆盖层淡出）后按序进场 —— PPT 式首屏揭幕
    armFirstLoadEntrance();

    // 覆盖层有 0.8s 淡出：等它彻底不可见，再让导航栏入场并勾边 LOGO
    await this.waitOverlayFullyHidden();
    if (this.navbarInstance && typeof this.navbarInstance.playEntranceAnimation === 'function') {
      this.navbarInstance.playEntranceAnimation();
    }
    playFirstLoadEntrance();

    // 导航栏 LOGO 不再单独勾边登场：由欢迎遮罩或首页标题的交接动画落位
    document.body.setAttribute('data-loaded', 'true');
    console.log('[AppInitializer] 初始化完成');

    // Service Worker 注册（仅生产环境）
    await this.registerServiceWorkerByEnv();
  }

  // ---------- 阶段 5：导航后刷新（唯一入口） ----------

  /**
   * 全站所有"SPA 导航后需要重新执行"的动作集中在此。
   * 各模块自身不得再 `window.addEventListener('ajax:navigation', ...)`。
   */
  private static initNavigationHandlers(): void {
    onNavigation(() => {
      // 同步：立即重新计算 UI 状态（按钮管理属于 shell 链）
      refreshButtonsOnNavigation();

      // 已在 shell 阶段加载过的 chunk，这里只是取模块缓存，不产生新请求
      void import('/js/ui/site-info-card.js')
        .then(({ renderSiteInfoCard }) => renderSiteInfoCard())
        .catch(console.warn);
      void import('/js/data/settings.js')
        .then(({ applyStoredSettings }) => applyStoredSettings())
        .catch(console.warn);

      // 延迟：等待新 DOM 插入后再更新（避免拿到旧 DOM）
      window.setTimeout(() => {
        void import('/js/data/site-state.js')
          .then(({ initFooterStats }) => initFooterStats())
          .catch(console.warn);
        void import('/js/core/page-runtime.js')
          .then(({ updateFooterUpdateTime }) => updateFooterUpdateTime())
          .catch(console.warn);
        // 页脚是异步插入的，文档高度变了才能算准"离地进度"
        void import('/js/ui/sky-backdrop.js')
          .then(({ refreshSkyBackdrop }) => refreshSkyBackdrop())
          .catch(console.warn);
      }, 100);
    });
  }

  // ---------- 内部辅助 ----------

  /**
   * 等待加载覆盖层淡出完成（opacity → 0 且 visibility → hidden）。
   * 用 transitionend 精确收尾，超时兜底避免动画事件丢失时卡住后续流程。
   */
  private static waitOverlayFullyHidden(timeout = 1000): Promise<void> {
    const overlay = document.getElementById('loading-overlay');
    if (!overlay) return Promise.resolve();

    return new Promise((resolve) => {
      let settled = false;
      const done = (): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        overlay.removeEventListener('transitionend', onEnd);
        resolve();
      };
      const onEnd = (event: TransitionEvent): void => {
        if (event.target === overlay && event.propertyName === 'opacity') done();
      };
      const timer = window.setTimeout(done, timeout);

      overlay.addEventListener('transitionend', onEnd);
      // 覆盖层可能早已可见/不存在过渡（例如被直接移除）
      if (getComputedStyle(overlay).opacity === '0') done();
    });
  }

  private static async registerServiceWorkerByEnv(): Promise<void> {
    if (!IS_DEV) {
      const { registerServiceWorker } = await import('/js/data/site-state.js');
      registerServiceWorker();
      return;
    }
    console.log('[Main] 开发环境，跳过 Service Worker 注册');
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        registrations.forEach((r) => r.unregister());
      });
    }
  }

  private static addOptimizationLinks(): void {
    const head = document.head;

    const preconnectAPI = document.createElement('link');
    preconnectAPI.rel = 'preconnect';
    preconnectAPI.href = 'https://api.hypcvgm.top';
    head.appendChild(preconnectAPI);

    const preloadAvatar = document.createElement('link');
    preloadAvatar.rel = 'preload';
    preloadAvatar.as = 'image';
    preloadAvatar.href = '/assets/avatar.webp';
    preloadAvatar.fetchPriority = 'high';
    head.appendChild(preloadAvatar);
  }
}
