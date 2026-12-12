// /js/pages/gallery.ts
//
// 全宽瀑布流图库的独立入口。页面刻意不加载 main.js，因此没有导航栏、页脚、
// 侧边栏、播放器与加载遮罩，也不会被 SPA 路由接管，更不会加载全站搜索；
// 只复用主站的设计变量、全站 Tooltip，以及「点击时才懒加载」的图片查看器模块。
//
// 搜索是这一页自己的逻辑：只读 /json/gallery.json，按标题 / 备注 / 日期 / 标签
// 本地过滤，不调用 Pagefind、不 import site-search.ts、不注册 Ctrl/Cmd + K，
// 状态写在独立的 ?gq= 参数里。搜索栏放在 <header>（全站索引标注挂在
// <main>），所以这些控件也不会被收进全站索引。两套搜索互不干扰。
//
// 布局分三步，目标是「自适应铺满、底部不留大空洞」：
//   1. 算出每张图的宽高比（JSON 给 width/height 最省事，缺失才发一次图片探测）；
//   2. 按「估算高度从大到小」依次投进当前最矮的列（LPT 调度），
//      比按数据顺序投放更不容易出现某列一枝独秀；列内仍保持 JSON 顺序；
//   3. 把较矮列的卡片等比放大一点点（object-fit: cover 轻微裁切），
//      让所有列底部尽量齐平。放大上限 1.22 倍，避免明显裁掉画面。
// 列数随容器宽度分档，且不超过 ceil(图片数 / 2)，保证每列至少约 2 张。
// 列数不变时只更新高度、不重排 DOM，图片节点全程复用、不重复请求。
//
// 图片分两档：瀑布流里的预览图向图床要「中等图」，规则是在文件名与扩展名之间
// 插一段 .md（xxx.png -> xxx.md.png）。完整的原图只在点开查看器时才请求，
// 查看器的胶片条则继续复用中等图。若某张图没有中等版本，预览会退回原图。

import type { ImageItem } from '/js/ui/image-viewer.js';
import { initTooltips, hideTooltips } from '/js/ui/tooltip.js';

type ImageViewerModule = typeof import('/js/ui/image-viewer.js');
type ImageViewerClass = ImageViewerModule['ImageViewer'];

/** 主题读取不引 core.ts，避免首屏拖入主包（与主站 CONFIG.STORAGE_KEYS.THEME_MODE 一致） */
const THEME_MODE_KEY = 'settings_theme_mode';
const DATA_URL = '/json/gallery.json';
/** 搜索词只写这个参数，不碰主站列表页的 q / field / sort */
const SEARCH_PARAM = 'gq';
/** 图片尺寸探测失败时的兜底比例（正方形），保证布局不塌 */
const FALLBACK_RATIO = 1;
const PROBE_TIMEOUT = 4000;
/** 列底对齐时允许的最大拉伸倍率：超过就宁可留一点差，也不把图裁得过狠 */
const MAX_STRETCH = 1.22;
/** 只对这些图片后缀插 .md；查询串、锚点和其余 URL 原样不动 */
const IMAGE_EXT = /\.(?:jpe?g|png|webp|gif|avif|bmp|svg)$/i;

/**
 * 图床中等图的 URL：在文件名与扩展名之间插一段 `.md`。
 *
 * 只改路径的最后一段，`?query` / `#hash` 原样保留；已经是 `.md.xxx`、
 * 没有扩展名、或不是图片后缀时原样返回，保证重复调用幂等。
 */
export function mediumImageUrl(raw: string): string {
  const hashAt = raw.indexOf('#');
  const hash = hashAt >= 0 ? raw.slice(hashAt) : '';
  const head = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
  const queryAt = head.indexOf('?');
  const query = queryAt >= 0 ? head.slice(queryAt) : '';
  const path = queryAt >= 0 ? head.slice(0, queryAt) : head;

  const slash = path.lastIndexOf('/');
  const name = path.slice(slash + 1);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return raw;

  const ext = name.slice(dot);
  if (!IMAGE_EXT.test(ext)) return raw;
  const stem = name.slice(0, dot);
  if (/\.md$/i.test(stem)) return raw;
  return `${path.slice(0, slash + 1)}${stem}.md${ext}${query}${hash}`;
}

