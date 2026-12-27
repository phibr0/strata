import { Table, type ChartRoot, type TableHandle } from '@strata/core/all';
import type { DataCommand, Shape } from './data.worker.ts';
import { showReadouts } from './readouts.ts';

type Kind = 'area' | 'bar' | 'candlestick' | 'heatmap' | 'line' | 'scatter';

interface Scene {
  readonly name: string;
  /** One, if not given. */
  readonly charts?: number;
  /** Series in each chart, drawn in this order. */
  readonly series: readonly (readonly [kind: Kind, count: number])[];
  readonly rows: number;
  /** What keeps the charts busy: a moving view, or new data 60 times a second. */
  readonly motion: 'pan' | 'stream';
  readonly stacked?: boolean;
  readonly twoAxes?: boolean;
}

const groups: Readonly<Record<'Heavy' | 'Extreme', readonly Scene[]>> = {
  Heavy: [
    { name: '40 lines, 100,000 points each', series: [['line', 40]], rows: 100_000, motion: 'pan' },
    { name: '200 lines, 10,000 points each', series: [['line', 200]], rows: 10_000, motion: 'pan' },
    { name: '8 lines, 1 million points each', series: [['line', 8]], rows: 1_000_000, motion: 'pan' },
    {
      name: 'Bars, lines and dots, 20 series, 50,000 points each',
      series: [
        ['bar', 3],
        ['scatter', 5],
        ['line', 12],
      ],
      rows: 50_000,
      motion: 'pan',
    },
    {
      name: '8 point clouds, 500,000 dots each',
      series: [['scatter', 8]],
      rows: 500_000,
      motion: 'pan',
    },
    {
      name: '10 million dots',
      series: [['scatter', 1]],
      rows: 10_000_000,
      motion: 'pan',
    },
    {
      name: '6 stacked areas, 200,000 points each',
      series: [['area', 6]],
      rows: 200_000,
      motion: 'pan',
      stacked: true,
    },
    {
      name: '8 lines on two value axes, 200,000 points each',
      series: [['line', 8]],
      rows: 200_000,
      motion: 'pan',
      twoAxes: true,
    },
    {
      name: '30 lines streaming, 20,000 points each',
      series: [['line', 30]],
      rows: 20_000,
      motion: 'stream',
    },
    {
      name: '100 charts streaming, 2 lines each',
      charts: 100,
      series: [['line', 2]],
      rows: 2000,
      motion: 'stream',
    },
  ],
  Extreme: [
    { name: 'One line, 100 million points', series: [['line', 1]], rows: 100_000_000, motion: 'pan' },
    {
      name: '1,000 lines, 10,000 points each',
      series: [['line', 1000]],
      rows: 10_000,
      motion: 'pan',
    },
    {
      name: '50 lines, 1 million points each',
      series: [['line', 50]],
      rows: 1_000_000,
      motion: 'pan',
    },
    {
      name: '50 million dots',
      series: [['scatter', 1]],
      rows: 50_000_000,
      motion: 'pan',
    },
    {
      name: '40 point clouds, 500,000 dots each',
      series: [['scatter', 40]],
      rows: 500_000,
      motion: 'pan',
    },
    { name: 'Heatmap, 4 million cells', series: [['heatmap', 1]], rows: 4_000_000, motion: 'pan' },
    {
      name: '10 million candles',
      series: [['candlestick', 1]],
      rows: 10_000_000,
      motion: 'pan',
    },
    {
      name: '40 stacked areas, 100,000 points each',
      series: [['area', 40]],
      rows: 100_000,
      motion: 'pan',
      stacked: true,
    },
    {
      name: '200 lines streaming, 100,000 points each',
      series: [['line', 200]],
      rows: 100_000,
      motion: 'stream',
    },
    {
      name: '400 charts streaming, 2 lines each',
      charts: 400,
      series: [['line', 2]],
      rows: 2000,
      motion: 'stream',
    },
  ],
};
const scenes = Object.values(groups).flat();

const shapes: Partial<Record<Kind, Shape>> = { scatter: 'clouds', candlestick: 'candles', heatmap: 'cells' };

function shapeOf({ series }: Scene): Shape {
  return (series.length === 1 && shapes[series[0]![0]]) || 'lines';
}

/** Colors the palette tells apart. More series than that share one hue, from dark to light in their order. */
const PALETTE_SIZE = 8;

