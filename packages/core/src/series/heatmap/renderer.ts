import box from '../../primitives/box.wgsl';
import type { SeriesRenderer } from '../renderer.ts';
import mark from './heatmap.wgsl';
import fill from './ramp.wgsl';

export const heatmap: SeriesRenderer = { geometry: 'rows', layers: [{ primitive: box, mark, fill }] };
