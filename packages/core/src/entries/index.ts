import { define } from '../elements/part.ts';
import { ChartRoot } from '../elements/root.ts';
import { Locale } from '../locale/locale.ts';
import { warmUp } from '../render/client.ts';

export type { Active, ActiveEntry } from '../chart/active.ts';
export type { ChartModel, SeriesModel } from '../chart/model.ts';
export {
  Table,
  type ColumnInput,
  type RowRange,
  type TableHandle,
  type TableOptions,
} from '../data/table.ts';
export { ChartPart, type ChartFrame } from '../elements/part.ts';
export type { ChartEventMap } from '../elements/root.ts';
export { ChartSeries, defineSeries, type SeriesElement } from '../elements/series.ts';
export { defineMessages, type Messages } from '../locale/messages.ts';
export { default as box } from '../primitives/box.wgsl';
export type { FrameSample } from '../render/protocol.ts';
export type { Interval } from '../scale/scale.ts';
export type { Layer, SeriesRenderer, SeriesType } from '../series/renderer.ts';
export type { SeriesSpec } from '../series/spec.ts';
export { ChartRoot };

declare global {
  interface HTMLElementTagNameMap {
    'chart-root': ChartRoot;
  }
}

// Every other entry imports this one first: parts look for an upgraded chart when they connect.
define('chart-root', ChartRoot);

// Whoever loads this is about to show a chart. Starting the worker and loading the browser's
// language data while the page has nothing else to do brings the first one up a third sooner.
if (globalThis.navigator?.gpu) {
  (globalThis.requestIdleCallback ?? setTimeout)(() => {
    warmUp();
    Locale.of(document.documentElement.lang).number();
  });
}
