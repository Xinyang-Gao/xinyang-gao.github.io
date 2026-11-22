// /js/ui/logo-handoff.ts
// 品牌 LOGO 的统一加载与「交接」动画。
//
// 三处载体共用同一份 SVG：欢迎遮罩、首页标题 [LOGO]'s Website、导航栏槽位。
//   · getBrandSvg() 只发一次请求，之后各处克隆同一份静态实心 SVG，
//     所以交接时「飞过去的」和「落位后显示的」完全是同一个图形。
//   · flyBrand() 用 FLIP：克隆源元素 → 固定定位在源的视觉位置 →
//     以非线性曲线平移缩放至目标位置 → 目标真 LOGO 淡入接管 → 移除克隆。
//
// 动画由 CSS 变量控制缩放后的颜色继承（currentColor），不依赖 svg-draw-animation。

export const BRAND_SVG_SRC = '/assets/svg/GaoXinYang.svg';
export const BRAND_VIEWBOX = '0 0 3355 1050';

let masterPromise: Promise<SVGSVGElement | null> | null = null;

/**
 * 取品牌 SVG 母版（静态实心）。
 * 源 SVG 只有 width/height 没有 viewBox：去掉固定尺寸后必须补 viewBox，
 * 否则 3355×1050 的路径坐标会按 CSS 像素原样绘制，直接溢出屏幕。
 */
export function getBrandSvg(): Promise<SVGSVGElement | null> {
  if (masterPromise) return masterPromise;
  masterPromise = (async () => {
    try {
      const res = await fetch(BRAND_SVG_SRC, { cache: 'force-cache' });
      if (!res.ok) return null;
      const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
      const svg = doc.documentElement;
      if (svg.localName !== 'svg' || doc.querySelector('parsererror')) return null;

      svg.setAttribute('class', 'brand-svg');
      svg.setAttribute('viewBox', BRAND_VIEWBOX);
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      svg.setAttribute('aria-hidden', 'true');
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      svg.querySelectorAll('path').forEach((path) => {
        path.setAttribute('fill', 'currentColor');
        path.setAttribute('stroke', 'none');
      });
      return svg as unknown as SVGSVGElement;
    } catch (error) {
      console.warn('[LogoHandoff] 品牌 SVG 未就绪：', error);
      return null;
    }
  })();
  return masterPromise;
}

/** 幂等挂载：容器内已有 .brand-svg 时直接复用（遮罩、页面管理器可能先后调用） */
export async function mountStaticBrand(
  container: HTMLElement,
  extraClass = '',
): Promise<SVGSVGElement | null> {
  const existing = container.querySelector<SVGSVGElement>('.brand-svg');
  if (existing) return existing;

  const master = await getBrandSvg();
  if (!master) return null;
  // 容器可能已被别的调用方填充（异步竞态）
  const raced = container.querySelector<SVGSVGElement>('.brand-svg');
  if (raced) return raced;

  const svg = master.cloneNode(true) as SVGSVGElement;
  svg.setAttribute('class', `brand-svg ${extraClass}`.trim());
  container.appendChild(svg);
  return svg;
}

export interface FlyBrandOptions {
  /** 总时长（毫秒） */
  duration?: number;
  /** 飞行过半时的回调：通常在这里让目标真 LOGO 开始淡入 */
  onSettle?: () => void;
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

/**
 * 把「源位置上的 LOGO」沿非线性曲线送到「目标位置」。
 * 只负责克隆体动画；源/目标元素的显隐由调用方配合 onSettle 处理。
 */
export async function flyBrand(
  from: HTMLElement,
  to: HTMLElement,
  options: FlyBrandOptions = {},
): Promise<boolean> {
  const duration = options.duration ?? 950;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (!a.width || !a.height || !b.width || !b.height) return false;

  const fly = from.cloneNode(true) as HTMLElement;
  fly.removeAttribute('id'); // 避免与源元素产生重复 id
  fly.classList.add('brand-fly');
  // 覆盖源元素的类样式：固定定位 + 精确像素尺寸 + 忽略 aspect-ratio
  fly.style.cssText =
    `position:fixed;left:${a.left}px;top:${a.top}px;` +
    `width:${a.width}px;height:${a.height}px;margin:0;padding:0;` +
    'aspect-ratio:auto;box-sizing:border-box;opacity:1;visibility:visible;transform:none;' +
    'transform-origin:center center;pointer-events:none;z-index:1000000;';
  document.body.appendChild(fly);

  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const scale = Math.min(b.width / a.width, b.height / a.height);

  void fly.offsetWidth; // 记录初始状态，保证 transition 生效
  fly.style.transition =
    `transform ${duration}ms cubic-bezier(0.76, 0, 0.24, 1), ` +
    `opacity ${Math.round(duration * 0.5)}ms ease ${Math.round(duration * 0.5)}ms`;
  requestAnimationFrame(() => {
    fly.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(4)})`;
    fly.style.opacity = '0';
  });

  await wait(duration * 0.55);
  options.onSettle?.();
  await wait(duration * 0.45);
  fly.remove();
  return true;
}
