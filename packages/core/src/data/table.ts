import {
  BLOCK,
  TableReader,
  type ColumnHandle,
  type ColumnKind,
  type TableHandle,
  type Values,
} from './reader.ts';

export { BLOCK, type Column, type RowRange, type TableHandle } from './reader.ts';

/** Spare rows so a batch being written never lands on rows still being read. */
const GUARD = 4096;

/**
 * Numbers may also continue a column of times, as epoch milliseconds. That is
 * the fastest way to load or stream many rows.
 */
export type ColumnInput =
  | ArrayLike<number>
  | readonly Temporal.Instant[]
  | readonly Temporal.PlainDate[]
  | readonly Temporal.PlainDateTime[]
  | readonly string[];

export interface TableOptions {
  /** Rows to retain. Appending past it drops the oldest rows. Defaults to the initial row count. */
  readonly capacity?: number;
}

/**
 * A columnar table in shared memory. One thread appends; any thread that holds
 * the handle reads the same bytes, so hover lookups, the render worker and a
 * data-producing worker all share a single copy.
 */
export class Table extends TableReader {
  static create(columns: Readonly<Record<string, ColumnInput>>, options: TableOptions = {}): Table {
    if (typeof SharedArrayBuffer === 'undefined') {
      throw new Error(
        'Strata needs a cross-origin isolated page. Serve it with "Cross-Origin-Opener-Policy: same-origin" and "Cross-Origin-Embedder-Policy: require-corp".',
      );
    }
    const inputs = Object.entries(columns);
    const rows = Math.max(0, ...inputs.map(([, input]) => input.length));
    const capacity = Math.max(1, options.capacity ?? rows);
    const blocks = Math.ceil((capacity + Math.min(GUARD, capacity)) / BLOCK) + 1;
    const table = new Table({
      id: crypto.randomUUID(),
      capacity,
      end: new BigInt64Array(new SharedArrayBuffer(8)),
      columns: Object.fromEntries(inputs.map(([name, input]) => [name, allocate(input, blocks)])),
    });
    if (rows > 0) table.append(columns);
    return table;
  }

  /**
   * An empty table for values computed from this one, with the same row numbers.
   * `kept` columns share this table's memory; the caller fills the `added` ones.
   */
  derive(kept: readonly string[], added: readonly string[]): Table {
    const { capacity, columns } = this.handle;
    const blocks = this.ring / BLOCK;
    const derived = new Table({
      id: crypto.randomUUID(),
      capacity,
      end: new BigInt64Array(new SharedArrayBuffer(8)),
      columns: {
        ...Object.fromEntries(kept.map((name) => [name, columns[name]!])),
        ...Object.fromEntries(added.map((name) => [name, allocate(new Float32Array(), blocks)])),
      },
    });
    derived.publish(this.rows[0]);
    return derived;
  }

  /** Makes rows up to `end` visible to every thread, after {@link Table.write} filled them. */
  publish(end: number): void {
    Atomics.store(this.handle.end, 0, BigInt(end));
    Atomics.notify(this.handle.end, 0);
  }

  /** Opens a table created on another thread. */
  static open(handle: TableHandle): Table {
    return new Table(handle);
  }

  /** Appends rows and wakes every thread waiting in {@link changed}. */
  append(columns: Readonly<Record<string, ColumnInput>>): void {
    const [, start] = this.rows;
    const handles = Object.entries(this.handle.columns);
    const lengths = new Set(handles.map(([name]) => columns[name]?.length));
    const [length] = lengths;
    if (length === undefined || lengths.size !== 1) {
      throw new Error('append() needs every column, all with the same number of rows');
    }
    const skipped = Math.max(0, length - this.handle.capacity);
    for (const [name, { categories }] of handles) {
      const values = encode(columns[name]!, categories);
      this.write(name, start + skipped, slice(values, skipped, length));
    }
    this.publish(start + length);
  }

  /** Fills rows of one column. Readers see them after {@link publish}. */
  write(name: string, start: number, input: ArrayLike<number>): void {
    const { values } = this.handle.columns[name]!;
    const ring = values.length;
    for (let done = 0; done < input.length;) {
      const offset = (start + done) % ring;
      const count = Math.min(input.length - done, ring - offset);
      values.set(slice(input, done, done + count), offset);
      done += count;
    }
  }
}

function allocate(input: ColumnInput, blocks: number): ColumnHandle {
  const kind = kindOf(input);
  const narrow = input instanceof Float32Array || kind === 'category';
  const make = (length: number): Values =>
    narrow
      ? new Float32Array(new SharedArrayBuffer(length * 4))
      : new Float64Array(new SharedArrayBuffer(length * 8));
  return {
    kind,
    values: make(blocks * BLOCK),
    lows: make(blocks),
    highs: make(blocks),
    blocks: new Int32Array(new SharedArrayBuffer(blocks * 4)),
    categories: [],
  };
}

function kindOf(input: ColumnInput): ColumnKind {
  const first: unknown = input[0];
  if (first instanceof Temporal.Instant) return 'instant';
  if (first instanceof Temporal.PlainDate || first instanceof Temporal.PlainDateTime) return 'plain';
  if (typeof first === 'string') return 'category';
  if (first === undefined || typeof first === 'number') return 'number';
  throw new Error(
    first instanceof Date
      ? 'Columns take Temporal values. Convert a Date with date.toTemporalInstant().'
      : 'Columns take numbers, strings, Temporal.Instant, Temporal.PlainDate or Temporal.PlainDateTime.',
  );
}

function encode(input: ColumnInput, categories: string[]): ArrayLike<number> {
  switch (kindOf(input)) {
    case 'number':
      return input as ArrayLike<number>;
    case 'instant':
      return Array.from(input as readonly Temporal.Instant[], (instant) => instant.epochMilliseconds);
    case 'plain':
      // Stored as if in UTC, and always shown in UTC, so no time zone can shift them.
      return Array.from(
        input as readonly Temporal.PlainDate[],
        (plain) => plain.toZonedDateTime('UTC').epochMilliseconds,
      );
    case 'category':
  }
  const codes = new Map(categories.map((name, code) => [name, code]));
  return Array.from(input as readonly string[], (name) => {
    const code = codes.get(name) ?? categories.push(name) - 1;
    codes.set(name, code);
    return code;
  });
}

function slice(input: ArrayLike<number>, start: number, end: number): ArrayLike<number> {
  if (start === 0 && end === input.length) return input;
  if (ArrayBuffer.isView(input)) return (input as Float64Array).subarray(start, end);
  return Array.prototype.slice.call(input, start, end);
}
