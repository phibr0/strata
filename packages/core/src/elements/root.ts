import { atValue, ledBy, move, pick, sameActive, type Active, type Move } from '../chart/active.ts';
import { describeActive, summarize } from '../chart/describe.ts';
import { SCAN_LIMIT, type PointGrid } from '../chart/grid.ts';
import { resolveModel, type AxisInput, type ChartModel, type ViewInput } from '../chart/model.ts';
import { isSecondary, showsValues, type Side } from '../chart/ticks.ts';
import type { Table } from '../data/table.ts';
import { Locale } from '../locale/locale.ts';
import { english } from '../locale/messages.ts';
import { gridKey, type FrameSample } from '../render/protocol.ts';
import { inside, type Interval } from '../scale/scale.ts';
import { ColorProbe } from './color.ts';
import { cancelUpdate, requestArrival, requestUpdate } from './frame.ts';
import { glide, still } from './glide.ts';
import { rootMarkup } from './markup/root.ts';
import { find, Host, reflect, shadowOf, type ChartFrame, type ChartPart } from './part.ts';
import type { View } from './scene.ts';
import { ChartSeries } from './series.ts';
import { Stage } from './stage.ts';

/** Pause between updates while off screen. Assistive technology still finds recent values. */
const OFF_SCREEN_MS = 1000;

/** Time constant for easing the y axis to a new range, in milliseconds. */
const EASE_MS = 70;

const KEYS: Readonly<Record<string, Move>> = {
  ArrowLeft: 'previous',
  ArrowRight: 'next',
  PageDown: 'back',
  PageUp: 'forward',
  Home: 'first',
  End: 'last',
  ArrowUp: 'series-up',
  ArrowDown: 'series-down',
};

/** In a horizontal chart, up and down follow x, and left and right switch between series. */
const TURNED: Readonly<Record<string, string>> = {
  ArrowUp: 'ArrowLeft',
  ArrowDown: 'ArrowRight',
  ArrowLeft: 'ArrowUp',
  ArrowRight: 'ArrowDown',
};

interface AxisPart {
  readonly side: Side;
  readonly axisInput: AxisInput;
}

export interface ChartEventMap {
  'chart-active': CustomEvent<Active<ChartSeries>>;
  /** The user or a script zoomed or panned. Null means everything is visible. */
  'chart-view': CustomEvent<Interval | null>;
  /** Timings of one frame, while `profile` is set. */
  'chart-sample': CustomEvent<FrameSample>;
  /** The chart cannot draw, for example without WebGPU. */
  'chart-error': CustomEvent<string>;
}

/**
 * Owns the canvas, the data and the view. Everything else about a chart, from
 * axes to zooming, is a {@link ChartPart} placed inside it.
 */
export class ChartRoot extends Host {
  static readonly observedAttributes = [
    'label',
    'follow',
    'profile',
    'lang',
    'timezone',
    'unit',
    'horizontal',
  ];

  /** The element that receives pointer and keyboard input. */
  readonly plot: HTMLElement;

  readonly #internals = this.attachInternals();
  readonly #summary: HTMLElement;
  readonly #status: HTMLElement;
  readonly #surface: ColorProbe;
  readonly #parts = new Set<ChartPart>();
  readonly #grids = new Map<string, PointGrid>();
  readonly #languages = new MutationObserver(() => this.invalidate());
  readonly #visibility = new IntersectionObserver(
    (entries) => {
      this.#visible = entries.at(-1)!.isIntersecting;
      if (this.#visible && this.#timer !== undefined) this.invalidate();
    },
    { rootMargin: '25%' },
  );

