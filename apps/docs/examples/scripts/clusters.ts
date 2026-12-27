import { Table } from '@strata/core';

const COUNT = 50_000;
const centers = [
  [-2, 1.5],
  [2.2, 1],
  [0.2, -2],
] as const;

export default function (card: HTMLElement): void {
  card.querySelector('chart-root')!.series.forEach((series, i) => {
    const [x, y] = [new Float32Array(COUNT), new Float32Array(COUNT)];
    for (let row = 0; row < COUNT; row++) {
      const radius = Math.sqrt(-2 * Math.log(1 - Math.random()));
      const angle = 2 * Math.PI * Math.random();
      x[row] = centers[i]![0] + radius * Math.cos(angle);
      y[row] = centers[i]![1] + radius * Math.sin(angle);
    }
    series.data = Table.create({ x, y });
  });
}
