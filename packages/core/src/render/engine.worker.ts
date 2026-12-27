/// <reference lib="webworker" />
import { load } from '@strata/wasm';
import { buildGrid } from '../chart/grid.ts';
import { BLOCK, TableReader, type TableHandle } from '../data/reader.ts';
import { canvasSize, Gpu, Painter } from './painter.ts';
import { Profiler } from './profiler.ts';
import { gridKey, type Command, type EngineEvent, type Scene } from './protocol.ts';
import { WindowReducer } from './window.ts';

const INDEX_SLICE_MS = 4;

interface Chart {
  readonly painter: Painter;
  scene: Scene | null;
  dirty: boolean;
  /** Whether it drew since the last animation frame. */
  drawn: boolean;
}

const charts = new Map<number, Chart>();
const tables = new Map<string, TableReader>();
const send = (event: EngineEvent): void => postMessage(event);

let gpu: Gpu;
let profiler: Profiler | null;
let scheduled = false;

async function start(): Promise<void> {
  const [adapter, reducer] = await Promise.all([navigator.gpu?.requestAdapter(), load()]);
  if (!adapter) throw new Error('This device offers no WebGPU adapter.');
  const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits;
  const device = await adapter.requestDevice({
    requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [],
    // The defaults cap a scatter plot at 16 million points.
    requiredLimits: { maxBufferSize, maxStorageBufferBindingSize },
  });
  device.addEventListener('uncapturederror', ({ error }) => send({ type: 'failed', message: error.message }));
  void device.lost.then(({ reason }) => reason !== 'destroyed' && send({ type: 'lost' }));
  gpu = new Gpu(device, new WindowReducer(reducer));
  profiler = Profiler.create(device);
}

function handle(command: Command): void {
  switch (command.type) {
    case 'open':
      charts.set(command.chart, {
        painter: new Painter(gpu, command.canvas),
        scene: null,
        dirty: false,
        drawn: false,
      });
      break;
    case 'draw': {
      for (const table of command.tables) tables.set(table.id, new TableReader(table));
      for (const [kind, renderer] of command.renderers) gpu.renderers.set(kind, renderer);
      const ready = new Map<number, Chart>();
      for (const [id, scene] of command.scenes) {
        const chart = charts.get(id);
        if (!chart) continue;
        [chart.scene, chart.dirty] = [scene, true];
        if (!chart.drawn) ready.set(id, chart);
      }
      dropUnusedTables();
      // Drawing at once shows the change a frame earlier. Further ones wait, so frames never pile up.
      frame(performance.now(), ready);
      schedule();
      break;
    }
    case 'index':
      void index(command);
      break;
    case 'rehearse':
      picture({ ...rehearsal(command.renderers.keys()), renderers: command.renderers })[0]?.close();
      break;
    case 'snapshot':
      command.reply.postMessage(...picture(command));
      break;
    case 'close':
      charts.get(command.chart)?.painter.destroy();
      charts.delete(command.chart);
      dropUnusedTables();
  }
}

function rehearsal(kinds: Iterable<string>): { scene: Scene; tables: TableHandle[] } {
  // Enough rows for the browser to compile the reductions for good.
  const rows = 256 * BLOCK;
  // Nothing but zeros, so their summaries fit in the same place.
  const values = new Float32Array(new SharedArrayBuffer(rows * 4));
  const table: TableHandle = {
    id: '',
    capacity: rows,
    end: new BigInt64Array(new SharedArrayBuffer(8)).fill(BigInt(rows)),
    columns: {
      '': {
        kind: 'number',
        values,
        lows: values,
        highs: values,
        blocks: new Int32Array(new SharedArrayBuffer(1024)),
        categories: [],
      },
    },
  };
  const scene: Scene = {
    width: 64,
    height: 64,
    horizontal: false,
    ratio: 1,
    x: [0, 1],
    surface: [0, 0, 0, 0],
    series: Array.from(kinds, (kind) => ({
      key: kind,
      kind,
      table: '',
      x: '',
      columns: ['', '', '', ''],
      rows: [0, rows],
      step: 1,
      log: [false, false],
      slot: { index: 0, count: 1 },
      covered: [false, false],
      y: [0, 1],
      baseline: 0,
      color: [0, 0, 0, 0],
      pattern: 0,
      choice: 0,
      palette: [],
      range: [0, 1],
      params: [],
    })),
    focus: null,
    motion: false,
    profile: false,
  };
  return { scene, tables: [table] };
}

