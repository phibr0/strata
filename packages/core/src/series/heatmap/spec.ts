import { cellAt } from '../../chart/nearest.ts';
import { spacingOf } from '../../chart/spacing.ts';
import type { SeriesSpec } from '../spec.ts';

const RAMP = [
  '--chart-ramp-1',
  '--chart-ramp-2',
  '--chart-ramp-3',
  '--chart-ramp-4',
  '--chart-ramp-5',
] as const;

export const heatmap = {
  kind: 'heatmap',
  columns: ['y', 'value'],
  options: { gap: 1, radius: 2 },
  baseline: null,
  padded: true,
  snap: 'point',
  highlights: true,
  swatch: 'box',
  background: () => `linear-gradient(90deg, ${RAMP.map((name) => `var(${name})`).join()})`,
  palette: RAMP,
  grid: spacingOf,
  hit: cellAt,
} as const satisfies SeriesSpec;
