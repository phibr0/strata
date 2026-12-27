import type { ActiveEntry } from '../chart/active.ts';
import type { ChartModel } from '../chart/model.ts';
import type { DrawnSeries } from '../render/client.ts';
import type { Color, Scene } from '../render/protocol.ts';
import { position, type Interval } from '../scale/scale.ts';
import { colorOf } from './part.ts';
import type { ChartSeries } from './series.ts';

export interface View {
  readonly model: ChartModel<ChartSeries> | null;
  /** Domains to draw, which may still be easing towards the model's. */
  readonly x: Interval;
  readonly values: readonly Interval[];
  readonly horizontal: boolean;
  readonly surface: Color;
  readonly lead?: ActiveEntry | undefined;
  readonly motion: boolean;
  readonly profile: boolean;
}

export interface Size {
  /** Device pixels across and down the canvas. */
  readonly deviceWidth: number;
  readonly deviceHeight: number;
  readonly ratio: number;
}

export function drawnSeries(view: View): DrawnSeries[] {
  return (view.model?.series ?? []).map(({ input, drawn }) => ({
    table: drawn.table,
    ...input.drawnAs(drawn.covered !== undefined),
  }));
}

export function sceneOf(view: View, { deviceWidth, deviceHeight, ratio }: Size): Scene {
  const { model, x, values, horizontal, surface, lead, motion, profile } = view;
  const [width, height] = horizontal ? [deviceHeight, deviceWidth] : [deviceWidth, deviceHeight];
  const seen = new Map<string, number>();
  const span = ([start, end]: Interval): number => end - start;
  return {
    width,
    height,
    ratio,
    horizontal,
    x,
    surface,
    series: (model?.series ?? []).map((item) => {
      const { input, columns, drawn, rows, step, rise, slot, axis } = item;
      const { spec, params } = input;
      const y = values[axis]!;
      // Not including the kind lets a bar series replaced by a line morph.
      const base = `${drawn.table.id}/${drawn.x}/${drawn.columns.join()}`;
      const repeat = seen.get(base) ?? 0;
      seen.set(base, repeat + 1);
      return {
        key: `${base}/${repeat}`,
        kind: input.drawnAs(drawn.covered !== undefined).kind,
        table: drawn.table.id,
        x: drawn.x,
        columns: drawn.columns,
        rows,
        step,
        log: spec.slices
          ? [false, false]
          : [model!.x.scale.log ?? false, model!.values[axis]!.scale.log ?? false],
        slot: spec.grid ? { index: (step / span(x)) * width, count: (rise / span(y)) * height } : slot,
        covered: drawn.covered ?? [false, false],
        y: spec.slices ? [0, 1] : y,
        baseline: spec.baseline ?? 0,
        color: input.color,
        pattern: [...(spec.patterns?.keys() ?? [])].indexOf(input.pattern) + 1,
        choice: input.choice,
        palette: spec.slices
          ? Array.from({ length: rows[1] - rows[0] }, (_, i) => colorOf(model!, item, rows[0] + i))
          : input.palette,
        range: (spec.grid && columns[1]!.extent(rows)) || [0, 1],
        params,
      };
    }),
    focus: lead ? focusOf(lead, view, width, height) : null,
    motion,
    profile,
  };
}

function focusOf(
  { series, x: at, top }: ActiveEntry,
  { model, x, values }: View,
  width: number,
  height: number,
): readonly [number, number] {
  const { scale } = model!.values[series.axis]!;
  return [position(at, x, model!.x.scale) * width, (1 - position(top, values[series.axis]!, scale)) * height];
}
