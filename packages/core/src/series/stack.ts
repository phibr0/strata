import type { Table } from '../data/table.ts';

/** Rows added up at once, before the page gets to draw a frame. Takes about 5 ms for three series. */
const BATCH = 1 << 19;
const CHUNK = 1 << 14;

const stacks = new WeakMap<Table, Map<string, Table>>();

export const lanesOf = (name: string): readonly [low: string, high: string] => [
  `${name}/low`,
  `${name}/high`,
];

/**
 * Negative values stack downwards. While there are more rows than fit into a
 * frame, the table ends early and grows with the next call.
 */
export function stack(
  source: Table,
  x: string,
  names: readonly string[],
  shares: boolean,
  batch = BATCH,
): Table {
  const known = stacks.get(source) ?? new Map<string, Table>();
  stacks.set(source, known);
  const key = JSON.stringify([x, shares, ...names]);
  const derived = known.get(key) ?? source.derive([x], names.flatMap(lanesOf));
  known.set(key, derived);

  const [first, end] = source.rows;
  const from = Math.max(first, derived.rows[1]);
  const stop = Math.min(end, from + batch);
  if (from >= stop) return derived;
  const chunk = Math.min(CHUNK, stop - from);
  const segments = names.map((name) => {
    const [low, high] = lanesOf(name);
    return {
      values: source.column(name),
      low: { name: low, rows: new Float32Array(chunk) },
      high: { name: high, rows: new Float32Array(chunk) },
    };
  });
  for (let start = from; start < stop; start += chunk) {
    const count = Math.min(chunk, stop - start);
    for (let i = 0; i < count; i++) {
      let [above, below, total] = [0, 0, 1];
      if (shares) {
        total = 0;
        for (const { values } of segments) {
          const v = values.at(start + i);
          if (Number.isFinite(v)) total += Math.abs(v);
        }
        total ||= 1;
      }
      for (const { values, low, high } of segments) {
        const value = values.at(start + i) / total;
        // A missing value leaves a hole, and the next segment moves into its place.
        if (value < 0) {
          low.rows[i] = below + value;
          high.rows[i] = below;
          below += value;
        } else {
          low.rows[i] = value >= 0 ? above : Number.NaN;
          high.rows[i] = above + value;
          if (value > 0) above += value;
        }
      }
    }
    for (const { low, high } of segments) {
      derived.write(low.name, start, low.rows.subarray(0, count));
      derived.write(high.name, start, high.rows.subarray(0, count));
    }
    derived.publish(start + count);
  }
  return derived;
}
