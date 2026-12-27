import type { ActiveEntry } from '../chart/active.ts';
import type { ChartAxis } from './axis.ts';
import type { ChartLabels } from './labels.ts';
import { ChartPart, reflect } from './part.ts';
import type { ChartEventMap, ChartRoot } from './root.ts';

type Labelled = ChartAxis | (ChartLabels & { readonly side?: undefined });

const links = new Set<ChartLink>();

/** Set while passing a change on, because the charts that follow report it as well. */
let passing = false;

/**
 * Connects all charts whose links name the same `group`. Pointing at one of
 * them, or moving through it by keyboard, shows the data at the same x value
 * in all of them. Zooming and panning move them together, and their plots line
 * up, however long their labels are.
 */
export class ChartLink extends ChartPart {
  static readonly observedAttributes = ['group'];

  #listeners = new AbortController();
  readonly #labels = new Map<Labelled, number>();
  readonly #sizes = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      this.#labels.set((target.getRootNode() as ShadowRoot).host as Labelled, contentRect.width);
    }
    // Resizing plots from within an observer makes browsers report a ResizeObserver loop.
    requestAnimationFrame(() => this.#align());
  });
  #following = false;

  static {
    reflect(this.prototype, { group: '' });
  }

  declare group: string;

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.chart) return;
    this.#listeners = new AbortController();
    const { signal } = this.#listeners;
    this.chart.addEventListener('chart-active', ({ detail }) => this.#onActive(detail), { signal });
    this.chart.addEventListener('chart-view', ({ detail }) => this.#pass((chart) => (chart.view = detail)), {
      signal,
    });
    links.add(this);
    this.#adoptView();
  }

  override disconnectedCallback(): void {
    links.delete(this);
    this.#listeners.abort();
    this.#sizes.disconnect();
    this.#labels.clear();
    this.#align();
    super.disconnectedCallback();
  }

  override attributeChangedCallback(name: string, before: string | null, after: string | null): void {
    super.attributeChangedCallback(name, before, after);
    if (name === 'group' && before !== after) {
      if (before !== null) this.#align(before);
      this.#align();
    }
    this.#adoptView();
  }

  override render(): void {
    const current = new Set(
      this.chart!.querySelectorAll<Labelled>('chart-axis:defined, chart-labels:defined'),
    );
    for (const part of this.#labels.keys()) {
      if (current.has(part)) continue;
      this.#labels.delete(part);
      const target = part.shadowRoot?.querySelector('.labels, .ends');
      if (target) this.#sizes.unobserve(target);
    }
    for (const part of current) {
      if (this.#labels.has(part)) continue;
      this.#labels.set(part, 0);
      this.#sizes.observe(part.shadowRoot!.querySelector('.labels, .ends')!);
    }
  }

  /** Pads shorter labels. The observer ignores padding, so this never triggers it again. */
  #align(group = this.group): void {
    const peers = [...links].filter((link) => link.group === group);
    // Value labels have a column of their own, and no side.
    for (const side of ['left', 'right', undefined]) {
      const axes = peers
        .flatMap((link) => [...link.#labels])
        .filter(([axis]) => axis.isConnected && axis.side === side);
      const widest = Math.max(0, ...axes.map(([, width]) => width));
      for (const [axis, width] of axes) axis.style.setProperty('--align', `${widest - width}px`);
    }
  }

  #onActive([lead]: ChartEventMap['chart-active']['detail']): void {
    if (passing) return;
    const lost = !lead && this.#following;
    this.#following = false;
    // Its own data moved on; the chart that leads still has a cursor.
    if (lost) return;
    this.#pass((chart, link) => {
      chart.point(lead ? valueOf(lead) : null);
      link.#following = lead !== undefined;
    });
  }

  #adoptView(): void {
    const { chart } = this;
    const view = this.#others.map((link) => link.chart!.view).find((range) => range !== null);
    if (!chart || !view || !links.has(this)) return;
    passing = true;
    chart.view = view;
    passing = false;
  }

  #pass(change: (chart: ChartRoot, link: ChartLink) => void): void {
    if (passing) return;
    passing = true;
    try {
      for (const link of this.#others) change(link.chart!, link);
    } finally {
      passing = false;
    }
  }

  get #others(): ChartLink[] {
    return [...links].filter((link) => link !== this && link.group === this.group);
  }
}

/** Tables number their categories in order of appearance, so between charts only the names agree. */
function valueOf({ x, series }: ActiveEntry): number | string {
  return series.x.categories[x] ?? x;
}
