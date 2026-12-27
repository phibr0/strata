import curve from '../../primitives/curve.wgsl';
import fill from '../../primitives/patterned.wgsl';
import ribbon from '../../primitives/ribbon.wgsl';
import { CURVE_PARTS } from '../curve.ts';
import { stroke } from '../line/renderer.ts';
import type { SeriesRenderer } from '../renderer.ts';
import mark from './area.wgsl';

export const area: SeriesRenderer = {
  geometry: 'line',
  parts: CURVE_PARTS,
  layers: [{ primitive: ribbon, mark: curve + mark, fill }, stroke],
};
