import { patterns } from '../patterns.ts';
import type { SeriesSpec } from '../spec.ts';
import { lanesOf, stack } from '../stack.ts';

export const bar = {
  kind: 'bar',
  columns: ['y'],
  options: { thickness: 24, radius: 4, gap: 2 },
  baseline: 0,
  padded: true,
  snap: 'column',
  labels: 'each',
  highlights: true,
  swatch: 'box',
  patterns,
  background: (attribute) => patterns.get(attribute('pattern') ?? ''),
  stack,
  stackLanes: lanesOf,
} as const satisfies SeriesSpec;
