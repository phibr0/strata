import type { Interval } from '../scale/scale.ts';

/** Rows summarized by one min/max pair. Must be a power of two. */
export const BLOCK = 256;

/** Rows summarized once more, so that even a hundred million of them are searched in no time. */
const SPAN = 256 * BLOCK;

/** `instant` columns show in the chart's time zone; `plain` ones read the same everywhere. */
export type ColumnKind = 'number' | 'instant' | 'plain' | 'category';

/** Half-open range of logical row numbers. Row numbers never restart. */
export type RowRange = readonly [start: number, end: number];

export type Values = Float64Array<SharedArrayBuffer> | Float32Array<SharedArrayBuffer>;

export interface ColumnHandle {
  readonly kind: ColumnKind;
  readonly values: Values;
  /** Smallest and largest value of each block. The thread that needs them first works them out. */
  readonly lows: Values;
  readonly highs: Values;
  /** The block that each of these belongs to, counted from one. */
  readonly blocks: Int32Array<SharedArrayBuffer>;
  readonly categories: string[];
}

/** Everything another thread needs to open the same table without copying it. */
export interface TableHandle {
  readonly id: string;
  readonly capacity: number;
  readonly end: BigInt64Array<SharedArrayBuffer>;
  readonly columns: Readonly<Record<string, ColumnHandle>>;
}

export class Column {
  readonly kind: ColumnKind;
  readonly categories: readonly string[];
  readonly #handle: ColumnHandle;
  readonly #ring: number;
  #known: readonly [start: number, end: number, above: number, extent: Interval | null] = [0, 0, 0, null];
  /** Rows whose summaries are certain to exist, so that nobody checks them again. */
  #from = 0;
  #until = 0;
  /** By the row they start at. */
  readonly #spans = new Map<number, Interval>();

  constructor(handle: ColumnHandle) {
    this.kind = handle.kind;
    this.categories = handle.categories;
    this.#handle = handle;
    this.#ring = handle.values.length;
  }

  /** Whether values are stored as 64-bit floats. */
  get wide(): boolean {
    return this.#handle.values instanceof Float64Array;
  }

  at(row: number): number {
    return this.#handle.values[row % this.#ring] ?? Number.NaN;
  }

