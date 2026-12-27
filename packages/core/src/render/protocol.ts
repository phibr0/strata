import type { PointGrid } from '../chart/grid.ts';
import type { RowRange, TableHandle } from '../data/reader.ts';
import type { Interval } from '../scale/scale.ts';
import type { SeriesRenderer } from '../series/renderer.ts';

/** Display P3 components with alpha, exactly as the browser resolved them. */
export type Color = readonly [red: number, green: number, blue: number, alpha: number];

export interface SeriesScene {
  /** Stable identity. A series that keeps its key but changes `kind` morphs. */
  readonly key: string;
  readonly kind: string;
  readonly table: string;
  readonly x: string;
  readonly columns: readonly string[];
  readonly rows: RowRange;
  readonly step: number;
  readonly log: readonly [x: boolean, y: boolean];
  readonly slot: { readonly index: number; readonly count: number };
  readonly covered: readonly [above: boolean, below: boolean];
  readonly y: Interval;
  readonly baseline: number;
  readonly color: Color;
  /** Position in the spec's `patterns`, counted from one. Zero is a solid fill. */
  readonly pattern: number;
  /** Position of the chosen value in the spec's `choice`. */
  readonly choice: number;
  readonly palette: readonly Color[];
  readonly range: Interval;
  /** Option values in CSS pixels, in the order the spec declares them. */
  readonly params: readonly number[];
}

/** Everything needed to draw one chart. Sent whole, so frames never depend on history. */
export interface Scene {
  /** Device pixels along the x axis and along the value axis. */
  readonly width: number;
  readonly height: number;
  /** Whether x runs downwards, so width and height trade places on the canvas. */
  readonly horizontal: boolean;
  /** Device pixels per CSS pixel. */
  readonly ratio: number;
  readonly x: Interval;
  readonly surface: Color;
  readonly series: readonly SeriesScene[];
  /** Position of the hovered data in device pixels along both axes, or null. */
  readonly focus: readonly [x: number, y: number] | null;
  readonly motion: boolean;
  readonly profile: boolean;
}

export type Command =
  | { readonly type: 'open'; readonly chart: number; readonly canvas: OffscreenCanvas }
  | {
      readonly type: 'draw';
      /** Every chart that changed, so they reach the screen together. */
      readonly scenes: ReadonlyMap<number, Scene>;
      /** Tables and chart types the worker has not seen yet. */
      readonly tables: readonly TableHandle[];
      readonly renderers: ReadonlyMap<string, SeriesRenderer>;
    }
  | {
      readonly type: 'index';
      readonly table: TableHandle;
      readonly x: string;
      readonly y: string;
    }
  | {
      /** Draws one picture and answers through `reply` with an `ImageBitmap`, or null if that failed. */
      readonly type: 'snapshot';
      readonly scene: Scene;
      readonly tables: readonly TableHandle[];
      readonly renderers: ReadonlyMap<string, SeriesRenderer>;
      readonly reply: MessagePort;
    }
  | {
      /** Prepares for chart types before one is shown, by drawing them where nobody sees it. */
      readonly type: 'rehearse';
      readonly renderers: ReadonlyMap<string, SeriesRenderer>;
    }
  | { readonly type: 'close'; readonly chart: number };

/** Timings for one drawn frame, in milliseconds. */
export interface FrameSample {
  /** When the worker drew the frame, on the shared performance timeline. */
  readonly time: number;
  /** Reducing the visible window in WASM and uploading the result. */
  readonly reduce: number;
  /** All worker time spent on the frame, including `reduce` and an equal share of what charts do together. */
  readonly cpu: number;
  /** Render pass duration from GPU timestamps, or null when unsupported. Charts drawn together report equal shares. */
  readonly gpu: number | null;
  readonly marks: number;
}

export type EngineEvent =
  | { readonly type: 'samples'; readonly samples: ReadonlyMap<number, FrameSample> }
  | { readonly type: 'index'; readonly key: string; readonly grid: PointGrid | null }
  | { readonly type: 'failed'; readonly message: string }
  | { readonly type: 'lost' };

export function gridKey(table: string, x: string, y: string): string {
  return `${table}/${x}/${y}`;
}
