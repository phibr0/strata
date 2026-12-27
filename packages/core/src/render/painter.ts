import type { TableReader } from '../data/reader.ts';
import { position, type Interval } from '../scale/scale.ts';
import type { SeriesRenderer } from '../series/renderer.ts';
import { geometries, type Frame, type Geometry, type GeometryBuilder } from './geometry.ts';
import { Crowd, isCrowded, type Cloud } from './crowd.ts';
import type { PassTimestamps } from './profiler.ts';
import type { Scene, SeriesScene } from './protocol.ts';
import { canMorph, program } from './shader.ts';
import type { WindowReducer } from './window.ts';

const FORMAT = 'bgra8unorm';
const OVER: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
const TARGETS: GPUColorTargetState[] = [{ format: FORMAT, blend: { color: OVER, alpha: OVER } }];
const MORPH_MS = 450;

/** Marks per draw, as many as 16-bit indices can tell apart. Cards draw a list of corners faster than tiny instances. */
const QUADS = 1 << 14;

/** Larger series change their type at once, because every mark would have to be drawn on its way. */
const MORPH_LIMIT = 100_000;

/** Floats in one `Space`, and in the `Series` uniform with its two spaces, ten colors and 12 other values. */
const SPACE_FLOATS = 20;
const UNIFORM_FLOATS = 2 * SPACE_FLOATS + 10 * 4 + 12;

/** Lengths of the straight pieces that make up a curve. Steps always need three. */
const PART_PIXELS = 6;
const FEWEST_PARTS = 3;

interface Shape {
  readonly scene: SeriesScene;
  readonly builder: GeometryBuilder;
  geometry: Geometry;
}

interface SeriesState {
  readonly uniform: GPUBuffer;
  current: Shape;
  origin: Shape | null;
  morphStart: number;
  bindings: { readonly buffers: readonly GPUBuffer[]; readonly group: GPUBindGroup } | null;
}

const UNIFORM_SCRATCH = new Float32Array(UNIFORM_FLOATS);
const UNIFORM_INTS = new Uint32Array(UNIFORM_SCRATCH.buffer);

export class Gpu {
  readonly device: GPUDevice;
  readonly reducer: WindowReducer;
  readonly renderers = new Map<string, SeriesRenderer>();
  /** Bound where a chart type has nothing to say. */
  readonly nothing: GPUBuffer;
  readonly bindings: GPUBindGroupLayout;
  readonly corners: GPUBuffer;
  readonly #pipelines = new Map<string, GPURenderPipeline>();
  readonly #crowds = new Map<string, Crowd>();

  constructor(device: GPUDevice, reducer: WindowReducer) {
    this.device = device;
    this.reducer = reducer;
    this.nothing = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE });
    this.corners = device.createBuffer({
      size: QUADS * 12,
      usage: GPUBufferUsage.INDEX,
      mappedAtCreation: true,
    });
    const corners = new Uint16Array(this.corners.getMappedRange());
    for (let i = 0; i < corners.length; i++) corners[i] = Math.floor(i / 6) * 4 + [0, 1, 2, 2, 1, 3][i % 6]!;
    this.corners.unmap();
    // The uniform, then the points and extra values of a chart type, each followed by those of the type it morphs from.
    const types = ['uniform', ...Array<GPUBufferBindingType>(4).fill('read-only-storage')] as const;
    this.bindings = device.createBindGroupLayout({
      entries: types.map((type, binding) => ({
        binding,
        visibility: GPUShaderStage.VERTEX | (binding ? 0 : GPUShaderStage.FRAGMENT),
        buffer: { type },
      })),
    });
  }

  /** Crowds draw instances, because the GPU only decides on their number later. */
  pipeline(to: string, origin: string | null, layer: number, crowded: boolean): GPURenderPipeline {
    const key = `${origin}>${to}/${layer}/${crowded}`;
    let pipeline = this.#pipelines.get(key);
    if (!pipeline) {
      const code = program(
        this.renderers.get(to)!,
        origin === null ? null : this.renderers.get(origin)!,
        layer,
      );
      const module = this.device.createShaderModule({ code });
      pipeline = this.device.createRenderPipeline({
        layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.bindings] }),
        vertex: { module },
        fragment: { module, targets: TARGETS },
        primitive: { topology: crowded ? 'triangle-strip' : 'triangle-list' },
      });
      this.#pipelines.set(key, pipeline);
    }
    return pipeline;
  }

  crowd(kind: string): Crowd | null {
    const { crowd } = this.renderers.get(kind)!;
    if (!crowd) return null;
    const known = this.#crowds.get(kind) ?? new Crowd(this.device, crowd, TARGETS);
    this.#crowds.set(kind, known);
    return known;
  }
}

export class Painter {
  readonly #gpu: Gpu;
  readonly #canvas: OffscreenCanvas;
  readonly #context: GPUCanvasContext;
  readonly #series = new Map<string, SeriesState>();

