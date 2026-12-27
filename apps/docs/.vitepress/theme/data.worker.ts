/// <reference lib="webworker" />
import { Table } from '@strata/core/data';

/** Lines and bars share one time column, clouds have their own x columns, cells fill a square grid. */
export type Shape = 'lines' | 'clouds' | 'candles' | 'cells';

export type DataCommand =
  | {
      readonly type: 'stress';
      readonly shape: Shape;
      readonly series: number;
      readonly rows: number;
    }
  | { readonly type: 'stress-stream'; readonly enabled: boolean };

/** Milliseconds between two rows. */
const STEP = 10;

/** Rows generated at once, so that large tables never exist twice. */
const CHUNK = 1_000_000;

let grow: (() => void) | null = null;
let growing: ReturnType<typeof setInterval> | undefined;

function fill<Values extends Float32Array | Float64Array>(
  values: Values,
  next: (row: number) => number,
): Values {
  for (let row = 0; row < values.length; row++) values[row] = next(row);
  return values;
}

const cloud = (count: number, center: number): Float32Array =>
  fill(
    new Float32Array(count),
    () => center + Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()),
  );

type Block = Record<string, Float32Array | Float64Array>;

/** Makes the next rows of a scene, starting at a row counted from the first one. */
const makers: Readonly<
  Record<Shape, (series: number, rows: number) => (from: number, count: number) => Block>
> = {
  lines(series) {
    const levels = new Float64Array(series);
    // Spread out vertically, so they can be told apart.
    return (_, count) =>
      Object.fromEntries(
        Array.from(levels, (_, i) => [
          `y${i}`,
          fill(new Float32Array(count), () => {
            levels[i]! += Math.random() - 0.5 - levels[i]! * 0.002;
            return 20 + i * 4 + levels[i]!;
          }),
        ]),
      );
  },
  clouds: (series) => (_, count) =>
    Object.fromEntries(
      Array.from({ length: series }, (_, i) => (2 * Math.PI * i) / series).flatMap((angle, i) => [
        [`x${i}`, cloud(count, 3 * Math.cos(angle))],
        [`y${i}`, cloud(count, 3 * Math.sin(angle))],
      ]),
    ),
  candles() {
    let price = 100;
    return (_, count) => {
      const [open, high, low, close] = Array.from({ length: 4 }, () => new Float32Array(count)) as [
        Float32Array,
        Float32Array,
        Float32Array,
        Float32Array,
      ];
      for (let row = 0; row < count; row++) {
        open[row] = price;
        price = Math.max(1, price + (Math.random() - 0.5) * 2 + (100 - price) * 1e-4);
        close[row] = price;
        high[row] = Math.max(open[row]!, price) + Math.random();
        low[row] = Math.min(open[row]!, price) - Math.random();
      }
      return { open, high, low, close };
    };
  },
  cells(_, rows) {
    const side = Math.sqrt(rows);
    const wave = (at: number, period: number): number => Math.sin((at / side) * 2 * Math.PI * period);
    return (from, count) => {
      const [column, line] = [
        (row: number) => (from + row) % side,
        (row: number) => Math.floor((from + row) / side),
      ];
      return {
        x: fill(new Float32Array(count), column),
        y: fill(new Float32Array(count), line),
        value: fill(
          new Float32Array(count),
          (row) =>
            wave(column(row), 3) * wave(line(row), 2) + wave(column(row) + line(row), 5) + Math.random() / 4,
        ),
      };
    };
  },
};

function stress({ shape, series, rows }: Extract<DataCommand, { type: 'stress' }>): void {
  const make = makers[shape](series, rows);
  const isTimed = shape === 'lines' || shape === 'candles';
  const start = Temporal.Now.instant().subtract({ milliseconds: rows * STEP });
  const block = (from: number, count: number): Block => ({
    ...(isTimed && {
      time: fill(new Float64Array(count), (row) => start.epochMilliseconds + (from + row) * STEP),
    }),
    ...make(from, count),
  });
  const table = Table.create({ ...block(0, 1), ...(isTimed && { time: [start] }) }, { capacity: rows });
  let next = 1;
  const append = (count: number): void => {
    table.append(block(next, count));
    next += count;
  };
  while (next < rows) append(Math.min(CHUNK, rows - next));
  const pace = Math.max(1, Math.round(rows / 1000));
  grow = () => append(pace);
  postMessage({ type: 'stress', table: table.handle });
}

self.addEventListener('message', ({ data }: MessageEvent<DataCommand>) => {
  if (data.type === 'stress') return stress(data);
  clearInterval(growing);
  if (data.enabled) growing = setInterval(() => grow?.(), 16);
});
