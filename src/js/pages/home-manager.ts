// /js/pages/home-manager.ts
import { PageBase } from '/js/core/page-manager.js';
import { dataService } from '/js/core/data-service.js';
import { CONFIG, Utils } from '/js/core/core.js';
import { scrollDispatcher } from '/js/core/scroll-dispatcher.js';
import { mountStaticBrand } from '/js/ui/logo-handoff.js';
import { fetchAndReplaceContent } from '/js/router/router.js';
import { clearGroundContent, setGroundContent } from '/js/ui/ground.js';
import { ensureWeather, subscribeWeather, type WeatherInfo } from '/js/core/weather-service.js';

/** UAPI 名言归一化结构 */
interface Saying {
  text: string;
  author: string;
  source: string;
  category: string;
  uuid: string;
  bio: string;
}

/** 本地兜底池：与远程结构对齐 */
const LOCAL_QUOTES: Saying[] = [
  {
    text: '代码是写给人读的，只是顺便能在机器上运行。',
    author: 'Harold Abelson',
    source: 'SICP',
    category: '编程',
    uuid: '',
    bio: '',
  },
  {
    text: '我们一路奋战，不是为了改变世界，而是为了不让世界改变我们。',
    author: '老男孩',
    source: '老男孩',
    category: '影视',
    uuid: '',
    bio: '',
  },
  {
    text: '所谓无底深渊，下去，也是前程万里。',
    author: '木心',
    source: '素履之往',
    category: '文学',
    uuid: '',
    bio: '',
  },
];

/**
 * UAPI 一言（随机）接口。
 * 站点从未加载过 UAPI 的 JS SDK，`window.uapiClient` 恒为 undefined，
 * 因此这里直接调用公开 REST 端点（支持 CORS，无需 API Key）。
 * 文档：https://uapis.cn/docs/api-reference/get-saying-random
 */
const UAPI_ENDPOINT = 'https://uapis.cn/api/v1/saying/random';
const UAPI_CATEGORY = '文学';
const UAPI_TIMEOUT = 6000;

export class HomePageManager extends PageBase {
  private isDestroyed = false;
  private lastQuoteUuid = '';
  private isQuoteLoading = false;
  /** 当前进行中的名言请求，用于切换页面/连点时取消 */
  private quoteAbort: AbortController | null = null;

  /* ---------- 生命周期 ---------- */

  protected mount(): void {
    this.renderGroundNav();
    this.loadStatisticsAndTags();
    this.bindGlobalNavigateEvents();
    this.startGreetingUpdater();
    this.startLiveClock();
    this.startUptime();
    this.startWeather();
    this.startHeadlineStage();
    this.setupReveal();
    this.bindQuoteRefresh();
    // 初始加载一条名言（必须 catch：否则异常会变成未处理的 Promise 拒绝）
    this.loadQuote().catch((err) => console.warn('[Home] 初始化名言失败:', err));
  }

  protected unmount(): void {
    this.isDestroyed = true;
    this.quoteAbort?.abort();
    this.quoteAbort = null;
    // 地面是全局组件：离开首页必须撤掉导航，否则会残留到别的页面
    clearGroundContent();
  }

  /* ---------- 地面上的快捷导航 ---------- */

  /**
   * 首页的导航放在地面（.site-ground）上，而不是页面卡片里。
   * 地面由 /js/ui/ground.js 全局维护，这里只负责往插槽里填内容。
   */
  private renderGroundNav(): void {
    const links: Array<{ href: string; label: string }> = [
      { href: '/', label: '首页' },
      { href: '/about/', label: '关于' },
      { href: '/articles/', label: '文章' },
      { href: '/timeline/', label: '时间线' },
      { href: '/works/', label: '作品' },
      { href: '/friends/', label: '友链' },
      { href: '/contact/', label: '留言板' },
    ];

    const html = `<nav class="ground-nav" aria-label="全站快捷导航">${links
      .map((l) => {
        const current = l.href === location.pathname ? ' class="is-current"' : '';
        return `<a href="${l.href}"${current}>${l.label}</a>`;
      })
      .join('')}</nav>`;

    setGroundContent(html);
  }

  /* ---------- 统计与标签 ---------- */

