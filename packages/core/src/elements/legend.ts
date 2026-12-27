import { glide } from './glide.ts';
import { rampEnds } from '../chart/describe.ts';
import type { ChartModel } from '../chart/model.ts';
import type { Color } from '../render/protocol.ts';
import { LEGEND, rampMarkup } from './markup/legend.ts';
import { ChartPart, colorOf, paintSwatch, reflect, shadowOf, write, type ChartFrame } from './part.ts';
import type { ChartSeries } from './series.ts';

const TOP = { gridRow: 'header-start / top-start', paddingBlock: '0 0.75rem' };
const BOTTOM = { gridRow: 'overview-end / legend-end', paddingBlock: '0.75rem 0' };

export class ChartLegend extends ChartPart {
  static readonly observedAttributes = ['side'];

  readonly #internals = this.attachInternals();
  readonly #shadow: ShadowRoot;
  readonly #buttons = new Map<Item['key'], HTMLButtonElement>();
  /** Buttons from the server that have no series yet. */
  readonly #rendered: HTMLButtonElement[];
  #fade: Animation | null = null;
  #fadeOnRender: Keyframe[] | null = null;

  constructor() {
    super();
    this.#internals.role = 'group';
    this.#shadow = shadowOf(this, this.#internals, () => LEGEND);
    this.#rendered = [...this.#shadow.querySelectorAll('button')];
  }

  static {
    reflect(this.prototype, { side: 'top' });
  }

  /** `top`, or `bottom` below the plot. */
  declare side: string;

  /** Fades out where it was and back in at its new place, so it never crosses the marks. */
  override attributeChangedCallback(name: string, before: string | null, after: string | null): void {
    super.attributeChangedCallback(name, before, after);
    const down = after === 'bottom';
    if (name !== 'side' || !this.chart || down === (before === 'bottom')) return;
    const [place, to] = down ? [TOP, BOTTOM] : [BOTTOM, TOP];
    // Moved again halfway, it starts from what the reader sees.
    const { gridRow, paddingBlock, opacity } = getComputedStyle(this);
    const from = this.#fade?.playState === 'running' ? { gridRow, paddingBlock } : place;
    this.#fade?.cancel();
    this.#fade = null;
    this.#fadeOnRender = [
      { ...from, opacity },
      { ...from, opacity: 0, offset: 0.5 },
      { ...to, opacity: 0, offset: 0.5 },
      { ...to, opacity: 1 },
    ];
  }

  override render({ locale, model }: ChartFrame): void {
    this.#internals.ariaLabel = locale.messages.legend;
    const fade = this.#fadeOnRender;
    this.#fadeOnRender = null;
    // The chart first measures its new layout, which holding the legend in its old row would hide.
    if (fade) queueMicrotask(() => (this.#fade = glide(this, fade)));
    const all = this.chart?.series ?? [];
    // Until there is data to slice, the server knows the entries better.
    if (!model && all.some(({ spec, hidden }) => spec.slices && !hidden) && this.#rendered.length > 0) return;
    const items = all.flatMap((series) => itemsOf(series, model));
    const keys = new Set(items.map(({ key }) => key));
    for (const [key, button] of this.#buttons) {
      if (keys.has(key)) continue;
      button.remove();
      this.#buttons.delete(key);
    }
    const buttons = items.map(({ key, series, label, color, isShown, toggle }) => {
      const button = this.#buttons.get(key) ?? this.#create(key);
      button.ariaPressed = String(isShown);
      button.onclick = toggle;
      write(button.children[1]!, label);
      paintSwatch(button.firstElementChild as HTMLElement, series, color);
      if (series.spec.grid) this.#renderRamp(button, series, model);
      return button;
    });
    for (const extra of this.#rendered.splice(0)) extra.remove();
    const shown = this.#shadow.querySelectorAll('button');
    if (buttons.some((button, i) => button !== shown[i])) this.#shadow.append(...buttons);
  }

  #renderRamp(button: HTMLElement, series: ChartSeries, model: ChartModel<ChartSeries> | null): void {
    const ends = rampEnds(model, series);
    const [, , low, high] = button.children;
    if (ends && low && high) {
      write(low, ends.low);
      write(high, ends.high);
    } else if (ends) {
      button.insertAdjacentHTML('beforeend', rampMarkup(ends));
    } else if (model || series.hidden) {
      low?.remove();
      high?.remove();
    }
  }

  #create(key: ChartSeries | string): HTMLButtonElement {
    const button = this.#rendered.shift() ?? document.createElement('button');
    button.part.add('item');
    if (!button.firstChild) button.append(document.createElement('i'), document.createElement('span'));
    this.#buttons.set(key, button);
    return button;
  }
}

interface Item {
  /** Keeps its button while the legend changes. */
  readonly key: ChartSeries | string;
  readonly series: ChartSeries;
  readonly label: string;
  readonly color: Color;
  readonly isShown: boolean;
  readonly toggle: () => void;
}

function itemsOf(series: ChartSeries, model: ChartModel<ChartSeries> | null): Item[] {
  const { hidden, label, color, omitted } = series;
  const sliced = series.spec.slices && model?.series.find(({ input }) => input === series);
  if (!sliced) {
    return [{ key: series, series, label, color, isShown: !hidden, toggle: () => (series.hidden = !hidden) }];
  }
  const { rows, x } = sliced;
  return Array.from({ length: rows[1] - rows[0] }, (_, i): Item => {
    const name = x.categories[x.at(rows[0] + i)]!;
    return {
      key: `${i}/${name}`,
      series,
      label: name,
      color: colorOf(model!, sliced, rows[0] + i),
      isShown: !omitted.has(name),
      toggle: () => {
        if (!omitted.delete(name)) omitted.add(name);
        series.chart?.invalidate();
      },
    };
  });
}
