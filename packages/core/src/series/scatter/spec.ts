import { nearestPoint } from '../../chart/nearest.ts';
import type { SeriesSpec } from '../spec.ts';

export const scatter = {
  kind: 'scatter',
  columns: ['y'],
  options: { radius: 4, ring: 1 },
  baseline: null,
  padded: false,
  snap: 'point',
  hit: nearestPoint,
  highlights: false,
  swatch: 'dot',
} as const satisfies SeriesSpec;
