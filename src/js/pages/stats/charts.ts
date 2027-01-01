// /js/pages/stats/charts.ts
// 所有图表的具体渲染逻辑，通过 registerChart 注册
//
// 选型原则：
//   · 类别多、名字长 → 横向条形（可排序、可读标签），不用饼图/环形图；
//     饼图只适合 ≤5 类且要看「整体占比」的场合，本项目 18 个作品标签、
//     13 种扩展名用它只会得到一堆辨认不出的碎片。
//   · 时间趋势 → 折线 + 面积，且补齐空缺月份，不然折线会跳过空白期误导。
//   · 分布 → 直方图柱间不留缝，与「分类比较」的柱状图在视觉上区分开。
//   · 每张卡片自带 readout 结论与 CDN 失败时的 HTML 条形榜降级。

import { registerChart } from './chart-registry.js';
import type { ChartColors, FallbackRow, StatsDataBundle } from './chart-registry.js';
import { Utils } from '/js/core/core.js';

// ==================== 调色板 ====================
// 统一用 accent 的单色阶，按数值深浅递进；不再给每张图配一套彩虹色。

const ACCENT = '#ab4f57';
const RAMP = [
  '#8c3d45',
  '#9d4750',
  '#ab4f57',
  '#bd6670',
  '#cd8189',
  '#dc9aa1',
  '#e7b2b7',
  '#f0c8cc',
];
/** 按排名取色：越靠前越深 */
const rampColor = (i: number, total: number): string =>
  RAMP[Math.min(RAMP.length - 1, Math.round((i / Math.max(1, total - 1)) * (RAMP.length - 1)))];
const alpha = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};
const fmt = (n: number): string => n.toLocaleString();

// ==================== 通用配置 ====================

/** 提示框外观：与站点卡片一致，且关掉色块（单数据集时纯属噪声） */
function tooltipBase(colors: ChartColors): Record<string, unknown> {
  return {
    backgroundColor: colors.surface,
    titleColor: colors.textColor,
    bodyColor: colors.textColor,
    borderColor: colors.border,
    borderWidth: 1,
    padding: 10,
    cornerRadius: 8,
    displayColors: false,
  };
}

/** Chart.js 全局字体与提示框外观（逐字段改，不整体覆盖 defaults 对象） */
function applyDefaults(colors: ChartColors, Chart: any): void {
  const d = Chart.defaults;
  if (!d) return;
  if (d.font) {
    d.font.family = 'inherit';
    d.font.size = 11;
  }
  d.color = colors.muted;
  if (d.plugins?.tooltip) Object.assign(d.plugins.tooltip, tooltipBase(colors));
  if (d.plugins?.legend) d.plugins.legend.display = false;
}

/** 所有图表共用的 options 骨架 */
function baseOptions(
  colors: ChartColors,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 520, easing: 'easeOutQuart' },
    interaction: { mode: 'nearest', intersect: false },
    plugins: { legend: { display: false }, tooltip: tooltipBase(colors) },
    ...extra,
  };
}

/** 横向条形图：适合长标签与排名，标签列固定宽度、数值列右对齐 */
function horizontalBarOptions(
  colors: ChartColors,
  total: number,
  valueLabel: (v: number) => string,
): Record<string, unknown> {
  return baseOptions(colors, {
    indexAxis: 'y',
    layout: { padding: { right: 12, top: 4, bottom: 4 } },
    scales: {
      x: {
        beginAtZero: true,
        grid: { color: colors.gridColor, drawTicks: false },
        border: { display: false },
        ticks: { color: colors.muted, precision: 0, maxTicksLimit: 6, padding: 6 },
      },
      y: {
        grid: { display: false },
        border: { display: false },
        ticks: { color: colors.textColor, font: { size: 11 }, padding: 8, autoSkip: false },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...tooltipBase(colors),
        callbacks: {
          label: (c: any) => {
            const v = Number(c.raw) || 0;
            const pct = total > 0 ? ((v / total) * 100).toFixed(1) : '0.0';
            return `${valueLabel(v)} · 占 ${pct}%`;
          },
        },
      },
    },
  });
}

