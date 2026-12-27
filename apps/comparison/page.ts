import selected from 'virtual:library';
import { SIZE, STREAMED, type Chart, type Columns, type Kind, type Library } from './library.ts';

const library = selected as Library<unknown>;
const container = document.querySelector<HTMLElement>('#chart')!;
const nextFrame = (): Promise<number> => new Promise(requestAnimationFrame);

let chart: Chart;
let kind: Kind;
let data: unknown;
let rows: number;

/** The same numbers on every run and for every library. */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

let next = random(1);
let level = 0;

function generate(count: number, from: number): Columns {
  const [x, y] = [new Float64Array(count), new Float32Array(count)];
  for (let i = 0; i < count; i++) {
    if (kind === 'line') {
      x[i] = from + i;
      y[i] = level += next() - 0.5;
    } else {
      const [radius, angle] = [Math.min(5, Math.sqrt(-2 * Math.log(1 - next()))), 2 * Math.PI * next()];
      x[i] = radius * Math.cos(angle);
      y[i] = radius * Math.sin(angle);
    }
  }
  return { x, y };
}

/**
 * Waits until marks are visible, by looking for their color in the middle of the chart. Returns when that
 * frame began, because looking takes between 2 and 16 ms itself, depending on the kind of canvas.
 */
async function painted(): Promise<number> {
  const probe = new OffscreenCanvas(64, SIZE.height).getContext('2d', { willReadFrequently: true })!;
  for (;;) {
    await nextFrame();
    const now = performance.now();
    // SVG paints in the frame after its elements exist.
    if (container.querySelector('svg :is(.recharts-line-curve, .recharts-scatter-symbol)')) {
      await nextFrame();
      return performance.now();
    }
    const roots = [container, ...[...container.children].flatMap((child) => child.shadowRoot ?? [])];
    for (const canvas of roots.flatMap((root) => [...root.querySelectorAll('canvas')])) {
      if (!canvas.width || !canvas.clientWidth) continue;
      const scale = canvas.width / canvas.clientWidth;
      const left = canvas.width / 2 - 32 * scale;
      probe.clearRect(0, 0, 64, SIZE.height);
      probe.drawImage(canvas, left, 0, 64 * scale, canvas.height, 0, 0, 64, SIZE.height);
      const { data: pixels } = probe.getImageData(0, 0, 64, SIZE.height);
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i]! > 200 && pixels[i + 1]! < 120 && pixels[i + 2]! > 200) return now;
      }
    }
  }
}

const FRAMES = 90;

async function animate(step: (frame: number) => void): Promise<{ rate: number; steps: number }> {
  const LIMIT = 2500;
  await nextFrame();
  const [start, drawn] = [performance.now(), chart.frames?.() ?? 0];
  let steps = 0;
  while (steps < FRAMES && performance.now() - start < LIMIT) {
    step(steps++);
    await nextFrame();
  }
  const seconds = (performance.now() - start) / 1000;
  const frames = chart.frames ? Math.min(steps, chart.frames() - drawn) : steps;
  return { rate: frames / seconds, steps };
}

const page = {
  /** Like `mount`, for a page opened with a query such as `?line=1000000`. */
  atLoad: null as Promise<number> | null,
  prepare(nextKind: Kind, count: number): void {
    [kind, rows, level, next] = [nextKind, count, 0, random(1)];
    data = library.prepare(generate(count, 0), kind);
  },
  /** Milliseconds until marks are on screen. */
  async mount(): Promise<number> {
    const start = performance.now();
    chart = await library.mount(container, kind, data);
    return (await painted()) - start;
  },
  remove(): void {
    chart.remove();
    container.replaceChildren();
  },
  pan: () =>
    animate((frame) => {
      const [low, high] = kind === 'line' ? [0, rows - 1] : [-5, 5];
      const width = (high - low) / 5;
      const start = low + width + ((high - low) / 500) * frame;
      chart.view(start, start + width);
    }),
  stream: () =>
    animate(() => {
      const batch = STREAMED / FRAMES;
      chart.append(generate(batch, rows));
      rows += batch;
    }),
};

export type Page = typeof page;
Object.assign(globalThis, { page });

// Creates the chart in the script that loads the library, before anything could be prepared.
for (const [name, count] of new URLSearchParams(location.search)) {
  page.prepare(name as Kind, Number(count));
  page.atLoad = page.mount();
}