/** Fills the card with the chosen scene. Runs until `signal` aborts. */
export function setUpStress(card: HTMLElement, worker: Worker, signal: AbortSignal): void {
  const send = (command: DataCommand): void => worker.postMessage(command);
  const select = card.querySelector('select')!;
  const moving = card.querySelector<HTMLInputElement>('.switch input')!;
  const container = card.querySelector<HTMLElement>('.charts')!;
  let scene = scenes[0]!;
  let charts: ChartRoot[] = [];
  let visible = false;
  let frame = 0;

  const load = (): void => {
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'Preparing the data …';
    container.replaceChildren(note);
    charts = [];
    send({
      type: 'stress',
      shape: shapeOf(scene),
      series: (scene.charts ?? 1) * scene.series.reduce((total, [, count]) => total + count, 0),
      rows: scene.rows,
    });
  };

  /** Runs only while it can be seen, so the rest of the page keeps the computer to itself. */
  const move = (): void => {
    cancelAnimationFrame(frame);
    const active = visible && moving.checked;
    send({ type: 'stress-stream', enabled: active && scene.motion === 'stream' });
    if (active && scene.motion === 'pan') frame = requestAnimationFrame(pan);
  };

  const pan = (now: number): void => {
    for (const chart of charts) {
      const full = chart.fullDomain;
      if (!full) continue;
      const width = (full[1] - full[0]) / 2;
      const start = full[0] + (width * (Math.sin(now / 2000) + 1)) / 2;
      chart.view = [start, start + width];
    }
    frame = requestAnimationFrame(pan);
  };

  signal.addEventListener('abort', () => cancelAnimationFrame(frame));
  worker.addEventListener('message', ({ data }: MessageEvent<{ type: string; table: TableHandle }>) => {
    if (data.type !== 'stress' || signal.aborted) return;
    const table = Table.open(data.table);
    charts = Array.from({ length: scene.charts ?? 1 }, (_, i) => build(scene, i, table));
    container.replaceChildren(...charts);
    container.classList.toggle('many', charts.length > 1);
    move();
  });

  for (const [label, members] of Object.entries(groups)) {
    const group = document.createElement('optgroup');
    group.label = label;
    group.append(...members.map((member) => new Option(member.name, String(scenes.indexOf(member)))));
    select.append(group);
  }
  select.addEventListener('change', () => {
    scene = scenes[Number(select.value)]!;
    load();
  });
  moving.checked = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  moving.addEventListener('change', move);
  showReadouts(card.querySelector<HTMLElement>('.readouts')!, container, signal);

  const observer = new IntersectionObserver(([entry]) => {
    const first = !visible && container.childElementCount === 0;
    visible = entry!.isIntersecting;
    if (visible && first) load();
    else move();
  });
  observer.observe(card);
  signal.addEventListener('abort', () => observer.disconnect());
}

function build(scene: Scene, chart: number, table: Table): ChartRoot {
  const { charts = 1, series, name, stacked, twoAxes } = scene;
  const shape = shapeOf(scene);
  const root = document.createElement('chart-root');
  root.label = charts > 1 ? `${name}, chart ${chart + 1}` : name;
  root.profile = true;
  root.data = table;
  const kinds = series.flatMap(([kind, count]) => Array.from({ length: count }, () => kind));
  root.append(
    ...kinds.map((kind, i) => {
      const column = chart * kinds.length + i;
      const element = document.createElement(`chart-${kind}-series`);
      const columns = {
        lines: { x: 'time', y: `y${column}` },
        clouds: { x: `x${column}`, y: `y${column}` },
        candles: { x: 'time', open: 'open', high: 'high', low: 'low', close: 'close' },
        cells: { x: 'x', y: 'y', value: 'value', gap: 0, radius: 0 },
      }[shape];
      Object.assign(element, columns, { label: `Series ${column + 1}` });
      if (kind === 'scatter') Object.assign(element, { radius: 1.5, ring: 0 });
      if (stacked) element.stack = 'all';
      if (twoAxes && i >= kinds.length / 2) element.axis = 'right';
      if (series.length === 1 && kinds.length > PALETTE_SIZE) {
        const lightness = Math.round((i / kinds.length) * 60);
        element.style.color = `color-mix(in oklab, var(--chart-series-1), var(--chart-surface) ${lightness}%)`;
        if (kind === 'line') element.setAttribute('width', '1.25');
      }
      return element;
    }),
    document.createElement('chart-tooltip'),
  );
  if (charts === 1) {
    const [bottom, left] = [document.createElement('chart-axis'), document.createElement('chart-axis')];
    bottom.side = 'bottom';
    [left.side, left.grid] = ['left', true];
    root.prepend(bottom, left);
    if (twoAxes) {
      const right = document.createElement('chart-axis');
      right.side = 'right';
      root.append(right);
    }
    root.append(document.createElement('chart-zoom'));
  }
  return root;
}