  private loadStatisticsAndTags(): void {
    const container = document.getElementById('statsContainer');
    if (!container) return;

    dataService
      .getStatistics()
      .then((stat: any) => {
        const items = [
          { value: stat.total_articles ?? 0, label: '文章总数', type: 'articles' },
          { value: stat.total_word_count ?? 0, label: '累计字数', type: '', accent: true },
          { value: stat.total_works ?? 0, label: '作品数量', type: 'works' },
          { value: stat.total_article_categories ?? 0, label: '文章分类', type: '' },
          { value: stat.total_article_tags ?? 0, label: '文章标签', type: '' },
          { value: stat.total_work_tags ?? 0, label: '作品标签', type: '' },
        ];

        container.innerHTML = items
          .map((it: any) => {
            const clickable = it.type
              ? ` data-stat-type="${it.type}" role="link" tabindex="0" title="点击查看"`
              : '';
            const accent = it.accent ? ' stat-cell--accent' : '';
            return `<div class="stat-cell${accent}"${clickable}>
                <span class="stat-number" data-target="${it.value}">0</span>
                <span class="stat-label">${it.label}</span>
              </div>`;
          })
          .join('');

        this.animateCounters(container);
        this.updateTagsList(stat.article_tags || [], '#articleTagsList');
        this.updateTagsList(stat.work_tags || [], '#workTagsList');

        const badge = document.getElementById('statsUpdateBadge');
        if (badge) badge.textContent = `最后更新 · ${stat.last_updated || '未知'}`;
      })
      .catch(() => {
        container.innerHTML = `<div class="stats-empty"><i class="fas fa-cloud-moon"></i>统计信息正在星海漂流，稍后再来看看吧~</div>`;
      });
  }