  readonly #stage: Stage;
  #data: Table | null = null;
  #view: Interval | null = null;
  #model: ChartModel<ChartSeries> | null = null;
  /** Works out the model as of the last update, for any part of the data. */
  #resolve: (view: Interval | null, follow: number | null) => ChartModel<ChartSeries> | null = () => null;
  /** The value axes as drawn, easing towards the model's. */
  #values: readonly Interval[] = [];
  #active: Active<ChartSeries> = [];
  /** On screen or close to it. Assumed until the browser says otherwise. */
  #visible = true;
  /** Whether more than the active data changed since the last update. */
  #stale = true;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #lastFrame = 0;
  /** Whether the first drawing was requested since the chart was added to the page. */
  #arrived = false;
  #tracks: Tracks | null = null;
  #rearranged = false;
  #gliding: Animation | null = null;
  #mistake = '';
  /** Tables whose appends redraw the chart. Each value identifies one watcher. */
  readonly #watched = new Map<Table, symbol>();

  constructor() {
    super();
    const shadow = shadowOf(this, this.#internals, () => rootMarkup(english));
    this.plot = find(shadow, '#plot');
    this.#summary = find(shadow, '#summary');
    this.#status = find(shadow, '#status');
    this.#stage = new Stage(find(shadow, 'canvas'), {
      onResize: (last) => {
        this.#tracks = tracksOf(this);
        // CSS reports no transitions while hidden, so colors may be out of date.
        if (last.deviceWidth === 0) {
          this.#surface.forget();
          for (const series of this.series) series.refreshColor();
        }
        // Resizes are reported after layout but before paint, so drawing now shows the new size without delay.
        if (!this.#mistake) this.#attempt(() => this.#draw());
        if (this.#active.length > 0 || last.width === 0) this.invalidate();
      },
      onSample: (sample) => this.#emit('chart-sample', sample),
      onIndex: (key, grid) => this.#grids.set(key, grid),
      onError: (message) => this.#fail(message),
      onRestored: () => this.invalidate(),
    });
    this.#surface = new ColorProbe(find(shadow, '#surface'), () => this.invalidate());
    this.#internals.role = 'figure';
    // A dragging mouse pans. A finger that moves is not panning, or the browser would have taken over.
    const onPointer = ({ offsetX, offsetY, buttons, pointerType }: PointerEvent): void => {
      if (!this.#model || (buttons !== 0 && pointerType === 'mouse')) return;
      const { width, height } = this.#stage.size;
      const [length, across, along, down] = this.horizontal
        ? [height, width, offsetY, width - offsetX]
        : [width, height, offsetX, offsetY];
      const plot = { x: this.#model.x.domain, values: this.#values, length, height: across };
      this.#activate(
        pick(this.#model, plot, along, down, ({ table, input: { x, columns } }) => {
          const y = columns[0]!;
          const [start, end] = table.rows;
          const grid = this.#grids.get(gridKey(table.id, x, y)) ?? null;
          if ((grid?.rows[1] ?? start) + SCAN_LIMIT < end) this.#stage.index(table, x, y);
          return grid;
        }),
      );
    };
    for (const type of ['pointermove', 'click'] as const)
      this.plot.addEventListener(type, onPointer as EventListener);
    for (const type of ['pointerleave', 'blur'] as const)
      this.plot.addEventListener(type, () => this.#activate([]));
    for (const type of ['focusin', 'focusout'] as const) this.addEventListener(type, () => this.#describe());
    this.plot.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') return this.#activate([]);
      const direction = KEYS[(this.horizontal && TURNED[event.key]) || event.key];
      if (!direction || !this.#model) return;
      event.preventDefault();
      this.#activate(move(this.#model, this.#active, direction, this.horizontal));
    });
  }

  connectedCallback(): void {
    this.#status.hidden = true;
    this.#stage.connect();
    this.#surface.forget();
    this.#arrived = false;
    this.#visible = true;
    this.#visibility.observe(this);
    walkAncestors(this, (el) => {
      this.#languages.observe(el, { attributeFilter: ['lang'] });
      return null;
    });
    this.invalidate();
  }

  disconnectedCallback(): void {
    this.#watched.clear();
    this.#languages.disconnect();
    this.#visibility.disconnect();
    this.#gliding?.cancel();
    this.#gliding = null;
    this.#cancelFrame();
    this.#stage.close();
    this.#tracks = null;
  }

  attributeChangedCallback(): void {
    this.#internals.ariaLabel = this.label;
    this.invalidate();
  }

  static {
    reflect(this.prototype, {
      label: 'Chart',
      follow: Number.NaN,
      timeZone: ['timezone', null],
      unit: null,
      horizontal: false,
      profile: false,
    });
  }

  declare label: string;
  /** Keeps this many x units of the newest data in view. */
  declare follow: number | null;
  /** IANA name of the time zone for dates, such as `Europe/Berlin`. Defaults to the reader's own. Plain dates ignore it. */
  declare timeZone: string | null;
  /** Unit of the y values: a currency such as `EUR`, or an Intl unit such as `percent` or `celsius`. */
  declare unit: string | null;
  /** Whether x runs from top to bottom, which suits bars with long names. */
  declare horizontal: boolean;
  /** Emits a `chart-sample` event with timings for every frame. */
  declare profile: boolean;

  /** The table every series reads unless it has its own. */
  get data(): Table | null {
    return this.#data;
  }

  set data(table: Table | null) {
    this.#data = table;
    this.#active = [];
    this.#grids.clear();
    this.invalidate();
  }

  /** The visible x range, or null for everything. Setting it stops following. */
  get view(): Interval | null {
    return this.#view;
  }

  set view(view: Interval | null) {
    this.#view = view;
    this.invalidate();
    this.#emit('chart-view', view);
  }

  get domain(): Interval | null {
    return this.#model?.x.domain ?? null;
  }

  /** The x range with no zoom applied. */
  get fullDomain(): Interval | null {
    return this.#model?.full ?? null;
  }

  /** Every series, in document order, whether visible or not. */
  get series(): ChartSeries[] {
    return [...this.#parts]
      .filter((part) => part instanceof ChartSeries)
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }

  get active(): Active<ChartSeries> {
    return this.#active;
  }

  /**
   * Shows the data at an x value, as if the reader pointed at it. Categories
   * go by name. Null, or a value this chart has no data for, shows none.
   */
  point(x: number | string | null): void {
    this.#activate(this.#model && x !== null ? atValue(this.#model, x) : []);
  }

  attach(part: ChartPart): void {
    this.#parts.add(part);
    this.rearrange();
  }

  detach(part: ChartPart): void {
    this.#parts.delete(part);
    this.rearrange();
  }

  /** Like `invalidate`, after a change that may move the plot. The chart glides to its new layout. */
  rearrange(): void {
    this.#rearranged = true;
    this.invalidate();
  }

  /** Schedules one redraw for the next frame, however often it is called. Off screen, updates come once a second. */
  invalidate(): void {
    this.#stale = true;
    this.#schedule();
  }

  #schedule(): void {
    if (!this.isConnected) return;
    if (!this.#arrived && (this.#data || this.series.some((item) => item.data))) {
      this.#arrived = true;
      queueMicrotask(() => {
        for (const { localName } of this.querySelectorAll(':not(:defined)')) {
          const [, name] = /^chart-(.+?)(-series)?$/.exec(localName) ?? [];
          if (name)
            console.error(`<${localName}> does nothing yet. Import '@strata/core/${name}' to use it.`);
        }
      });
      requestArrival({
        update: () => this.#render(performance.now()),
        measure: () => this.isConnected && this.#stage.measure(),
      });
    }
    if (this.#visible) requestUpdate(this, (now) => this.#render(now));
    else this.#timer ??= setTimeout(() => this.#render(performance.now()), OFF_SCREEN_MS);
  }

  #cancelFrame(): void {
    cancelUpdate(this);
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  override addEventListener<K extends keyof ChartEventMap>(
    type: K,
    listener: (this: ChartRoot, event: ChartEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(...args: Parameters<HTMLElement['addEventListener']>): void {
    super.addEventListener(...args);
  }

  #render(now: number): void {
    // Another chart's update may have removed this one a moment ago.
    if (!this.isConnected) return;
    this.#cancelFrame();
    if (this.#stale) {
      this.#attempt(() => this.#update(now));
    } else if (this.#model) {
      if (this.matches(':focus-within')) this.#describe();
      const frame = this.#frameFor(this.#model.locale);
      for (const part of this.#parts) part.renderActive(frame);
      if (this.#model.series.some(({ input }) => input.spec.highlights)) this.#draw();
    }
  }

  /** Shows mistakes in the markup, such as an unknown column, until they are corrected. */
  #attempt(work: () => void): void {
    let mistake = '';
    try {
      work();
    } catch (error) {
      mistake = error instanceof Error ? error.message : String(error);
    }
    if (mistake === this.#mistake) return;
    this.#mistake = mistake;
    if (mistake) this.#fail(mistake);
    else this.#status.hidden = true;
  }

  #update(now: number): void {
    this.#stale = false;
    const elapsed = now - this.#lastFrame;
    this.#lastFrame = now;
    const series = this.series;
    let index = 0;
    for (const item of series) item.assignColor(item.spec.ink ? 0 : index++);
    const ready = series.filter((item) => !item.hidden && (item.data ?? this.#data));
    // Watching starts before reading, so no append can slip in between.
    const watched = new Set([...ready.map(({ table }) => table), ...(this.#data ? [this.#data] : [])]);
    for (const table of this.#watched.keys()) if (!watched.has(table)) this.#watched.delete(table);
    for (const table of watched) {
      if (this.#watched.has(table)) continue;
      const watcher = Symbol(table.id);
      this.#watched.set(table, watcher);
      void (async () => {
        while (this.#watched.get(table) === watcher) {
          const [, end] = table.rows;
          await table.changed(end);
          if (table.rows[1] !== end) this.invalidate();
        }
      })();
    }
    const locale = Locale.of(
      walkAncestors(this, (el) => el.getAttribute('lang')),
      this.timeZone,
    );
    const parts = [...this.#parts];
    const axesList = parts.filter((part): part is ChartPart & AxisPart => 'axisInput' in part);
    const valueAxesList = axesList.filter(({ side }) => showsValues(side, this.horizontal));
    const [first, second] = [false, true].map((other) =>
      valueAxesList.find(({ side }) => isSecondary(side) === other),
    );
    // An axis alone on the second side shows the first one there.
    const xAxis = axesList.find((axis) => !valueAxesList.includes(axis));
    const axes: Pick<ViewInput, 'unit' | 'xAxis' | 'valueAxes' | 'include'> = {
      unit: this.unit,
      ...(xAxis && { xAxis: xAxis.axisInput }),
      valueAxes: [first ?? second, second].map((axis) => axis?.axisInput ?? {}),
      include: parts.flatMap((part) => part.reach()),
    };
    this.#resolve = (view, follow) => resolveModel(ready, { ...axes, view, follow, locale });
    this.#model = this.#resolve(this.#view, this.follow);
    if (this.#model) {
      const step = 1 - Math.exp(-elapsed / EASE_MS);
      let isMoving = false;
      this.#values = this.#model.values.map(({ domain, scale }, i): Interval => {
        const from = this.#values[i];
        const range = domain[1] - domain[0];
        const settled = !from || from.every((value, end) => Math.abs(value - domain[end]!) < range * 1e-3);
        // Halfway to a logarithm, a domain could still include zero.
        if (settled || still.matches || scale.log) return domain;
        isMoving = true;
        return [from[0] + (domain[0] - from[0]) * step, from[1] + (domain[1] - from[1]) * step];
      });
      if (isMoving || this.#model.pending) this.invalidate();
    }
    const [lead] = this.#active;
    if (lead) {
      const activeSeries = this.#model?.series.find(({ input }) => input === lead.series.input);
      const isDerived = lead.series.input.spec.derive !== undefined;
      // Computed tables replace all their rows at once, so the same mark has a new row.
      const row = lead.row + (isDerived && activeSeries ? activeSeries.rows[0] - lead.series.rows[0] : 0);
      const isGone = !activeSeries || row < activeSeries.table.rows[0] || row >= activeSeries.table.rows[1];
      if (!this.#model || isGone || !inside(lead.x, this.#model.x.domain, this.#model.x.scale)) {
        this.#activate([]);
      } else {
        this.#active = ledBy(this.#model, activeSeries, row);
      }
    }
    this.#describe();

    const frame = this.#frameFor(locale);
    for (const part of this.#parts) part.render(frame);
    if (this.#rearranged) {
      this.#rearranged = false;
      if (this.#tracks) {
        // While an earlier glide runs, its current step is what the reader sees.
        const from = this.#gliding?.playState === 'running' ? tracksOf(this) : this.#tracks;
        this.#gliding?.cancel();
        const to = (this.#tracks = tracksOf(this));
        this.#gliding =
          from.gridTemplateRows === to.gridTemplateRows && from.gridTemplateColumns === to.gridTemplateColumns
            ? null
            : glide(this, [from, to]);
      }
    }
    this.#draw();
  }

  #frameFor(locale: Locale): ChartFrame {
    const { width, height } = this.#stage.size;
    const { horizontal } = this;
    const x = this.#model?.x.domain ?? [0, 1];
    return {
      model: this.#model,
      locale,
      x,
      values: this.#values,
      horizontal,
      width,
      height,
      active: this.#active,
    };
  }

  #draw(): void {
    this.#stage.draw(this.look(false));
  }

  /** @internal What the chart looks like now, or with `whole` as if nothing was zoomed or hovered. For parts that draw it again. */
  look(whole: boolean): View {
    const model = whole ? this.#resolve(null, null) : this.#model;
    return {
      model,
      x: model?.x.domain ?? [0, 1],
      values: whole ? (model?.values.map(({ domain }) => domain) ?? []) : this.#values,
      horizontal: this.horizontal && !whole,
      surface: this.#surface.color,
      lead: whole ? undefined : this.#active[0],
      motion: !still.matches,
      profile: this.profile && !whole,
    };
  }

  #activate(active: Active<ChartSeries>): void {
    if (sameActive(active, this.#active)) return;
    this.#active = active;
    this.#emit('chart-active', active);
    this.#schedule();
  }

  /** Screen readers follow the active data only while something in the chart has the focus. */
  #describe(): void {
    const { plot } = this;
    const model = this.#model;
    if (!model) return;
    const isFollowed = this.matches(':focus-within');
    const active = isFollowed ? this.#active : [];
    const [lead] = active;
    const [start, end] = (lead?.series ?? model.series[0]!).rows;
    const aria = {
      ariaLabel: model.locale.messages.plot,
      ariaValueMin: '1',
      ariaValueMax: String(end - start),
      ariaValueNow: String(lead ? lead.row - start + 1 : 1),
      ariaValueText: describeActive(model, active),
    };
    for (const [key, value] of Object.entries(aria) as [keyof typeof aria, string][]) {
      if (plot[key] !== value) plot[key] = value;
    }
    // Reading the summary is on demand, so skip rebuilding it while nobody is there.
    if (this.#summary.textContent === '' || isFollowed) this.#summary.textContent = summarize(model);
  }

  #fail(message: string): void {
    this.#status.textContent = message;
    this.#status.hidden = false;
    this.#emit('chart-error', message);
  }

  #emit<K extends keyof ChartEventMap>(type: K, detail: ChartEventMap[K]['detail']): void {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

type Tracks = { readonly gridTemplateRows: string; readonly gridTemplateColumns: string };

function tracksOf(chart: ChartRoot): Tracks {
  const { gridTemplateRows, gridTemplateColumns } = getComputedStyle(chart);
  return { gridTemplateRows, gridTemplateColumns };
}

/** Walks ancestors, crossing out through shadow roots, until `visit` returns a value. */
function walkAncestors<T>(start: Node, visit: (el: Element) => T | null): T | null {
  for (
    let node: Node | null = start;
    node;
    node = node.parentNode ?? (node instanceof ShadowRoot ? node.host : null)
  ) {
    const found = node instanceof Element ? visit(node) : null;
    if (found !== null) return found;
  }
  return null;
}