  constructor(gpu: Gpu, canvas: OffscreenCanvas) {
    this.#gpu = gpu;
    this.#canvas = canvas;
    this.#context = canvas.getContext('webgpu')!;
    this.#context.configure({
      device: gpu.device,
      format: FORMAT,
      colorSpace: 'display-p3',
      alphaMode: 'premultiplied',
    });
  }

  prepare(scene: Scene, tables: ReadonlyMap<string, TableReader>, now: number): void {
    const [width, height] = canvasSize(scene);
    if (this.#canvas.width !== width) this.#canvas.width = width;
    if (this.#canvas.height !== height) this.#canvas.height = height;
    const live = new Set(scene.series.map(({ key }) => key));
    for (const [key, state] of this.#series) {
      if (!live.has(key)) this.#release(key, state);
    }
    for (const series of scene.series) {
      const state = this.#series.get(series.key);
      const changed = state?.current.scene.kind !== series.kind;
      const builder = changed
        ? geometries[this.#gpu.renderers.get(series.kind)!.geometry](this.#gpu.device, this.#gpu.reducer)
        : state.current.builder;
      const table = tables.get(series.table)!;
      const geometry = builder.update({ table, series, scene });
      const shape: Shape = { scene: series, builder, geometry };
      if (!state) {
        this.#series.set(series.key, {
          uniform: this.#gpu.device.createBuffer({
            size: UNIFORM_FLOATS * 4,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
          }),
          current: shape,
          origin: null,
          morphStart: 0,
          bindings: null,
        });
      } else {
        if (changed) {
          this.#endMorph(state);
          const shapes = [state.current, shape];
          const small = shapes.every(({ geometry }) => rowsOf(geometry) < MORPH_LIMIT);
          const [from, to] = shapes.map(({ scene }) => this.#gpu.renderers.get(scene.kind)!);
          if (scene.motion && small && canMorph(from!, to!)) {
            state.origin = state.current;
            state.morphStart = now;
          } else {
            state.current.builder.destroy();
          }
        }
        state.current = shape;
      }
    }
  }

  encode(
    encoder: GPUCommandEncoder,
    scene: Scene,
    now: number,
    timestamps: () => PassTimestamps | undefined,
  ): { marks: number; animating: boolean } {
    const view = this.#context.getCurrentTexture().createView();
    const begin = (loadOp: GPULoadOp): GPURenderPassEncoder => {
      const timestampWrites = timestamps();
      const next = encoder.beginRenderPass({
        colorAttachments: [{ view, loadOp, storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        ...(timestampWrites && { timestampWrites }),
      });
      next.setIndexBuffer(this.#gpu.corners, 'uint16');
      return next;
    };
    let pass = begin('clear');
    let marks = 0;
    let animating = false;
    for (const { key } of scene.series) {
      const state = this.#series.get(key)!;
      const progress = Math.min(1, Math.max(0, now - state.morphStart) / MORPH_MS);
      if (state.origin && progress === 1) this.#endMorph(state);
      animating ||= state.origin !== null;
      const { device } = this.#gpu;
      const { uniform, current, origin } = state;
      device.queue.writeBuffer(uniform, 0, this.#uniforms(scene, current, origin, easeInOut(progress)));
      const [radius = 0, ring = 0] = current.scene.params;
      const candidate: Cloud = {
        uniform,
        points: current.geometry.buffer,
        rows: rowsOf(current.geometry),
        radius: radius * scene.ratio,
        ring,
        ratio: scene.ratio,
        width: scene.width,
        height: scene.height,
      };
      const cloud =
        !origin && this.#gpu.renderers.get(current.scene.kind)!.crowd && isCrowded(candidate)
          ? candidate
          : null;
      const crowd = cloud && this.#gpu.crowd(current.scene.kind);
      if (crowd) {
        // Counting is a pass of its own, so what is drawn so far has to be stored in between.
        pass.end();
        crowd.prepare(encoder, cloud, timestamps());
        pass = begin('load');
      }
      const own = current.geometry;
      const buffers = [
        uniform,
        crowd?.list ?? own.buffer,
        origin?.geometry.buffer ?? this.#gpu.nothing,
        crowd?.crowding ?? own.extra ?? this.#gpu.nothing,
        origin?.geometry.extra ?? this.#gpu.nothing,
      ];
      if (!state.bindings?.buffers.every((buffer, i) => buffer === buffers[i])) {
        state.bindings = {
          buffers,
          group: device.createBindGroup({
            layout: this.#gpu.bindings,
            entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
          }),
        };
      }
      const parts = Math.max(this.#partsOf(current), origin ? this.#partsOf(origin) : 1);
      const larger = origin && origin.geometry.count > own.count ? origin.geometry : own;
      const { layers } = this.#gpu.renderers.get(current.scene.kind)!;
      for (const layer of layers.keys()) {
        pass.setPipeline(
          this.#gpu.pipeline(current.scene.kind, origin?.scene.kind ?? null, layer, crowd !== null),
        );
        pass.setBindGroup(0, state.bindings.group);
        if (crowd) crowd.draw(pass);
        else {
          for (const [first, count] of larger.draws) {
            for (let done = 0; done < count * parts; done += QUADS) {
              pass.drawIndexed(Math.min(QUADS, count * parts - done) * 6, 1, 0, (first * parts + done) * 4);
            }
          }
        }
      }
      marks += rowsOf(larger) * layers.length;
    }
    pass.end();
    return { marks, animating };
  }

  destroy(): void {
    for (const [key, state] of this.#series) this.#release(key, state);
    this.#context.unconfigure();
  }

  /** How many marks the chosen variant draws per element. Curves need fewer where points are close. */
  #partsOf({ scene: { kind, choice }, geometry }: Shape): number {
    const most = this.#gpu.renderers.get(kind)!.parts?.[choice] ?? 1;
    if (geometry.stretch === 0) return most;
    const width = geometry.stretch * Math.max(this.#canvas.width, this.#canvas.height);
    return Math.min(most, Math.max(FEWEST_PARTS, Math.ceil(width / PART_PIXELS)));
  }

  #endMorph(state: SeriesState): void {
    state.origin?.builder.destroy();
    state.origin = null;
  }

  /** Packs the `Series` struct from common.wgsl. */
  #uniforms(scene: Scene, current: Shape, origin: Shape | null, morph: number): Float32Array<ArrayBuffer> {
    const { width, height, ratio } = scene;
    const data = UNIFORM_SCRATCH;
    const integers = UNIFORM_INTS;
    data.fill(0);
    for (let i = 0; i < 2; i++) {
      const shape = i && origin ? origin : current;
      const { scene: series, geometry } = shape;
      const { scale, shift, start } = transform(geometry.frame, scene, series);
      const baseline = series.log[1] ? 0 : position(series.baseline, series.y);
      const { range } = series;
      const spread = range[1] - range[0] || 1;
      const offset = i * SPACE_FLOATS;
      data.set(
        [
          ...scale,
          ...shift,
          ...[0, 1, 2, 3].map((p) => (series.params[p] ?? 0) * ratio),
          series.slot.index,
          series.slot.count,
          (1 - baseline) * height,
          0,
          (geometry.range[1] - geometry.range[0]) / spread,
          (geometry.range[0] - range[0]) / spread,
          0,
          0,
          ...start,
        ],
        offset,
      );
      integers[offset + 11] = Math.max(geometry.count - 1, 0);
      integers.set([series.choice, this.#partsOf(shape)], offset + 14);
    }
    const { color, palette, columns, covered, log, pattern } = current.scene;
    const at = 2 * SPACE_FLOATS;
    data.set(color, at);
    data.set(scene.surface, at + 4);
    for (let i = 0; i < 8 && i < palette.length; i++) data.set(palette[i]!, at + 8 + i * 4);
    data.set([width, height, ...(scene.focus ?? [-1, -1])], at + 40);
    integers.set(log.map(Number), at + 44);
    data.set([morph, ratio], at + 46);
    const flags = [scene.horizontal, columns.length > 1, ...covered].reduce(
      (bits, flag, i) => bits + Number(flag) * 2 ** i,
      0,
    );
    integers.set([current.geometry.draws[0]?.[0] ?? 0, rowsOf(current.geometry), pattern, flags], at + 48);
    return data;
  }

  #release(key: string, state: SeriesState): void {
    this.#endMorph(state);
    state.current.builder.destroy();
    state.uniform.destroy();
    this.#series.delete(key);
  }
}

function rowsOf({ draws }: Geometry): number {
  return draws.reduce((total, [, count]) => total + count, 0);
}

/** Maps geometry coordinates to device pixels, with y pointing down: `(coordinate - start) * scale + shift`. */
function transform(
  frame: Frame,
  { x, width, height }: Scene,
  { y, log }: SeriesScene,
): Record<'scale' | 'shift' | 'start', [number, number]> {
  const [sx, ox] = placement(frame.x, x, log[0]);
  const [sy, oy] = placement(frame.y, y, log[1]);
  const scale: [number, number] = [sx * width, -sy * height];
  const zero = [ox * width, (1 - oy) * height];
  // Rounded like the shader's numbers, so `shift` can make up for the rounding.
  const [startX, startY] = zero.map((shift, axis) => Math.fround(-shift / scale[axis]! || 0));
  return {
    scale,
    start: [startX!, startY!],
    shift: [zero[0]! + startX! * scale[0], zero[1]! + startY! * scale[1]],
  };
}

/** How the coordinates 0 to 1 of `frame`, or their logarithm, become 0 to 1 of `shown`. */
function placement(frame: Interval, shown: Interval, log: boolean): readonly [number, number] {
  const span = frame[1] - frame[0];
  if (!log) {
    const width = shown[1] - shown[0];
    return [span / width, (frame[0] - shown[0]) / width];
  }
  const width = Math.log2(shown[1] / shown[0]);
  return [1 / width, Math.log2(span / shown[0]) / width];
}

export function canvasSize({ width, height, horizontal }: Scene): [number, number] {
  return horizontal ? [height, width] : [width, height];
}

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}
