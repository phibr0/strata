import type { Column, RowRange, TableReader } from '../data/reader.ts';
import type { Interval } from '../scale/scale.ts';
import type { SeriesRenderer } from '../series/renderer.ts';
import { dashLengths, type Trail } from './dashes.ts';
import type { Scene, SeriesScene } from './protocol.ts';
import { bucketsOf, tilesOf, type Buckets, type Tile, type WindowReducer } from './window.ts';

/** The data rectangle that geometry coordinates 0 to 1 stand for. */
export interface Frame {
  readonly x: Interval;
  readonly y: Interval;
}

export interface Geometry {
  readonly buffer: GPUBuffer;
  readonly extra: GPUBuffer | null;
  readonly frame: Frame;
  /** Range of the values that decide a color, in the units of `extra`. */
  readonly range: Interval;
  readonly count: number;
  /** The largest distance between two of them, as a share of the plot. */
  readonly stretch: number;
  /** Instance ranges to draw; a wrapped ring buffer needs two. */
  readonly draws: readonly (readonly [first: number, count: number])[];
}

export interface GeometrySource {
  readonly table: TableReader;
  readonly series: SeriesScene;
  readonly scene: Scene;
}

export interface GeometryBuilder {
  update(source: GeometrySource): Geometry;
  destroy(): void;
}

type GeometryFactory = (device: GPUDevice, reducer: WindowReducer) => GeometryBuilder;

const UNIT: Interval = [0, 1];

/** Floats per mark. */
const FLOATS = { line: 2, bar: 4, candle: 4 } as const;

/** How far the view may drift from the frame of its tiles, in lengths of either, before 32 bits get too coarse. */
const REACH = 8;

interface Reduced extends Tile {
  readonly marks: Float32Array<ArrayBuffer>;
  readonly extra: Float32Array<ArrayBuffer> | null;
}

/**
 * Reduces the visible window to about one mark per pixel. Tiles of it are kept
 * as long as they are visible, because neither moving the view nor scaling an
 * axis changes which rows matter.
 */
function windowed(shape: 'line' | 'bar' | 'candle'): GeometryFactory {
  return (device, reducer) => {
    const [storage, more] = [growingBuffer(device), growingBuffer(device)];
    let key = '';
    let frame: Frame = { x: UNIT, y: UNIT };
    let tiles: readonly Reduced[] = [];
    let dashed: unknown = null;
    let dashes = '';
    let trail: Trail | null = null;
    return {
      update({ table, series, scene }) {
        const { columns, log, rows, step, choice, params } = series;
        const [low, high = low] = columns.map((name) => table.column(name));
        const [logX, logY] = log;
        const x = table.column(series.x);
        // Read once, because rows may arrive at any moment.
        const retained = table.rows;
        const source = [table.id, series.x, columns, log, shape === 'line' || step].join();
        if (source !== key || !fits(frame.x, scene.x, logX) || !fits(frame.y, series.y, logY)) {
          tiles = [];
          // A logarithm needs exact ratios, which 32 bits only keep next to zero.
          frame = { x: logX ? [0, scene.x[1]] : scene.x, y: logY ? [0, series.y[1]] : series.y };
        }
        key = source;

        // Two marks across the thickness of a line are as good as more.
        const thickness = shape === 'line' ? Math.max(1, ((params[0] ?? 0) * scene.ratio) / 2) : 1;
        const parts = logX ? octaves(x, rows, scene.x) : [rows];
        const windows = parts.map((part, i) =>
          bucketsOf(
            [i ? part[0] : retained[0], part === parts.at(-1) ? retained[1] : part[1]],
            part,
            scene.width / parts.length / thickness,
          ),
        );
        const wanted: Tile[] = logX
          ? windows.map((window) => ({ ...window, from: window.start, until: window.end }))
          : tilesOf(windows[0]!, retained);
        let at = 0;
        const next = wanted.map((tile) => {
          while (at < tiles.length && tiles[at]!.start < tile.start) at++;
          const known = tiles[at];
          if (known && isSame(known, tile)) return known;
          const kind = shape === 'line' ? (logY ? 'spans' : 'line') : 'bar';
          const marks = reducer.reduce(kind, { x, low: low!, high: high!, tile, step, frame }).slice();
          const extra = shape === 'candle' ? endpoints(table, series, frame, tile, marks.length / 4) : null;
          return { ...tile, marks, extra };
        });
        // Keeping the list says that nothing changed.
        if (next.length !== tiles.length || next.some((tile, i) => tile !== tiles[i])) tiles = next;
        const marks = tiles.map((tile) => tile.marks);
        const buffer = storage.write(marks);
        const count = marks.reduce((total, { length }) => total + length, 0) / FLOATS[shape];
        let extra = shape === 'candle' ? more.write(tiles.map((tile) => tile.extra!)) : null;
        if (shape === 'line' && (params[2] ?? 0) > 0) {
          const { width, height, ratio, horizontal } = scene;
          const look = [scene.x, series.y, width, height, ratio, horizontal, params, choice].join();
          if (look !== dashes || tiles !== dashed || !trail) {
            trail = dashLengths(concat(marks), frame, { table, series, scene }, trail);
          }
          [dashes, dashed] = [look, tiles];
          extra = more.write([trail.lengths]);
        }
        // Marks of the first and the last tile that are out of sight. The pieces of a logarithmic axis fit it exactly.
        const [seen, first, last] = [windows[0]!, tiles[0]!, tiles.at(-1)!];
        const rate = shape === 'line' && (logY || seen.summarized) ? 2 : 1;
        const before = logX
          ? 0
          : (Math.floor(seen.start / seen.size) - Math.floor(first.start / seen.size)) * rate;
        const after = logX ? 0 : (Math.ceil(last.end / seen.size) - Math.ceil(seen.end / seen.size)) * rate;
        return {
          buffer,
          extra,
          frame,
          range: UNIT,
          count,
          // Only variants bend.
          stretch:
            choice > 0 ? stretchOf(marks, FLOATS[shape], logX) * (logX ? 1 : ratioOf(frame.x, scene.x)) : 0,
          draws: [[before, Math.max(0, count - before - after)]],
        };
      },
      destroy() {
        storage.destroy();
        more.destroy();
      },
    };
  };
}