interface GalleryItem {
  id?: string;
  url: string;
  title: string;
  description?: string;
  date?: string;
  width?: number;
  height?: number;
  tags?: string[];
}

interface GalleryData {
  updated?: string;
  items: GalleryItem[];
}

const grid = document.querySelector<HTMLElement>('#gallery-grid');
// 不能叫 status：DOM lib 里已有全局 window.status，会触发 TS2451 重复声明
const statusEl = document.querySelector<HTMLElement>('#gallery-status');
const countEl = document.querySelector<HTMLElement>('#gallery-count');
const searchBar = document.querySelector<HTMLElement>('#gallery-search');
const searchInput = document.querySelector<HTMLInputElement>('#gallery-search-input');
const searchClear = document.querySelector<HTMLButtonElement>('#gallery-search-clear');
const hintText = document.querySelector<HTMLElement>('#gallery-search-hint-text');

/** 卡片 DOM、图片容器与比例一一对应，重排时只移动节点，不重新请求图片 */
const cards: HTMLElement[] = [];
const medias: HTMLElement[] = [];
const ratios: number[] = [];
let columns: HTMLElement[] = [];
/** 每列里放的是 cards 的下标，按投放顺序记录 */
let buckets: number[][] = [];
let columnCount = -1;
let lastWidth = -1;

/** 传给主站图片查看器的数据，顺序与 JSON / 卡片下标严格一致 */
let viewerItems: ImageItem[] = [];
let viewerClassPromise: Promise<ImageViewerClass> | null = null;

/** 每条图片的可搜索文本，下标与 cards / viewerItems 严格一致 */
const searchIndex: string[] = [];
/** 当前命中的卡片下标（原始下标）。瀑布流只排这些卡片，未命中的不进 DOM */
let visibleIndices: number[] = [];

interface StatusAction {
  label: string;
  onClick: () => void;
}

function setStatus(title: string, detail: string, action?: StatusAction): void {
  if (!statusEl) return;
  statusEl.replaceChildren();
  const heading = document.createElement('span');
  heading.className = 'gallery-status__title';
  heading.textContent = title;
  const body = document.createElement('span');
  body.textContent = detail;
  statusEl.append(heading, body);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gallery-status__action';
    button.textContent = action.label;
    button.addEventListener('click', action.onClick, { once: true });
    statusEl.append(button);
  }
  statusEl.hidden = false;
}

function clearStatus(): void {
  if (statusEl) statusEl.hidden = true;
}

function formatDate(raw: string): string {
  // 2026-11-08 -> 2026.11.08；其它写法原样展示（target 是 ES2020，不用 replaceAll）
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw.replace(/-/g, '.') : raw;
}

/** 按需加载主站的图片查看器模块；首次点击后才发请求，之后复用缓存 */
function loadViewerClass(): Promise<ImageViewerClass> {
  if (!viewerClassPromise) {
    viewerClassPromise = import('/js/ui/image-viewer.js')
      .then((mod) => mod.ImageViewer)
      .catch((err) => {
        viewerClassPromise = null;
        throw err;
      });
  }
  return viewerClassPromise;
}

/** JSON 没给宽高时，用一次带超时的图片探测拿到真实比例；中等图缺失时退回原图 */
function probeRatio(url: string, backup?: string): Promise<number> {
  return new Promise((resolve) => {
    const probe = new Image();
    let settled = false;
    let triedBackup = false;
    const finish = (ratio: number): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      probe.onload = null;
      probe.onerror = null;
      resolve(ratio > 0 && Number.isFinite(ratio) ? ratio : FALLBACK_RATIO);
    };
    const timer = window.setTimeout(() => finish(FALLBACK_RATIO), PROBE_TIMEOUT);
    probe.onload = () => finish(probe.naturalWidth / probe.naturalHeight);
    probe.onerror = () => {
      if (!triedBackup && backup && backup !== url) {
        triedBackup = true;
        probe.src = backup;
        return;
      }
      finish(FALLBACK_RATIO);
    };
    probe.src = url;
  });
}

