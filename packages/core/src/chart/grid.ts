import type { Column, RowRange, TableReader } from '../data/reader.ts';
import type { Interval } from '../scale/scale.ts';

/** Uniform grid over a point cloud, in shared memory so hover can read it directly. */
export interface PointGrid {
  readonly rows: RowRange;
  readonly x: Interval;
  readonly y: Interval;
  readonly side: number;
  /** Where each cell's run of rows begins; one extra entry closes the last cell. */
  readonly starts: Uint32Array<SharedArrayBuffer>;
  /** Rows grouped by cell, relative to `rows[0]`. */
  readonly members: Uint32Array<SharedArrayBuffer>;
}

/** Below this a plain scan is faster than building and reading an index. */
export const SCAN_LIMIT = 20_000;

const SLICE = 1 << 16;
const POINTS_PER_CELL = 8;

/** Counting sort by cell. Yields between slices so the caller can keep drawing frames. */
export function* buildGrid(
  table: TableReader,
  xName: string,
  yName: string,
): Generator<void, PointGrid | null> {
  const [x, y] = [table.column(xName), table.column(yName)];
  const { rows } = table;
  const [xs, ys] = [x.extent(rows), y.extent(rows)];
  if (!xs || !ys) return null;
  const count = rows[1] - rows[0];
  const side = Math.min(1024, Math.max(1, Math.ceil(Math.sqrt(count / POINTS_PER_CELL))));
  const cell = (row: number): number => {
    const [atX, atY] = [x.at(row), y.at(row)];
    return atX === atX && atY === atY ? cellOf(atY, ys, side) * side + cellOf(atX, xs, side) : -1;
  };
  const starts = new Uint32Array(new SharedArrayBuffer((side * side + 1) * 4));
  const members = new Uint32Array(new SharedArrayBuffer(count * 4));
  const stale = (): boolean => table.rows[1] - rows[0] > table.ring;

  for (let pass = 0; pass < 2; pass++) {
    const next = pass ? starts.slice() : null;
    for (let row = rows[0]; row < rows[1]; row++) {
      const slot = cell(row);
      if (slot >= 0) {
        if (next) members[next[slot]!++] = row - rows[0];
        else starts[slot + 1]! += 1;
      }
      if (row % SLICE === 0) {
        yield;
        if (stale()) return null;
      }
    }
    if (!pass) for (let i = 1; i < starts.length; i++) starts[i]! += starts[i - 1]!;
  }
  return stale() ? null : { rows, x: xs, y: ys, side, starts, members };
}

interface NearestQuery {
  readonly x: Column;
  readonly y: Column;
  readonly rows: RowRange;
  /** Values at the pointer. */
  readonly at: { readonly x: number; readonly y: number };
  readonly within: { readonly x: Interval; readonly y: Interval };
  readonly distance: (x: number, y: number) => number;
  readonly radius: number;
}

export interface Hit {
  readonly row: number;
  readonly distance: number;
}

export function nearest(query: NearestQuery, grid: PointGrid | null): Hit | null {
  const { x, y, rows, at, within, distance, radius } = query;
  let best = null as Hit | null;
  const consider = (row: number): void => {
    if (row < rows[0]) return;
    const [atX, atY] = [x.at(row), y.at(row)];
    // Written so that a missing value fails too.
    if (!(atX >= within.x[0] && atX <= within.x[1] && atY >= within.y[0] && atY <= within.y[1])) return;
    const candidate = distance(atX, atY);
    // Of two equally close points, the later one is drawn on top.
    if (best && candidate === best.distance ? row > best.row : candidate <= (best?.distance ?? radius))
      best = { row, distance: candidate };
  };

  if (
    grid &&
    (['x', 'y'] as const).every(
      (axis) => within[axis][1] >= grid[axis][0] && within[axis][0] <= grid[axis][1],
    )
  ) {
    const { side, starts, members } = grid;
    const range = (axis: 'x' | 'y'): [number, number] => [
      cellOf(within[axis][0], grid[axis], side),
      cellOf(within[axis][1], grid[axis], side),
    ];
    const [left, right] = range('x');
    const [bottom, top] = range('y');
    const [column, line] = [cellOf(at.x, grid.x, side), cellOf(at.y, grid.y, side)];
    const edge = (axis: 'x' | 'y', cell: number): number => {
      const [start, end] = grid[axis];
      const size = (end - start) / side;
      return Math.min(start + (cell + 1) * size, Math.max(start + cell * size, at[axis]));
    };
    // Ring by ring around the pointer, until no cell of a ring can hold anything closer. A crowd has
    // hundreds of thousands of points within reach, but the closest is in one of the first cells.
    for (let ring = 0, open = true; open; ring++) {
      open = false;
      for (let j = Math.max(bottom, line - ring); j <= Math.min(top, line + ring); j++) {
        const step = Math.abs(j - line) === ring ? 1 : 2 * ring;
        for (let i = column - ring; i <= column + ring; i += step) {
          if (i < left || i > right) continue;
          if (!(distance(edge('x', i), edge('y', j)) <= (best?.distance ?? radius))) continue;
          open = true;
          const cell = j * side + i;
          for (let k = starts[cell]!; k < starts[cell + 1]!; k++) consider(grid.rows[0] + members[k]!);
        }
      }
    }
  }
  // Rows appended since the index was built, or all of them for small tables.
  const unindexed = grid ? grid.rows[1] : rows[0];
  for (let row = Math.max(unindexed, rows[1] - SCAN_LIMIT); row < rows[1]; row++) consider(row);
  return best;
}

function cellOf(value: number, [start, end]: Interval, side: number): number {
  const cell = Math.floor(((value - start) / (end - start || 1)) * side);
  return Math.min(side - 1, Math.max(0, cell || 0));
}