/** 统一的条形数据集外观 */
function barDataset(values: number[], colors: string[] = []) {
  return {
    data: values,
    backgroundColor: colors.length ? colors : values.map((_, i) => rampColor(i, values.length)),
    hoverBackgroundColor: values.map(() => alpha(ACCENT, 0.82)),
    borderRadius: 4,
    borderSkipped: false as const,
    barPercentage: 0.72,
    categoryPercentage: 0.9,
  };
}

/** 从统计载荷或原始列表取 [{name, count}]，并按次数降序 */
function rankedTags(
  primary: { name: string; count: number }[] | undefined,
  collect: () => Map<string, number>,
  limit = 10,
): { name: string; count: number }[] {
  let rows = primary?.length
    ? [...primary]
    : Array.from(collect(), ([name, count]) => ({ name, count }));
  rows = rows.filter((r) => r.count > 0).sort((a, b) => b.count - a.count);
  return limit ? rows.slice(0, limit) : rows;
}

function fallbackRows(rows: { name: string; count: number }[], note?: string): FallbackRow[] {
  return rows.map((r) => ({ label: r.name, value: r.count, note }));
}

// ==================== 1. 文章发布趋势（全宽） ====================

/** 补齐首尾之间的所有月份；空缺月为 0，折线不再跨越空白期 */
function monthSeries(articles: StatsDataBundle['articlesList']): {
  keys: string[];
  values: number[];
} {
  const map = new Map<string, number>();
  for (const a of articles) {
    if (!a.date) continue;
    const d = new Date(a.date);
    if (isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    map.set(key, (map.get(key) || 0) + 1);
  }
  const present = [...map.keys()].sort();
  if (!present.length) return { keys: [], values: [] };

  const [sy, sm] = present[0].split('-').map(Number);
  const [ey, em] = present[present.length - 1].split('-').map(Number);
  const keys: string[] = [];
  let y = sy;
  let m = sm;
  // 上限保护：异常日期不让图表生成成千上万个点
  while ((y < ey || (y === ey && m <= em)) && keys.length < 120) {
    keys.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return { keys, values: keys.map((k) => map.get(k) || 0) };
}

const monthText = (key: string): string => `${key.slice(0, 4)}年${Number(key.slice(5))}月`;

registerChart({
  id: 'trendChart',
  title: '文章发布趋势',
  subtitle: '按月 · 含空白期',
  span: 'full',
  readout: (data) => {
    const { keys, values } = monthSeries(data.articlesList);
    const active = values.filter((v) => v > 0).length;
    const peak = Math.max(0, ...values);
    return `${fmt(values.reduce((a, b) => a + b, 0))} 篇 · ${active}/${keys.length} 个月有更新 · 峰值 ${peak} 篇`;
  },
  fallback: (data) => {
    const { keys, values } = monthSeries(data.articlesList);
    return keys
      .map((k, i) => ({ label: monthText(k), value: values[i] }))
      .filter((r) => r.value > 0);
  },
  render: ({ ctx, data, colors, Chart, register }) => {
    applyDefaults(colors, Chart);
    const { keys, values } = monthSeries(data.articlesList);

    // area 渐变：顶部 accent 半透明 → 底部全透明，比纯色填充更像趋势图
    const gradient = (c: any) => {
      const area = c.chart?.chartArea;
      if (!area) return colors.accentSoft;
      const g = c.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
      g.addColorStop(0, alpha(ACCENT, 0.28));
      g.addColorStop(1, alpha(ACCENT, 0.01));
      return g;
    };

    register(
      new Chart(ctx, {
        type: 'line',
        data: {
          labels: keys.map(monthText),
          datasets: [
            {
              label: '发布数',
              data: values,
              borderColor: colors.accent,
              backgroundColor: gradient,
              fill: true,
              tension: 0.32,
              borderWidth: 2,
              pointRadius: values.length > 24 ? 0 : 3,
              pointHoverRadius: 5,
              pointBackgroundColor: colors.accent,
              pointBorderColor: colors.surface,
              pointBorderWidth: 2,
            },
          ],
        },
        options: baseOptions(colors, {
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              ...tooltipBase(colors),
              callbacks: { label: (c: any) => `${c.raw} 篇` },
            },
          },
          scales: {
            y: {
              beginAtZero: true,
              grid: { color: colors.gridColor, drawTicks: false },
              border: { display: false },
              ticks: { color: colors.muted, precision: 0, padding: 8 },
            },
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: {
                color: colors.muted,
                autoSkip: true,
                maxTicksLimit: 12,
                maxRotation: 0,
                padding: 8,
                callback: (_v: unknown, i: number) => {
                  const key = keys[i];
                  if (!key) return '';
                  // 每年首月或首个刻度带年份，其余只留月份
                  return key.endsWith('-01') || i === 0
                    ? monthText(key)
                    : `${Number(key.slice(5))}月`;
                },
              },
            },
          },
        }),
      }),
    );
  },
});

