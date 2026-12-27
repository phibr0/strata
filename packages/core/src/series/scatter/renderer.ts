import box from '../../primitives/box.wgsl';
import type { SeriesRenderer } from '../renderer.ts';
import count from './crowd/count.wgsl';
import decide from './crowd/decide.wgsl';
import density from './crowd/density.wgsl';
import grid from './crowd/grid.wgsl';
import list from './crowd/list.wgsl';
import sum from './crowd/sum.wgsl';
import mark from './scatter.wgsl';

export const scatter: SeriesRenderer = {
  geometry: 'rows',
  layers: [{ primitive: box, mark }],
  crowd: { grid, count, sum, decide, list, density },
};
