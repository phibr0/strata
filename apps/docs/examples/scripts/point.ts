import '@strata/core';

export default function (card: HTMLElement): void {
  const chart = card.querySelector('chart-root')!;
  const { categories } = chart.data!.column('country');
  const buttons = categories.map((country) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = country;
    button.addEventListener('pointerenter', () => chart.point(country));
    button.addEventListener('pointerleave', () => chart.point(null));
    button.addEventListener('focus', () => chart.point(country));
    return button;
  });
  card.querySelector('.buttons')!.append(...buttons);

  chart.addEventListener('chart-active', ({ detail: [entry] }) => {
    buttons.forEach((button, i) => button.classList.toggle('lit', i === entry?.x));
  });
}
