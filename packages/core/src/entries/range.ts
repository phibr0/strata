import './index.ts';
import { defineSeries, type SeriesElement } from '../elements/series.ts';
import { range as renderer } from '../series/range/renderer.ts';
import { range as spec } from '../series/range/spec.ts';

declare global {
  interface HTMLElementTagNameMap {
    'chart-range-series': SeriesElement<typeof spec>;
  }
}

defineSeries({ spec, renderer });