// ==================== 2. 文章分类（横向条） ====================

registerChart({
  id: 'categoryChart',
  title: '文章分类',
  subtitle: '篇数 / 占比',
  readout: (data) => {
    const rows = rankedTags(
      data.statistics.article_categories,
      () => {
        const m = new Map<string, number>();
        for (const a of data.articlesList)
          if (a.category) m.set(a.category, (m.get(a.category) || 0) + 1);
        return m;
      },
      0,
    );
    return rows.length
      ? `${rows.length} 类 · 最多「${rows[0].name}」${rows[0].count} 篇`
      : '暂无数据';
  },
  fallback: (data) =>
    fallbackRows(rankedTags(data.statistics.article_categories, () => new Map(), 0)),
  render: ({ ctx, data, colors, Chart, register }) => {
    applyDefaults(colors, Chart);
    const rows = rankedTags(
      data.statistics.article_categories,
      () => {
        const m = new Map<string, number>();
        for (const a of data.articlesList)
          if (a.category) m.set(a.category, (m.get(a.category) || 0) + 1);
        return m;
      },
      0,
    );
    const total = rows.reduce((s, r) => s + r.count, 0);
    register(
      new Chart(ctx, {
        type: 'bar',
        data: {
          labels: rows.map((r) => r.name),
          datasets: [barDataset(rows.map((r) => r.count))],
        },
        options: horizontalBarOptions(colors, total, (v) => `${v} 篇`),
      }),
    );
  },
});

// ==================== 3. 热门文章标签（横向条 TOP10） ====================

registerChart({
  id: 'articleTagsChart',
  title: '热门文章标签',
  subtitle: 'TOP 10 · 引用次数',
  readout: (data) => {
    const all = rankedTags(data.statistics.article_tags, () => new Map(), 0);
    return all.length
      ? `${all.length} 种标签 · 最高「${all[0].name}」${all[0].count} 次`
      : '暂无数据';
  },
  fallback: (data) => fallbackRows(rankedTags(data.statistics.article_tags, () => new Map())),
  render: ({ ctx, data, colors, Chart, register }) => {
    applyDefaults(colors, Chart);
    const rows = rankedTags(data.statistics.article_tags, () => {
      const m = new Map<string, number>();
      for (const a of data.articlesList)
        for (const t of a.tags || []) m.set(t, (m.get(t) || 0) + 1);
      return m;
    });
    const total = rows.reduce((s, r) => s + r.count, 0);
    register(
      new Chart(ctx, {
        type: 'bar',
        data: { labels: rows.map((r) => r.name), datasets: [barDataset(rows.map((r) => r.count))] },
        options: horizontalBarOptions(colors, total, (v) => `${v} 次`),
      }),
    );
  },
});

// ==================== 4. 作品标签（横向条 TOP10，原环形图） ====================

