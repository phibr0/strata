import type { Attributes, SeriesSpec } from './spec.ts';

export function numberOf<Fallback>(text: string | null, fallback: Fallback): number | Fallback {
  const value = text === null || text.trim() === '' ? Number.NaN : Number(text);
  return Number.isFinite(value) ? value : fallback;
}

/** The numbers of one option. An attribute such as `dash="6 4"` has several, and a single one counts for all. */
export function optionOf(
  attribute: Attributes,
  name: string,
  fallback: number | readonly number[],
): readonly number[] {
  const text = attribute(name);
  if (typeof fallback === 'number') return [numberOf(text, fallback)];
  const numbers = (text ?? '').split(/[ ,]+/).filter(Boolean).map(Number).filter(Number.isFinite);
  return fallback.map((other, i) => numbers[i] ?? numbers[0] ?? other);
}

export function paramsOf({ options }: SeriesSpec, attribute: Attributes): number[] {
  return Object.entries(options).flatMap(([name, fallback]) => optionOf(attribute, name, fallback));
}
