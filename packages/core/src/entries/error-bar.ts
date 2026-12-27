import './index.ts';
import { defineSeries, type SeriesElement } from '../elements/series.ts';
import { errorBar as renderer } from '../series/error-bar/renderer.ts';
import { errorBar as spec } from '../series/error-bar/spec.ts';

declare global {
  interface HTMLElementTagNameMap {
    'chart-error-bar-series': SeriesElement<typeof spec>;
  }
}

defineSeries({ spec, renderer });
