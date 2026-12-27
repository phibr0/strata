import type { PointGrid } from '../chart/grid.ts';
import { connect, type EngineConnection } from '../render/client.ts';
import type { FrameSample } from '../render/protocol.ts';
import { drawnSeries, sceneOf, type Size, type View } from './scene.ts';

/** Safari cannot report the exact device pixels of a box, so there they are rounded from CSS pixels. */
const DEVICE_PIXEL_BOX =
  typeof ResizeObserverEntry !== 'undefined' && 'devicePixelContentBoxSize' in ResizeObserverEntry.prototype;

interface StageSize extends Size {
  /** CSS pixels. */
  readonly width: number;
  readonly height: number;
}

interface StageListener {
  /** The canvas changed its size and has to be drawn again before the next paint. */
  onResize(from: StageSize): void;
  onError(message: string): void;
  onSample?(sample: FrameSample): void;
  onIndex?(key: string, grid: PointGrid): void;
  onRestored(): void;
}

export class Stage {
  readonly #listener: StageListener;
  readonly #resizes = new ResizeObserver(([entry]) => {
    const { contentRect, devicePixelContentBoxSize: box } = entry!;
    this.#resize(contentRect.width, contentRect.height, box?.[0]?.inlineSize, box?.[0]?.blockSize);
  });
  #canvas: HTMLCanvasElement;
  #engine: EngineConnection | null = null;
  size: StageSize = { width: 0, height: 0, deviceWidth: 0, deviceHeight: 0, ratio: 1 };

  constructor(canvas: HTMLCanvasElement, listener: StageListener) {
    this.#canvas = canvas;
    this.#listener = listener;
  }

  connect(): void {
    // A canvas can hand over control only once, so reconnecting needs a new one.
    const canvas = this.#canvas.cloneNode() as HTMLCanvasElement;
    this.#resizes.disconnect();
    if (!('gpu' in navigator)) {
      this.#listener.onError('This browser does not support WebGPU.');
      return;
    }
    this.#engine = connect(canvas, {
      onSample: (sample) => this.#listener.onSample?.(sample),
      onIndex: (key, grid) => {
        if (grid) this.#listener.onIndex?.(key, grid);
      },
      onError: (message) => this.#listener.onError(message),
      onLost: () => {
        this.connect();
        this.#listener.onRestored();
      },
    });
    // Handing over a canvas that is on the page already would lay out the page.
    this.#canvas.replaceWith(canvas);
    this.#canvas = canvas;
    this.#resizes.observe(canvas, { box: DEVICE_PIXEL_BOX ? 'device-pixel-content-box' : 'content-box' });
  }

  close(): void {
    this.#resizes.disconnect();
    this.#engine?.close();
    this.#engine = null;
  }

  /** A first guess at the size. The observer corrects it before the next paint where it is off by a pixel. */
  measure(): void {
    const { offsetWidth, offsetHeight } = this.#canvas;
    this.#resize(offsetWidth, offsetHeight);
  }

  /** `density` below one draws everything smaller, for a small picture of a large chart. */
  draw(view: View, density = 1): void {
    if (this.size.deviceWidth * this.size.deviceHeight === 0) return;
    this.#engine?.draw(sceneOf(view, { ...this.size, ratio: this.size.ratio * density }), drawnSeries(view));
  }

  index(...of: Parameters<EngineConnection['index']>): void {
    this.#engine?.index(...of);
  }

  #resize(
    width: number,
    height: number,
    deviceWidth = Math.round(width * devicePixelRatio),
    deviceHeight = Math.round(height * devicePixelRatio),
  ): void {
    const last = this.size;
    if (
      last.width === width &&
      last.height === height &&
      last.deviceWidth === deviceWidth &&
      last.deviceHeight === deviceHeight
    )
      return;
    this.size = { width, height, deviceWidth, deviceHeight, ratio: deviceWidth / width || 1 };
    this.#listener.onResize(last);
  }
}
