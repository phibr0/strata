import type { SeriesRenderer } from '../series/renderer.ts';
import common from './common.wgsl';

/** How often dots may cover the plot on average before a picture of their density replaces them. */
const LAYERS = 2;

/** Below this share of that, dots with outlines are drawn right away. scatter.wgsl starts to fade the outlines there. */
const CALM = 0.25;

/** Subtotals and workgroup counts; see grid.wgsl. */
const GROUP = 256;
const ACROSS = 32_768;
const SPANS = 2048;

/** Where decide.wgsl puts the arguments of the draws and the dispatches, in bytes. */
const [DOTS, DENSITY, LIST, SUM, DECISION] = [4, 20, 36, 48, 60];

export interface Cloud {
  readonly uniform: GPUBuffer;
  readonly points: GPUBuffer;
  readonly rows: number;
  readonly ratio: number;
  /** Radius of a dot, width of its outline and lengths of the plot's sides, in device pixels. */
  readonly radius: number;
  readonly ring: number;
  readonly width: number;
  readonly height: number;
}

export function isCrowded(cloud: Omit<Cloud, 'uniform' | 'points'>): boolean {
  const { rows, radius, ring, width, height } = cloud;
  return (
    rows <= SPANS * GROUP * GROUP &&
    rows * Math.PI * radius ** 2 > (ring ? CALM : 1) * LAYERS * width * height
  );
}

type Step = 'count' | 'sum' | 'decide' | 'list';

/** Which of the buffers below each step uses, by their binding. */
const USES: Readonly<Record<Step | 'density', readonly number[]>> = {
  count: [0, 1, 2, 3],
  sum: [0, 2],
  decide: [0, 3, 4],
  list: [0, 1, 3, 5],
  density: [0, 2, 4],
};

/**
 * Draws any number of dots in about the time it takes to look at each of them
 * once. The GPU counts the visible ones per pixel, and then either lists them
 * to be drawn as usual or sums up the counts into round dots. Both look the
 * same where they meet.
 */
export class Crowd {
  readonly #device: GPUDevice;
  readonly #steps: Readonly<Record<Step, GPUComputePipeline>>;
  readonly #density: GPURenderPipeline;
  /** Sized for the largest cloud so far and shared by all, because the GPU draws one after another. */
  #buffers: GPUBuffer[] = [];
  /** Bindings of the last frame, by uniform buffer, and the buffers they are for. */
  readonly #bindings = new WeakMap<GPUBuffer, { buffers: GPUBuffer[]; groups: Map<string, GPUBindGroup> }>();

  constructor(
    device: GPUDevice,
    programs: NonNullable<SeriesRenderer['crowd']>,
    targets: GPUColorTargetState[],
  ) {
    this.#device = device;
    const module = (step: Step | 'density'): GPUShaderModule =>
      device.createShaderModule({ code: [common, programs.grid, programs[step]].join('\n') });
    const compute = (step: Step): GPUComputePipeline =>
      device.createComputePipeline({
        layout: 'auto',
        compute: { module: module(step), constants: step === 'decide' ? { LAYERS } : {} },
      });
    this.#steps = {
      count: compute('count'),
      sum: compute('sum'),
      decide: compute('decide'),
      list: compute('list'),
    };
    const density = module('density');
    this.#density = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: density },
      fragment: { module: density, targets, constants: { LAYERS } },
      primitive: { topology: 'triangle-strip' },
    });
  }

  /** Valid until the next call of `prepare`. */
  get list(): GPUBuffer {
    return this.#buffers[5]!;
  }

  get crowding(): GPUBuffer {
    return this.#buffers[4]!;
  }

  prepare(encoder: GPUCommandEncoder, cloud: Cloud, timestampWrites?: GPUComputePassTimestampWrites): void {
    const { uniform, points, rows, ratio, radius, width, height } = cloud;
    // The same as in grid.wgsl.
    const cell = Math.max(0.5, Math.min(1, ratio / 2), Math.floor(radius / 12));
    const [columns, lines] = [width, height].map((side) => Math.ceil((side + 2 * radius) / cell) + 1);
    const groups = Math.ceil(rows / GROUP);
    const most = Math.ceil((LAYERS * width * height) / (Math.PI * radius ** 2)) + 1;
    const { STORAGE, COPY_DST, INDIRECT } = GPUBufferUsage;
    const buffers = (this.#buffers = [
      uniform,
      points,
      this.#reserve(2, columns! * lines! * 4, STORAGE | COPY_DST),
      this.#reserve(3, (SPANS + groups) * 4, STORAGE | COPY_DST),
      this.#reserve(4, DECISION, STORAGE | INDIRECT),
      this.#reserve(5, most * 8, STORAGE),
    ]);
    encoder.clearBuffer(buffers[2]!);
    encoder.clearBuffer(buffers[3]!, 0, SPANS * 4);
    const pass = encoder.beginComputePass(timestampWrites && { timestampWrites });
    const start = (step: Step): void => {
      pass.setPipeline(this.#steps[step]);
      pass.setBindGroup(0, this.#bind(step, this.#steps[step]));
    };
    start('count');
    pass.dispatchWorkgroups(Math.min(groups, ACROSS), Math.ceil(groups / ACROSS));
    start('decide');
    pass.dispatchWorkgroups(1);
    start('sum');
    pass.dispatchWorkgroupsIndirect(buffers[4]!, SUM);
    start('list');
    pass.dispatchWorkgroupsIndirect(buffers[4]!, LIST);
    pass.end();
  }

  /** The pass must be set up to draw dots from {@link list}. */
  draw(pass: GPURenderPassEncoder): void {
    pass.drawIndirect(this.crowding, DOTS);
    pass.setPipeline(this.#density);
    pass.setBindGroup(0, this.#bind('density', this.#density));
    pass.drawIndirect(this.crowding, DENSITY);
  }

  #bind(step: Step | 'density', pipeline: GPUComputePipeline | GPURenderPipeline): GPUBindGroup {
    const uniform = this.#buffers[0]!;
    let known = this.#bindings.get(uniform);
    if (!known?.buffers.every((buffer, i) => buffer === this.#buffers[i])) {
      known = { buffers: this.#buffers, groups: new Map() };
      this.#bindings.set(uniform, known);
    }
    let group = known.groups.get(step);
    if (!group) {
      group = this.#device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: USES[step].map((binding) => ({ binding, resource: { buffer: this.#buffers[binding]! } })),
      });
      known.groups.set(step, group);
    }
    return group;
  }

  #reserve(index: number, size: number, usage: GPUBufferUsageFlags): GPUBuffer {
    const buffer = this.#buffers[index];
    if (buffer && buffer.size >= size) return buffer;
    // Passes that use it may wait in the encoder, which is submitted before this task ends.
    queueMicrotask(() => buffer?.destroy());
    return this.#device.createBuffer({ size: Math.ceil(size / 4) * 4, usage });
  }
}
