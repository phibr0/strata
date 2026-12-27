import './index.ts';
import { defineSeries, type SeriesElement } from '../elements/series.ts';
import { bar as renderer } from '../series/bar/renderer.ts';
import { bar as spec } from '../series/bar/spec.ts';

declare global {
  interface HTMLElementTagNameMap {
    'chart-bar-series': SeriesElement<typeof spec>;
  }
}

defineSeries({ spec, renderer });
