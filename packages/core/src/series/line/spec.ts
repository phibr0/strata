import { curve, dashedSwatch } from '../curve.ts';
import type { SeriesSpec } from '../spec.ts';

export const line = {
  kind: 'line',
  columns: ['y'],
  options: { width: 2, dash: [0, 0] },
  choice: curve,
  baseline: null,
  padded: false,
  snap: 'column',
  labels: 'end',
  highlights: false,
  swatch: 'line',
  background: dashedSwatch,
} as const satisfies SeriesSpec;
