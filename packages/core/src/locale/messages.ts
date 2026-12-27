/** Every word the library itself shows or announces. Numbers and dates arrive already formatted. */
export interface Messages {
  /** Accessible names of the plot, the legend and the table. */
  readonly plot: string;
  readonly legend: string;
  readonly table: string;
  readonly openTable: string;
  /** Accessible names of the overview and what can be moved in it. */
  readonly overview: string;
  readonly rangeStart: string;
  readonly rangeEnd: string;
  readonly visibleRange: string;
  readonly noValue: string;
  /** Name of the slice that adds up the smallest ones. */
  readonly other: string;
  /** Shown in place of the marks on server-rendered charts while scripts are turned off. */
  readonly noScript: string;
  /** Announced while no data point is selected. */
  readonly explore: string;
  /** Names of chart types, by the middle part of their element's name. English ones are used where missing. */
  readonly kinds: Readonly<Record<string, string>>;
  /** Names of values, for chart types that show more than two per mark. */
  readonly columns: Readonly<Record<string, string>>;
  /** `count` picks the plural form; `text` is the same number, formatted. */
  readonly points: (count: number, text: string) => string;
  readonly rows: (count: number, text: string) => string;
  readonly sampledRows: (shown: string, total: string) => string;
  /** Sentences that describe the chart to screen readers. */
  readonly range: (start: string, end: string) => string;
  readonly series: (label: string, kind: string, points: string) => string;
  readonly seriesValues: (
    label: string,
    kind: string,
    points: string,
    lowest: string,
    highest: string,
  ) => string;
}

export const english: Messages = {
  plot: 'Data points',
  legend: 'Series',
  table: 'Chart data',
  openTable: 'View as table',
  overview: 'Overview',
  rangeStart: 'Start of the visible range',
  rangeEnd: 'End of the visible range',
  visibleRange: 'Visible range',
  noValue: 'no value',
  other: 'Other',
  noScript: 'This chart needs JavaScript to draw its data.',
  explore: 'No point selected. Use the arrow keys to explore.',
  kinds: {},
  columns: { open: 'Open', high: 'High', low: 'Low', close: 'Close' },
  points: (count, text) => `${text} ${count === 1 ? 'point' : 'points'}`,
  rows: (count, text) => `${text} ${count === 1 ? 'row' : 'rows'}`,
  sampledRows: (shown, total) => `${shown} of ${total} rows, evenly spaced`,
  range: (start, end) => `Showing ${start} to ${end}.`,
  series: (label, kind, points) => `${label}, ${kind}, ${points}, no values.`,
  seriesValues: (label, kind, points, lowest, highest) =>
    `${label}, ${kind}, ${points}, from ${lowest} to ${highest}.`,
};

const translations = new Map<string, Messages>();

/** Adds a translation, for example for `de`. Regions such as `de-AT` use it too. */
export function defineMessages(language: string, messages: Partial<Messages>): void {
  translations.set(language.toLowerCase(), { ...english, ...messages });
}

export function messagesFor(language: string): Messages {
  for (let tag = language.toLowerCase(); tag; tag = tag.slice(0, Math.max(0, tag.lastIndexOf('-')))) {
    const messages = translations.get(tag);
    if (messages) return messages;
  }
  return english;
}
