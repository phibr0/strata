import { onTestFinished } from 'vite-plus/test';
import { commands, server } from 'vite-plus/test/browser';
import type { Media } from './commands.ts';
import '../src/entries/all.ts';
import '../src/theme.css';
import type { ChartRoot, FrameSample } from '../src/entries/all.ts';

export function mount(html: string, size = 'width: 400px; height: 300px'): ChartRoot {
  const host = document.createElement('div');
  host.style.cssText = size;
  host.setHTMLUnsafe(html);
  document.body.append(host);
  onTestFinished(() => host.remove());
  const chart = host.querySelector('chart-root')!;
  chart.style.blockSize = '100%';
  return chart;
}

export async function emulate(feature: keyof Media, value: string): Promise<void> {
  // The color scheme decides between a light and a dark contrast theme, and would otherwise be the system's.
  const pinned = feature === 'forcedColors';
  await commands.emulateMedia({ [feature]: value, ...(pinned && { colorScheme: 'dark' }) });
  onTestFinished(() => commands.emulateMedia({ [feature]: null, ...(pinned && { colorScheme: null }) }));
}

/** A point of the plot, counted from the corner of the browser window, because the tests run in a frame. */
export function locate(
  chart: ChartRoot,
  x: number,
  y = 0.5,
  target: Element = chart.plot,
): { x: number; y: number } {
  const frame = window.frameElement!.getBoundingClientRect();
  const scale = frame.width / window.innerWidth;
  const box = target.getBoundingClientRect();
  return {
    x: frame.left + (box.left + x * box.width) * scale,
    y: frame.top + (box.top + y * box.height) * scale,
  };
}

export const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

export function sample(
  chart: ChartRoot,
  accept: (sample: FrameSample) => boolean = () => true,
): Promise<FrameSample> {
  chart.profile = true;
  chart.invalidate();
  return new Promise((resolve, reject) => {
    const stop = new AbortController();
    const { signal } = stop;
    chart.addEventListener(
      'chart-error',
      ({ detail }) => {
        // Chromium's own copy of a chart that an earlier test has just removed. It can fail on Linux.
        if (!detail.includes('CopyTextureForBrowser')) reject(new Error(detail));
      },
      { signal },
    );
    chart.addEventListener(
      'chart-sample',
      ({ detail }) => {
        if (!accept(detail)) return;
        stop.abort();
        resolve(detail);
      },
      { signal },
    );
  });
}

export class Pixels {
  readonly #data: ImageData;

  private constructor(data: ImageData) {
    this.#data = data;
  }

  static async read(chart: ChartRoot): Promise<Pixels> {
    await nextFrame();
    await nextFrame();
    const canvas = chart.shadowRoot!.querySelector('canvas')!;
    const { width, height } = canvas.getBoundingClientRect();
    const copy = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    copy.drawImage(canvas, 0, 0, width, height);
    return new Pixels(copy.getImageData(0, 0, width, height));
  }

  get width(): number {
    return this.#data.width;
  }

  get height(): number {
    return this.#data.height;
  }

  /** Alpha at a position given as fractions of the plot, from its top left. */
  alpha(x: number, y: number): number {
    return this.color(x, y)[3]!;
  }

  color(x: number, y: number): number[] {
    const [left, top] = [Math.floor(x * (this.width - 1)), Math.floor(y * (this.height - 1))];
    const offset = (top * this.width + left) * 4;
    return [...this.#data.data.subarray(offset, offset + 4)];
  }

  /** Rows of painted pixels in one column, as fractions of the height. */
  painted(x: number): number[] {
    const rows = Array.from({ length: this.height }, (_, row) => row / (this.height - 1));
    return rows.filter((row) => this.alpha(x, row) > 127);
  }

  get coverage(): number {
    let count = 0;
    for (let i = 3; i < this.#data.data.length; i += 4) if (this.#data.data[i]! > 127) count++;
    return count / (this.width * this.height);
  }
}

/** Waits until the chart has drawn and nothing is animating any more. */
export async function drawn(chart: ChartRoot): Promise<Pixels> {
  await sample(chart, ({ marks }) => marks > 0);
  for (let previous = ''; ;) {
    // Playwright's WebKit often shows a frame only once the next one is drawn.
    if (server.browser === 'webkit') await sample(chart);
    // On fast displays, a page has several frames before the worker draws one.
    await new Promise((resolve) => setTimeout(resolve, 30));
    const pixels = await Pixels.read(chart);
    const current = `${pixels.coverage}`;
    if (current === previous) return pixels;
    previous = current;
  }
}
