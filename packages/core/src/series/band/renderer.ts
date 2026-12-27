import curve from '../../primitives/curve.wgsl';
import fill from '../../primitives/patterned.wgsl';
import ribbon from '../../primitives/ribbon.wgsl';
import { CURVE_PARTS } from '../curve.ts';
import type { SeriesRenderer } from '../renderer.ts';
import side from './band.wgsl';

/** The surface between two lines of data. `slit` is the gap to the one below it, in CSS pixels. */
export const band = (shade: number, slit: number): SeriesRenderer => ({
  geometry: 'bar',
  parts: CURVE_PARTS,
  layers: [
    {
      primitive: ribbon,
      mark: `const SHADE = f32(${shade}); const SLIT = f32(${slit}); ${curve} ${side}`,
      fill,
    },
  ],
});
