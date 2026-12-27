import { exportImage } from '@strata/core/export';

export default function (card: HTMLElement): void {
  const chart = card.querySelector('chart-root')!;
  for (const button of card.querySelectorAll<HTMLButtonElement>('.buttons button')) {
    button.addEventListener('click', async () => {
      const format = button.value as 'png' | 'jpeg' | 'webp';
      const image = await exportImage(chart, { scale: 3, type: `image/${format}`, quality: 0.9 });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(image);
      link.download = `${chart.label}.${format}`;
      link.click();
      URL.revokeObjectURL(link.href);
    });
  }
}
