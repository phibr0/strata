import type { PointGrid } from '../chart/grid.ts';
import type { Table, TableHandle } from '../data/table.ts';
import type { SeriesRenderer } from '../series/renderer.ts';
import { gridKey, type Command, type EngineEvent, type FrameSample, type Scene } from './protocol.ts';

export interface DrawnSeries {
  readonly table: Table;
  readonly kind: string;
  readonly renderer: SeriesRenderer;
}

interface EngineListener {
  onSample(sample: FrameSample): void;
  onIndex(key: string, grid: PointGrid | null): void;
  onError(message: string): void;
  /** The GPU device is gone. Reconnecting starts a new engine. */
  onLost(): void;
}

export interface EngineConnection {
  draw(scene: Scene, series: Iterable<DrawnSeries>): void;
  /** Requests a hover index. Repeated requests for the same data are ignored while one is pending. */
  index(table: Table, x: string, y: string): void;
  close(): void;
}

let shared: Engine | null = null;
const snapshots = new Set<(error?: Error) => void>();
const engine = (): Engine => (shared ??= new Engine(() => (shared = null)));

const imported = new Map<string, SeriesRenderer>();

export function announce(kind: string, renderer: SeriesRenderer): void {
  imported.set(kind, renderer);
}

export function warmUp(): void {
  engine().introduce(imported);
}

export function connect(canvas: HTMLCanvasElement, listener: EngineListener): EngineConnection {
  return engine().open(canvas, listener);
}

export function snapshot(scene: Scene, series: readonly DrawnSeries[]): Promise<ImageBitmap> {
  const { port1, port2: reply } = new MessageChannel();
  engine().send(
    {
      type: 'snapshot',
      scene,
      tables: series.map(({ table }) => table.handle),
      renderers: new Map(series.map(({ kind, renderer }) => [kind, renderer])),
      reply,
    },
    [reply],
  );
  return new Promise((resolve, reject) => {
    const done = (error?: Error): void => {
      snapshots.delete(done);
      port1.close();
      if (error) reject(error);
    };
    snapshots.add(done);
    port1.onmessage = ({ data }: MessageEvent<ImageBitmap | null>) => {
      done(data ? undefined : new Error('The picture could not be drawn.'));
      if (data) resolve(data);
    };
  });
}

class Engine {
  readonly #worker = new Worker(new URL('./engine.worker.js', import.meta.url), {
    type: 'module',
    name: 'strata',
  });
  readonly #listeners = new Map<number, EngineListener>();
  /** Tables each chart's latest scene uses; the worker drops all others. */
  readonly #tables = new Map<number, ReadonlySet<string>>();
  readonly #kinds = new Set<string>();
  readonly #indexing = new Set<string>();
  /** What this task adds, sent together at its end. */
  #news = nothingNew();
  #nextId = 0;

  constructor(onLost: () => void) {
    this.#worker.addEventListener('message', ({ data }: MessageEvent<EngineEvent>) => {
      if (data.type === 'lost') {
        onLost();
        this.#worker.terminate();
      }
      this.#dispatch(data);
    });
    // Browsers give no message when they refuse to load the script.
    this.#worker.addEventListener('error', ({ message }) =>
      this.#dispatch({
        type: 'failed',
        message:
          message ||
          'The render worker was blocked. Serve it with Cross-Origin-Embedder-Policy: require-corp.',
      }),
    );
  }

  open(canvas: HTMLCanvasElement, listener: EngineListener): EngineConnection {
    const chart = this.#nextId++;
    const offscreen = canvas.transferControlToOffscreen();
    this.#listeners.set(chart, listener);
    this.send({ type: 'open', chart, canvas: offscreen }, [offscreen]);
    return {
      draw: (scene, series) => {
        const { scenes, tables, renderers } = this.#news;
        const used = new Set<string>();
        for (const { table, kind, renderer } of series) {
          const known =
            this.#tables.get(chart)?.has(table.id) ||
            [...this.#tables.values()].some((tables) => tables.has(table.id));
          if (!used.has(table.id) && !known) tables.push(table.handle);
          used.add(table.id);
          if (!this.#kinds.has(kind)) renderers.set(kind, renderer);
          this.#kinds.add(kind);
        }
        this.#tables.set(chart, used);
        if (scenes.size === 0) queueMicrotask(() => this.#flush());
        scenes.set(chart, scene);
      },
      index: (table, x, y) => {
        const key = gridKey(table.id, x, y);
        if (this.#indexing.has(key)) return;
        this.#indexing.add(key);
        this.send({ type: 'index', table: table.handle, x, y });
      },
      close: () => {
        this.#listeners.delete(chart);
        this.#tables.delete(chart);
        this.send({ type: 'close', chart });
      },
    };
  }

  introduce(types: ReadonlyMap<string, SeriesRenderer>): void {
    const renderers = new Map([...types].filter(([kind]) => !this.#kinds.has(kind)));
    for (const kind of renderers.keys()) this.#kinds.add(kind);
    this.send({ type: 'rehearse', renderers });
  }

  #dispatch(event: EngineEvent): void {
    const broadcast = (notify: (listener: EngineListener) => void): void => {
      for (const listener of this.#listeners.values()) notify(listener);
    };
    switch (event.type) {
      case 'samples':
        for (const [chart, sample] of event.samples) this.#listeners.get(chart)?.onSample(sample);
        break;
      case 'index':
        this.#indexing.delete(event.key);
        // Charts sharing a table share the index too.
        broadcast((listener) => listener.onIndex(event.key, event.grid));
        break;
      case 'failed':
      case 'lost': {
        const message = event.type === 'failed' ? event.message : 'The GPU device was lost.';
        for (const done of snapshots) done(new Error(message));
        broadcast((listener) => (event.type === 'failed' ? listener.onError(message) : listener.onLost()));
      }
    }
  }

  #flush(): void {
    if (this.#news.scenes.size === 0) return;
    const news = this.#news;
    this.#news = nothingNew();
    this.send({ type: 'draw', ...news });
  }

  /** Waiting scenes go first, because the worker relies on the order of commands. */
  send(command: Command, transfer: Transferable[] = []): void {
    this.#flush();
    this.#worker.postMessage(command, transfer);
  }
}

const nothingNew = () => ({
  scenes: new Map<number, Scene>(),
  tables: [] as TableHandle[],
  renderers: new Map<string, SeriesRenderer>(),
});
