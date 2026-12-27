import { Table } from '@strata/core';

const read = (time: number) => ({
  time: [time],
  inlet: [62 + 6 * Math.sin(time / 4000) + Math.random()],
  outlet: [48 + 4 * Math.sin(time / 4000 - 1) + Math.random()],
});

export default function (card: HTMLElement): void {
  const now = Temporal.Now.instant();
  const past = Array.from({ length: 600 }, (_, i) => read(now.epochMilliseconds - (600 - i) * 50));
  const table = Table.create(
    {
      time: past.map(({ time }) => Temporal.Instant.fromEpochMilliseconds(time[0]!)),
      inlet: past.flatMap(({ inlet }) => inlet),
      outlet: past.flatMap(({ outlet }) => outlet),
    },
    { capacity: 2000 },
  );
  const chart = card.querySelector('chart-root')!;
  chart.data = table;
  const timer = setInterval(() => {
    if (!chart.isConnected) return clearInterval(timer);
    table.append(read(Temporal.Now.instant().epochMilliseconds));
  }, 50);
}
