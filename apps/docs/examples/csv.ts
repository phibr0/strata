import type { ColumnInput } from '@strata/core';

/** Reads simple CSV without quoting. Each column becomes numbers, dates, times or categories. */
export function parseCsv(text: string): Record<string, ColumnInput> {
  const [header = [], ...rows] = text
    .trim()
    .split('\n')
    .map((line) => line.split(',').map((cell) => cell.trim()));
  return Object.fromEntries(
    header.map((name, i) => {
      const cells = rows.map((row) => row[i] ?? '');
      return [name, typed(cells)];
    }),
  );
}

function typed(cells: readonly string[]): ColumnInput {
  // An empty cell is a missing value, which charts show as a gap.
  if (cells.every((cell) => cell === '' || Number.isFinite(Number(cell)))) {
    return cells.map((cell) => (cell === '' ? Number.NaN : Number(cell)));
  }
  if (cells.every((cell) => /^\d{4}-\d\d-\d\d$/.test(cell))) {
    return cells.map((cell) => Temporal.PlainDate.from(cell));
  }
  if (cells.every((cell) => /^\d{4}-\d\d-\d\dT[\d:.]+$/.test(cell))) {
    return cells.map((cell) => Temporal.PlainDateTime.from(cell));
  }
  if (cells.every((cell) => /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(cell))) {
    return cells.map((cell) => Temporal.Instant.from(cell));
  }
  return cells;
}
