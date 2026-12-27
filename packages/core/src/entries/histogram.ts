import './index.ts';
import { defineSeries, type SeriesElement } from '../elements/series.ts';
import { histogram as renderer } from '../series/histogram/renderer.ts';
import { histogram as spec } from '../series/histogram/spec.ts';

declare global {
  interface HTMLElementTagNameMap {
    'chart-histogram-series': SeriesElement<typeof spec>;
  }
}

defineSeries({ spec, renderer });
