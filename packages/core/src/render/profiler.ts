export type PassTimestamps = Required<GPURenderPassTimestampWrites>;

/** Passes measured per submission. Later ones report no GPU time. */
const PASSES = 256;
const BYTES = 16;

/** Every submission is read back once, however many charts it draws. */
export class Profiler {
  readonly #device: GPUDevice;
  readonly #queries: GPUQuerySet;
  readonly #resolved: GPUBuffer;
  readonly #spare: GPUBuffer[] = [];
  #passes = 0;

  static create(device: GPUDevice): Profiler | null {
    return device.features.has('timestamp-query') ? new Profiler(device) : null;
  }

  private constructor(device: GPUDevice) {
    this.#device = device;
    this.#queries = device.createQuerySet({ type: 'timestamp', count: PASSES * 2 });
    this.#resolved = device.createBuffer({
      size: PASSES * BYTES,
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
    });
  }

  nextPass(): PassTimestamps | undefined {
    if (this.#passes === PASSES) return undefined;
    const first = this.#passes++ * 2;
    return { querySet: this.#queries, beginningOfPassWriteIndex: first, endOfPassWriteIndex: first + 1 };
  }

  /**
   * Call after the last pass, and read the result only after submitting: the
   * milliseconds from the first pass to the last, as an equal share for each chart.
   * GPUs work on several passes at once, so single durations would not add up.
   */
  resolve(encoder: GPUCommandEncoder, charts: number): () => Promise<number | null> {
    const count = this.#passes;
    this.#passes = 0;
    if (count === 0) return async () => null;
    const readback =
      this.#spare.pop() ??
      this.#device.createBuffer({
        size: PASSES * BYTES,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
    encoder.resolveQuerySet(this.#queries, 0, count * 2, this.#resolved, 0);
    encoder.copyBufferToBuffer(this.#resolved, 0, readback, 0, count * BYTES);
    return async () => {
      try {
        await readback.mapAsync(GPUMapMode.READ, 0, count * BYTES);
      } catch {
        return null;
      }
      const times = new BigUint64Array(readback.getMappedRange(0, count * BYTES));
      let [begin, end] = [times[0]!, times[0]!];
      for (const time of times) {
        if (time < begin) begin = time;
        if (time > end) end = time;
      }
      const valid = times.at(-1)! >= times[0]!;
      readback.unmap();
      this.#spare.push(readback);
      // Drivers may reset their clock in between.
      return valid ? Number(end - begin) / 1e6 / charts : null;
    };
  }
}
