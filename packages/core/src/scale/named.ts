import type { Locale } from '../locale/locale.ts';
import { linear } from './linear.ts';
import type { Scale } from './scale.ts';
import { time } from './time.ts';

type ScaleFactory = (locale: Locale, unit?: string | null) => Scale;

const scales = new Map<string, ScaleFactory>([
  ['linear', linear],
  ['percent', (locale) => linear(locale, 'share')],
  ['time', time],
]);

/** Makes a scale available as `<chart-axis scale="…">`. */
export function defineScale(name: string, factory: ScaleFactory): void {
  scales.set(name, factory);
}

export function scaleNamed(name: string): ScaleFactory {
  const factory = scales.get(name);
  if (factory) return factory;
  throw new Error(
    name === 'log'
      ? `Import '@strata/core/log' to use scale="log".`
      : `Unknown scale "${name}". Available: ${[...scales.keys()].join(', ')}`,
  );
}
