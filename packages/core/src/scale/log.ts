import type { Locale } from '../locale/locale.ts';
import { fullNumberOptions, linear, styleOf } from './linear.ts';
import { SLIDING_LABELS, type Interval, type Scale, type Tick } from './scale.ts';

/** Which multiples of each power of ten get a tick, from sparse to dense. */
const MULTIPLES = [[1], [1, 3], [1, 2, 5], [1, 2, 3, 4, 5, 6, 7, 8, 9]];

export function log(locale: Locale, unit?: string | null): Scale {
  const style = styleOf(unit);
  let valueFormat: Intl.NumberFormat | undefined;
  return {
    labelRoom: SLIDING_LABELS,
    log: true,

    domain([start, end]) {
      if (!(start > 0) || !(end > 0) || !Number.isFinite(start) || !Number.isFinite(end)) return [1, 10];
      const [low, high] = start <= end ? [start, end] : [end, start];
      const from = 10 ** Math.floor(Math.log10(low) + 1e-9);
      const power = 10 ** Math.floor(Math.log10(high) + 1e-9);
      const to = power * ([1, 2, 5, 10].find((factor) => factor * power >= high * (1 - 1e-9)) ?? 10);
      return from === to ? [from / 10, to * 10] : [from, to];
    },

    ticks([start, end], target) {
      if (!(start > 0) || !(end > start) || !Number.isFinite(end)) return [];
      const powers: Interval = [Math.floor(Math.log10(start)), Math.ceil(Math.log10(end))];
      const stride = Math.max(1, Math.ceil((powers[1] - powers[0]) / (target + 1)));
      const candidates = (multiples: readonly number[]): { value: number; index: number }[] => {
        const ticks = [];
        for (let power = Math.floor(powers[0] / stride) * stride; power <= powers[1]; power += stride) {
          for (const [i, factor] of multiples.entries()) {
            // Dividing by a whole power keeps 0.001 exact, which multiplying by 10 ** -3 does not.
            const value = power < 0 ? factor / 10 ** -power : factor * 10 ** power;
            if (value < start * (1 - 1e-9) || value > end * (1 + 1e-9)) continue;
            // Align powers of 10 on multiples of 8 so label thinning keeps decades before intermediate ticks.
            const index = stride > 1 ? power / stride : multiples.length === 1 ? power : power * 8 + i;
            ticks.push({ value, index });
          }
        }
        return ticks;
      };
      const options = stride > 1 ? [candidates([1])] : MULTIPLES.map(candidates);
      const best = options.findLast(({ length }) => length <= target + 1) ?? options[0]!;
      // Between two powers of ten, the axis is almost linear.
      if (best.length <= 1) return linear(locale, unit).ticks([start, end], target);
      const standard = locale.number({ ...style, notation: 'standard', maximumSignificantDigits: 3 });
      const compact = locale.number({ ...style, notation: 'compact', maximumSignificantDigits: 3 });
      return best.map(({ value, index }): Tick => ({
        value,
        index,
        label: (value >= 10_000 ? compact : standard).format(value),
      }));
    },

    format: (value) => (valueFormat ??= locale.number(fullNumberOptions(style))).format(value),
  };
}