async function resolveRatios(items: GalleryItem[]): Promise<number[]> {
  return Promise.all(
    items.map((item) => {
      if (item.width && item.height && item.width > 0 && item.height > 0) {
        return Promise.resolve(item.width / item.height);
      }
      return probeRatio(mediumImageUrl(item.url), item.url);
    }),
  );
}

function makeCard(
  item: GalleryItem,
  preview: string,
  ratio: number,
  index: number,
): { card: HTMLElement; media: HTMLElement } {
  const card = document.createElement('article');
  card.className = 'gallery-card';
  card.tabIndex = 0;
  card.dataset.index = String(index);
  card.setAttribute('role', 'button');
  card.setAttribute('data-tooltip', '点击查看大图');
  if (item.id) card.dataset.id = item.id;

  const media = document.createElement('div');
  media.className = 'gallery-card__media';
  // 提前占好高度：图片加载前后盒高一致，瀑布流不会跳动
  media.style.aspectRatio = String(ratio);

  const img = document.createElement('img');
  img.alt = item.title || '图库图片';
  img.loading = 'lazy';
  img.decoding = 'async';
  const markLoaded = (): void => img.classList.add('is-loaded');
  const markBroken = (): void => card.classList.add('is-broken');
  /** 图床没有中等版本时退回完整图，别让卡片变成一块空白 */
  const fallbackToFull = (): void => {
    if (img.dataset.fullFallback) {
      markBroken();
      return;
    }
    img.dataset.fullFallback = '1';
    img.src = item.url;
  };
  img.addEventListener('load', markLoaded);
  img.addEventListener('error', fallbackToFull);
  img.src = preview;
  if (img.complete) {
    if (img.naturalWidth > 0) markLoaded();
    else fallbackToFull();
  }
  media.appendChild(img);

  const overlay = document.createElement('div');
  overlay.className = 'gallery-card__overlay';

  const title = document.createElement('h2');
  title.className = 'gallery-card__title';
  title.textContent = item.title || '未命名';
  overlay.appendChild(title);

  if (item.description) {
    const desc = document.createElement('p');
    desc.className = 'gallery-card__desc';
    desc.textContent = item.description;
    overlay.appendChild(desc);
  }

  const meta = document.createElement('div');
  meta.className = 'gallery-card__meta';
  if (item.date) {
    const time = document.createElement('time');
    time.dateTime = item.date;
    time.textContent = formatDate(item.date);
    meta.appendChild(time);
  }
  for (const tag of (item.tags ?? []).slice(0, 3)) {
    const chip = document.createElement('span');
    chip.className = 'gallery-card__tag';
    chip.textContent = tag;
    meta.appendChild(chip);
  }
  if (meta.childElementCount > 0) overlay.appendChild(meta);

  const view = document.createElement('span');
  view.className = 'gallery-card__view';
  view.setAttribute('aria-hidden', 'true');
  view.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6"/></svg>';

  // 无障碍：让读屏软件把整张卡片当作一个可聚焦、可激活的图文单元
  card.setAttribute(
    'aria-label',
    [item.title, item.description, item.date, '点击放大查看'].filter(Boolean).join('，'),
  );
  card.append(media, overlay, view);
  return { card, media };
}

/** 列数只跟容器宽度有关；分档让窄屏也有 2 列，超宽屏最多 6 列 */
function columnsFor(width: number): number {
  if (width < 640) return 2;
  if (width < 1024) return 3;
  if (width < 1440) return 4;
  if (width < 1920) return 5;
  return 6;
}