  /* 数字滚动（easeOutCubic，尊重减弱动画偏好） */
  private animateCounters(root: HTMLElement): void {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.querySelectorAll<HTMLElement>('.stat-number[data-target]').forEach((el) => {
      const target = Number(el.dataset.target) || 0;
      if (reduce) {
        el.textContent = target.toLocaleString('zh-CN');
        return;
      }
      const duration = 1200;
      const start = performance.now();
      const tick = (now: number) => {
        if (this.isDestroyed) return;
        const p = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased).toLocaleString('zh-CN');
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  /* 标签云：按词频分三级字号，计数以徽章呈现 */
  private updateTagsList(tags: any[], containerId: string): void {
    const container = document.querySelector(containerId);
    if (!container) return;

    const list = (tags || [])
      .map((t: any) =>
        typeof t === 'string' ? { name: t, count: 0 } : { name: t.name || '', count: t.count || 0 },
      )
      .filter((t: any) => t.name);

    if (!list.length) {
      container.innerHTML = '<span class="tag">暂无标签</span>';
      return;
    }

    const max = Math.max(...list.map((t: any) => t.count), 1);
    container.innerHTML = list
      .map((t: any) => {
        const ratio = t.count / max;
        const size = ratio >= 0.66 ? 'tag--lg' : ratio >= 0.33 ? 'tag--md' : 'tag--sm';
        const count = t.count ? `<span class="tag-count">${t.count}</span>` : '';
        return `<span class="tag ${size}" data-tag-name="${Utils.escapeHtml(t.name)}">${Utils.escapeHtml(t.name)}${count}</span>`;
      })
      .join('');
  }

  /* ---------- 事件委托（与原行为一致 + 键盘可达） ---------- */

  private bindGlobalNavigateEvents(): void {
    this.stack.addEventListener(document, 'click', ((e: MouseEvent) => {
      const target = e.target as HTMLElement;

      const statCell = target.closest<HTMLElement>('.stat-cell[data-stat-type]');
      if (statCell) {
        e.preventDefault();
        this.navigate(statCell.dataset.statType === 'articles' ? '/articles/' : '/works/');
        return;
      }

      const tagEl = target.closest<HTMLElement>('.tags-list .tag');
      if (tagEl && tagEl.dataset.tagName) {
        const isArticleZone = !!tagEl.closest('#articleTagsList');
        this.navigate(
          `${isArticleZone ? '/articles/' : '/works/'}?tags=${encodeURIComponent(tagEl.dataset.tagName)}`,
        );
      }
    }) as EventListener);

    this.stack.addEventListener(document, 'keydown', ((e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const cell = (e.target as HTMLElement).closest<HTMLElement>('.stat-cell[data-stat-type]');
      if (cell) {
        e.preventDefault();
        cell.click();
      }
    }) as EventListener);
  }

  /** 直接调用 router 导出的模块函数，不再依赖 window.fetchAndReplaceContent */
  private navigate(href: string): void {
    fetchAndReplaceContent(href, true).catch((err) => {
      console.warn('[HomePageManager] SPA 导航失败，回退整页跳转', err);
      window.location.href = href;
    });
  }

  /* ---------- 动态问候（压缩成两三个字，只做眉标点缀） ---------- */
  private startGreetingUpdater(): void {
    const shortGreeting = (): string => {
      const h = new Date().getHours();
      if (h < 5) return '夜深了';
      if (h < 8) return '早安';
      if (h < 11) return '早上好';
      if (h < 14) return '午安';
      if (h < 18) return '下午好';
      if (h < 21) return '晚上好';
      return '晚安';
    };
    const update = (): void => {
      const el = document.getElementById('dynamic-greeting');
      if (el) el.textContent = shortGreeting();
    };
    update();
    const timer = setInterval(update, 60000);
    this.stack.addInterval(timer);
  }

  /* ---------- 抬头景深：与渐变天空联动 ---------- */

  /**
   * 四层文本按 data-depth 做差速视差，越弱的层上移越快、淡出越早；
   * 同时把滚动进度写进 --stage-progress，让文字背后的柔光随背景一起加深。
   * 天色 / 时段信息从 #sky-backdrop 同步到 .home-stage，由 CSS 换光晕。
   */
  private startHeadlineStage(): void {
    const sky = document.querySelector<HTMLElement>('.home-sky');
    const headline = document.querySelector<HTMLElement>('.sky-headline');
    const stage = document.querySelector<HTMLElement>('.home-stage');
    // 标题里的 [LOGO]：与遮罩、导航栏共用同一份 SVG 母版
    const logoSlot = document.getElementById('headlineLogo');
    if (logoSlot) void mountStaticBrand(logoSlot, 'headline-logo-svg');
    if (!sky || !headline) return;

    const layers = Array.from(headline.querySelectorAll<HTMLElement>('[data-depth]')).map((el) => ({
      el,
      depth: Number(el.dataset.depth) || 0,
      lastTy: Number.NaN,
      lastOpacity: Number.NaN,
    }));
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    // 视口高度缓存：滚动回调里读 innerHeight 虽便宜，但每帧读没必要
    let vh = window.innerHeight || 1;
    const onResize = (): void => {
      vh = window.innerHeight || 1;
    };
    window.addEventListener('resize', onResize, { passive: true });
    this.stack.add(() => window.removeEventListener('resize', onResize));

    let lastProgress = -1;
    const render = (y: number): void => {
      const progress = Math.min(1, Math.max(0, y / (vh * 0.85)));
      // 进度不变就不写变量：滚动停在两帧之间时省掉一次样式重算
      if (progress !== lastProgress) {
        sky.style.setProperty('--stage-progress', progress.toFixed(3));
        lastProgress = progress;
      }
      // 滚过首屏（进度到 1）后四层文字都已在视口外几百像素，
      // transform/opacity 全部不可见 —— 直接停写，省掉整段每帧样式写入
      if (reduce || progress >= 1) return;

      for (const layer of layers) {
        const ty = Math.round(-y * layer.depth * 10) / 10;
        const opacity =
          Math.round(Math.max(0, 1 - progress * (0.6 + layer.depth * 1.4)) * 1000) / 1000;
        if (ty !== layer.lastTy) {
          layer.el.style.transform = `translate3d(0, ${ty}px, 0)`;
          layer.lastTy = ty;
        }
        if (opacity !== layer.lastOpacity) {
          layer.el.style.opacity = String(opacity);
          layer.lastOpacity = opacity;
        }
      }
    };

    const unsubscribe = scrollDispatcher.subscribe(render);
    this.stack.add(unsubscribe);

    if (!stage) return;
    const sync = (backdrop: HTMLElement): void => {
      stage.dataset.skyPhase = backdrop.dataset.phase || 'auto';
      stage.dataset.skyTheme =
        backdrop.dataset.theme || document.documentElement.dataset.theme || '';
      stage.dataset.skyWeather = backdrop.dataset.weather || '';
    };
    const attach = (backdrop: HTMLElement): void => {
      sync(backdrop);
      const observer = new MutationObserver(() => sync(backdrop));
      observer.observe(backdrop, {
        attributes: true,
        attributeFilter: ['data-phase', 'data-theme', 'data-weather'],
      });
      this.stack.addObserver(observer);
    };

    const backdrop = document.getElementById('sky-backdrop');
    if (backdrop) {
      attach(backdrop);
    } else {
      // 背景由空闲任务创建，可能晚于本页 mount：等它出现后再挂监听
      stage.dataset.skyTheme = document.documentElement.dataset.theme || '';
      const observer = new MutationObserver(() => {
        const found = document.getElementById('sky-backdrop');
        if (!found) return;
        observer.disconnect();
        attach(found);
      });
      observer.observe(document.body, { childList: true, subtree: true });
      this.stack.addObserver(observer);
    }
  }

  /* ---------- 实时时钟（抬头区主元素） ---------- */
  private startLiveClock(): void {
    const el = document.getElementById('live-clock');
    const dateEl = document.getElementById('headlineDate');
    if (!el && !dateEl) return;

    const render = (): void => {
      const now = new Date();
      if (el) el.textContent = now.toLocaleTimeString('zh-CN', { hour12: false });
      if (dateEl) {
        dateEl.textContent = now.toLocaleDateString('zh-CN', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          weekday: 'long',
        });
      }
    };
    render();
    const timer = setInterval(render, 1000);
    this.stack.addInterval(timer);
  }

  /* ---------- 站点已运行时间 ---------- */
  private startUptime(): void {
    const el = document.getElementById('home-site-age');
    if (!el) return;

    const pad = (n: number): string => String(n).padStart(2, '0');
    const render = (): void => {
      const { days, hours, minutes, seconds } = Utils.getSiteAgeParts(CONFIG.SITE_BIRTH);
      el.textContent = `${days} 天 ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    };
    render();
    // 与页脚共用同一算法，但这里自己计时：抬头区要在首页可见时每秒跳
    const timer = setInterval(render, 1000);
    this.stack.addInterval(timer);
  }

  /* ---------- 真实天气条 ---------- */

  /** 天气现象文本 → Font Awesome 图标 */
  /**
   * 天气现象 → Font Awesome 图标类名。
   * 顺序有讲究："雨夹雪"要排在"雨""雪"之前，"雾霾"要排在"雾"之前。
   */
  private weatherIconClass(info: WeatherInfo): string {
    const w = info.weather;
    if (/雷|冰雹|飓风|龙卷|台风/.test(w)) return 'fas fa-cloud-bolt';
    if (/雨夹雪|雨雪|冻雨/.test(w)) return 'fas fa-cloud-sleet';
    if (/暴雪|大雪/.test(w)) return 'fas fa-snowflake';
    if (w.includes('雪')) return 'fas fa-snowflake';
    if (/暴雨|大暴雨|特大暴雨|极端降雨|大到暴雨|暴雨到大暴雨|大暴雨到特大暴雨/.test(w)) {
      return 'fas fa-cloud-showers-heavy';
    }
    if (/大雨|中到大雨/.test(w)) return 'fas fa-cloud-showers-heavy';
    if (/中雨|小到中雨/.test(w)) return 'fas fa-cloud-rain';
    if (/小雨|毛毛雨|细雨/.test(w)) return 'fas fa-cloud-drizzle';
    if (/阵雨|强阵雨/.test(w)) return 'fas fa-cloud-sun-rain';
    if (w.includes('雨')) return 'fas fa-cloud-rain';
    if (/沙尘|扬沙|浮尘|沙暴|尘暴|大风|狂风/.test(w)) return 'fas fa-wind';
    if (/霾|雾/.test(w)) return 'fas fa-smog';
    if (w.includes('阴')) return 'fas fa-cloud';
    if (/多云|少云/.test(w)) return 'fas fa-cloud-sun';
    if (w.includes('晴')) return 'fas fa-sun';
    return 'fas fa-cloud-sun';
  }

  /**
   * 换天气图标。
   *
   * 不能直接 `iconEl.className = ...`：Font Awesome Kit 会把 `<i class="fas fa-*">`
   * 自动替换成 `<svg>`，而 SVGElement.className 是只读的 SVGAnimatedString，
   * 赋值会抛 "Cannot set property className of #<SVGElement> which has only a getter"，
   * 整个页面管理器随之创建失败。
   * 而且给替换后的 `<svg>` 换 class 也换不掉里面已经写死的图形路径 ——
   * 所以这里整个元素重建，新建的 `<i>` 由 FA 的 MutationObserver 转成对应图标。
   */
  private renderWeatherIcon(cls: string): void {
    const oldEl = document.getElementById('weatherIcon');
    if (!oldEl) return;
    const fresh = document.createElement('i');
    // 新建的一定是 HTMLElement；用 setAttribute 而不是 .className，
    // 这样即使将来宿主元素类型变了也不会再踩同一个坑。
    fresh.setAttribute('class', cls);
    fresh.id = 'weatherIcon';
    fresh.setAttribute('aria-hidden', 'true');
    oldEl.replaceWith(fresh);
  }

  /**
   * 抬头区的天气条：始终显示真实天气（与背景天气是否手动指定无关）。
   * 请求不到就整块隐藏 —— 不拿占位数据糊弄。
   */
  private startWeather(): void {
    const box = document.getElementById('headlineWeather');
    if (!box) return;

    const chipEl = document.getElementById('weatherChip');
    const textEl = document.getElementById('weatherText');
    const tempEl = document.getElementById('weatherTemp');
    const alertEl = document.getElementById('weatherAlert');
    const alertTextEl = document.getElementById('weatherAlertText');

    const render = (info: WeatherInfo | null): void => {
      if (!info) {
        box.hidden = true;
        return;
      }
      box.hidden = false;

      this.renderWeatherIcon(`weather-icon ${this.weatherIconClass(info)}`);
      if (textEl) textEl.textContent = info.weather;
      if (tempEl) {
        const feels =
          info.feelsLike !== null && Math.abs(info.feelsLike - info.temperature) >= 2
            ? `<span class="weather-feels">体感 ${info.feelsLike}°</span>`
            : '';
        tempEl.innerHTML = `${info.temperature}°${feels}`;
      }

      // 城市 / 风向 / 湿度 / 更新时间不再占一行，收进站点自己的 tooltip
      if (chipEl) {
        const place = [info.city, info.district].filter(Boolean).join(' · ');
        const wind = [info.windDirection, info.windPower].filter(Boolean).join(' ');
        const parts = [place];
        if (wind) parts.push(wind);
        if (info.humidity !== null) parts.push(`湿度 ${info.humidity}%`);
        const time = new Date(info.fetchedAt).toLocaleTimeString('zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        });
        parts.push(`${time} 更新`);
        chipEl.setAttribute('data-tooltip', parts.join(' · '));
      }

      if (alertEl && alertTextEl) {
        const alert = info.alert;
        if (alert?.title) {
          alertEl.hidden = false;
          alertTextEl.textContent = alert.title;
          // 用站点的 data-tooltip（TooltipManager）而不是浏览器原生 title
          alertEl.setAttribute('data-tooltip', alert.text || alert.title);
        } else {
          alertEl.hidden = true;
          alertEl.removeAttribute('data-tooltip');
        }
      }
    };

    const unsubscribe = subscribeWeather(render);
    this.stack.add(unsubscribe);
    // 幂等：缓存新鲜就直接命中，过期才联网
    void ensureWeather();
  }

  /* ---------- 滚动渐显 ---------- */
  private setupReveal(): void {
    const els = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('in'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add('in');
            observer.unobserve(en.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    els.forEach((el) => observer.observe(el));
    this.stack.addObserver(observer);
  }

  /* ---------- 名言相关 ---------- */

  /**
   * 归一化 UAPI 返回体：
   * 兼容 `{data}` 包装、`{item}` 包装（daily/recommend/moment 模式）与裸对象，
   * 同时兼容 `content` / `text` 两种正文字段名。
   */
  private normalizeQuote(raw: any): Saying | null {
    let d: any = raw;
    if (d && typeof d === 'object') {
      if (d.data && typeof d.data === 'object') d = d.data;
      if (d.item && typeof d.item === 'object') d = d.item;
    }
    if (!d || typeof d !== 'object') return null;

    const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
    const text = str(d.content) || str(d.text) || str(d.saying);
    if (!text) return null;

    return {
      text,
      author: str(d.author),
      source: str(d.source),
      category: str(d.category) || str(d.corpus),
      uuid: str(d.uuid),
      bio: str(d.authorinfo?.description) || str(d.authorinfo?.bio),
    };
  }

  /** 请求一条随机语录；超时/失败由调用方降级处理 */
  private async requestSaying(category?: string): Promise<unknown> {
    const url = new URL(UAPI_ENDPOINT);
    url.searchParams.set('mode', 'random');
    if (category) url.searchParams.set('category', category);

    // 连点"换一句"时取消上一请求，避免旧响应覆盖新结果
    this.quoteAbort?.abort();
    const ac = new AbortController();
    this.quoteAbort = ac;

    const timer = setTimeout(() => ac.abort(), UAPI_TIMEOUT);
    try {
      const res = await fetch(url.href, {
        signal: ac.signal,
        credentials: 'omit',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`UAPI HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
      if (this.quoteAbort === ac) this.quoteAbort = null;
    }
  }

  private async fetchRemoteQuote(): Promise<Saying | null> {
    try {
      // 指定分类可能命中不到（404 / 空结果），放宽条件再试一次
      let q = this.normalizeQuote(await this.requestSaying(UAPI_CATEGORY));
      if (!q) q = this.normalizeQuote(await this.requestSaying());

      // 随机模式偶尔撞到同一条：重试一次，保证"换一句"真的换了
      if (q?.uuid && q.uuid === this.lastQuoteUuid) {
        const retry = this.normalizeQuote(await this.requestSaying(UAPI_CATEGORY));
        if (retry) q = retry;
      }
      if (q?.uuid) this.lastQuoteUuid = q.uuid;
      return q;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' && this.isDestroyed) return null;
      console.warn('[quote] 远程名言获取失败，回退本地：', err);
      return null;
    }
  }

  private async loadQuote(): Promise<void> {
    if (this.isQuoteLoading || this.isDestroyed) return;
    this.isQuoteLoading = true;

    const quote = document.querySelector('.inspire-quote');
    if (!quote) {
      this.isQuoteLoading = false;
      return;
    }

    const sourceEl = quote.querySelector<HTMLElement>('.inspire-source');
    // .quote-text 缺失时退回第一个段落，避免整块语录停在占位符
    const textEl = quote.querySelector('.quote-text') ?? quote.querySelector('p');
    const authorEl = quote.querySelector<HTMLElement>('.inspire-author');

    if (!textEl || !authorEl) {
      this.isQuoteLoading = false;
      return;
    }

    try {
      quote.classList.add('is-swapping');
      await new Promise((resolve) => setTimeout(resolve, 260));

      if (this.isDestroyed) return;

      let q = await this.fetchRemoteQuote();
      let isRemote = !!q;
      if (!q) {
        const local = LOCAL_QUOTES[Math.floor(Math.random() * LOCAL_QUOTES.length)];
        q = { ...local, uuid: '' };
        isRemote = false;
      }

      if (this.isDestroyed) return;

      textEl.textContent = q.text;
      const who = [q.author, q.source ? `《${q.source}》` : ''].filter(Boolean).join(' ');
      authorEl.textContent = who || '佚名';
      if (q.bio) authorEl.setAttribute('title', q.bio);
      else authorEl.removeAttribute('title');

      if (sourceEl) {
        sourceEl.textContent = isRemote ? `UAPI · ${q.category || UAPI_CATEGORY}` : '本地收藏';
        sourceEl.classList.toggle('is-local', !isRemote);
      }
    } finally {
      quote.classList.remove('is-swapping');
      this.isQuoteLoading = false;
    }
  }

  private bindQuoteRefresh(): void {
    const btn = document.getElementById('quoteRefresh');
    if (!btn) return;
    this.stack.addEventListener(btn, 'click', () => {
      this.loadQuote().catch((err) => console.warn('[Home] 刷新名言失败:', err));
    });
  }
}

export async function initHomePage(): Promise<HomePageManager> {
  const manager = new HomePageManager();
  // 必须 await：原来直接返回未完成的 Promise，mount() 内的异常会变成未处理拒绝，
  // 且 router 会在页面尚未挂载完成时就认为初始化成功。
  await manager.init();
  return manager;
}
