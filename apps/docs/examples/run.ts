import { Table } from '@strata/core/all';
import { parseCsv } from './csv.ts';
import type { Preset } from './presets.ts';

const scripts = import.meta.glob<(target: HTMLElement) => void>('./scripts/*.ts', {
  eager: true,
  import: 'default',
});

/** Gives the charts of an example their data, or runs its script. They have to be on the page already. */
export function run(target: HTMLElement, { csv, script }: Preset): void {
  if (csv) {
    const table = Table.create(parseCsv(csv));
    for (const chart of target.querySelectorAll('chart-root')) chart.data = table;
  }
  scripts[`./scripts/${script}.ts`]?.(target);
}
