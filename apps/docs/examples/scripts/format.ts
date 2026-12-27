import type { ChartAxis } from '@strata/core/axis';

export default function (card: HTMLElement): void {
  const axis = card.querySelector<ChartAxis>('chart-axis[side=left]')!;
  axis.format = (stars) => '★'.repeat(stars) || 'none';
}
