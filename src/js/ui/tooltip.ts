/**
 * tooltip.ts — 全站轻量化 Tooltip
 *
 * 设计取舍：
 *  - 一枚中性玻璃卡片，细描边 + 轻投影，双主题跟随站点变量；
 *  - 指针跟随但自动避让视口，长文本按 max-width 自然换行；
 *  - 只做一次淡入 / 淡出，不再逐字浮现、字符散落或动态生长背景；
 *  - hover 与键盘聚焦都能触发，触屏指针不弹提示，Esc / 滚动 / 缩放自动收起。
 */

const SHOW_DELAY = 60;
const HIDE_DELAY = 90;
const OFFSET_X = 14;
const OFFSET_Y = 14;
const MARGIN = 12;

type AnchorMode = 'cursor' | 'focus';

interface Anchor {
  x: number;
  y: number;
  rectTop: number;
  rectBottom: number;
  mode: AnchorMode;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

export class TooltipManager {
  private container: HTMLElement;
  private textEl: HTMLElement;
  private showTimer: number | null = null;
  private hideTimer: number | null = null;
  private rafId: number | null = null;
  private activeTarget: HTMLElement | null = null;
  private visible = false;
  private anchor: Anchor = { x: 0, y: 0, rectTop: 0, rectBottom: 0, mode: 'cursor' };

  constructor() {
    const container = document.createElement('div');
    container.className = 'tooltip-container';
    container.setAttribute('role', 'tooltip');
    container.setAttribute('aria-hidden', 'true');

    const textEl = document.createElement('span');
    textEl.className = 'tooltip-text';
    container.appendChild(textEl);
    document.body.appendChild(container);

    this.container = container;
    this.textEl = textEl;
    this.bindEvents();
    this.catchUpHoveredTarget();
  }

  /** 初始化晚于 hover 时，若指针已停在目标上，主动补一次显示 */
  private catchUpHoveredTarget(): void {
    const hovered = document.querySelector<HTMLElement>('[data-tooltip]:hover');
    if (!hovered) return;
    const rect = hovered.getBoundingClientRect();
    this.activeTarget = hovered;
    this.anchor = {
      x: rect.left + rect.width / 2,
      y: rect.bottom,
      rectTop: rect.top,
      rectBottom: rect.bottom,
      mode: 'focus',
    };
    this.queueShow(SHOW_DELAY);
  }

  private bindEvents(): void {
    document.addEventListener('pointerover', this.onPointerOver, true);
    document.addEventListener('pointerout', this.onPointerOut, true);
    document.addEventListener('pointermove', this.onPointerMove, { passive: true });
    document.addEventListener('pointercancel', this.onPointerCancel, true);
    document.addEventListener('focusin', this.onFocusIn, true);
    document.addEventListener('focusout', this.onFocusOut, true);
    document.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('scroll', this.onViewportChange, { capture: true, passive: true });
    window.addEventListener('resize', this.onViewportChange);
  }

  private findTarget(node: EventTarget | null): HTMLElement | null {
    if (!(node instanceof Element)) return null;
    const target = node.closest<HTMLElement>('[data-tooltip]');
    const raw = target?.getAttribute('data-tooltip')?.trim();
    return raw ? target : null;
  }

  private setCursorAnchor(x: number, y: number): void {
    this.anchor = { x, y, rectTop: y, rectBottom: y, mode: 'cursor' };
  }

  private onPointerOver = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const target = this.findTarget(e.target);
    if (!target) return;

    this.setCursorAnchor(e.clientX, e.clientY);
    if (this.activeTarget === target && this.visible) {
      // 同一目标可能被脚本动态改写 data-tooltip（如预计升级日期、天气提示），
      // 内容变化时重绘一次，避免停留期间一直显示旧文案
      const raw = (target.getAttribute('data-tooltip') || '').replace(/\\n/g, '\n').trim();
      if (raw !== this.textEl.textContent) this.render();
      else this.schedulePlace();
      return;
    }

    this.cancelHide();
    this.activeTarget = target;
    this.queueShow(SHOW_DELAY);
  };

  private onPointerOut = (e: PointerEvent): void => {
    const target = this.findTarget(e.target);
    if (!target) return;
    const related = e.relatedTarget;
    if (related instanceof Node && target.contains(related)) return;
    if (this.activeTarget === target) this.queueHide();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;

    // 冷启动补救：初始化晚于用户 hover 时，首次落在目标上的移动也能唤起提示
    const target = this.findTarget(e.target);
    if (!this.visible && target && this.activeTarget !== target) {
      this.setCursorAnchor(e.clientX, e.clientY);
      this.activeTarget = target;
      this.queueShow(SHOW_DELAY);
      return;
    }

    if (!this.visible || this.anchor.mode !== 'cursor') return;
    this.setCursorAnchor(e.clientX, e.clientY);
    this.schedulePlace();
  };

