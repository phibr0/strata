export type Kind = 'line' | 'dots';

/** What is compared. Lower is always better. */
export const measures = {
  load: {
    title: 'First render',
    unit: 'millisecond',
    each: 'ms',
    text: 'From the call that creates the first chart until its marks are visible, on a page that does so as soon as its scripts have loaded.',
  },
  first: {
    title: 'After a pause',
    unit: 'millisecond',
    each: 'ms',
    text: 'The same first render, but the page was idle for 0.2 seconds before, as if it had waited for its data. A library may use that time to prepare.',
  },
  next: {
    title: 'Later renders',
    unit: 'millisecond',
    each: 'ms',
    text: 'The same for every further chart on that page, when all one-time setup is done.',
  },
  pan: {
    title: 'Panning',
    unit: 'millisecond',
    each: 'ms per frame',
    text: 'How long each frame blocks the main thread while the visible range moves through the data.',
  },
  hover: {
    title: 'Hovering',
    unit: 'millisecond',
    each: 'ms per move',
    text: 'How long each move of the pointer blocks the main thread, including the tooltip.',
  },
  stream: {
    title: 'New data',
    unit: 'millisecond',
    each: 'ms per frame',
    text: 'How long each frame blocks the main thread while every frame adds 100 rows.',
  },
  memory: {
    title: 'Memory',
    unit: 'megabyte',
    each: 'MB',
    text: 'What the page and the browser’s graphics process take on top of an empty page, including the data.',
  },
  download: {
    title: 'Download',
    unit: 'kilobyte',
    each: 'kB',
    text: 'All scripts of a page that can draw a line and a scatter plot, after gzip.',
  },
} as const;

export type Measure = keyof typeof measures;

/** A value, with the frame rate where it is below 60 fps. */
type Result = number | readonly [value: number, rate: number];

/** Medians of `apps/comparison`. Replace them all at once, because they depend on the computer. */
export const results: Readonly<
  Record<Kind, Readonly<Record<string, Readonly<Partial<Record<Measure, Result>>>>>>
> = {
  line: {
    Strata: { load: 39, first: 20, next: 17, pan: 2.0, hover: 2.0, stream: 2.0, memory: 100, download: 40 },
    ChartGPU: {
      load: 55,
      first: 72,
      next: 26,
      pan: 7.7,
      hover: 2.6,
      stream: 2.5,
      memory: 195,
      download: 191,
    },
    'Chart.js': {
      load: 21,
      first: 33,
      next: 10,
      pan: 4.6,
      hover: 2.3,
      stream: 7.7,
      memory: 104,
      download: 57,
    },
    ECharts: { load: 34, first: 48, next: 13, pan: 6.2, hover: 3.9, stream: 14, memory: 93, download: 173 },
    'Lightweight Charts': {
      load: 498,
      first: 519,
      next: 419,
      pan: 3.1,
      hover: 2.6,
      stream: [368, 2.7],
      memory: 622,
      download: 53,
    },
    Plotly: {
      load: 228,
      first: 244,
      next: 168,
      pan: 4.0,
      hover: 12,
      stream: [135, 7.4],
      memory: 524,
      download: 470,
    },
    uPlot: { load: 15, first: 24, next: 10, pan: 4.3, hover: 1.7, stream: 7.6, memory: 60, download: 23 },
    'TanStack Charts': {
      load: 19,
      first: 30,
      next: 9.9,
      pan: 4.9,
      hover: 3.0,
      stream: 7.7,
      memory: 201,
      download: 36,
    },
    Recharts: { load: 53, first: 66, next: 19, pan: 7.1, hover: 3.6, stream: 9.5, memory: 87, download: 185 },
  },
  dots: {
    Strata: { load: 50, first: 38, next: 26, pan: 2.1, hover: 2.3, stream: 1.2, memory: 133, download: 40 },
    ChartGPU: {
      load: 55,
      first: 72,
      next: 30,
      pan: 12,
      hover: 1.8,
      stream: [20, 49],
      memory: 351,
      download: 191,
    },
    'Chart.js': {
      load: 619,
      first: 640,
      next: 639,
      pan: [383, 2.6],
      hover: 34,
      stream: [653, 1.5],
      memory: 316,
      download: 57,
    },
    ECharts: {
      load: 289,
      first: 303,
      next: 277,
      pan: [39, 6.8],
      hover: 4.9,
      stream: [35, 29],
      memory: 309,
      download: 173,
    },
    Plotly: {
      load: 246,
      first: 289,
      next: 186,
      pan: 8.1,
      hover: 2.6,
      stream: [164, 6.1],
      memory: 545,
      download: 470,
    },
  },
};

export const missing: Readonly<Record<Kind, Readonly<Record<string, string>>>> = {
  line: {},
  dots: {
    uPlot: 'No scatter plots',
    'Lightweight Charts': 'No scatter plots',
    'TanStack Charts': 'More than 30 seconds',
    Recharts: 'More than 30 seconds',
  },
};
