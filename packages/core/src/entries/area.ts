import './index.ts';
import { defineSeries, type SeriesElement } from '../elements/series.ts';
import { area as renderer } from '../series/area/renderer.ts';
import { area as spec } from '../series/area/spec.ts';
import { band as stacked } from '../series/band/renderer.ts';

declare global {
  interface HTMLElementTagNameMap {
    'chart-area-series': SeriesElement<typeof spec>;
  }
}

defineSeries({ spec, renderer, stacked: stacked(1, 1) });
