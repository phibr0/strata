import './index.ts';
import { defineSeries, type SeriesElement } from '../elements/series.ts';
import { line as renderer } from '../series/line/renderer.ts';
import { line as spec } from '../series/line/spec.ts';

declare global {
  interface HTMLElementTagNameMap {
    'chart-line-series': SeriesElement<typeof spec>;
  }
}

defineSeries({ spec, renderer });