registerChart({
  id: 'workTagsChart',
  title: '作品标签',
  subtitle: 'TOP 10 · 使用次数',
  readout: (data) => {
    const all = rankedTags(data.statistics.work_tags, () => new Map(), 0);
    return all.length ? `${all.length} 类 · 展示前 ${Math.min(10, all.length)} 类` : '暂无数据';
  },
  fallback: (data) => fallbackRows(rankedTags(data.statistics.work_tags, () => new Map())),
  render: ({ ctx, data, colors, Chart, register }) => {
    applyDefaults(colors, Chart);
    const rows = rankedTags(data.statistics.work_tags, () => {
      const m = new Map<string, number>();
      for (const w of data.worksList)
        for (const t of Utils.getTags(w)) m.set(t, (m.get(t) || 0) + 1);
      return m;
    });
    const total = rows.reduce((s, r) => s + r.count, 0);
    register(
      new Chart(ctx, {
        type: 'bar',
        data: { labels: rows.map((r) => r.name), datasets: [barDataset(rows.map((r) => r.count))] },
        options: horizontalBarOptions(colors, total, (v) => `${v} 次`),
      }),
    );
  },
});

// ==================== 5. 文章字数分布（直方图） ====================

const WORD_BUCKETS = ['<500', '500–999', '1000–1999', '2000–4999', '5000–9999', '≥10000'];
function wordHistogram(articles: StatsDataBundle['articlesList']): number[] {
  const counts = new Array(WORD_BUCKETS.length).fill(0);
  for (const a of articles) {
    const w = a.word_count || 0;
    if (w <= 0) continue;
    if (w < 500) counts[0]++;
    else if (w < 1000) counts[1]++;
    else if (w < 2000) counts[2]++;
    else if (w < 5000) counts[3]++;
    else if (w < 10000) counts[4]++;
    else counts[5]++;
  }
  return counts;
}

registerChart({
  id: 'wordHistogramChart',
  title: '文章字数分布',
  subtitle: '区间密度',
  readout: (data) => {
    const counts = wordHistogram(data.articlesList);
    const peak = counts.indexOf(Math.max(0, ...counts));
    const avg = data.statistics.average_article_word_count ?? 0;
    // 说「峰值区间」而不是「集中在」：分布可能两极分化，峰值不等于多数
    return counts.some((c) => c > 0)
      ? `峰值 ${WORD_BUCKETS[peak]} 字（${counts[peak]} 篇）${avg ? ` · 篇均 ${fmt(avg)} 字` : ''}`
      : '暂无数据';
  },
  fallback: (data) =>
    wordHistogram(data.articlesList).map((v, i) => ({ label: WORD_BUCKETS[i], value: v })),
  render: ({ ctx, data, colors, Chart, register }) => {
    applyDefaults(colors, Chart);
    const counts = wordHistogram(data.articlesList);
    register(
      new Chart(ctx, {
        type: 'bar',
        data: {
          labels: WORD_BUCKETS,
          datasets: [
            {
              ...barDataset(
                counts,
                counts.map((_, i) => rampColor(i, counts.length)),
              ),
              // 直方图：柱间不留缝，与「分类比较」的条形图区分
              barPercentage: 1,
              categoryPercentage: 1,
              borderRadius: 0,
            },
          ],
        },
        options: baseOptions(colors, {
          plugins: {
            legend: { display: false },
            tooltip: {
              ...tooltipBase(colors),
              callbacks: { label: (c: any) => `${c.raw} 篇文章` },
            },
          },
          scales: {
            y: {
              beginAtZero: true,
              grid: { color: colors.gridColor, drawTicks: false },
              border: { display: false },
              ticks: { color: colors.muted, precision: 0, padding: 8 },
            },
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: {
                color: colors.muted,
                maxRotation: 0,
                autoSkip: false,
                padding: 6,
                font: { size: 10 },
              },
            },
          },
        }),
      }),
    );
  },
});

// ==================== 6. 作品年份分布 ====================

