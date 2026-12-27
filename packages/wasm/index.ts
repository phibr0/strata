/** The functions of exports.rs. Addresses point into `memory`, and may go stale whenever it grows. */
export interface Reducer {
  readonly memory: WebAssembly.Memory;
  /** Makes room for a lane of values and returns the address to write them to. */
  reserve(lane: Lane, rows: number, wide: boolean): number;
  /** Sets the mapping from data values to view units for the next reduction. */
  frame(xOrigin: number, xScale: number, yOrigin: number, yScale: number): void;
  /** Where the last result starts. The functions below return its length in floats. */
  output(): number;
  /** `before` and `after` say whether the first and the last bucket belong to neighbouring parts of the line. */
  lttb(size: number, phase: number, before: boolean, after: boolean): number;
  /** `ranged` reads the highest values from their own lane. */
  spans(size: number, phase: number, ranged: boolean): number;
  bars(size: number, phase: number, ranged: boolean, step: number): number;
  points(): number;
}

export const Lane = { X: 0, Low: 1, High: 2 } as const;
export type Lane = (typeof Lane)[keyof typeof Lane];

export async function load(): Promise<Reducer> {
  const response = await fetch(new URL('./strata.wasm', import.meta.url));
  const { instance } = await WebAssembly.instantiateStreaming(response.clone()).catch(async () =>
    WebAssembly.instantiate(await response.arrayBuffer()),
  );
  return instance.exports as unknown as Reducer;
}
