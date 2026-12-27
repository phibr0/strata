import type { SeriesInput } from '../chart/model.ts';
import { isSecondary } from '../chart/ticks.ts';
import type { Table } from '../data/table.ts';
import { announce } from '../render/client.ts';
import type { Color } from '../render/protocol.ts';
import type { SeriesRenderer, SeriesType } from '../series/renderer.ts';
import { optionOf, paramsOf } from '../series/options.ts';
import type { Attributes, SeriesSpec } from '../series/spec.ts';
import { SERIES } from './markup/root.ts';
import { ColorProbe } from './color.ts';
import { ChartPart, define, find, reflect, shadowOf } from './part.ts';

/** Categorical colors in the theme. Later series need another way to be told apart. */
const PALETTE_SIZE = 8;

/** One data series. Subclasses exist per chart type; see {@link defineSeries}. */
export abstract class ChartSeries extends ChartPart implements SeriesInput {
  abstract readonly type: SeriesType;

  readonly #shadow: ShadowRoot;
  readonly #probe: ColorProbe;
  readonly #palette = new CSSStyleSheet();
  #tokens: readonly ColorProbe[] = [];
  #ink = '';
  #data: Table | null = null;

  constructor() {
    super();
    this.#shadow = shadowOf(this, this.attachInternals(), () => SERIES);
    this.#shadow.adoptedStyleSheets.push(this.#palette);
    this.#probe = new ColorProbe(find(this.#shadow, 'i'), () => this.chart?.invalidate());
  }

  override connectedCallback(): void {
    this.refreshColor();
    if (this.#tokens.length === 0) {
      this.#tokens = (this.spec.palette ?? []).map((name) => {
        const probe = document.createElement('i');
        probe.style.setProperty('--token', `var(${name})`);
        this.#shadow.append(probe);
        return new ColorProbe(probe, () => this.chart?.invalidate());
      });
    }
    super.connectedCallback();
  }

  readonly attribute: Attributes = (name) => this.getAttribute(name);

  get spec(): SeriesSpec {
    return this.type.spec;
  }

  /** A table for this series alone. Falls back to the chart's. */
  get data(): Table | null {
    return this.#data;
  }

  set data(table: Table | null) {
    this.#data = table;
    this.chart?.invalidate();
  }

  get table(): Table {
    const table = this.#data ?? this.chart?.data;
    if (!table) throw new Error(`<${this.localName}> has no data`);
    return table;
  }

  static {
    reflect(this.prototype, { x: '', pattern: '', axis: '', stack: '' });
  }

  declare x: string;
  /** Names a fill pattern of the spec, so marks differ by more than color. */
  declare pattern: string;
  /** Side of the value axis it belongs to. `right` is the second one, or `top` in a horizontal chart. */
  declare axis: string;
  /** Series that name the same stack stand on top of each other. */
  declare stack: string;

  drawnAs(stacked: boolean): { kind: string; renderer: SeriesRenderer } {
    const { spec, renderer, stacked: other } = this.type;
    return stacked && other ? { kind: `${spec.kind}-stack`, renderer: other } : { kind: spec.kind, renderer };
  }

  get columns(): string[] {
    return this.spec.columns.map((name) => this.getAttribute(name) ?? '');
  }

  get label(): string {
    return this.getAttribute('label') ?? this.columns[0] ?? this.x;
  }

  set label(text: string) {
    this.setAttribute('label', text);
  }

  get color(): Color {
    return this.#probe.color;
  }

  get secondary(): boolean {
    return isSecondary(this.axis);
  }

  get params(): number[] {
    return paramsOf(this.spec, this.attribute);
  }

  /** Names of slices to leave out. The legend adds and removes them. */
  readonly omitted = new Set<string>();

  get choice(): number {
    const { choice } = this.spec;
    return choice ? Math.max(0, choice.values.indexOf(this.getAttribute(choice.name) ?? '')) : 0;
  }

  get palette(): Color[] {
    return this.#tokens.map(({ color }) => color);
  }

  /** For changes that CSS does not report. */
  refreshColor(): void {
    this.#probe.forget();
    for (const token of this.#tokens) token.forget();
  }

  /** Page styles on the element still win. */
  assignColor(index: number): void {
    const token = this.spec.ink ?? `--chart-series-${Math.min(index, PALETTE_SIZE - 1) + 1}`;
    if (token === this.#ink) return;
    this.#ink = token;
    this.#palette.replaceSync(`:host { color: var(${token}); }`);
    this.#probe.forget();
  }
}

export type SeriesElement<Spec extends SeriesSpec> = ChartSeries & {
  -readonly [Option in keyof Spec['options']]: Spec['options'][Option] extends number ? number : string;
} & { [Column in Spec['columns'][number]]: string } & (Spec['choice'] extends {
    name: infer Name extends string;
    values: readonly (infer Value)[];
  }
    ? { [Choice in Name]: Value }
    : unknown);

/** Registers `<chart-{kind}-series>`, with a property and attribute per value column and option. */
export function defineSeries(type: SeriesType): void {
  const { kind, columns, options, choice } = type.spec;
  announce(kind, type.renderer);
  class Series extends ChartSeries {
    static readonly observedAttributes = [
      'x',
      'label',
      'hidden',
      'pattern',
      'axis',
      'stack',
      ...(choice ? [choice.name] : []),
      ...columns,
      ...Object.keys(options),
    ];
    override readonly type = type;
  }
  reflect(Series.prototype, {
    ...Object.fromEntries(columns.map((name) => [name, ''])),
    ...(choice && { [choice.name]: choice.values[0]! }),
  });
  for (const [name, fallback] of Object.entries(options)) {
    Object.defineProperty(Series.prototype, name, {
      get(this: Series) {
        const numbers = optionOf(this.attribute, name, fallback);
        return typeof fallback === 'number' ? numbers[0]! : numbers.join(' ');
      },
      set(this: Series, value: string | number) {
        this.setAttribute(name, String(value));
      },
    });
  }
  define(`chart-${kind}-series`, Series);
}
