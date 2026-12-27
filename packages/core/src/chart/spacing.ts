import type { Column, RowRange } from '../data/reader.ts';

/** Rows searched for the distance between the columns of a grid. */
const SEARCHED = 10_000;

/** The smallest distance between two neighbouring rows, for x values that repeat. Zero if there is only one. */
export function spacingOf(column: Column, [start, end]: RowRange): number {
  if (column.kind === 'category') return 1;
  let smallest = Infinity;
  const stop = Math.min(end, start + SEARCHED);
  for (let row = start + 1; row < stop; row++) {
    const distance = Math.abs(column.at(row) - column.at(row - 1));
    if (distance > 0 && distance < smallest) smallest = distance;
  }
  if (smallest === Infinity && end > stop) {
    const stride = Math.max(1, Math.floor((end - start) / SEARCHED));
    for (let row = start + stride; row < end; row += stride) {
      const distance = Math.abs(column.at(row) - column.at(row - stride));
      if (distance > 0 && distance < smallest) smallest = distance;
    }
  }
  return smallest === Infinity ? 0 : smallest;
}
