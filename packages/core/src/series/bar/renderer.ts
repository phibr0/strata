import box from '../../primitives/box.wgsl';
import slot from '../../primitives/slot.wgsl';
import fill from '../../primitives/patterned.wgsl';
import type { SeriesRenderer } from '../renderer.ts';
import mark from './bar.wgsl';

export const bar: SeriesRenderer = { geometry: 'bar', layers: [{ primitive: box, mark: slot + mark, fill }] };