function readGap(): number {
  if (!grid) return 8;
  const value = Number.parseFloat(getComputedStyle(grid).columnGap);
  return Number.isFinite(value) ? value : 8;
}

/** LPT：先放最"高"的图，再让小图去补空，列底比按原顺序投放更齐 */
function assign(width: number, count: number): number[][] {
  const gap = readGap();
  const colWidth = (width - gap * (count - 1)) / count;
  // 只排当前命中的卡片；未命中的不进 DOM，图片节点仍留在内存里复用
  const order = visibleIndices.slice();
  // 降序：先放最高的图（LPT），小图留到最后去补空
  order.sort((a, b) => colWidth / ratios[b] - colWidth / ratios[a]);

  const result: number[][] = Array.from({ length: count }, () => []);
  const heights = new Array<number>(count).fill(0);
  for (const index of order) {
    let target = 0;
    for (let i = 1; i < count; i += 1) {
      if (heights[i] < heights[target]) target = i;
    }
    result[target].push(index);
    heights[target] += colWidth / ratios[index] + gap;
  }
  // 列内恢复 JSON 顺序，读屏与视觉顺序仍与数据一致
  for (const bucket of result) bucket.sort((a, b) => a - b);
  return result;
}

/** 把较矮列整体等比放大一点，让列底尽量齐平（cover 只做轻微裁切） */
function applyHeights(width: number, count: number): void {
  const gap = readGap();
  const colWidth = (width - gap * (count - 1)) / count;
  const base = ratios.map((ratio) => colWidth / ratio);
  const gaps = buckets.map((bucket) => gap * Math.max(0, bucket.length - 1));
  const net = buckets.map((bucket, c) => bucket.reduce((sum, i) => sum + base[i], 0) + gaps[c]);
  const target = Math.max(...net);

  buckets.forEach((bucket, c) => {
    const ownGaps = gaps[c];
    const ownNet = net[c] - ownGaps;
    const wanted = target - ownGaps;
    const scale = Math.min(MAX_STRETCH, Math.max(1, wanted / ownNet));
    for (const i of bucket) {
      const media = medias[i];
      const finalHeight = base[i] * scale;
      media.style.aspectRatio = 'auto';
      media.style.height = `${finalHeight.toFixed(2)}px`;
      // 极矮的卡片实在塞不下两行简介，浮层精简成「标题 + 日期」；
      // 阈值定得低，避免窄屏下大多数卡片都被误判
      cards[i].classList.toggle('is-short', finalHeight < 170);
    }
  });
}

