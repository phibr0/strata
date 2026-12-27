import { STREAMED, type Columns } from './library.ts';

/** Columns with room for everything that is streamed, so adding rows copies nothing. */
export interface GrowingColumns {
  readonly x: Float64Array;
  readonly y: Float32Array;
  rows: number;
}

export function growing({ x, y }: Columns): GrowingColumns {
  const columns = {
    x: new Float64Array(x.length + STREAMED),
    y: new Float32Array(x.length + STREAMED),
    rows: 0,
  };
  grow(columns, { x, y });
  return columns;
}

export function grow(columns: GrowingColumns, { x, y }: Columns): void {
  columns.x.set(x, columns.rows);
  columns.y.set(y, columns.rows);
  columns.rows += x.length;
}
