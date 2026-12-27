import './index.ts';
import { defineSeries, type SeriesElement } from '../elements/series.ts';
import { scatter as renderer } from '../series/scatter/renderer.ts';
import { scatter as spec } from '../series/scatter/spec.ts';

declare global {
  interface HTMLElementTagNameMap {
    'chart-scatter-series': SeriesElement<typeof spec>;
  }
}

defineSeries({ spec, renderer });
