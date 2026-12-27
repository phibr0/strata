import { X_TICKS, Y_TICKS, type AxisInput } from '../chart/model.ts';
import {
  isSecondary,
  placeTicks,
  showsValues,
  survives,
  type PlacedTick,
  type Side,
} from '../chart/ticks.ts';
import { axisClass, axisMarkup, placeOf, roomOf } from './markup/axis.ts';
import {
  ChartPart,
  find,
  numberAttribute,
  paintSwatch,
  reflect,
  shadowOf,
  write,
  type ChartFrame,
} from './part.ts';

export class ChartAxis extends ChartPart {
  static readonly observedAttributes = ['side', 'label', 'ticks', 'grid', 'unit', 'min', 'max', 'scale'];

  readonly #shadow: ShadowRoot;
  readonly #rules: HTMLElement;
  readonly #labels: HTMLElement;
  #format: ((value: number) => string) | null = null;
  /** Server-rendered ticks stay until the first data arrives. */
  #fresh = true;

  constructor() {
    super();
    this.#shadow = shadowOf(this, this.attachInternals(), () =>
      axisMarkup({ side: this.side, title: this.label, grid: this.grid, ticks: [], isX: this.#isX }),
    );
    this.#rules = find(this.#shadow, '.rules');
    this.#labels = find(this.#shadow, '.labels');
  }

  get #isX(): boolean {
    return !showsValues(this.side, this.closest('chart-root')?.hasAttribute('horizontal') ?? false);
  }

  static {
    reflect(this.prototype, {
      side: 'bottom',
      label: '',
      grid: false,
      unit: null,
      min: Number.NaN,
      max: Number.NaN,
      scale: null,
    });
  }

  declare side: Side;
  declare label: string;
  declare grid: boolean;
  /** Unit of the values on this axis. Defaults to the chart's. */
  declare unit: string | null;
  /** Where the axis starts and ends, instead of at round values around the data. */
  declare min: number | null;
  declare max: number | null;
  /** `linear`, `percent` for shares of a stack, or `log` after importing `@strata/core/log`. */
  declare scale: string | null;

  /** Roughly how many ticks to show. */
  get ticks(): number {
    return numberAttribute(this, 'ticks', this.#isX ? X_TICKS : Y_TICKS);
  }

  set ticks(count: number) {
    this.setAttribute('ticks', String(count));
  }

  get axisInput(): AxisInput {
    const { unit, min, max, scale, ticks } = this;
    return { unit, min, max, scale, ticks };
  }

  get format(): ((value: number) => string) | null {
    return this.#format;
  }

  set format(format: ((value: number) => string) | null) {
    this.#format = format;
    this.chart?.invalidate();
  }

  override render({ model, x, values, horizontal }: ChartFrame): void {
    const { side } = this;
    const isX = !showsValues(side, horizontal);
    const index = Math.min(Number(isSecondary(side)), values.length - 1);
    const dimension = isX ? model?.x : model?.values[index];
    // With two value axes, each one says which series it belongs to.
    const isShared = isX || values.length < 2;
    const own = isShared ? [] : (model?.series ?? []).filter(({ axis }) => axis === index);
    if (!model && this.#fresh) return;
    const shown = isX ? x : values[index]!;
    this.#rules.parentElement!.className = axisClass(side, isX);
    const existing = this.#labels.querySelector<HTMLElement>('.title');
    if (!this.label && own.length === 0) existing?.remove();
    else {
      const title = existing ?? create('b.title');
      if (!existing) {
        title.append(document.createElement('span'));
        this.#labels.prepend(title);
      }
      write(title.firstElementChild!, this.label);
      sync(
        title,
        'i',
        own.map(({ input }) => input),
        paintSwatch,
      );
    }
    this.#fresh = false;
    const ticks = dimension ? placeTicks(dimension, shown, this.ticks, this.#format) : [];
    const place = (element: HTMLElement, tick: PlacedTick): void => {
      element.dataset['p'] = String(placeOf(tick, side, isX));
    };
    sync(this.#rules, 'i.rule', this.grid ? ticks : [], place);
    sync(this.#labels, 'span.tick', ticks, (element, tick) => {
      place(element, tick);
      write(element, tick.label);
      element.dataset['survives'] = String(survives(tick));
    });
    this.#labels.style.setProperty('--room', roomOf(ticks, side, dimension?.scale.labelRoom ?? 1));
  }
}

/** Reuses elements in place, because axes update on every frame of a pan. */
function sync<Item>(
  parent: HTMLElement,
  selector: string,
  items: readonly Item[],
  update: (element: HTMLElement, item: Item) => void,
): void {
  const existing = [...parent.querySelectorAll<HTMLElement>(selector)];
  for (const extra of existing.splice(items.length)) extra.remove();
  items.forEach((item, i) => update(existing[i] ?? parent.appendChild(create(selector)), item));
}

function create(selector: string): HTMLElement {
  const [tag = '', name = ''] = selector.split('.');
  const element = document.createElement(tag);
  element.className = name;
  element.setAttribute('part', name);
  return element;
}
