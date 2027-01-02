// /js/ui/page-entrance.ts
// PPT 式按元素平滑进场：页面切换不再是整块淡入，而是把页面拆成若干
// 关键视觉块（HTML 里标 data-ppt 的元素），按文档顺序逐块错峰登场。
//
// 两条路径，观感一致（同用 components.css 的 vt-el-in 运动曲线）：
// 1. 软导航（View Transitions）：在快照捕获前给每个视觉块分配独立的
//    view-transition-name（ppt-el-N），并注入一份逐块错峰的延迟样式表 ——
//    浏览器合成器驱动，转场期间真实 DOM 不渲染，动画必须发生在快照层。
// 2. 首屏（加载遮罩揭幕）：遮罩淡出前给视觉块加 .ppt-armed 布场
//    （隐藏 + 记录 --ppt-delay），揭幕后换成 .ppt-in，由 CSS 动画错峰播放。

const PPT_NAME_PREFIX = 'ppt-el-';
const PPT_STYLE_ID = 'ppt-vt-style';
/** 相邻两块进场的间隔（毫秒） */
const STAGGER_MS = 70;
/** 错峰步数上限：更靠后的块与最后一步同拍进场，避免长页面等待 */
const MAX_STAGGER_STEPS = 7;
/** 软导航下每块快照动画时长（与注入样式里的 animation 保持一致） */
const VT_EL_DURATION_MS = 450;
/** 首屏 .ppt-in 的动画时长（components.css 中同名规则） */
const FIRST_LOAD_DURATION_MS = 550;

const VT_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** 软导航时登记了 view-transition-name 的元素，转场结束后逐一摘除 */
let stagedElements: HTMLElement[] = [];
/** 首屏进场的清理定时器 */
let firstLoadCleanupTimer: ReturnType<typeof setTimeout> | undefined;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

function staggerDelay(index: number): number {
  return Math.min(index, MAX_STAGGER_STEPS) * STAGGER_MS;
}

function isVisible(el: HTMLElement): boolean {
  return !el.hidden && el.getClientRects().length > 0;
}

/**
 * 收集参与进场的视觉块：优先取 HTML 里显式标记的 [data-ppt]；
 * 页面没标记时兜底取 #router-view 的直接可见子元素。
 * 已被其他转场占用命名（如文章卡片展开的 article-expand）的元素跳过，
 * 一个元素只能有一个 view-transition-name。
 */
function collectTargets(): HTMLElement[] {
  const view = document.getElementById('router-view');
  if (!view) return [];

  const marked = Array.from(view.querySelectorAll<HTMLElement>('[data-ppt]'));
  const pool = marked.length > 0 ? marked : (Array.from(view.children) as HTMLElement[]);

  return pool.filter((el) => isVisible(el) && !el.style.viewTransitionName);
}

/**
 * 软导航布场：在 startViewTransition 回调内（DOM 已替换、新快照未捕获）调用。
 * 给每个目标挂唯一名并注入错峰延迟样式，浏览器随后按名拆出独立快照层。
 */
export function stageElementEntrance(): void {
  cleanupElementEntrance();

  const targets = collectTargets();
  if (targets.length === 0) return;
  stagedElements = targets;

  let css = '';
  targets.forEach((el, index) => {
    const name = `${PPT_NAME_PREFIX}${index}`;
    el.style.viewTransitionName = name;
    css += `::view-transition-new(${name}){animation:vt-el-in ${VT_EL_DURATION_MS}ms ${VT_EASING} both;animation-delay:${staggerDelay(index)}ms}`;
  });

  const style = document.createElement('style');
  style.id = PPT_STYLE_ID;
  style.textContent = css;
  document.head.appendChild(style);
}

/** 软导航收尾：摘除快照层命名，移除注入的延迟样式表 */
export function cleanupElementEntrance(): void {
  document.getElementById(PPT_STYLE_ID)?.remove();
  for (const el of stagedElements) {
    el.style.removeProperty('view-transition-name');
  }
  stagedElements = [];
}

/**
 * 首屏布场：加载遮罩还盖着页面时调用，给视觉块藏起来并记录各自延迟。
 * 无 JS（.ppt-armed 永远不会被加上）与 reduce 偏好下页面不受影响。
 */
export function armFirstLoadEntrance(): void {
  if (prefersReducedMotion()) return;

  const targets = collectTargets();
  targets.forEach((el, index) => {
    el.style.setProperty('--ppt-delay', `${staggerDelay(index)}ms`);
    el.classList.add('ppt-armed');
  });
}

/** 首屏揭幕：加载遮罩完全淡出后调用，各块按 --ppt-delay 自动错峰进场 */
export function playFirstLoadEntrance(): void {
  if (prefersReducedMotion()) return;

  const targets = document.querySelectorAll<HTMLElement>('.ppt-armed');
  if (targets.length === 0) return;

  window.clearTimeout(firstLoadCleanupTimer);
  targets.forEach((el) => {
    el.classList.remove('ppt-armed');
    el.classList.add('ppt-in');
  });

  // 动画收尾后释放：animation 的 backwards 填充会长期锁住 transform，
  // 且 --ppt-delay 留着会影响后续想用同名变量的场景
  const total =
    Math.min(targets.length - 1, MAX_STAGGER_STEPS) * STAGGER_MS + FIRST_LOAD_DURATION_MS;
  firstLoadCleanupTimer = setTimeout(() => {
    targets.forEach((el) => {
      el.classList.remove('ppt-in');
      el.style.removeProperty('--ppt-delay');
    });
  }, total + 100);
}
