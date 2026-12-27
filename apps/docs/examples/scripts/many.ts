import { Table } from '@strata/core';
import '@strata/core/line';
import '@strata/core/tooltip';

const DAYS = 1500;

export default function (card: HTMLElement): void {
  const today = Temporal.Now.plainDateISO();
  const names = Array.from({ length: 24 }, (_, i) => `Shop ${i + 1}`);
  const columns = names.map((name) => {
    let level = 100;
    return [name, Float32Array.from({ length: DAYS }, () => (level += Math.random() * 4 - 1.96))];
  });
  const table = Table.create({
    day: Array.from({ length: DAYS }, (_, i) => today.subtract({ days: DAYS - i })),
    ...Object.fromEntries(columns),
  });
  const charts = names.map((name) => {
    const chart = document.createElement('chart-root');
    chart.label = name;
    chart.data = table;
    const line = document.createElement('chart-line-series');
    Object.assign(line, { x: 'day', y: name, width: 1.5 });
    chart.append(line, document.createElement('chart-tooltip'));
    return chart;
  });
  card.querySelector('.many')!.append(...charts);
}
