import type { Scale } from './scale.ts';

/** Categories sit at whole numbers, each owning the half unit on either side. */
export function band(categories: readonly string[]): Scale {
  return {
    // Each label sits in the middle of its own band.
    labelRoom: 1.15,

    ticks([start, end], target) {
      const first = Math.max(0, Math.ceil(start - 1e-9));
      const last = Math.min(categories.length - 1, Math.floor(end + 1e-9));
      const stride = Math.max(1, Math.ceil((last - first + 1) / Math.max(target, 12)));
      const ticks = [];
      for (let value = Math.ceil(first / stride) * stride; value <= last; value += stride) {
        ticks.push({ value, index: value / stride, label: categories[value]! });
      }
      return ticks;
    },
    format: (value) => categories[Math.round(value)] ?? '',
  };
}
