import { english } from '../locale/messages.ts';
import { position, valueAt } from '../scale/scale.ts';
import { overviewMarkup } from './markup/overview.ts';
import { ChartPart, find, shadowOf, type ChartFrame } from './part.ts';
import { sceneOf, type View } from './scene.ts';
import { Stage } from './stage.ts';

/** The narrowest range its ends can be dragged to, as a fraction of everything. */
const NARROWEST = 0.001;

/** Lines, dots and gaps are drawn at half their size. */
const DENSITY = 0.5;

/** Shows all data in a strip, with a window over the visible part that can be moved and resized. */
export class ChartOverview extends ChartPart {
  readonly #internals = this.attachInternals();
  readonly #strip: HTMLElement;
  readonly #start: HTMLInputElement;
  readonly #end: HTMLInputElement;
  readonly #window: HTMLInputElement;
  readonly #stage: Stage;
  /** What the strip shows, to draw it again only when that changes. */
  #drawn = '';
  #signature = '';
  #view: View | null = null;
  /** The visible part, as fractions of everything. */
  #range: readonly [start: number, end: number] = [0, 1];

  constructor() {
    super();
    const shadow = shadowOf(this, this.#internals, () => overviewMarkup(english));
    this.#internals.role = 'group';
    this.#strip = find(shadow, '#strip');
    this.#start = find(shadow, '#start');
    this.#end = find(shadow, '#end');
    this.#window = find(shadow, '#window');
    this.#stage = new Stage(find(shadow, 'canvas'), {
      onResize: () => this.#draw(),
      // The chart itself reports what is wrong.
      onError: () => {},
      onRestored: () => {
        this.#drawn = '';
        this.#draw();
      },
    });
    this.#start.addEventListener('input', () => {
      const [, end] = this.#range;
      this.#show(Math.min(this.#start.valueAsNumber / 100, end - NARROWEST), end);
    });
    this.#end.addEventListener('input', () => {
      const [start] = this.#range;
      this.#show(start, Math.max(this.#end.valueAsNumber / 100, start + NARROWEST));
    });
    this.#window.addEventListener('input', () => {
      const [start, end] = this.#range;
      const from = (this.#window.valueAsNumber / 100) * (1 - (end - start));
      this.#show(from, from + end - start);
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#drawn = '';
    this.#signature = '';
    this.#stage.connect();
  }

  override disconnectedCallback(): void {
    this.#stage.close();
    super.disconnectedCallback();
  }

  override render({ model, x, locale }: ChartFrame): void {
    const signature = model
      ? [
          model.full,
          ...model.series.map(({ input, drawn }) => [
            drawn.table.id,
            drawn.table.rows,
            input.spec.kind,
            input.color,
            input.pattern,
            input.choice,
            input.params,
          ]),
        ].join()
      : '';
    if (signature !== this.#signature) {
      this.#signature = signature;
      this.#view = this.chart!.look(true);
    }
    this.#draw();
    if (!model) return;
    const { messages } = locale;
    const range = x.map((value) => Math.min(1, Math.max(0, position(value, model.full, model.x.scale))));
    const [start = 0, end = 1] = range;
    this.#range = [start, end];
    this.#strip.style.setProperty('--start', String(start));
    this.#strip.style.setProperty('--end', String(end));
    this.#start.classList.toggle('first', start > 0.5);
    this.#internals.ariaLabel = messages.overview;
    const [from, to] = x.map((value) => model.x.format(value));
    const span = end - start;
    set(this.#start, start, messages.rangeStart, from!);
    set(this.#end, end, messages.rangeEnd, to!);
    set(this.#window, span < 1 ? start / (1 - span) : 0, messages.visibleRange, `${from} – ${to}`);
  }

  #show(start: number, end: number): void {
    const { chart } = this;
    const full = chart?.fullDomain;
    if (!full) return;
    const { scale } = chart.look(false).model!.x;
    const isAll = start <= 0 && end >= 1;
    chart.view = isAll
      ? null
      : [valueAt(Math.max(0, start), full, scale), valueAt(Math.min(1, end), full, scale)];
  }

  #draw(): void {
    if (!this.#view) return;
    const scene = JSON.stringify(sceneOf(this.#view, this.#stage.size));
    if (scene === this.#drawn) return;
    this.#drawn = scene;
    this.#stage.draw(this.#view, DENSITY);
  }
}

function set(slider: HTMLInputElement, fraction: number, name: string, text: string): void {
  slider.valueAsNumber = fraction * 100;
  slider.ariaLabel = name;
  slider.ariaValueText = text;
}
