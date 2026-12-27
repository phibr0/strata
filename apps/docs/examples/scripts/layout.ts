import '@strata/core/axis';
import '@strata/core/bar';
import '@strata/core/legend';
import '@strata/core/line';

export default function (card: HTMLElement): void {
  const chart = card.querySelector('chart-root')!;
  const legend = card.querySelector('chart-legend')!;
  const axis = document.createElement('chart-axis');
  axis.side = 'right';

  const actions = [
    () => (legend.side = legend.side === 'bottom' ? 'top' : 'bottom'),
    () => (axis.isConnected ? axis.remove() : chart.append(axis)),
    () => {
      const [series] = chart.series;
      const isBar = series!.localName === 'chart-bar-series';
      const next = document.createElement(isBar ? 'chart-line-series' : 'chart-bar-series');
      Object.assign(next, { x: 'month', y: 'online', label: 'Online' });
      series!.replaceWith(next);
    },
  ];
  card.querySelectorAll('.buttons button').forEach((button, i) => {
    button.addEventListener('click', actions[i]!);
  });
}
