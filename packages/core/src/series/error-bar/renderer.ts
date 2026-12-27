import box from '../../primitives/box.wgsl';
import slot from '../../primitives/slot.wgsl';
import type { SeriesRenderer } from '../renderer.ts';
import mark from './error-bar.wgsl';

export const errorBar: SeriesRenderer = {
  geometry: 'bar',
  parts: [3],
  layers: [{ primitive: box, mark: slot + mark }],
};
