import box from '../../primitives/box.wgsl';
import curve from '../../primitives/curve.wgsl';
import fill from '../../primitives/dashed.wgsl';
import { CURVE_PARTS } from '../curve.ts';
import type { Layer, SeriesRenderer } from '../renderer.ts';
import mark from './line.wgsl';

export const stroke: Layer = { primitive: box, mark: curve + mark, fill };

export const line: SeriesRenderer = { geometry: 'line', parts: CURVE_PARTS, layers: [stroke] };
