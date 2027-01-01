// /js/pages/stats-manager.ts
// 统计仪表板：负责数据获取、布局渲染、图表生命周期
// 图表定义全部外置到 /js/pages/stats/charts.ts，通过注册表管理

import { CONFIG, Utils } from '/js/core/core.js';
import { dataService } from '/js/core/data-service.js';
import { themeController } from '/js/core/theme-controller.js';
import {
  getChartDefinitions,
  type ChartDefinition,
  type StatisticsData,
  type ArticleItem,
  type WorkItem,
  type CodeAnalysisData,
  type StatsDataBundle,
  type ChartColors,
} from '/js/pages/stats/chart-registry.js';

// 触发 charts.ts 中的注册副作用（8 张图表在此处被加入注册表）
import '/js/pages/stats/charts.js';

// ==================== Chart.js 全局声明 ====================
// Chart.js 通过 CDN 脚本注入到 window，通过下面的接口契约访问。
// 不再使用 `declare const window: any;`，改为类型化声明。

/** Chart 实例最小契约（本项目只用到 destroy） */
interface ChartInstance {
  destroy(): void;
}

/** Chart.js CDN 等待上限（毫秒），超时后走无图表降级渲染 */
const CHART_CDN_TIMEOUT_MS = 10000;

/** Chart 构造函数签名（与 Chart.js v4 UMD 兼容） */
type ChartConstructor = new (
  ctx: CanvasRenderingContext2D,
  config: Record<string, unknown>,
) => ChartInstance;

declare global {
  interface Window {
    Chart?: ChartConstructor;
  }
}

export class StatsManager {
  private data: {
    statistics: StatisticsData | null;
    articles: { articles: ArticleItem[] } | null;
    works: { works: WorkItem[] } | null;
    codeAnalysis: CodeAnalysisData | null;
  } = {
    statistics: null,
    articles: null,
    works: null,
    codeAnalysis: null,
  };

  private articlesList: ArticleItem[] = [];
  private worksList: WorkItem[] = [];
  private charts: ChartInstance[] = [];
  private initialized = false;

  /** 主题订阅的取消函数（替代 window 'themeChanged' 监听） */
  private themeUnsubscribe: (() => void) | null = null;

  private uptimeInterval: number | null = null;
  private container: HTMLElement | null = null;

  // ==================== 初始化入口 ====================

  async init(container?: HTMLElement | string): Promise<void> {
    this.container =
      typeof container === 'string'
        ? document.querySelector(container)
        : container || document.getElementById('stats-root');

    if (!this.container) {
      console.warn('[StatsManager] 容器不存在');
      return;
    }

    // 加载 Chart.js（如果未加载）
    await this.loadChartJS();

    // 获取数据
    await this.fetchAllData();

    // 渲染
    this.renderHero();
    this.renderKpiCards();
    this.renderCharts();
    this.renderInsights();
    this.renderFooter();

    // 启动运行时间更新
    this.startUptimeUpdater();

    // 监听主题变化（统一走 themeController.onChange）
    this.setupThemeListener();

    this.initialized = true;
  }

  // ==================== 加载 Chart.js ====================

  /**
   * 加载 Chart.js，返回是否就绪。
   *
   * 关键点：CDN 失败时**不能 reject**。
   * 原来 reject 会直接中断 init()，router 捕获后返回 null，
   * 结果是整个统计页静默空白。现在改为降级——KPI / 洞察 / 页脚照常渲染。
   * 另加超时兜底：CDN 挂起时 onerror 不一定触发，否则会永久卡住 await。
   */
  private loadChartJS(): Promise<boolean> {
    if (window.Chart) return Promise.resolve(true);

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let timer: number | undefined;

      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        if (timer !== undefined) clearTimeout(timer);
        resolve(ok);
      };

      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js';
      script.onload = () => finish(!!window.Chart);
      script.onerror = () => {
        console.warn('[StatsManager] Chart.js 加载失败，图表将降级');
        finish(false);
      };
      document.head.appendChild(script);