/** 舞台的内容宽度（扣掉左右留白）。用父容器算，避免被网格自身的 max-width 影响 */
function availableWidth(): number {
  const stage = grid?.parentElement;
  if (!stage) return grid?.clientWidth ?? 0;
  const style = getComputedStyle(stage);
  const padding =
    (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
  return stage.clientWidth - padding;
}

function layout(): void {
  if (!grid || cards.length === 0 || visibleIndices.length === 0) return;
  const available = availableWidth();
  if (available <= 0 || available === lastWidth) return;
  lastWidth = available;

  // 全量时沿用「每列至少约 2 张」避免底部空洞，首屏列数保持原样；
  // 筛选后命中很少时改成「每张一列」，让两三张结果横向排开，
  // 而不是缩成一竖条留半屏空白。上限仍受宽度档位约束，网格限宽照旧收住。
  const wanted = columnsFor(available);
  const filtered = visibleIndices.length !== cards.length;
  const count = filtered
    ? Math.min(wanted, Math.max(1, visibleIndices.length))
    : Math.min(wanted, Math.max(1, Math.ceil(cards.length / 2)));

  // 命中结果少时，网格收到「正常列宽 × 列数」并居中，而不是把卡片拉伸铺满整行。
  // 否则筛出 2 张图会变成一张 1100+px 宽的巨图（§3.3：内容按自身尺寸排布）。
  const gap = readGap();
  const idealColumn = (available - gap * (wanted - 1)) / wanted;
  const gridWidth = Math.min(available, idealColumn * count + gap * (count - 1));
  grid.style.maxWidth = `${gridWidth.toFixed(2)}px`;

  if (count !== columnCount) {
    columnCount = count;
    buckets = assign(gridWidth, count);
    columns = Array.from({ length: count }, () => {
      const el = document.createElement('div');
      el.className = 'gallery-column';
      return el;
    });
    buckets.forEach((bucket, c) => {
      for (const i of bucket) columns[c].appendChild(cards[i]);
    });
    grid.replaceChildren(...columns);
  }
  applyHeights(gridWidth, count);
}

/** 跟随主站主题（不加载主站脚本，只读同一个 localStorage 键） */
function syncTheme(): void {
  const apply = (): void => {
    let mode: string | null = null;
    try {
      mode = localStorage.getItem(THEME_MODE_KEY);
    } catch {
      // 隐私模式下 localStorage 可能不可用，按系统偏好处理
    }
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const dark = mode === 'dark' || ((!mode || mode === 'auto') && systemDark);
    if (dark) document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
  };
  apply();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
}

function watchResize(): void {
  if (!grid) return;
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => layout()).observe(grid);
  } else {
    window.addEventListener('resize', layout, { passive: true });
  }
}

/** 卡片点击 / 回车 / 空格统一走主站图片查看器 */
function bindViewerEvents(): void {
  if (!grid) return;

  const cardFromEvent = (e: Event): HTMLElement | null => {
    const target = e.target instanceof Element ? e.target : null;
    const card = target?.closest<HTMLElement>('.gallery-card');
    return card && grid.contains(card) ? card : null;
  };

  const openFromCard = (card: HTMLElement): void => {
    const index = Number(card.dataset.index);
    // 用「在命中集合里的位置」打开查看器，左右翻页不会跳到被筛掉的图片
    const position = visibleIndices.indexOf(index);
    if (!Number.isInteger(index) || position < 0 || position >= viewerItems.length) return;
    void openViewer(position, card);
  };

  grid.addEventListener('click', (e) => {
    const card = cardFromEvent(e);
    if (card) openFromCard(card);
  });

  grid.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = cardFromEvent(e);
    if (!card) return;
    e.preventDefault();
    openFromCard(card);
  });
}

async function openViewer(position: number, card: HTMLElement): Promise<void> {
  hideTooltips();
  try {
    const ViewerClass = await loadViewerClass();
    const img = card.querySelector('img');
    const originRect = img?.getBoundingClientRect() ?? card.getBoundingClientRect();
    const visibleItems = visibleIndices.map((i) => viewerItems[i]);
    new ViewerClass(visibleItems, position, { originRect, loop: true });
  } catch (err) {
    console.warn('[Gallery] 图片查看器加载失败:', err);
  }
}

/** 一条图片的检索文本：标题 / 备注 / 日期（含展示格式）/ 标签 */
function searchableText(item: GalleryItem): string {
  const bits = [
    item.title,
    item.description,
    item.date,
    item.date ? formatDate(item.date) : '',
    ...(item.tags ?? []),
  ];
  return bits.filter(Boolean).join(' ').toLowerCase();
}

/** 数据为空或加载失败时，把搜索栏一起收起来（没有内容的搜索框没有意义） */
function hideSearch(): void {
  if (searchBar) searchBar.hidden = true;
}

function syncSearchUrl(query: string): void {
  try {
    const url = new URL(window.location.href);
    if (query) url.searchParams.set(SEARCH_PARAM, query);
    else url.searchParams.delete(SEARCH_PARAM);
    const next = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    // replaceState 不产生历史记录，刷新或分享链接时能保留搜索词
    if (next !== current) window.history.replaceState(null, '', next);
  } catch {
    // file:// 预览或隐私模式下可能不可用，筛选本身不受影响
  }
}

