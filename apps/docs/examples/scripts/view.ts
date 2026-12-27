import '@strata/core/zoom';

export default function (card: HTMLElement): void {
  const chart = card.querySelector('chart-root')!;
  const zoom = card.querySelector('chart-zoom')!;
  const actions = [
    () => zoom.pan(-0.25),
    () => zoom.pan(0.25),
    () => zoom.zoom(0.5),
    () => zoom.zoom(2),
    () => (chart.view = null),
  ];
  card.querySelectorAll('.buttons button').forEach((button, i) => {
    button.addEventListener('click', actions[i]!);
  });

  const output = card.querySelector('output')!;
  chart.addEventListener('chart-view', ({ detail: view }) => {
    const hours = view && Math.round((view[1] - view[0]) / 3_600_000);
    output.value = hours ? `${hours} hours` : 'Everything';
  });
}
