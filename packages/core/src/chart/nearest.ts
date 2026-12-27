import { position, valueAt, type Interval, type Scale } from '../scale/scale.ts';
import { nearest, type Hit, type PointGrid } from './grid.ts';
import type { SeriesModel } from './model.ts';

/** Minimum comfortable pointer target, in CSS pixels. */
const REACH = 24;

export interface Pointer {
  /** Fractions of the plot, from the start of the x axis and from the lower end of the value axis. */
  readonly x: number;
  readonly up: number;
  /** Lengths of the two axes in CSS pixels. */
  readonly length: number;
  readonly height: number;
  readonly domains: readonly [x: Interval, y: Interval];
  readonly scales: readonly [x: Scale, y: Scale];
  readonly grid: () => PointGrid | null;
}

export function nearestPoint(series: SeriesModel, pointer: Pointer): Hit | null {
  const { x, up, length, height, domains, scales } = pointer;
  if (length <= 0 || height <= 0) return null;
  const reach = (at: number, amount: number, axis: 0 | 1): Interval => {
    const [a, b] = [at - amount, at + amount].map((v) => valueAt(v, domains[axis], scales[axis]));
    return a! <= b! ? [a!, b!] : [b!, a!];
  };
  const within = { x: reach(x, REACH / length, 0), y: reach(up, REACH / height, 1) };
  return search(series, pointer, within, REACH);
}

export function cellAt(series: SeriesModel, pointer: Pointer): Hit | null {
  const [x, y] = [pointer.x, pointer.up].map((at, axis) =>
    valueAt(at, pointer.domains[axis]!, pointer.scales[axis]),
  );
  const around = (at: number, size: number): Interval => [at - size / 2, at + size / 2];
  return search(series, pointer, { x: around(x!, series.step), y: around(y!, series.rise) }, Infinity);
}

function search(
  { x: xColumn, y: yColumn, rows }: SeriesModel,
  { x, up, length, height, domains, scales, grid }: Pointer,
  within: { readonly x: Interval; readonly y: Interval },
  radius: number,
): Hit | null {
  const distance = (atX: number, atY: number): number =>
    ((position(atX, domains[0], scales[0]) - x) * length) ** 2 +
    ((position(atY, domains[1], scales[1]) - up) * height) ** 2;
  const at = { x: valueAt(x, domains[0], scales[0]), y: valueAt(up, domains[1], scales[1]) };
  const hit = nearest(
    { x: xColumn, y: yColumn, rows, at, within, distance, radius: radius * radius },
    grid(),
  );
  return hit && { row: hit.row, distance: Math.sqrt(hit.distance) };
}
