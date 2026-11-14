/**
 * tooltip.ts — 全站 Tooltip
 *
 * 视觉：中性玻璃卡片，细描边 + 轻投影，双主题跟随站点变量。
 * 动画：沿用原版编排 —— 背景弹性生长 → 逐字浮现 → 打字结束补描边、
 *       切换时旧文字随机散落、退场四段收拢；指针跟随带弹性过渡。
 * 交互：hover / 键盘聚焦触发，触屏不弹；Esc / 滚动 / 缩放收起；
 *       视口边界自动避让；data-tooltip 动态改写时刷新文案。
 */

const SHOW_DELAY = 60;
const HIDE_DELAY = 90;
const OFFSET_X = 14;
const OFFSET_Y = 14;
const MARGIN = 12;
const GHOST_LIFETIME = 900;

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
  private bg: HTMLElement;
  private textEl: HTMLElement;
  private showTimer: number | null = null;
  private hideTimer: number | null = null;
  private hideAnimTimers: number[] = [];
  private ghostTimers: number[] = [];
  private typeRaf: number | null = null;
  private rafId: number | null = null;
  private activeTarget: HTMLElement | null = null;
  private visible = false;
  private isHiding = false;
  private currentText = '';
  private finalWidth = 0;
  private finalHeight = 0;
  private anchor: Anchor = { x: 0, y: 0, rectTop: 0, rectBottom: 0, mode: 'cursor' };
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    const container = document.createElement('div');
    container.className = 'tooltip-container';
    container.setAttribute('role', 'tooltip');
    container.setAttribute('aria-hidden', 'true');

    const bg = document.createElement('div');
    bg.className = 'tooltip-bg';
    container.appendChild(bg);

    const textEl = document.createElement('div');
    textEl.className = 'tooltip-text';
    container.appendChild(textEl);
    document.body.appendChild(container);

    this.container = container;
    this.bg = bg;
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
      y: rect.top + rect.height / 2,
      rectTop: rect.top,
      rectBottom: rect.bottom,
      mode: 'cursor',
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

  private normalize(raw: string): string {
    return raw.replace(/\\n/g, '\n').trim();
  }

  private setCursorAnchor(x: number, y: number): void {
    this.anchor = { x, y, rectTop: y, rectBottom: y, mode: 'cursor' };
  }

  private onPointerOver = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const target = this.findTarget(e.target);
    if (!target) return;

    this.setCursorAnchor(e.clientX, e.clientY);
    if (this.activeTarget === target && this.visible && !this.isHiding) {
      // 同一目标可能被脚本动态改写 data-tooltip（如预计升级日期、天气提示）
      if (this.normalize(target.getAttribute('data-tooltip') || '') !== this.currentText)
        this.show();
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
    if (!this.visible && !this.isHiding) {
      const target = this.findTarget(e.target);
      if (target && this.activeTarget !== target) {
        this.setCursorAnchor(e.clientX, e.clientY);
        this.activeTarget = target;
        this.queueShow(SHOW_DELAY);
        return;
      }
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
    this.show();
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
    if (this.visible || this.isHiding) this.hideImmediate();
  };

  private queueShow(delay: number): void {
    this.clearShow();
    this.cancelHide();
    this.showTimer = window.setTimeout(() => {
      this.showTimer = null;
      this.show();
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

  /** 构建内容并播放出场动画；切换目标 / 文案时复用同一套编排 */
  private show(): void {
    const target = this.activeTarget;
    if (!target) return;
    const text = this.normalize(target.getAttribute('data-tooltip') || '');
    if (!text) {
      this.hideImmediate();
      return;
    }

    const wasShowing = this.visible || this.isHiding;
    const prevWidth = this.finalWidth;
    const prevHeight = this.finalHeight;

    // 旧文字先克隆：hideImmediate() 随后会清空 textEl，ghost 需独立留存
    let ghost: HTMLElement | null = null;
    if (wasShowing && this.textEl.childElementCount > 0) {
      ghost = this.textEl.cloneNode(true) as HTMLElement;
      ghost.classList.add('tooltip-text-ghost');
    }

    if (this.isHiding) this.hideImmediate();
    this.clearShow();
    this.cancelHide();
    this.clearTypeRaf();
    this.activeTarget = target;
    this.currentText = text;

    const fragment = document.createDocumentFragment();
    for (const line of text.split('\n')) {
      const lineDiv = document.createElement('div');
      lineDiv.className = 'tooltip-line';
      for (const ch of line) {
        const span = document.createElement('span');
        span.className = 'tooltip-char';
        span.textContent = ch === ' ' ? '\u00A0' : ch;
        lineDiv.appendChild(span);
      }
      fragment.appendChild(lineDiv);
    }
    this.textEl.replaceChildren(fragment);
    this.textEl.style.opacity = '1';

    // 文字层撑开容器，得到卡片最终尺寸（供定位与背景生长动画使用）
    void this.container.offsetWidth;
    this.finalWidth = Math.ceil(this.container.offsetWidth);
    this.finalHeight = Math.ceil(this.container.offsetHeight);

    this.visible = true;
    this.isHiding = false;
    this.container.classList.add('is-visible');
    this.container.setAttribute('aria-hidden', 'false');

    // 首次出现先无过渡定位，避免从视口左上角弹性飞入
    if (!wasShowing) {
      this.container.style.transition = 'none';
      this.place();
      void this.container.offsetWidth;
      this.container.style.transition = '';
    } else {
      this.place();
    }
    this.container.style.opacity = '1';

    if (ghost) this.mountExitGhost(ghost, prevWidth);

    if (this.reduceMotion) {
      this.settleImmediately();
      return;
    }

    const totalChars = this.textEl.querySelectorAll('.tooltip-char').length;
    const bg = this.bg;
    bg.classList.remove('is-settled');
    bg.style.opacity = '1';
    bg.style.transition = 'none';
    bg.style.top = '0px';
    bg.style.left = '0px';
    bg.style.width = wasShowing && prevWidth > 0 ? `${prevWidth}px` : '0px';
    bg.style.height = wasShowing && prevHeight > 0 ? `${prevHeight}px` : '0px';
    void bg.offsetWidth;

    const duration = wasShowing
      ? Math.min(400, Math.max(220, totalChars * 12))
      : Math.max(totalChars * 24, 260);
    bg.style.transition =
      `width ${duration}ms cubic-bezier(0.34, 1.2, 0.64, 1), ` +
      `height ${duration}ms cubic-bezier(0.34, 1.2, 0.64, 1), ` +
      'box-shadow 0.15s ease, border-color 0.15s ease, opacity 0.15s ease';
    bg.style.width = `${this.finalWidth}px`;
    bg.style.height = `${this.finalHeight}px`;

    this.startTypeIn();
  }

  /** 逐字浮现：约 15ms/字，ease-out cubic，结束补描边与顶部细线 */
  private startTypeIn(): void {
    const chars = this.textEl.querySelectorAll<HTMLElement>('.tooltip-char');
    const total = chars.length;
    if (total === 0) {
      this.bg.classList.add('is-settled');
      return;
    }
    const baseDuration = Math.min(650, Math.max(total * 15, 190));
    const startTime = performance.now();
    let shownCount = 0;

    const tick = (now: number): void => {
      const t = Math.min((now - startTime) / baseDuration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      let targetCount = Math.floor(eased * total);
      if (targetCount < 1 && t > 0) targetCount = 1;
      while (shownCount < targetCount) {
        chars[shownCount].style.opacity = '1';
        shownCount++;
      }
      if (t < 1) {
        this.typeRaf = requestAnimationFrame(tick);
      } else {
        while (shownCount < total) {
          chars[shownCount].style.opacity = '1';
          shownCount++;
        }
        this.typeRaf = null;
        this.bg.classList.add('is-settled');
      }
    };
    this.typeRaf = requestAnimationFrame(tick);
  }

  private settleImmediately(): void {
    this.bg.classList.add('is-settled');
    this.bg.style.transition = 'none';
    this.bg.style.top = '0px';
    this.bg.style.left = '0px';
    this.bg.style.width = `${this.finalWidth}px`;
    this.bg.style.height = `${this.finalHeight}px`;
    this.textEl.querySelectorAll<HTMLElement>('.tooltip-char').forEach((char) => {
      char.style.opacity = '1';
    });
  }

  /** 切换文案时，旧文字克隆层随机延迟、随机距离向下飘散淡出 */
  private mountExitGhost(ghost: HTMLElement, width: number): void {
    if (this.reduceMotion) return;
    ghost.style.width = `${width}px`;
    this.container.insertBefore(ghost, this.textEl);
    this.fadeOutChars(ghost.querySelectorAll<HTMLElement>('.tooltip-char'));
    const id = window.setTimeout(() => {
      ghost.remove();
      this.ghostTimers = this.ghostTimers.filter((timer) => timer !== id);
    }, GHOST_LIFETIME);
    this.ghostTimers.push(id);
  }

  private fadeOutChars(chars: NodeListOf<HTMLElement>): void {
    const list = Array.from(chars);
    if (list.length === 0) return;
    const distances: number[] = [];
    for (const char of list) {
      const delay = Math.random() * 200;
      const duration = 300 + Math.random() * 300;
      const distance = 30 + Math.random() * 50;
      distances.push(distance);
      char.style.transition =
        `transform ${duration}ms cubic-bezier(0.2, 0.9, 0.4, 1) ${delay}ms, ` +
        `opacity ${duration}ms ease ${delay}ms`;
    }
    requestAnimationFrame(() => {
      list.forEach((char, i) => {
        char.style.transform = `translateY(${distances[i]}px)`;
        char.style.opacity = '0';
      });
    });
  }

  private place(): void {
    const width = this.finalWidth || this.container.offsetWidth;
    const height = this.finalHeight || this.container.offsetHeight;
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

  /** 四段接力收拢：高度→细线 → 宽度→细线 → 淡出 → 复位 */
  hide(): void {
    if (this.isHiding || !this.visible) return;
    if (this.reduceMotion) {
      this.hideImmediate();
      return;
    }
    this.isHiding = true;
    this.clearTypeRaf();
    this.bg.classList.remove('is-settled');
    this.fadeOutChars(this.textEl.querySelectorAll<HTMLElement>('.tooltip-char'));

    const bg = this.bg;
    const container = this.container;
    const later = (fn: () => void, delay: number): void => {
      const id = window.setTimeout(() => {
        if (this.isHiding) fn();
      }, delay);
      this.hideAnimTimers.push(id);
    };

    later(() => {
      const oldTop = parseFloat(bg.style.top) || 0;
      const oldHeight = parseFloat(bg.style.height) || 0;
      bg.style.top = `${oldTop + oldHeight - 2}px`;
      bg.style.height = '2px';
      bg.style.transition =
        'height 0.2s cubic-bezier(0.34, 1.2, 0.64, 1), top 0.2s cubic-bezier(0.34, 1.2, 0.64, 1)';
      later(() => {
        const oldLeft = parseFloat(bg.style.left) || 0;
        const oldWidth = parseFloat(bg.style.width) || 0;
        bg.style.left = `${oldLeft + oldWidth / 2 - 1}px`;
        bg.style.width = '2px';
        bg.style.transition =
          'width 0.2s cubic-bezier(0.34, 1.2, 0.64, 1), left 0.2s cubic-bezier(0.34, 1.2, 0.64, 1)';
        later(() => {
          bg.style.opacity = '0';
          container.style.opacity = '0';
          later(() => {
            this.resetElements();
            this.visible = false;
            this.isHiding = false;
            this.activeTarget = null;
            this.hideAnimTimers = [];
          }, 150);
        }, 200);
      }, 200);
    }, 150);
  }

  private hideImmediate(): void {
    this.clearShow();
    this.cancelHide();
    this.clearTypeRaf();
    this.clearHideAnimTimers();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resetElements();
    this.visible = false;
    this.isHiding = false;
    this.activeTarget = null;
  }

  private resetElements(): void {
    this.container.querySelectorAll('.tooltip-text-ghost').forEach((el) => el.remove());
    this.textEl.replaceChildren();
    this.textEl.style.opacity = '0';
    this.bg.classList.remove('is-settled');
    this.bg.style.width = '0px';
    this.bg.style.height = '0px';
    this.bg.style.top = '0px';
    this.bg.style.left = '0px';
    this.bg.style.opacity = '1';
    this.bg.style.transition = '';
    this.container.style.opacity = '0';
    this.container.style.transition = '';
    this.container.classList.remove('is-visible');
    this.container.setAttribute('aria-hidden', 'true');
    this.finalWidth = 0;
    this.finalHeight = 0;
    this.currentText = '';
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

  private clearTypeRaf(): void {
    if (this.typeRaf !== null) {
      cancelAnimationFrame(this.typeRaf);
      this.typeRaf = null;
    }
  }

  private clearHideAnimTimers(): void {
    for (const id of this.hideAnimTimers) clearTimeout(id);
    this.hideAnimTimers = [];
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
    this.clearTypeRaf();
    this.clearHideAnimTimers();
    for (const id of this.ghostTimers) clearTimeout(id);
    this.ghostTimers = [];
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
