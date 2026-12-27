import type { Interval } from '../scale/scale.ts';
import { clamp } from './clamp.ts';
import { ChartPart, type ChartFrame } from './part.ts';

/** Longest scroll distance in CSS pixels. Browsers round positions further along, and give up at about 17 million. */
const LONGEST = 1e6;

/**
 * Adds panning and zooming along the x axis. Swipe, scroll or drag to pan; pinch or
 * Ctrl/Cmd-scroll to zoom, so plain scrolling still moves the page.
 * Double-click, or press 0, to reset; + and - zoom from the keyboard.
 */
export class ChartZoom extends ChartPart {
  /**
   * An empty scroll container over the plot. The browser pans it with the
   * momentum its users know, and the view follows.
   */
  readonly #scroller = document.createElement('div');
  readonly #content = document.createElement('div');
  #isDown = false;
  /** The x value at the start of the scroller, and its latest position known to match the view. */
  #origin = 0;
  #position = 0;
  #length = 0;
  /** Distance between two fingers and the point between them, as a fraction of the x axis. */
  #pinch: { readonly distance: number; readonly middle: number } | null = null;
  readonly #sizes = new ResizeObserver(() => this.#place());
  #listeners = new AbortController();

  constructor() {
    super();
    const { style } = this.#scroller;
    style.cssText =
      'position:absolute;inset:0;scrollbar-width:none;overscroll-behavior-x:contain;touch-action:pan-x pan-y';
    this.#content.style.pointerEvents = 'none';
    this.#scroller.tabIndex = -1;
    this.#scroller.append(this.#content);
    this.#scroller.addEventListener('scroll', () => {
      const { scrollLeft, scrollTop } = this.#scroller;
      const offset = this.#isDown ? scrollTop : scrollLeft;
      // Scrolling to a new view reports back as well, rounded to whole device pixels.
      if (Math.abs(offset - this.#position) < 1) return;
      this.#position = offset;
      this.#change(([start, end]) => {
        const from = this.#origin + (offset / this.#visible) * (end - start);
        return [from, from + end - start];
      });
    });
    this.#scroller.addEventListener('scrollend', () => this.#place());
    for (const type of ['touchstart', 'touchmove'] as const) {
      this.#scroller.addEventListener(type, (event) => this.#onTouch(event), { passive: false });
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const plot = this.chart?.plot;
    if (!plot) return;
    plot.append(this.#scroller);
    this.#sizes.observe(this.#scroller);
    this.#listeners = new AbortController();
    const { signal } = this.#listeners;
    plot.addEventListener(
      'wheel',
      (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        this.zoom(
          Math.exp(event.deltaY * 0.01),
          (this.#isDown ? event.offsetY : event.offsetX) / this.#visible,
        );
      },
      { signal, passive: false },
    );
    // Fingers and pens scroll.
    plot.addEventListener(
      'pointerdown',
      ({ button, pointerType, pointerId }) => {
        if (button === 0 && pointerType === 'mouse') plot.setPointerCapture(pointerId);
      },
      { signal },
    );
    plot.addEventListener(
      'pointermove',
      ({ pointerId, movementX, movementY }) => {
        const moved = this.#isDown ? movementY : movementX;
        if (moved !== 0 && plot.hasPointerCapture(pointerId)) this.pan(-moved / this.#visible);
      },
      { signal },
    );
    plot.addEventListener('dblclick', () => this.#reset(), { signal });
    plot.addEventListener(
      'keydown',
      ({ key }) => {
        if (key === '+' || key === '=') this.zoom(0.5);
        else if (key === '-') this.zoom(2);
        else if (key === '0') this.#reset();
      },
      { signal },
    );
  }

  override disconnectedCallback(): void {
    this.#listeners.abort();
    this.#sizes.disconnect();
    this.#scroller.remove();
    super.disconnectedCallback();
  }

  /** Scales the view around a point given as a fraction of the x axis. */
  zoom(factor: number, around = 0.5): void {
    this.#change(([start, end]) => {
      const fixed = start + (end - start) * around;
      return [fixed - (fixed - start) * factor, fixed + (end - fixed) * factor];
    });
  }

  /** Moves the view by a fraction of its width. */
  pan(fraction: number): void {
    this.#change(([start, end]) => [start + (end - start) * fraction, end + (end - start) * fraction]);
  }

  override render({ model, x, width, height, horizontal }: ChartFrame): void {
    if (!model || width === 0) return;
    const isTurned = horizontal !== this.#isDown || !this.#scroller.style.overflow;
    this.#isDown = horizontal;
    this.#scroller.style.overflow = horizontal ? 'hidden auto' : 'auto hidden';
    const scale = (horizontal ? height : width) / (x[1] - x[0]);
    const length = Math.min(LONGEST, (model.full[1] - model.full[0]) * scale);
    const moved = Math.abs((x[0] - this.#origin) * scale - this.#position);
    if (isTurned || moved >= 1 || length !== this.#length) this.#place();
  }

  /** Length of the plot along x, in CSS pixels. */
  get #visible(): number {
    return this.#isDown ? this.#scroller.clientHeight : this.#scroller.clientWidth;
  }

  /** Makes the scroller match the view, with as much room on both sides as there is data. */
  #place(): void {
    const { domain, fullDomain: full } = this.chart ?? {};
    if (!domain || !full) return;
    const scale = this.#visible / (domain[1] - domain[0]);
    const length = Math.min(LONGEST, (full[1] - full[0]) * scale);
    this.#length = length;
    const latest = full[1] - length / scale;
    this.#origin = Math.max(full[0], Math.min(latest, domain[0] - length / 2 / scale));
    this.#position = (domain[0] - this.#origin) * scale;
    const { style } = this.#content;
    [style.width, style.height] = this.#isDown ? ['1px', `${length}px`] : [`${length}px`, '1px'];
    this.#scroller.scrollTo(this.#isDown ? { top: this.#position } : { left: this.#position });
  }

  #reset(): void {
    if (this.chart) this.chart.view = null;
  }

  #change(update: (view: Interval) => Interval): void {
    const { chart } = this;
    if (!chart?.domain || !chart.fullDomain) return;
    chart.view = clamp(update(chart.view ?? chart.domain), chart.fullDomain);
  }

  #onTouch(event: TouchEvent): void {
    const [a, b] = event.touches;
    const last = this.#pinch;
    this.#pinch = null;
    if (!a || !b) return;
    // Keeps the browser from scrolling with two fingers.
    event.preventDefault();
    const { left, top, width, height } = this.#scroller.getBoundingClientRect();
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const middle = this.#isDown
      ? ((a.clientY + b.clientY) / 2 - top) / height
      : ((a.clientX + b.clientX) / 2 - left) / width;
    this.#pinch = { distance, middle };
    if (event.type === 'touchstart' || !last) return;
    this.pan(last.middle - middle);
    this.zoom(last.distance / distance, middle);
  }
}
