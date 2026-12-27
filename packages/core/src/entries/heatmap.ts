import './index.ts';
import { defineSeries, type SeriesElement } from '../elements/series.ts';
import { heatmap as renderer } from '../series/heatmap/renderer.ts';
import { heatmap as spec } from '../series/heatmap/spec.ts';

declare global {
  interface HTMLElementTagNameMap {
    'chart-heatmap-series': SeriesElement<typeof spec>;
  }
}

defineSeries({ spec, renderer });
