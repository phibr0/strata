import type { Active } from '../chart/active.ts';
import type { ChartModel, SeriesModel } from '../chart/model.ts';
import type { Locale } from '../locale/locale.ts';
import type { Color } from '../render/protocol.ts';
import type { Interval } from '../scale/scale.ts';
import { numberOf } from '../series/options.ts';
import { toCss } from './color.ts';
import { swatchClass } from './markup/shared.ts';
import type { ChartRoot } from './root.ts';
import type { ChartSeries } from './series.ts';

export interface ChartFrame {
  /** Null while there is nothing to show. */
  readonly model: ChartModel<ChartSeries> | null;
  readonly locale: Locale;
  /** Domains as currently drawn, which may still be easing towards the model's. */
  readonly x: Interval;
  /** One per value axis. */
  readonly values: readonly Interval[];
  /** Whether x runs downwards and values to the right. */
  readonly horizontal: boolean;
  /** Plot size in CSS pixels. */
  readonly width: number;
  readonly height: number;
  readonly active: Active<ChartSeries>;
}

/** Frameworks also load components on the server, where there are no elements to extend. */
export const Host = globalThis.HTMLElement ?? (class {} as typeof HTMLElement);

/**
 * Base for everything placed inside `<chart-root>`. A part registers with its
 * chart while connected and re-renders whenever the chart does.
 */
export abstract class ChartPart extends Host {
  #chart: ChartRoot | null = null;

  get chart(): ChartRoot | null {
    return this.#chart;
  }

  connectedCallback(): void {
    this.#chart = this.closest<ChartRoot>('chart-root');
    this.#chart?.attach(this);
  }

  disconnectedCallback(): void {
    this.#chart?.detach(this);
    this.#chart = null;
  }

  attributeChangedCallback(name: string, _before: string | null, _after: string | null): void {
    if (name === 'side') this.#chart?.rearrange();
    else this.#chart?.invalidate();
  }

  /** Values the axes should include besides the data, as pairs of axis and value. */
  reach(): readonly (readonly [axis: number, value: number])[] {
    return [];
  }

  /** Called at most once per frame, and only when something changed. */
  render(_frame: ChartFrame): void {}

  /** Called instead of `render` when only the active data changed, which most parts do not show. */
  renderActive(_frame: ChartFrame): void {}
}

/** Registers an element, unless another copy of the library already did. */
export function define(name: string, element: CustomElementConstructor): void {
  const { customElements: registry } = globalThis;
  if (registry && !registry.get(name)) registry.define(name, element);
}

/** Reuses the server-rendered shadow root when there is one. */
export function shadowOf(host: HTMLElement, internals: ElementInternals, markup: () => string): ShadowRoot {
  if (internals.shadowRoot) return internals.shadowRoot;
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = markup();
  return root;
}

export function find<E extends HTMLElement>(root: ShadowRoot, selector: string): E {
  return root.querySelector<E>(selector)!;
}

/** Sets a text only if it differs, and within the same node, because a new one costs the browser more. */
export function write(element: Element, text: string): void {
  const node = element.firstChild as Text | null;
  if (!node) element.textContent = text;
  else if (node.data !== text) node.data = text;
}

/** Hiding what is hidden already would still make the browser check its styles. */
export function show(element: HTMLElement, visible: boolean): void {
  if (element.hidden === visible) element.hidden = !visible;
}

export function paintSwatch(swatch: HTMLElement, series: ChartSeries, color = series.color): void {
  const background = series.spec.background?.(series.attribute) ?? '';
  swatch.className = swatchClass(series.spec, background);
  swatch.style.setProperty('--swatch', toCss(color));
  swatch.style.setProperty('--pattern', background);
}

export function colorOf(
  { locale }: ChartModel,
  { input, rows, x }: SeriesModel<ChartSeries>,
  row: number,
): Color {
  const isOther = x.categories[x.at(row)] === locale.messages.other;
  return (input.spec.slices && !isOther && input.palette[row - rows[0]]) || input.color;
}

export function numberAttribute<Fallback>(
  host: Element,
  name: string,
  fallback: Fallback,
): number | Fallback {
  return numberOf(host.getAttribute(name), fallback);
}

type Reflected = string | number | boolean | null | readonly [attr: string, fallback: string | null];

/** The type of a fallback decides how its attribute is read. NaN stands for a number that defaults to null. */
export function reflect(prototype: object, properties: Readonly<Record<string, Reflected>>): void {
  for (const [property, spec] of Object.entries(properties)) {
    const [attr, fallback] = Array.isArray(spec) ? spec : [property, spec];
    const isBool = typeof fallback === 'boolean';
    const isNum = typeof fallback === 'number';
    Object.defineProperty(prototype, property, {
      get(this: Element) {
        if (isBool) return this.hasAttribute(attr);
        if (isNum) return numberAttribute(this, attr, Number.isNaN(fallback) ? null : fallback);
        return this.getAttribute(attr) ?? fallback;
      },
      set(this: Element, value: string | number | boolean | null) {
        if (isBool) this.toggleAttribute(attr, Boolean(value));
        else if (value === null) this.removeAttribute(attr);
        else this.setAttribute(attr, String(value));
      },
    });
  }
}
