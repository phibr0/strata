import box from '../../primitives/box.wgsl';
import type { SeriesRenderer } from '../renderer.ts';
import mark from './candlestick.wgsl';
import fill from './fill.wgsl';

export const candlestick: SeriesRenderer = {
  geometry: 'candle',
  parts: [2, 3],
  layers: [{ primitive: box, mark, fill }],
};
