import './index.ts';
import { defineSeries, type SeriesElement } from '../elements/series.ts';
import { pie as renderer } from '../series/pie/renderer.ts';
import { pie as spec } from '../series/pie/spec.ts';

declare global {
  interface HTMLElementTagNameMap {
    'chart-pie-series': SeriesElement<typeof spec>;
  }
}

defineSeries({ spec, renderer });
