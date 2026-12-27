import type { ActiveEntry } from '../../chart/active.ts';
import type { Hit } from '../../chart/grid.ts';
import type { SeriesInput, SeriesModel } from '../../chart/model.ts';
import type { Pointer } from '../../chart/nearest.ts';
import { Table, type RowRange } from '../../data/table.ts';
import type { Locale } from '../../locale/locale.ts';
import type { Derived } from '../spec.ts';

/** Most slices. With more categories, all but the largest become one slice called "Other". */
const COLORS = 8;

interface Sums {
  /** Totals by category, in order of appearance. */
  readonly totals: Map<string, number>;
  counted: RowRange;
  /** What is drawn, by the names of the slices and which of them are left out, and the rows it includes. */
  readonly pies: Map<string, { readonly table: Table; readonly end: number }>;
}

const known = new WeakMap<Table, Map<string, Sums>>();

/** Adds up the values of each category, and lays the sums end to end from 0 to 1. */
export function slice({ table, x, columns: [y], omitted }: SeriesInput, locale: Locale): Derived {
  const [names, values] = [table.column(x), table.column(y!)];
  const cache = known.get(table) ?? new Map<string, Sums>();
  known.set(table, cache);
  const { rows } = table;
  const keyOf = `${x}\0${y}\0${locale.language}`;
  let sums = cache.get(keyOf);
  // Rows the table dropped would have to be subtracted, so start over.
  if (!sums || sums.counted[0] !== rows[0]) {
    sums = { totals: new Map(), counted: [rows[0], rows[0]], pies: sums?.pies ?? new Map() };
  }
  cache.set(keyOf, sums);
  const { totals, counted, pies } = sums;
  const format = locale.number({ useGrouping: false });
  for (let row = counted[1]; row < rows[1]; row++) {
    const at = names.at(row);
    if (Number.isNaN(at)) continue;
    const name = names.categories[at] ?? format.format(at);
    const amount = values.at(row);
    // A slice cannot be less than nothing.
    totals.set(name, (totals.get(name) ?? 0) + (Number.isFinite(amount) && amount > 0 ? amount : 0));
  }
  sums.counted = [rows[0], rows[1]];

  let slices = [...totals];
  if (slices.length > COLORS) {
    const largest = new Set(slices.toSorted(([, a], [, b]) => b - a).slice(0, COLORS - 1));
    const rest = slices.filter((item) => !largest.has(item)).reduce((sum, [, value]) => sum + value, 0);
    const kept = slices.filter((item) => largest.has(item));
    const other = locale.messages.other;
    const existingOther = kept.findIndex(([name]) => name === other);
    if (existingOther >= 0) kept[existingOther] = [other, kept[existingOther]![1] + rest];
    else kept.push([other, rest]);
    slices = kept;
  }
  const isLeftOut = (name: string): boolean => omitted?.has(name) ?? false;
  const key = JSON.stringify(slices.map(([name]) => [name, isLeftOut(name)]));
  const existing = pies.get(key);
  let derived = existing?.table;
  if (!derived || existing!.end !== rows[1]) {
    const total = slices.reduce((sum, [name, value]) => sum + (isLeftOut(name) ? 0 : value), 0);
    let running = 0;
    const ends = slices.map(([name, value]) => {
      if (!isLeftOut(name)) running += value;
      return total > 0 ? running / total : 0;
    });
    const columns = {
      [x]: slices.map(([name]) => name),
      value: slices.map(([, value]) => value),
      start: [0, ...ends.slice(0, -1)],
      end: ends,
    };
    if (derived) derived.append(columns);
    else {
      if (pies.size >= 16) pies.delete(pies.keys().next().value!);
      derived = Table.create(columns, { capacity: Math.max(1, slices.length) });
    }
    pies.set(key, { table: derived, end: rows[1] });
  }
  return { table: derived, x, columns: ['value'], drawn: ['start', 'end'], step: 1, pending: false };
}

export function sliceAt(series: SeriesModel, { x, up, length, height }: Pointer): Hit | null {
  const [across, down] = [(x - 0.5) * length, (0.5 - up) * height];
  const radius = Math.hypot(across, down) / (Math.min(length, height) / 2);
  if (radius > 1 || radius < (series.input.params?.[0] ?? 0)) return null;
  const share = (Math.atan2(across, -down) / (2 * Math.PI) + 1) % 1;
  const [starts, ends] = series.drawn.ends;
  for (let row = series.rows[0]; row < series.rows[1]; row++) {
    if (share >= starts.at(row) && share < ends.at(row)) return { row, distance: 0 };
  }
  return null;
}

/** The middle of a slice, as fractions of both axes. */
export function middleOf(
  { series, row }: Pick<ActiveEntry, 'series' | 'row'>,
  length: number,
  height: number,
): readonly [x: number, up: number] {
  const [start, end] = series.drawn.ends;
  const angle = (start.at(row) + end.at(row)) * Math.PI;
  const radius = (Math.min(length, height) * (1 + (series.input.params?.[0] || 0.3))) / 4;
  return [0.5 + (Math.sin(angle) * radius) / length, 0.5 + (Math.cos(angle) * radius) / height];
}