      timer = window.setTimeout(() => {
        if (window.Chart) finish(true);
        else {
          console.warn('[StatsManager] Chart.js 加载超时，图表将降级');
          finish(false);
        }
      }, CHART_CDN_TIMEOUT_MS);
    });
  }

  // ==================== 数据获取 ====================

  private async fetchAllData(): Promise<void> {
    try {
      const [statistics, articles, works, codeAnalysis] = await Promise.all([
        dataService.getStatistics(),
        dataService.getArticles(),
        dataService.getWorks(),
        dataService.getCodeAnalysis(),
      ]);
      this.data.statistics = statistics;
      this.data.articles = articles;
      this.data.works = works;
      this.data.codeAnalysis = codeAnalysis;
    } catch (err) {
      console.warn('[StatsManager] 加载数据失败', err);
    }
    this.articlesList = this.data.articles?.articles?.filter((a) => !a.hidden) || [];
    this.worksList = this.data.works?.works || [];
  }

  // ==================== 渲染：英雄区 ====================

  private renderHero(): void {
    const hero = this.container?.querySelector('.stats-hero');
    if (!hero) return;
    const stats = this.data.statistics || {};
    hero.innerHTML = `
      <span class="stats-eyebrow">Site Analytics</span>
      <h1>统计</h1>
      <p class="stats-subhead">
        基于 ${this.articlesList.length} 篇文章 · ${this.worksList.length} 个作品
        ${stats.last_updated ? `· 更新于 ${stats.last_updated}` : ''}
      </p>
    `;
  }

  // ==================== 渲染：KPI 卡片 ====================

  private renderKpiCards(): void {
    const grid = this.container?.querySelector('.stats-cards-grid');
    if (!grid) return;

    const stats = this.data.statistics || {};
    const code = this.data.codeAnalysis || {};

    const totalArticles = stats.total_articles ?? this.articlesList.length;
    const totalWorks = stats.total_works ?? this.worksList.length;
    const totalWords =
      stats.total_word_count ?? this.articlesList.reduce((s, a) => s + (a.word_count || 0), 0);
    const totalFiles = code.total_files ?? '—';
    const totalLines = code.non_empty_lines ?? code.total_lines ?? '—';

    // 只留 6 个一眼能读懂的主指标；篇均、标签数、阅读时长等派生值
    // 放到洞察卡片里，避免 10 张同权重的卡片把视觉层级抹平。
    const kpis = [
      { icon: 'fas fa-file-lines', number: totalArticles, label: '文章总数', sub: '篇' },
      { icon: 'fas fa-box', number: totalWorks, label: '作品总数', sub: '个' },
      {
        icon: 'fas fa-pen-to-square',
        number: totalWords.toLocaleString(),
        label: '总字数',
        sub: '字',
      },
      {
        icon: 'fas fa-folder-open',
        number: typeof totalFiles === 'number' ? totalFiles.toLocaleString() : totalFiles,
        label: '源文件',
        sub: '个',
      },
      {
        icon: 'fas fa-code',
        number: typeof totalLines === 'number' ? totalLines.toLocaleString() : totalLines,
        label: '代码行数',
        sub: '非空',
      },
      {
        icon: 'fas fa-calendar-check',
        number: stats.total_update_days ?? '—',
        label: '更新天数',
        sub: '天',
      },
    ];

    grid.innerHTML = kpis
      .map(
        (k) => `
      <div class="stat-card">
        <div class="stat-card-icon"><i class="${k.icon}"></i></div>
        <div class="stat-card-number">${k.number}</div>
        <div class="stat-card-label">${k.label}</div>
        <div class="stat-card-sub">${k.sub}</div>
      </div>
    `,
      )
      .join('');
  }

  /** 派生指标：不作为主 KPI，放到洞察卡里补充说明 */
  private derivedMetrics() {
    const stats = this.data.statistics || {};
    const totalArticles = stats.total_articles ?? this.articlesList.length;
    const totalWords =
      stats.total_word_count ?? this.articlesList.reduce((s, a) => s + (a.word_count || 0), 0);
    const avgWord = totalArticles ? Math.round(totalWords / totalArticles) : 0;
    const tagCount = this.articlesList.reduce((s, a) => s + (a.tags?.length || 0), 0);
    const avgTag = totalArticles ? (tagCount / totalArticles).toFixed(1) : '—';

    let totalReadMins = 0;
    for (const art of this.articlesList) {
      const mins = parseInt(String(art.read_time || ''), 10);
      totalReadMins += !isNaN(mins) ? mins : Math.ceil((art.word_count || 0) / 300);
    }
    return {
      articleTags: stats.total_article_tags ?? stats.article_tags?.length ?? 0,
      workTags: stats.total_work_tags ?? stats.work_tags?.length ?? 0,
      avgWord,
      avgTag,
      totalReadMins,
    };
  }

  // ==================== 渲染：图表（从注册表循环） ====================

  private renderCharts(): void {
    const grid = this.container?.querySelector('.charts-grid');
    if (!grid) return;

    const defs = getChartDefinitions();

    const bundle = this.buildBundle();
    const colors = this.getChartColors();
    const ChartCtor = window.Chart;

    // 构建容器骨架：span 决定占整行还是半行，readout 让卡片自带结论
    grid.innerHTML = defs
      .map((def) => {
        const readout = def.readout?.(bundle) ?? '';
        return `
      <div class="chart-card ${def.span === 'full' ? 'span-full' : 'span-half'}"
           data-chart-id="${def.id}">
        <div class="chart-header">
          <span class="chart-icon">${def.icon || ''}</span>
          <h3>${def.title}</h3>
          <span class="chart-subtitle">${def.subtitle || ''}</span>
        </div>
        ${readout ? `<p class="chart-readout">${readout}</p>` : ''}
        <div class="chart-container">
          ${
            ChartCtor
              ? `<canvas id="${def.id}" role="img" aria-label="${def.title}"></canvas>`
              : this.renderFallback(def, bundle)
          }
        </div>
      </div>
    `;
      })
      .join('');

    if (!ChartCtor) {
      // Chart.js 走 CDN，拿不到时不做空画布：用纯 HTML 条形榜把数据照样讲清楚
      console.warn('[StatsManager] Chart.js 未就绪，图表降级为 HTML 条形榜');
      return;
    }

    for (const def of defs) {
      const canvas = document.getElementById(def.id) as HTMLCanvasElement | null;
      if (!canvas) continue;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      try {
        def.render({
          ctx,
          data: bundle,
          colors,
          Chart: ChartCtor,
          register: (chart: ChartInstance) => this.charts.push(chart),
        });
      } catch (e) {
        console.warn(`[StatsManager] 图表 ${def.id} 渲染失败:`, e);
        const card = grid.querySelector(`[data-chart-id="${def.id}"]`);
        const container = card?.querySelector('.chart-container');
        if (container) container.innerHTML = this.renderFallback(def, bundle);
      }
    }
  }

  /** Chart.js 缺席或单图渲染失败时的纯 HTML 条形榜，不依赖任何 CDN */
  private renderFallback(def: ChartDefinition, bundle: StatsDataBundle): string {
    const rows = def.fallback?.(bundle) ?? [];
    if (!rows.length) return '<p class="chart-error">暂无数据</p>';
    const max = Math.max(1, ...rows.map((r) => r.value));
    return `<ul class="chart-fallback">${rows
      .slice(0, 14)
      .map(
        (r) => `<li>
          <span class="fallback-label">${Utils.escapeHtml(r.label)}</span>
          <span class="fallback-track"><i style="width:${Math.max(2, (r.value / max) * 100)}%"></i></span>
          <span class="fallback-value">${r.value.toLocaleString()}${r.note ? `<small>${Utils.escapeHtml(r.note)}</small>` : ''}</span>
        </li>`,
      )
      .join('')}</ul>`;
  }

  private buildBundle(): StatsDataBundle {
    return {
      statistics: this.data.statistics || {},
      articlesList: this.articlesList,
      worksList: this.worksList,
      codeAnalysis: this.data.codeAnalysis || {},
    };
  }

  // ==================== 渲染：洞察卡片 ====================

  private renderInsights(): void {
    const container = this.container?.querySelector('.insights-grid');
    if (!container) return;

    const stats = this.data.statistics || {};
    const code = this.data.codeAnalysis || {};
    const derived = this.derivedMetrics();

    // 最长文章 TOP5：带序号与相对长度条，排名一眼可比
    const sortedByWords = [...this.articlesList]
      .sort((a, b) => (b.word_count || 0) - (a.word_count || 0))
      .slice(0, 5);
    const maxWords = Math.max(1, ...sortedByWords.map((a) => a.word_count || 0));
    const topArticlesHtml = sortedByWords.length
      ? sortedByWords
          .map(
            (art, i) => `<li>
              <span class="rank">${String(i + 1).padStart(2, '0')}</span>
              <span class="rank-main">
                <span class="rank-title">${Utils.escapeHtml(art.title || '无题')}</span>
                <i class="rank-bar" style="width:${((art.word_count || 0) / maxWords) * 100}%"></i>
              </span>
              <span class="rank-value">${(art.word_count || 0).toLocaleString()}字</span>
            </li>`,
          )
          .join('')
      : '<li>暂无数据</li>';

    // 代码深度
    const extensions = code.by_extension || [];
    const topExt = extensions.length
      ? [...extensions].sort((a, b) => b.count - a.count)[0].extension
      : '—';
    const extAvg = extensions
      .map((ext) => ({
        name: ext.extension === 'no_extension' ? '无后缀' : ext.extension,
        avg: ext.total_lines ? Math.round(ext.total_lines / ext.count) : 0,
      }))
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 3);
    const avgHtml = extAvg
      .map((e) => `<span class="badge">${e.name}</span> ${e.avg}行/文件`)
      .join(' &nbsp; ');

    // 作者数量
    const authors = new Set(this.articlesList.map((a) => a.author).filter(Boolean));

    // 最近更新月份
    const dates = this.articlesList
      .map((a) => (a.date ? new Date(a.date) : null))
      .filter((d): d is Date => d !== null && !isNaN(d.getTime()));
    const lastActive = dates.length
      ? (() => {
          const max = dates.reduce((m, d) => (d > m ? d : m));
          return `${max.getFullYear()}-${max.getMonth() + 1}`;
        })()
      : '—';

    container.innerHTML = `
      <div class="insight-card">
        <h4>最长文章 TOP5</h4>
        <ul class="ranking-list">${topArticlesHtml}</ul>
      </div>
      <div class="insight-card">
        <h4>代码深度</h4>
        <div class="insight-item"><span class="insight-label">总文件</span><strong>${code.total_files ?? '—'}</strong></div>
        <div class="insight-item"><span class="insight-label">非空行</span><strong>${(code.non_empty_lines ?? code.total_lines ?? '—').toLocaleString()}</strong></div>
        <div class="insight-item"><span class="insight-label">总大小</span><strong>${code.total_size_bytes ? (code.total_size_bytes / 1024).toFixed(1) : '—'} KB</strong></div>
        <div class="insight-item"><span class="insight-label">最多扩展名</span><strong>${topExt === 'no_extension' ? '无后缀' : topExt}</strong></div>
        <div class="insight-item" style="flex-wrap:wrap;">${avgHtml}</div>
      </div>
      <div class="insight-card">
        <h4>创作活跃度</h4>
        <div class="insight-item"><span class="insight-label">文章作者</span><strong>${authors.size}</strong></div>
        <div class="insight-item"><span class="insight-label">最近更新月份</span><strong>${lastActive}</strong></div>
        <div class="insight-item"><span class="insight-label">总更新天数</span><strong>${stats.total_update_days ?? '—'}</strong></div>
        <div class="insight-item"><span class="insight-label">篇均字数 / 标签</span><strong>${derived.avgWord.toLocaleString()} 字 · ${derived.avgTag}</strong></div>
        <div class="insight-item"><span class="insight-label">标签种类</span><strong>文章 ${derived.articleTags} · 作品 ${derived.workTags}</strong></div>
        <div class="insight-item"><span class="insight-label">阅读总时长</span><strong>${derived.totalReadMins} 分钟 ≈ ${(derived.totalReadMins / 60).toFixed(1)} 小时</strong></div>
        <div class="insight-item"><span class="insight-label">站点版本</span><strong>${stats.version ?? '—'}</strong></div>
        <div class="insight-item"><span class="insight-label">数据快照</span><strong>${stats.last_updated_full ? new Date(stats.last_updated_full).toLocaleString() : '—'}</strong></div>
      </div>
    `;
  }

  // ==================== 渲染：页脚 ====================

  private renderFooter(): void {
    const footer = this.container?.querySelector('.stats-footer');
    if (!footer) return;
    const birth = CONFIG.SITE_BIRTH;
    const diff = Date.now() - birth.getTime();
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    footer.innerHTML = `<span>站点已运行 ${days}天${hours}小时${mins}分</span>`;
  }

  // ==================== 运行时间更新 ====================

  private startUptimeUpdater(): void {
    const footer = this.container?.querySelector('.stats-footer');
    if (!footer) return;
    const birth = CONFIG.SITE_BIRTH;
    const update = (): void => {
      const diff = Date.now() - birth.getTime();
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      const span = footer.querySelector('span:first-child');
      if (span) span.textContent = `站点运行 ${days}天${hours}小时${mins}分`;
    };
    update();
    if (this.uptimeInterval) clearInterval(this.uptimeInterval);
    this.uptimeInterval = window.setInterval(update, 60000);
  }

  // ==================== 主题色 ====================

  private getChartColors(): ChartColors {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      textColor: isDark ? '#eceef2' : '#2c2c2c',
      gridColor: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(44,44,44,0.09)',
      accent: '#ab4f57',
      muted: isDark ? '#a8abb6' : '#7c7a78',
      surface: isDark ? '#23232c' : '#fffdfb',
      border: isDark ? '#3f3f4b' : '#e8e2db',
      accentSoft: isDark ? 'rgba(171,79,87,0.16)' : 'rgba(171,79,87,0.1)',
    };
  }

  // ==================== 主题监听（统一走 themeController.onChange） ====================

  private setupThemeListener(): void {
    // 先清理旧的订阅（重复 init 场景）
    if (this.themeUnsubscribe) {
      this.themeUnsubscribe();
      this.themeUnsubscribe = null;
    }

    this.themeUnsubscribe = themeController.onChange(() => {
      if (this.initialized) {
        this.destroyCharts();
        this.renderCharts();
      }
    });
  }

  // ==================== 销毁图表 ====================

  private destroyCharts(): void {
    this.charts.forEach((ch) => ch?.destroy());
    this.charts = [];
  }

  // ==================== 销毁管理器 ====================

  destroy(): void {
    this.destroyCharts();

    if (this.themeUnsubscribe) {
      this.themeUnsubscribe();
      this.themeUnsubscribe = null;
    }

    if (this.uptimeInterval) {
      clearInterval(this.uptimeInterval);
      this.uptimeInterval = null;
    }

    this.initialized = false;
  }
}
