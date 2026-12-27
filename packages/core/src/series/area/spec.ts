import { curve } from '../curve.ts';
import { patterns } from '../patterns.ts';
import type { SeriesSpec } from '../spec.ts';
import { lanesOf, stack } from '../stack.ts';

export const area = {
  kind: 'area',
  columns: ['y'],
  options: { width: 2, dash: [0, 0] },
  choice: curve,
  baseline: 0,
  padded: false,
  snap: 'column',
  labels: 'end',
  highlights: false,
  swatch: 'box',
  patterns,
  background: (attribute) => patterns.get(attribute('pattern') ?? ''),
  stack,
  stackLanes: lanesOf,
} as const satisfies SeriesSpec;
