export type Kind = 'line' | 'scatter';

export interface Columns {
  readonly x: Float64Array;
  readonly y: Float32Array;
}

export interface Chart {
  view(start: number, end: number): void;
  append(columns: Columns): void;
  remove(): void;
  /** Frames drawn so far, for libraries that draw outside the call that asked for it. */
  frames?(): number;
}

/** One chart library, set up the way its own documentation recommends for large data. */
export interface Library<Data> {
  /** Converts the columns to what the library reads. Not part of any measurement. */
  prepare(columns: Columns, kind: Kind): Data;
  mount(container: HTMLElement, kind: Kind, data: Data): Chart | Promise<Chart>;
}

export const SIZE = { width: 960, height: 400 };
/** Unlike any axis or text color, so the page can tell when marks are on screen. */
export const COLOR = '#ff00ff';
export const RADIUS = 3;
/** Rows added while streaming, at most. Every library keeps all of them. */
export const STREAMED = 9000;
