import { Lane, type Reducer } from '@strata/wasm';
import { BLOCK, type Column, type RowRange } from '../data/reader.ts';
import type { Interval } from '../scale/scale.ts';

const TILE = 128;

/** Rows from `start` to `end` in buckets of `size` rows, whose edges are multiples of it. */
export interface Buckets {
  readonly size: number;
  readonly start: number;
  readonly end: number;
  readonly summarized: boolean;
}

/** Buckets to reduce, and the rows a line has to know for that: they include a bucket of each neighbour. */
export interface Tile extends Buckets {
  readonly from: number;
  readonly until: number;
}

interface TileRequest {
  readonly x: Column;
  readonly low: Column;
  readonly high: Column;
  readonly tile: Tile;
  readonly step: number;
  /** Data ranges that become 0 to 1. */
  readonly frame: { readonly x: Interval; readonly y: Interval };
}

/**
 * Groups the visible rows into one or two buckets per pixel, with an extra one on each side to keep the ends off
 * screen. Buckets of whole blocks need no raw values, only the lowest and the highest ones that are known already.
 */
export function bucketsOf(retained: RowRange, rows: RowRange, width: number): Buckets {
  const size = 2 ** Math.floor(Math.log2(Math.max(1, (rows[1] - rows[0]) / width)));
  const summarized = size >= BLOCK;
  const start = Math.max(floorOf(retained, summarized), (Math.floor(rows[0] / size) - 1) * size);
  return {
    size,
    summarized,
    start,
    end: Math.max(start, Math.min(retained[1], (Math.ceil(rows[1] / size) + 1) * size)),
  };
}

/**
 * Splits buckets into tiles that lie at fixed row numbers, whatever part of
 * the data is visible. A tile only changes while rows are added to or dropped
 * from it, so moving the view needs just the ones that appear.
 */
export function tilesOf({ size, start, end, summarized }: Buckets, retained: RowRange): Tile[] {
  const rows = TILE * size;
  const floor = floorOf(retained, summarized);
  const last = Math.max(end, retained[1]);
  const first = Math.floor(start / rows);
  // Without reduction, there is nothing to choose.
  const margin = size > 1 ? size : 0;
  return Array.from({ length: Math.max(1, Math.ceil(end / rows) - first) }, (_, i) => {
    const [from, until] = [(first + i) * rows, (first + i + 1) * rows];
    return {
      size,
      summarized,
      start: Math.max(floor, from),
      end: Math.min(last, until),
      from: Math.max(floor, from - margin),
      until: Math.min(last, until + margin),
    };
  });
}

/** Block summaries only make sense for whole blocks. */
const floorOf = ([start]: RowRange, summarized: boolean): number =>
  summarized ? Math.ceil(start / BLOCK) * BLOCK : start;

/** Raw data stays in the shared table; WASM only holds a copy of the rows being reduced. */
export class WindowReducer {
  readonly #reducer: Reducer;

  constructor(reducer: Reducer) {
    this.#reducer = reducer;
  }

  /** `spans` keeps both extremes of every bucket as a line. The marks are a view into WASM memory, valid until the next call. */
  reduce(shape: 'line' | 'spans' | 'bar', request: TileRequest): Float32Array<ArrayBuffer> {
    const { tile, step, frame, low, high } = request;
    const { size, start, end, summarized } = tile;
    const isLine = shape === 'line' && !summarized;
    const [from, until] = isLine ? [tile.from, tile.until] : [start, end];
    this.#frame(frame);
    this.#load(request, [from, until], summarized);

    const unit = summarized ? size / BLOCK : size;
    const phase = (summarized ? from / BLOCK : from) % unit;
    const ranged = summarized || low !== high;
    const xScale = 1 / (frame.x[1] - frame.x[0]);
    return this.#output(
      isLine
        ? this.#reducer.lttb(unit, phase, from < start, until > end)
        : shape === 'bar'
          ? this.#reducer.bars(unit, phase, ranged, step * (summarized ? BLOCK : 1) * xScale)
          : this.#reducer.spans(unit, phase, ranged),
    );
  }

  points(x: Column, y: Column, rows: RowRange, frame: TileRequest['frame']): Float32Array<ArrayBuffer> {
    this.#frame(frame);
    this.#load({ x, low: y, high: y }, rows, false);
    return this.#output(this.#reducer.points());
  }

  #frame({ x, y }: TileRequest['frame']): void {
    this.#reducer.frame(x[0], 1 / (x[1] - x[0]), y[0], 1 / (y[1] - y[0]));
  }

  #load(
    { x, low, high }: Pick<TileRequest, 'x' | 'low' | 'high'>,
    range: RowRange,
    summarized: boolean,
  ): void {
    const count = Math.ceil((range[1] - range[0]) / (summarized ? BLOCK : 1));
    const lanes = [
      [Lane.X, x, 'first'],
      [Lane.Low, low, 'lows'],
      ...(summarized || low !== high ? ([[Lane.High, high, 'highs']] as const) : []),
    ] as const;
    // Reserve every lane first: growing memory detaches earlier views.
    for (const [lane, { wide }] of lanes) this.#reducer.reserve(lane, count, wide);
    for (const [lane, column, what] of lanes) {
      const address = this.#reducer.reserve(lane, count, column.wide);
      const target = new (column.wide ? Float64Array : Float32Array)(
        this.#reducer.memory.buffer,
        address,
        count,
      );
      if (summarized) column.readBlocks(what, range, target);
      else column.read(range, target);
    }
  }

  #output(length: number): Float32Array<ArrayBuffer> {
    const reducer = this.#reducer;
    return new Float32Array(reducer.memory.buffer as ArrayBuffer, reducer.output(), length);
  }
}
