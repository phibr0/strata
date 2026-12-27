declare module 'plotly.js-gl2d-dist-min' {
  type Changes = Readonly<Record<string, unknown>>;
  export function newPlot(
    element: HTMLElement,
    data: readonly Changes[],
    layout: Changes,
    config: Changes,
  ): Promise<void>;
  export function relayout(element: HTMLElement, changes: Changes): Promise<void>;
  export function extendTraces(
    element: HTMLElement,
    columns: Readonly<Record<string, readonly ArrayLike<number>[]>>,
    traces: readonly number[],
  ): Promise<void>;
  export function purge(element: HTMLElement): void;
}
