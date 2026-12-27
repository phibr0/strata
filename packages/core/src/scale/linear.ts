import type { Locale } from '../locale/locale.ts';
import { SLIDING_LABELS, type Interval, type Scale } from './scale.ts';

/** The 1, 2 or 5 times a power of ten that yields about `target` ticks. */
export function linearStep([start, end]: Interval, target: number): number {
  const span = Math.abs(end - start);
  if (span === 0 || !Number.isFinite(span)) return 1;
  const rough = span / Math.max(1, target);
  const power = 10 ** Math.floor(Math.log10(rough));
  const factor = [1, 2, 5, 10].find((candidate) => candidate * power >= rough * 0.99) ?? 10;
  return factor * power;
}

const ordered = ([a, b]: Interval): Interval => (a <= b ? [a, b] : [b, a]);

export function niceDomain(domain: Interval, target: number): Interval {
  const [start, end] = ordered(domain);
  if (start === end) return start === 0 ? [0, 1] : [start - Math.abs(start) / 2, end + Math.abs(end) / 2];
  const step = linearStep([start, end], target);
  return [Math.floor(start / step + 1e-9) * step || 0, Math.ceil(end / step - 1e-9) * step || 0];
}

interface Steps {
  readonly step: number;
  readonly below: number;
  readonly above: number;
}

function stepsOf([start, rawEnd]: Interval, target: number): Steps {
  const end = rawEnd > start ? rawEnd : start + 1;
  const step = linearStep([start, end], target);
  return { step, below: Math.floor(start / step + 1e-9), above: Math.ceil(end / step - 1e-9) };
}

interface MatchedDomain {
  readonly step: number;
  readonly domain: Interval;
}

/**
 * Two domains with the same number of steps and, where possible, the same zero
 * line, so one grid fits both. A `fixed` domain keeps its ends and the other
 * adapts. Null if there is no way.
 */
export function matchDomains(
  values: readonly [Interval, Interval],
  target: number,
  fixed: readonly [boolean, boolean],
): readonly MatchedDomain[] | null {
  if (fixed[0] && fixed[1]) return null;
  const lead = fixed[1] ? 1 : 0;
  const leading = stepsOf(values[lead], target);
  const same = (a: Interval, b: Interval): boolean =>
    a.every((end, i) => Math.abs(end - b[i]!) <= leading.step * 1e-6);
  if (fixed[lead] && !same(niceDomain(values[lead], target), values[lead])) return null;
  for (let aim = target; ; aim *= 0.7) {
    const other = stepsOf(values[1 - lead]!, Math.max(1, aim));
    const both = lead ? [other, leading] : [leading, other];
    const count = Math.max(...both.map(({ below, above }) => above - below));
    const [below, above] = [Math.min(leading.below, other.below), Math.max(leading.above, other.above)];
    const zero = both.every((own) => own.below <= 0 && own.above >= 0);
    const matched = both.map(({ step, below: own }) => {
      const [first, last] = zero ? [below, above] : [own, own + count];
      return { step, domain: [first * step, last * step] as const };
    });
    if (!fixed[lead] || same(matched[lead]!.domain, values[lead])) return matched;
    if (aim <= 1) return null;
  }
}

/** `unit` is a currency such as `EUR`, or a unit Intl knows, such as `percent` or `celsius`. `share` writes 0.5 as 50%. */
export function linear(locale: Locale, unit?: string | null): Scale & Required<Pick<Scale, 'domain'>> {
  const style = styleOf(unit);
  let valueFormat: Intl.NumberFormat | undefined;
  return {
    labelRoom: SLIDING_LABELS,

    domain: niceDomain,

    ticks(domain, target, step = linearStep(domain, target)) {
      if (!Number.isFinite(step) || step <= 0) return [];
      const [low, high] = ordered(domain);
      const first = Math.ceil(low / step - 1e-9);
      const last = Math.floor(high / step + 1e-9);
      const count = Math.min(1000, Math.max(0, last - first + 1));
      const format = locale.number({ ...style, ...precision([low, high], step, unit === 'share' ? 100 : 1) });
      // Multiplying the index avoids the drift of adding the step repeatedly.
      return Array.from({ length: count }, (_, i) => {
        const index = first + i || 0;
        const value = index * step || 0;
        return { value, index, label: format.format(value) };
      });
    },

    // Currencies already know how many digits they need.
    format: (value) => (valueFormat ??= locale.number(fullNumberOptions(style))).format(value),
  };
}

export function fullNumberOptions(style: Intl.NumberFormatOptions): Intl.NumberFormatOptions {
  return {
    ...style,
    ...(style.currency ? { trailingZeroDisplay: 'stripIfInteger' } : { maximumSignificantDigits: 7 }),
  };
}

export function styleOf(unit: string | null | undefined): Intl.NumberFormatOptions {
  if (!unit) return {};
  if (unit === 'share') return { style: 'percent' };
  return /^[A-Z]{3}$/.test(unit) ? { style: 'currency', currency: unit } : { style: 'unit', unit };
}

/** One notation per axis: written out below 10,000, compact once it gets there and steps stay distinct. */
function precision([start, end]: Interval, step: number, factor: number): Intl.NumberFormatOptions {
  const peak = Math.max(Math.abs(start), Math.abs(end));
  if (peak >= 10_000 && step * factor >= 10 ** (Math.floor(Math.log10(peak) / 3) * 3 - 2)) {
    return { notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 2 };
  }
  const digits = Math.min(20, Math.max(0, -Math.floor(Math.log10(step * factor) + 1e-9)));
  return { minimumFractionDigits: digits, maximumFractionDigits: digits };
}
