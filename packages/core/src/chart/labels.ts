import { inside, position, type Interval } from '../scale/scale.ts';
import { topOf } from './active.ts';
import type { ChartModel, SeriesInput, SeriesModel } from './model.ts';

/** More marks than this in view are always too narrow for their values. */
const MOST = 200;

/** Rows to look back for a value, in case the latest ones are missing. */
const PATIENCE = 1000;

interface Shown {
  readonly x: Interval;
  readonly values: readonly Interval[];
}

export interface EndLabel<Input extends SeriesInput = SeriesInput> {
  readonly input: Input;
  readonly text: string;
  /** Height as a fraction of the plot. */
  readonly up: number;
}

export interface BarLabels {
  readonly series: SeriesModel;
  /** Distance between bars as a fraction of the x axis. */
  readonly step: number;
  readonly labels: readonly {
    readonly text: string;
    /** Center of the step and end of the bar, as fractions of the axes. */
    readonly at: number;
    readonly up: number;
    readonly isNegative: boolean;
  }[];
}

/** `gap` is the least distance between two labels, as a fraction of the plot's height. */
export function endLabels<Input extends SeriesInput>(
  model: ChartModel<Input>,
  { x, values }: Shown,
  gap: number,
): EndLabel<Input>[] {
  const labels = model.series
    .filter(({ input }) => input.spec.labels === 'end')
    .flatMap((series) => {
      const { rows, x: column, y, axis, input, drawn } = series;
      let row = rows[1] - 1;
      const first = Math.max(rows[0], row - PATIENCE);
      while (row >= first && (Number.isNaN(y.at(row)) || !inside(column.at(row), x, model.x.scale))) row--;
      if (row < first) return [];
      const { scale, format } = model.values[axis]!;
      // The segment of a stack is labelled in its middle.
      const top = drawn.covered
        ? scale.log
          ? Math.sqrt(Math.max(0, drawn.ends[0].at(row) * drawn.ends[1].at(row)))
          : (drawn.ends[0].at(row) + drawn.ends[1].at(row)) / 2
        : topOf(series, row);
      if (!inside(top, values[axis]!, scale)) return [];
      const up = Math.min(1, Math.max(0, position(top, values[axis]!, scale)));
      return [{ input, text: format(y.at(row)), up }];
    })
    .toSorted((a, b) => a.up - b.up);
  const spread = spreadOut(
    labels.map(({ up }) => up),
    gap,
  );
  return labels.map((label, i) => ({ ...label, up: spread[i]! }));
}

/** Moves ascending positions apart until they keep a distance, each as little as possible, within 0 to 1. */
function spreadOut(positions: readonly number[], gap: number): number[] {
  if (positions.length <= 1) return [...positions];
  const step = Math.min(gap, 1 / (positions.length - 1));
  // Positions that push each other move as one group around their common middle.
  const groups: { sum: number; count: number }[] = [];
  const startOf = ({ sum, count }: { sum: number; count: number }): number =>
    Math.min(1 - (count - 1) * step, Math.max(0, sum / count - ((count - 1) * step) / 2));
  for (const position of positions) {
    let group = { sum: position, count: 1 };
    for (let last = groups.at(-1); last; last = groups.at(-1)) {
      if (startOf(last) + last.count * step <= startOf(group)) break;
      group = { sum: last.sum + group.sum, count: last.count + group.count };
      groups.pop();
    }
    groups.push(group);
  }
  return groups.flatMap((group) => Array.from({ length: group.count }, (_, i) => startOf(group) + i * step));
}

export function barLabels(model: ChartModel, { x, values }: Shown): BarLabels[] {
  return model.series.flatMap((series) => {
    const { input, rows, x: column, y, axis, drawn, step } = series;
    const { scale, format } = model.values[axis]!;
    if (input.spec.labels !== 'each' || rows[1] - rows[0] > MOST) return [];
    // Shares always add up to the same total.
    if (drawn.covered && format !== scale.format) return [];
    const labels = [];
    for (let row = rows[0]; row < rows[1]; row++) {
      const [at, value] = [column.at(row), y.at(row)];
      const isNegative = value < 0;
      // In a stack, the outermost segment carries the total.
      if (Number.isNaN(value) || !inside(at, x, model.x.scale) || drawn.covered?.[Number(isNegative)])
        continue;
      const top = topOf(series, row);
      if (inside(top, values[axis]!, scale)) {
        const up = Math.min(1, Math.max(0, position(top, values[axis]!, scale)));
        labels.push({ text: format(top), at: position(at, x, model.x.scale), up, isNegative });
      }
    }
    return labels.length > 0 ? [{ series, step: step / (x[1] - x[0] || 1), labels }] : [];
  });
}
