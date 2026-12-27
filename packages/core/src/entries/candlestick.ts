import './index.ts';
import { defineSeries, type SeriesElement } from '../elements/series.ts';
import { candlestick as renderer } from '../series/candlestick/renderer.ts';
import { candlestick as spec } from '../series/candlestick/spec.ts';

declare global {
  interface HTMLElementTagNameMap {
    'chart-candlestick-series': SeriesElement<typeof spec>;
  }
}

defineSeries({ spec, renderer });
