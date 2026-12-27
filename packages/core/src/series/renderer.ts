import type { SeriesSpec } from './spec.ts';

/**
 * How the worker draws a chart type. Plain data, because the page sends it to
 * the worker the first time a chart uses the type.
 */
export interface SeriesRenderer {
  /**
   * How table rows become GPU buffers. `line`, `bar` and `candle` reduce the visible
   * rows to about one mark per pixel; `rows` keeps every row on the GPU.
   * Lines whose third option is not zero also get `lengths` at binding 3, for dashes.
   */
  readonly geometry: 'line' | 'bar' | 'candle' | 'rows';
  /** Marks per element, for each value of the spec's `choice`. One where it says nothing. */
  readonly parts?: readonly number[];
  /** Drawn from first to last, all from the same buffer. */
  readonly layers: readonly Layer[];
  /**
   * WGSL for when there are too many marks to draw one by one; see crowd.ts for the steps.
   * Works for `rows` of round dots whose radius is the first option.
   */
  readonly crowd?: Readonly<Record<'grid' | 'count' | 'sum' | 'decide' | 'list' | 'density', string>>;
}

/** WGSL that draws one kind of shape from the geometry. All names in render/common.wgsl are in scope. */
export interface Layer {
  /**
   * The shape: `struct Mark`, `const HIDDEN`, `fn morph(a: Mark, b: Mark, t: f32) -> Mark` and
   * both shader stages, which get their mark from `resolve(instance)` and its color from `fill`. `box` is built in.
   */
  readonly primitive: string;
  /**
   * Turns the geometry into marks: `fn mark(i: u32, part: u32, space: Space) -> Mark`, reading
   * `@group(0) @binding(1) var<storage, read> points`. `HIDDEN` skips an element.
   */
  readonly mark: string;
  /**
   * Colors a mark: `fn fill(at: vec2f, edge: f32, extra: f32) -> vec4f`. `at` counts device pixels from
   * the middle of the mark's base, `edge` is the distance to its outline, negative inside, and `extra`
   * comes from the mark. Without it, marks are solid.
   */
  readonly fill?: string;
}

/** Everything about a chart type. Pass it to `defineSeries`. */
export interface SeriesType<Spec extends SeriesSpec = SeriesSpec> {
  readonly spec: Spec;
  readonly renderer: SeriesRenderer;
  /** Draws it as part of a stack, if that takes other marks. */
  readonly stacked?: SeriesRenderer;
}
