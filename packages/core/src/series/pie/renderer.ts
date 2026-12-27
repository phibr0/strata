import arc from '../../primitives/arc.wgsl';
import type { SeriesRenderer } from '../renderer.ts';
import mark from './pie.wgsl';
import fill from './slices.wgsl';

export const pie: SeriesRenderer = { geometry: 'rows', layers: [{ primitive: arc, mark, fill }] };
