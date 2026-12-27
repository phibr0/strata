import { area } from './area/spec.ts';
import { bar } from './bar/spec.ts';
import { candlestick } from './candlestick/spec.ts';
import { errorBar } from './error-bar/spec.ts';
import { heatmap } from './heatmap/spec.ts';
import { histogram } from './histogram/spec.ts';
import { line } from './line/spec.ts';
import { pie } from './pie/spec.ts';
import { range } from './range/spec.ts';
import { scatter } from './scatter/spec.ts';
import type { SeriesSpec } from './spec.ts';

/** Every built-in chart type, for the server. Pages import only the types they use. */
export const specs = {
  line,
  area,
  range,
  bar,
  'error-bar': errorBar,
  histogram,
  scatter,
  heatmap,
  candlestick,
  pie,
} as const satisfies Record<string, SeriesSpec>;

export type SeriesKind = keyof typeof specs;