function clearSearch(): void {
  if (!searchInput) return;
  searchInput.value = '';
  applySearch('');
  searchInput.focus();
}

/** 多个词用空格分隔、全部命中才算；中文按子串匹配，不做分词 */
function applySearch(query: string, syncUrl = true): void {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  visibleIndices = searchIndex
    .map((text, i) => ({ text, i }))
    .filter(({ text }) => terms.every((term) => text.includes(term)))
    .map(({ i }) => i);

  if (searchClear) searchClear.hidden = query.length === 0;
  if (hintText) {
    hintText.textContent = terms.length ? `找到 ${visibleIndices.length} 张` : '只搜图库里的图片';
  }
  if (syncUrl) syncSearchUrl(query);

  if (visibleIndices.length === 0) {
    grid?.replaceChildren();
    setStatus('没有找到匹配的图片', '换个词试试，或者清空搜索看全部。', {
      label: '清空搜索',
      onClick: clearSearch,
    });
  } else {
    clearStatus();
  }

  // 命中集合变了，列数与列高都要重算；强制重排但复用卡片节点
  columnCount = -1;
  lastWidth = -1;
  layout();
}

function bindSearchEvents(): void {
  const input = searchInput;
  if (!input) return;

  input.addEventListener('input', () => applySearch(input.value));
  searchClear?.addEventListener('click', clearSearch);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && input.value) {
      event.preventDefault();
      clearSearch();
    }
  });

  // 只用 / 聚焦，刻意不占 Ctrl/Cmd + K —— 那是主站全站搜索的快捷键。
  // 本页不加载 main.js，两套搜索因此不会抢同一个手势。
  window.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLElement) {
      if (target.isContentEditable) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    }
    event.preventDefault();
    input.focus();
    input.select();
  });
}

async function init(): Promise<void> {
  syncTheme();
  initTooltips();
  bindViewerEvents();
  bindSearchEvents();
  if (!grid) return;
  setStatus('正在整理图片…', '正在读取 /json/gallery.json');

  let data: GalleryData;
  try {
    const res = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = (await res.json()) as GalleryData;
  } catch (err) {
    hideSearch();
    setStatus('图库数据没能加载', `检查 ${DATA_URL} 是否存在、是否为合法 JSON。${String(err)}`);
    return;
  }

  const items = Array.isArray(data.items) ? data.items.filter((it) => it && it.url) : [];
  if (items.length === 0) {
    hideSearch();
    clearStatus();
    if (countEl) countEl.textContent = '共 0 张';
    setStatus('图库还是空的', `往 ${DATA_URL} 的 items 里加几条图片信息就会出现在这里。`);
    return;
  }

  const resolved = await resolveRatios(items);
  viewerItems = items.map((item) => {
    const caption = [item.title, item.description].filter(Boolean).join(' · ');
    return {
      src: item.url, // 完整图：只在打开查看器时请求
      alt: caption || '图库图片',
      title: caption,
      thumb: mediumImageUrl(item.url), // 胶片条复用已经下过的中等图
    };
  });
  items.forEach((item, index) => {
    ratios.push(resolved[index]);
    searchIndex.push(searchableText(item));
    const { card, media } = makeCard(item, mediumImageUrl(item.url), resolved[index], index);
    cards.push(card);
    medias.push(media);
  });

  if (countEl) countEl.textContent = `共 ${items.length} 张`;
  // 支持 ?gq= 直接带词进入；首次不写 URL，避免把空参数塞进地址栏
  const initialQuery = new URL(window.location.href).searchParams.get(SEARCH_PARAM) ?? '';
  if (searchInput) searchInput.value = initialQuery;
  applySearch(initialQuery, false);
  watchResize();
  // 首帧可能还没拿到 clientWidth（字体/布局未稳），补一次校正
  requestAnimationFrame(layout);
}

void init();