function picture({
  scene,
  tables: handles,
  renderers,
}: Pick<Extract<Command, { type: 'snapshot' }>, 'scene' | 'tables' | 'renderers'>): [
  ImageBitmap | null,
  Transferable[],
] {
  const canvas = new OffscreenCanvas(...canvasSize(scene));
  const painter = new Painter(gpu, canvas);
  try {
    for (const [kind, renderer] of renderers) gpu.renderers.set(kind, renderer);
    const now = performance.now();
    painter.prepare(scene, new Map(handles.map((handle) => [handle.id, new TableReader(handle)])), now);
    const encoder = gpu.device.createCommandEncoder();
    painter.encode(encoder, scene, now, () => undefined);
    gpu.device.queue.submit([encoder.finish()]);
    const image = canvas.transferToImageBitmap();
    return [image, [image]];
  } catch {
    return [null, []];
  } finally {
    painter.destroy();
  }
}

/** Mirrors the rule in client.ts: a table lives while any scene refers to it. */
function dropUnusedTables(): void {
  const used = new Set(
    [...charts.values()].flatMap(({ scene }) => scene?.series.map(({ table }) => table) ?? []),
  );
  for (const id of tables.keys()) if (!used.has(id)) tables.delete(id);
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame((now) => {
    scheduled = false;
    for (const chart of charts.values()) chart.drawn = false;
    frame(now, charts);
  });
}

/** One submission for all charts costs the browser far less than one each. */
function frame(now: number, candidates: ReadonlyMap<number, Chart>): void {
  const started = performance.now();
  const encoder = gpu.device.createCommandEncoder();
  const drawings: { id: number; reduce: number; cpu: number; marks: number; profile: boolean }[] = [];
  for (const [id, chart] of candidates) {
    const { scene } = chart;
    if (!scene || !chart.dirty) continue;
    const begun = performance.now();
    chart.drawn = true;
    chart.painter.prepare(scene, tables, now);
    const reduce = performance.now() - begun;
    const { marks, animating } = chart.painter.encode(encoder, scene, now, () =>
      scene.profile ? profiler?.nextPass() : undefined,
    );
    chart.dirty = animating;
    if (animating) schedule();
    drawings.push({ id, reduce, cpu: performance.now() - begun, marks, profile: scene.profile });
  }
  if (drawings.length === 0) return;
  const profiled = drawings.filter(({ profile }) => profile);
  const readGpuTime = profiled.length > 0 ? profiler?.resolve(encoder, profiled.length) : undefined;
  gpu.device.queue.submit([encoder.finish()]);

  if (profiled.length === 0) return;
  const own = drawings.reduce((total, { cpu }) => total + cpu, 0);
  const shared = (performance.now() - started - own) / drawings.length;
  void Promise.resolve(readGpuTime?.() ?? null).then((gpuTime) => {
    const time = performance.timeOrigin + now;
    const samples = profiled.map(
      ({ id, reduce, cpu, marks }) => [id, { time, reduce, cpu: cpu + shared, gpu: gpuTime, marks }] as const,
    );
    send({ type: 'samples', samples: new Map(samples) });
  });
}

async function index({ table: handle, x, y }: Extract<Command, { type: 'index' }>): Promise<void> {
  const work = buildGrid(new TableReader(handle), x, y);
  let deadline = performance.now() + INDEX_SLICE_MS;
  let step = work.next();
  while (!step.done) {
    if (performance.now() > deadline) {
      await new Promise((resolve) => setTimeout(resolve));
      deadline = performance.now() + INDEX_SLICE_MS;
    }
    step = work.next();
  }
  send({ type: 'index', key: gridKey(handle.id, x, y), grid: step.value });
}

const fail = (error: unknown): void =>
  send({ type: 'failed', message: error instanceof Error ? error.message : String(error) });
const ready = start().catch(fail);
self.addEventListener('message', ({ data }: MessageEvent<Command>) => {
  // Commands arriving during startup wait their turn; afterwards this is a microtask.
  void ready.then(() => gpu && handle(data)).catch(fail);
});