function worksByYear(works: StatsDataBundle['worksList']): { year: number; count: number }[] {
  const m = new Map<number, number>();
  for (const w of works) {
    if (!w.date) continue;
    const y = new Date(w.date as string).getFullYear();
    if (!isNaN(y)) m.set(y, (m.get(y) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([year, count]) => ({ year, count }));
}

registerChart({
  id: 'worksYearChart',
  title: '作品年份分布',
  subtitle: '按年份',
  readout: (data) => {
    const rows = worksByYear(data.worksList);
    return rows.length
      ? `${rows[0].year}–${rows[rows.length - 1].year} · 共 ${fmt(rows.reduce((s, r) => s + r.count, 0))} 个`
      : '暂无数据';
  },
  fallback: (data) =>
    worksByYear(data.worksList).map((r) => ({ label: String(r.year), value: r.count })),
  render: ({ ctx, data, colors, Chart, register }) => {
    applyDefaults(colors, Chart);
    const rows = worksByYear(data.worksList);
    register(
      new Chart(ctx, {
        type: 'bar',
        data: {
          labels: rows.map((r) => r.year),
          datasets: [barDataset(rows.map((r) => r.count))],
        },
        options: baseOptions(colors, {
          plugins: {
            legend: { display: false },
            tooltip: {
              ...tooltipBase(colors),
              callbacks: { label: (c: any) => `${c.raw} 个作品` },
            },
          },
          scales: {
            y: {
              beginAtZero: true,
              grid: { color: colors.gridColor, drawTicks: false },
              border: { display: false },
              ticks: { color: colors.muted, precision: 0, padding: 8 },
            },
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: { color: colors.muted, padding: 6 },
            },
          },
        }),
      }),
    );
  },
});

// ==================== 7. 代码资产构成（全宽，合并原两张饼图） ====================

interface CodeRow {
  name: string;
  lines: number;
  files: number;
}
function codeRows(data: StatsDataBundle): CodeRow[] {
  return (data.codeAnalysis.by_extension || [])
    .map((e) => ({
      name: e.extension === 'no_extension' ? '无后缀' : e.extension,
      lines: e.non_empty_lines ?? e.total_lines ?? 0,
      files: e.count ?? 0,
    }))
    .sort((a, b) => b.lines - a.lines);
}

registerChart({
  id: 'codeCompositionChart',
  title: '代码资产构成',
  subtitle: '非空行 · 悬停看文件数',
  span: 'full',
  readout: (data) => {
    const code = data.codeAnalysis;
    return `${fmt(code.total_files ?? 0)} 个文件 · ${fmt(code.non_empty_lines ?? 0)} 非空行 · ${(data.codeAnalysis.by_extension || []).length} 种扩展名`;
  },
  fallback: (data) =>
    codeRows(data).map((r) => ({ label: r.name, value: r.lines, note: `${r.files} 文件` })),
  render: ({ ctx, data, colors, Chart, register }) => {
    applyDefaults(colors, Chart);
    const rows = codeRows(data);
    const total = rows.reduce((s, r) => s + r.lines, 0);
    register(
      new Chart(ctx, {
        type: 'bar',
        data: {
          labels: rows.map((r) => r.name),
          datasets: [barDataset(rows.map((r) => r.lines))],
        },
        options: baseOptions(colors, {
          indexAxis: 'y',
          layout: { padding: { right: 12 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              ...tooltipBase(colors),
              callbacks: {
                label: (c: any) => {
                  const row = rows[c.dataIndex];
                  const pct = total > 0 ? ((row.lines / total) * 100).toFixed(1) : '0.0';
                  return [`${fmt(row.lines)} 非空行 · 占 ${pct}%`, `${row.files} 个文件`];
                },
              },
            },
          },
          scales: {
            x: {
              beginAtZero: true,
              grid: { color: colors.gridColor, drawTicks: false },
              border: { display: false },
              ticks: {
                color: colors.muted,
                maxTicksLimit: 6,
                padding: 6,
                callback: (v: any) => fmt(Number(v)),
              },
            },
            y: {
              grid: { display: false },
              border: { display: false },
              ticks: { color: colors.textColor, autoSkip: false, padding: 8, font: { size: 11 } },
            },
          },
        }),
      }),
    );
  },
});
