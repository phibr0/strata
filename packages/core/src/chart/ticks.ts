import { inside, position, type Interval, type Tick } from '../scale/scale.ts';
import type { Dimension } from './model.ts';

export type Side = 'left' | 'right' | 'top' | 'bottom';

export interface PlacedTick extends Tick {
  /** Distance along the axis from its start, 0 to 1. */
  readonly position: number;
}

export function isVertical(side: Side): boolean {
  return side === 'left' || side === 'right';
}

export function showsValues(side: Side, horizontal: boolean): boolean {
  return isVertical(side) !== horizontal;
}

export function isSecondary(side: string | null | undefined): boolean {
  return side === 'right' || side === 'top';
}

/** Ticks for the model's domain, placed on the domain currently drawn. */
export function placeTicks(
  { scale, domain, step }: Pick<Dimension, 'scale' | 'domain' | 'step'>,
  shown: Interval,
  target: number,
  format?: ((value: number) => string) | null,
): PlacedTick[] {
  return scale
    .ticks(domain, target, step)
    .filter(({ value }) => inside(value, shown, scale))
    .map(({ value, label, index }) => ({
      value,
      index,
      label: format?.(value) ?? label,
      position: position(value, shown, scale),
    }));
}

/** Shows a label as long as every 2nd, 4th or 8th fits. Goes by a tick's own number, so none swap while panning. */
export function survives({ index }: PlacedTick): number {
  return [8, 4, 2].find((interval) => index % interval === 0) ?? 1;
}

/** The shortest distance between two ticks, as a share of the axis. */
export function labelGap(ticks: readonly PlacedTick[]): number {
  let smallest = 1;
  for (let i = 1; i < ticks.length; i++) {
    const gap = Math.abs(ticks[i]!.position - ticks[i - 1]!.position);
    if (gap > 0 && gap < smallest) smallest = gap;
  }
  return smallest;
}

/** The share of the plot's width that one character may take up if all labels are to fit. */
export function characterRoom(ticks: readonly PlacedTick[], labelRoom: number): string {
  let characters = 1;
  for (const { label } of ticks) {
    const width = widthOf(label);
    if (width > characters) characters = width;
  }
  return (labelGap(ticks) / (characters * labelRoom)).toPrecision(3);
}

/** Width in digits. Chinese, Japanese and Korean characters take up about two. */
const WIDE = /[\u1100-\u11ff\u2e80-\ud7af\uf900-\uff60]/g;

function widthOf(label: string): number {
  return label.length + (label.match(WIDE)?.length ?? 0);
}
