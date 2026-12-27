import type { ChartModel } from '../chart/model.ts';
import { english } from '../locale/messages.ts';
import { TABLE_ROWS, tableContent, tableMarkup } from './markup/table.ts';
import { ChartPart, find, reflect, shadowOf, type ChartFrame } from './part.ts';

/** Shortest time between refreshes, so streaming data stays readable. */
const REFRESH_MS = 500;

/** The visible data as a table, evenly sampled down to `rows` when there is more. */
export class ChartTable extends ChartPart {
  static readonly observedAttributes = ['rows'];

  readonly #details: HTMLDetailsElement;
  readonly #summary: HTMLElement;
  readonly #region: HTMLElement;
  readonly #table: HTMLTableElement;
  #refreshed = -Infinity;
  #pending = 0;

  constructor() {
    super();
    const shadow = shadowOf(this, this.attachInternals(), () => tableMarkup(english));
    this.#details = find(shadow, 'details');
    this.#summary = find(shadow, 'summary');
    this.#region = find(shadow, '[role=region]');
    this.#table = find(shadow, 'table');
    this.#details.addEventListener('toggle', () => this.chart?.invalidate());
  }

  override disconnectedCallback(): void {
    clearTimeout(this.#pending);
    super.disconnectedCallback();
  }

  static {
    reflect(this.prototype, { rows: TABLE_ROWS });
  }

  declare rows: number;

  override render({ model }: ChartFrame): void {
    if (model) {
      const { table, openTable } = model.locale.messages;
      this.#summary.textContent = openTable;
      this.#region.ariaLabel = table;
    }
    if (!this.#details.open || !model) return;
    clearTimeout(this.#pending);
    const wait = this.#refreshed + REFRESH_MS - performance.now();
    if (wait > 0) {
      this.#pending = window.setTimeout(() => this.#fill(model), wait);
    } else {
      this.#fill(model);
    }
  }

  #fill(model: ChartModel): void {
    this.#refreshed = performance.now();
    this.#table.innerHTML = tableContent(model, this.rows);
  }
}