const isSame = (a: Tile, b: Tile): boolean =>
  a.from === b.from &&
  a.until === b.until &&
  a.end === b.end &&
  a.size === b.size &&
  a.summarized === b.summarized;

const ratioOf = (frame: Interval, shown: Interval): number => (frame[1] - frame[0]) / (shown[1] - shown[0]);

/** Whether positions relative to `frame` are exact enough to show `shown`. Next to zero, a logarithm always is. */
function fits(frame: Interval, shown: Interval, log: boolean): boolean {
  const ratio = ratioOf(frame, shown);
  return log
    ? frame[0] === 0
    : ratio > 1 / REACH &&
        ratio < REACH &&
        shown.every((end) => Math.abs(end - frame[0]) < REACH * Math.abs(frame[1] - frame[0]));
}

/** On a logarithmic x axis, rows get denser with every doubling, so each doubling is reduced by itself. */
function octaves(x: Column, [start, end]: RowRange, [low, high]: Interval): RowRange[] {
  if (!(low > 0) || !(high > low)) return [[start, end]];
  const stops = [start];
  for (let at = low * 2; at < high; at *= 2) {
    const row = x.lowerBound(at, [start, end]);
    if (row > stops.at(-1)! && row < end) stops.push(row);
  }
  return stops.map((stop, i) => [stop, stops[i + 1] ?? end]);
}

function stretchOf(parts: readonly Float32Array[], floats: number, log: boolean): number {
  let largest = 0;
  let before = Number.NaN;
  for (const marks of parts) {
    for (let i = 0; i < marks.length; i += floats) {
      const after = marks[i]!;
      const distance = log ? Math.log2(after / before) / 8 : after - before;
      if (distance > largest) largest = distance;
      before = after;
    }
  }
  return largest;
}

function concat(parts: readonly Float32Array<ArrayBuffer>[]): Float32Array<ArrayBuffer> {
  if (parts.length === 1) return parts[0]!;
  const all = new Float32Array(parts.reduce((total, { length }) => total + length, 0));
  let offset = 0;
  for (const part of parts) {
    all.set(part, offset);
    offset += part.length;
  }
  return all;
}

const GAP = 1e30;