  private onPointerCancel = (): void => {
    if (this.visible) this.queueHide(0);
  };

  private onFocusIn = (e: FocusEvent): void => {
    const target = this.findTarget(e.target);
    if (!target) return;

    this.clearShow();
    this.cancelHide();
    this.activeTarget = target;

    const rect = target.getBoundingClientRect();
    this.anchor = {
      x: rect.left + rect.width / 2,
      y: rect.bottom,
      rectTop: rect.top,
      rectBottom: rect.bottom,
      mode: 'focus',
    };
    this.render();
  };

  private onFocusOut = (e: FocusEvent): void => {
    const target = this.findTarget(e.target);
    if (!target || this.activeTarget !== target) return;
    const related = e.relatedTarget;
    if (related instanceof Node && target.contains(related)) return;
    this.queueHide(0);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.visible) this.hide();
  };

  private onViewportChange = (): void => {
    if (this.visible) this.hide();
  };

  private queueShow(delay: number): void {
    this.clearShow();
    this.cancelHide();
    this.showTimer = window.setTimeout(() => {
      this.showTimer = null;
      this.render();
    }, delay);
  }

  private queueHide(delay = HIDE_DELAY): void {
    this.clearShow();
    if (!this.visible) {
      this.activeTarget = null;
      return;
    }
    this.cancelHide();
    this.hideTimer = window.setTimeout(() => {
      this.hideTimer = null;
      this.hide();
    }, delay);
  }

  private render(): void {
    const target = this.activeTarget;
    if (!target) return;

    const raw = target.getAttribute('data-tooltip') || '';
    const text = raw.replace(/\\n/g, '\n').trim();
    if (!text) {
      this.hide();
      return;
    }

    this.textEl.textContent = text;
    // 内容变化后强制同步布局，确保拿到的是新文本的尺寸
    void this.container.offsetWidth;

    if (!this.visible) {
      this.visible = true;
      this.container.classList.add('is-visible');
      this.container.setAttribute('aria-hidden', 'false');
    }
    this.place();
  }

  private place(): void {
    if (!this.visible) return;
    const width = this.container.offsetWidth;
    const height = this.container.offsetHeight;
    if (!width || !height) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const { x, y, rectTop, rectBottom, mode } = this.anchor;

    let left = mode === 'focus' ? x - width / 2 : x + OFFSET_X;
    let top = mode === 'focus' ? rectBottom + OFFSET_Y : y + OFFSET_Y;

    if (mode === 'cursor' && left + width > vw - MARGIN) {
      left = x - width - OFFSET_X;
    }
    if (top + height > vh - MARGIN) {
      top = (mode === 'focus' ? rectTop : y) - height - OFFSET_Y;
    }

    const maxLeft = Math.max(MARGIN, vw - width - MARGIN);
    const maxTop = Math.max(MARGIN, vh - height - MARGIN);
    this.container.style.left = `${Math.round(clamp(left, MARGIN, maxLeft))}px`;
    this.container.style.top = `${Math.round(clamp(top, MARGIN, maxTop))}px`;
  }

  private schedulePlace(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.place();
    });
  }

  private clearShow(): void {
    if (this.showTimer !== null) {
      window.clearTimeout(this.showTimer);
      this.showTimer = null;
    }
  }

  private cancelHide(): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  public hide(): void {
    this.clearShow();
    this.cancelHide();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (!this.visible) {
      this.activeTarget = null;
      return;
    }
    this.visible = false;
    this.activeTarget = null;
    this.container.classList.remove('is-visible');
    this.container.setAttribute('aria-hidden', 'true');
  }

  destroy(): void {
    document.removeEventListener('pointerover', this.onPointerOver, true);
    document.removeEventListener('pointerout', this.onPointerOut, true);
    document.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('pointercancel', this.onPointerCancel, true);
    document.removeEventListener('focusin', this.onFocusIn, true);
    document.removeEventListener('focusout', this.onFocusOut, true);
    document.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange);
    this.clearShow();
    this.cancelHide();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.container.remove();
  }
}

let tooltipInstance: TooltipManager | null = null;

export function initTooltips(): TooltipManager {
  if (!tooltipInstance) tooltipInstance = new TooltipManager();
  return tooltipInstance;
}

export function hideTooltips(): void {
  tooltipInstance?.hide();
}

export function destroyTooltips(): void {
  tooltipInstance?.destroy();
  tooltipInstance = null;
}