  read([start, end]: RowRange, target: Float64Array | Float32Array): void {
    copyRing(this.#handle.values, start, end, target);
  }

  readBlocks(
    what: 'first' | 'lows' | 'highs',
    [start, end]: RowRange,
    target: Float64Array | Float32Array,
  ): void {
    if (what === 'first') {
      for (let i = 0; i < target.length; i++) target[i] = this.at(start + i * BLOCK);
      return;
    }
    // One copy of all complete blocks is much faster than reading them one by one.
    const rest = end - ((end - start) % BLOCK);
    this.#summarize(start, rest);
    copyRing(this.#handle[what], start / BLOCK, rest / BLOCK, target);
    if (rest < end) target[target.length - 1] = this.#scan(rest, end)[what === 'lows' ? 0 : 1];
  }

  /** Smallest and largest value greater than `above`, ignoring missing ones. Whole blocks use the summary. */
  extent([start, end]: RowRange, above = -Infinity): Interval | null {
    const known = this.#known;
    if (known[0] === start && known[1] === end && known[2] === above) return known[3];
    let min = Infinity;
    let max = -Infinity;
    /** Whether a summary is enough. It is not if only some of its values are above. */
    const covers = (low: number, high: number): boolean => {
      if (low <= above && high > above) return false;
      if (low < min && low > above) min = low;
      if (high > max) max = high;
      return true;
    };
    for (let row = start; row < end;) {
      if (row % SPAN === 0 && row + SPAN <= end && covers(...this.#spanAt(row))) {
        row += SPAN;
        continue;
      }
      const stop = Math.min(end, (Math.floor(row / BLOCK) + 1) * BLOCK);
      if (stop - row < BLOCK || !covers(...this.#blockAt(row, stop))) covers(...this.#scan(row, stop, above));
      row = stop;
    }
    const extent: Interval | null = min <= max ? [min, max] : null;
    this.#known = [start, end, above, extent];
    return extent;
  }

  #blockAt(row: number, end: number): Interval {
    if (row + BLOCK > end) return this.#scan(row, end);
    this.#summarize(row, row + BLOCK);
    const { lows, highs } = this.#handle;
    const slot = (row / BLOCK) % lows.length;
    return [lows[slot]!, highs[slot]!];
  }

  /** Only complete blocks, because their rows never change. */
  #summarize(start: number, end: number): void {
    if (start > this.#until || end < this.#from) this.#from = this.#until = start;
    if (start >= this.#from) start = this.#until;
    this.#from = Math.min(this.#from, start);
    this.#until = Math.max(this.#until, end);
    const { values, lows, highs, blocks } = this.#handle;
    for (let row = start; row < end; row += BLOCK) {
      const name = row / BLOCK + 1;
      const slot = (name - 1) % blocks.length;
      if (Atomics.load(blocks, slot) === name) continue;
      let low = Infinity;
      let high = -Infinity;
      let low2 = Infinity;
      let high2 = -Infinity;
      const first = slot * BLOCK;
      // Nothing branches here, because processors cannot guess how arbitrary values compare.
      for (let i = first; i < first + BLOCK; i += 2) {
        const a = values[i]!;
        const b = values[i + 1]!;
        low = Math.min(low, a);
        high = Math.max(high, a);
        low2 = Math.min(low2, b);
        high2 = Math.max(high2, b);
      }
      low = Math.min(low, low2);
      high = Math.max(high, high2);
      // A missing value turns all of them into NaN.
      if (!(low > -Infinity && high < Infinity)) [low, high] = this.#scan(row, row + BLOCK);
      lows[slot] = low;
      highs[slot] = high;
      Atomics.store(blocks, slot, name);
    }
  }

  /** Smallest and largest number above a limit, or an interval that contains nothing. */
  #scan(start: number, end: number, above = -Infinity): Interval {
    let [low, high] = [Infinity, -Infinity];
    for (let row = start; row < end; row++) {
      const value = this.at(row);
      if (value > above && value < low) low = value;
      if (value > above && value > high && value < Infinity) high = value;
    }
    return [low, high];
  }

  /** Complete rows never change, so this is worked out only once. */
  #spanAt(row: number): Interval {
    let span = this.#spans.get(row);
    if (!span) {
      this.#summarize(row, row + SPAN);
      const { lows, highs } = this.#handle;
      const slots = Array.from({ length: SPAN / BLOCK }, (_, i) => (row / BLOCK + i) % lows.length);
      span = [Math.min(...slots.map((i) => lows[i]!)), Math.max(...slots.map((i) => highs[i]!))];
      this.#spans.set(row, span);
      // The ring has moved past this one.
      this.#spans.delete(row - SPAN * Math.ceil(this.#ring / SPAN + 1));
    }
    return span;
  }

  /** Requires ascending values. */
  lowerBound(value: number, [start, end]: RowRange): number {
    let [low, high] = [start, end];
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (this.at(middle) < value) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}

/** The half of a table that reads. The render worker needs no more. */
export class TableReader {
  readonly handle: TableHandle;
  readonly #columns: ReadonlyMap<string, Column>;

  constructor(handle: TableHandle) {
    this.handle = handle;
    this.#columns = new Map(
      Object.entries(handle.columns).map(([name, column]) => [name, new Column(column)]),
    );
  }

  get id(): string {
    return this.handle.id;
  }

  /** Physical rows per column, always a whole number of blocks. */
  get ring(): number {
    return Object.values(this.handle.columns)[0]?.values.length ?? 0;
  }

  get rows(): RowRange {
    const end = Number(Atomics.load(this.handle.end, 0));
    return [Math.max(0, end - this.handle.capacity), end];
  }

  column(name: string): Column {
    const column = this.#columns.get(name);
    if (column) return column;
    throw new Error(`Unknown column "${name}". Available: ${[...this.#columns.keys()].join(', ')}`);
  }

  /** Resolves once rows beyond `end` exist, or after `timeout` milliseconds. */
  async changed(end: number, timeout = 1000): Promise<void> {
    const wait = Atomics.waitAsync(this.handle.end, 0, BigInt(end), timeout);
    if (wait.async) await wait.value;
  }
}

function copyRing(ring: Values, start: number, end: number, target: Float64Array | Float32Array): void {
  const first = start % ring.length;
  const head = Math.min(end - start, ring.length - first);
  target.set(ring.subarray(first, first + head), 0);
  if (head < end - start) target.set(ring.subarray(0, end - start - head), head);
}