function endpoints(
  table: TableReader,
  { columns, log: [, logY] }: SeriesScene,
  { y }: Frame,
  { size, start, end }: Buckets,
  count: number,
): Float32Array<ArrayBuffer> {
  const [open, close] = [table.column(columns[2]!), table.column(columns[3]!)];
  const first = Math.floor(start / size);
  const base = logY ? 0 : y[0];
  const span = y[1] - base;
  const place = (value: number): number => (value === value ? (value - base) / span : GAP);
  const pairs = new Float32Array(count * 2);
  const pick = (col: Column, from: number, to: number, step: number): number => {
    for (let r = from; r !== to; r += step) {
      const v = col.at(r);
      if (v === v) return v;
    }
    return Number.NaN;
  };
  for (let i = 0; i < count; i++) {
    const from = Math.max(start, (first + i) * size);
    const to = Math.min(end, (first + i + 1) * size);
    pairs[i * 2] = place(pick(open, from, to, 1));
    pairs[i * 2 + 1] = place(pick(close, to - 1, from - 1, -1));
  }
  return pairs;
}

/** Rows converted per upload, so WASM memory stays small. */
const CHUNK = 1 << 18;

/**
 * Keeps every row on the GPU and lets the shader do the panning and zooming.
 * Streaming uploads only the new rows into a ring that mirrors the table's.
 */
const resident: GeometryFactory = (device, reducer) => {
  let buffers: GPUBuffer[] = [];
  let frame: Frame | null = null;
  let empty = true;
  let values: Interval = UNIT;
  let uploaded = 0;
  let key = '';
  const destroy = (): void => buffers.forEach((buffer) => buffer.destroy());
  return {
    update({ table, series }) {
      const x = table.column(series.x);
      const columns = series.columns.map((name) => table.column(name));
      const [start, end] = table.rows;
      const next = [table.id, series.x, series.columns, series.log].join();
      if (!frame || next !== key || (empty && end > start)) {
        destroy();
        buffers = columns.map(() =>
          device.createBuffer({
            size: table.ring * 8,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
          }),
        );
        const reach = (column: Column, log = false): Interval => widen(column.extent(table.rows), log);
        frame = { x: reach(x, series.log[0]), y: reach(columns[0]!, series.log[1]) };
        values = columns[1] ? reach(columns[1]) : UNIT;
        empty = end <= start;
        uploaded = start;
        key = next;
      }
      for (let row = Math.max(uploaded, start); row < end;) {
        const offset = row % table.ring;
        const stop = Math.min(end, row + CHUNK, row - offset + table.ring);
        for (const [i, column] of columns.entries()) {
          const points = reducer.points(x, column, [row, stop], { x: frame.x, y: i ? values : frame.y });
          device.queue.writeBuffer(buffers[i]!, offset * 8, points);
        }
        row = stop;
      }
      uploaded = end;
      const first = start % table.ring;
      const head = Math.min(end - start, table.ring - first);
      const draws = [
        [first, head],
        [0, end - start - head],
      ] as const;
      return {
        buffer: buffers[0]!,
        extra: buffers[1] ?? null,
        frame,
        range: values,
        count: table.ring,
        stretch: 0,
        draws: draws.filter(([, count]) => count > 0),
      };
    },
    destroy,
  };
};

function widen(interval: Interval | null, log: boolean): Interval {
  const [start, end] = interval ?? UNIT;
  return log ? [0, Math.max(end, 1e-30)] : start === end ? [start, start + 1] : [start, end];
}

export const geometries: Readonly<Record<SeriesRenderer['geometry'], GeometryFactory>> = {
  line: windowed('line'),
  bar: windowed('bar'),
  candle: windowed('candle'),
  rows: resident,
};

function growingBuffer(device: GPUDevice) {
  let buffer: GPUBuffer | null = null;
  let known: readonly Float32Array[] = [];
  return {
    /** Leading parts it already holds are not sent again. */
    write(parts: readonly Float32Array<ArrayBuffer>[]): GPUBuffer {
      const size = parts.reduce((total, { byteLength }) => total + byteLength, 0);
      if (!buffer || buffer.size < size) {
        buffer?.destroy();
        known = [];
        buffer = device.createBuffer({
          size: Math.max(1024, 2 ** Math.ceil(Math.log2(size))),
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
      }
      let [kept, offset] = [0, 0];
      while (kept < parts.length && parts[kept] === known[kept]) offset += parts[kept++]!.byteLength;
      if (kept < parts.length) device.queue.writeBuffer(buffer, offset, concat(parts.slice(kept)));
      known = parts;
      return buffer;
    },
    destroy: () => buffer?.destroy(),
  };
}
