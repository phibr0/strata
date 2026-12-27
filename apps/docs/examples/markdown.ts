import { readFileSync } from 'node:fs';
import { presetNamed } from './presets.ts';

const ROWS = 12;

const fence = (language: string, code: string): string => `\`\`\`${language}\n${code}\n\`\`\``;

/** Replaces each line such as `@example Heatmap` with the running example and its source. */
export const expandExamples = (page: string): string =>
  page.replace(/^@example (.+)$/gm, (_, title: string) => {
    const { markup, csv, script } = presetNamed(title.trim());
    const rows = csv?.split('\n') ?? [];
    const rest = rows.length - ROWS;
    const data = [...rows.slice(0, ROWS), ...(rest > 0 ? [`… and ${rest} more rows`] : [])];
    const source = script && readFileSync(new URL(`./scripts/${script}.ts`, import.meta.url), 'utf8').trim();
    return [
      `<Example title="${title.trim()}">`,
      '::: code-group',
      fence('html [Markup]', markup),
      ...(source ? [fence('ts [Script]', source)] : []),
      ...(csv ? [fence('csv [Data]', data.join('\n'))] : []),
      ':::',
      '</Example>',
    ].join('\n\n');
  });
