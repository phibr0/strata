import type { ActiveEntry } from '../chart/active.ts';
import type { Hit } from '../chart/grid.ts';
import type { SeriesInput, SeriesModel } from '../chart/model.ts';
import type { Pointer } from '../chart/nearest.ts';
import type { Column, RowRange, Table } from '../data/table.ts';
import type { Locale } from '../locale/locale.ts';

/** A table computed from a series' data, for types that do not show rows one by one. */
export interface Derived {
  readonly table: Table;
  readonly x: string;
  /** What the tooltip and the table show, and what the marks show. */
  readonly columns: readonly string[];
  readonly drawn: readonly string[];
  /** Distance between its x values. */
  readonly step: number;
  /** Whether rows are left, to be worked in with the next call. */
  readonly pending: boolean;
}

export type Attributes = (name: string) => string | null;

/**
 * What a chart type means, independent of the DOM and the GPU. The server, the
 * element and the model all read this; the matching renderer draws it.
 */
export interface SeriesSpec {
  /** Names the element: `line` becomes `<chart-line-series>`. */
  readonly kind: string;
  /** Attributes that name the value columns. The first holds what the tooltip shows. */
  readonly columns: readonly string[];
  /** Order in which the marks need the columns: lowest and highest values first. Defaults to the same order. */
  readonly lanes?: readonly number[];
  /**
   * Lengths in CSS pixels with their defaults. Each becomes an attribute and a shader parameter, in
   * order. At most four numbers; an attribute with several takes them separated by spaces.
   */
  readonly options: Readonly<Record<string, number | readonly number[]>>;
  /** An attribute with a fixed set of values. The shader gets the position of the chosen one. */
  readonly choice?: { readonly name: string; readonly values: readonly string[] };
  /** A value the y axis must include, such as zero for bars. */
  readonly baseline: number | null;
  /** Whether marks need half a step of room at both ends of the x axis. */
  readonly padded: boolean;
  /** `column` finds the nearest x and needs ascending x values; `point` finds the nearest mark. */
  readonly snap: 'column' | 'point';
  /** Finds the mark under the pointer. Types that snap to a column do without. */
  readonly hit?: (series: SeriesModel, pointer: Pointer) => Hit | null;
  /** Whether hovered marks change their look. The others get a marker from the tooltip. */
  readonly highlights: boolean;
  readonly swatch: 'line' | 'box' | 'dot';
  /** Token of the default color, for types that do not take one from the palette of series. */
  readonly ink?: string;
  /** CSS background of the swatch, where a plain color does not tell the whole look. */
  readonly background?: (attribute: Attributes) => string | undefined;
  /** Values of the `pattern` attribute. The renderer's `fill` draws them. */
  readonly patterns?: ReadonlyMap<string, string>;
  /** Color tokens the shader needs besides the series color. At most eight. */
  readonly palette?: readonly string[];
  /**
   * For types where both x and y name places on a grid, and values only decide the color:
   * finds the distance between neighbouring places in one of those columns.
   */
  readonly grid?: (column: Column, rows: RowRange) => number;
  /** Whether each x value stands for a range around it, one step wide. */
  readonly interval?: boolean;
  /** What `<chart-labels>` writes: the latest value at the end of a line, or each value at its bar. */
  readonly labels?: 'end' | 'each';
  /** Whether it sits on the series before it, as error bars do. */
  readonly follows?: boolean;
  /** Adds up series; see stack.ts. */
  readonly stack?: (table: Table, x: string, names: readonly string[], shares: boolean) => Table;
  readonly stackLanes?: (name: string) => readonly [low: string, high: string];
  /** Computes what is drawn from what the table holds. */
  readonly derive?: (input: SeriesInput, locale: Locale) => Derived;
  /** Whether rows are parts of a whole, each with a color of the palette and an entry in the legend. */
  readonly slices?: boolean;
  /** Where the tooltip points at a mark, as fractions of both axes, if not at its x and y value. */
  readonly spot?: (
    entry: Pick<ActiveEntry, 'series' | 'row'>,
    length: number,
    height: number,
  ) => readonly [x: number, up: number];
}
