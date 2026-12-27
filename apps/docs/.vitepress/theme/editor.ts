import { Table } from '@strata/core/all';
import theme from '@strata/core/theme.css?inline';
import { parseCsv } from '../../examples/csv.ts';
import { sections, type Preset } from '../../examples/presets.ts';
import { renderOnServer } from '../../examples/server.ts';
import { highlight, HTML, read } from './code.ts';
import './translations.ts';

// Scripts run in the examples only.
const groups = Object.entries(sections)
  .map(([name, presets]) => [name, presets.filter(({ script }) => !script)] as const)
  .filter(([, presets]) => presets.length > 0);
const editable = groups.flatMap(([, presets]) => presets);

export interface Editor {
  /** Opens an example by its title, or the first one. */
  open(title: string): void;
  /** Shows the server output again, after the page changed its colors. */
  refresh(): void;
}

export function setUpEditor(root: HTMLElement): Editor {
  const find = <E extends HTMLElement>(selector: string): E => root.querySelector<E>(selector)!;
  const [markup, csv, preview, server] = ['#markup', '#csv', '#preview', '#server'].map((id) => find(id)) as [
    HTMLElement,
    HTMLElement,
    HTMLElement,
    HTMLElement,
  ];
  const preset = find<HTMLSelectElement>('#preset');
  const language = find<HTMLSelectElement>('#language');
  const hydrate = find<HTMLButtonElement>('#hydrate');
  const direction = (): string => (language.value.startsWith('ar') ? 'rtl' : 'ltr');
  let table = Table.create({});
  let serverHtml = '';

  const apply = (): void => {
    highlight(markup, HTML);
    const template = document.createElement('template');
    template.innerHTML = read(markup).text;
    const hasChart = template.content.querySelector('chart-root') !== null;
    find('#problem').textContent = hasChart ? '' : 'Add a <chart-root> to see a chart.';
    if (!hasChart) return;
    [preview.lang, preview.dir] = [language.value, direction()];
    // Patching instead of replacing keeps the chart alive, so bars morph into lines.
    patchChildren(preview, document.importNode(template.content, true));
    for (const chart of preview.querySelectorAll('chart-root')) chart.data = table;
    showServerOutput();
  };

  const load = ({ title, markup: html, csv: data = '' }: Preset): void => {
    preset.value = title;
    [markup.textContent, csv.textContent] = [html, data];
    table = Table.create(parseCsv(data));
    apply();
  };

  const showServerOutput = (): void => {
    try {
      serverHtml = renderOnServer(read(markup).text, table, language.value, Temporal.Now.timeZoneId());
    } catch (error) {
      serverHtml = '';
      server.textContent = `The server would fail with: ${(error as Error).message}`;
      return;
    }
    // An empty sandbox attribute turns scripts off, so this frame can only show what the HTML holds.
    const frame = document.createElement('iframe');
    frame.sandbox.value = '';
    frame.title = 'Server output';
    const { colorScheme, backgroundColor } = getComputedStyle(find('.output'));
    frame.srcdoc = `<!doctype html><html dir="${direction()}" style="color-scheme: ${colorScheme}; --chart-surface: ${backgroundColor}; background: ${backgroundColor}">
      <style>${theme} body { margin: 0.75rem 1rem } chart-root { block-size: calc(100vh - 1.5rem) }</style>${serverHtml}`;
    server.replaceChildren(frame);
    hydrate.textContent = 'Hydrate';
    void showWeight(serverHtml);
  };

  const showWeight = async (html: string): Promise<void> => {
    const zipped = new Blob([html]).stream().pipeThrough(new CompressionStream('gzip'));
    const { size } = await new Response(zipped).blob();
    const kilobytes = (bytes: number): string => `${(bytes / 1000).toFixed(1)} kB`;
    find('#weight').textContent = `${kilobytes(html.length)} without scripts, ${kilobytes(size)} zipped`;
  };

  hydrate.addEventListener('click', () => {
    if (!server.querySelector('iframe')) return showServerOutput();
    // The same HTML, but in a page that has the library: only the marks and behavior are new.
    [server.lang, server.dir] = [language.value, direction()];
    server.setHTMLUnsafe(serverHtml);
    for (const chart of server.querySelectorAll('chart-root')) chart.data = table;
    hydrate.textContent = 'Back to server output';
  });

  for (const [name, presets] of groups) {
    const group = document.createElement('optgroup');
    group.label = name;
    group.append(...presets.map(({ title }) => new Option(title)));
    preset.append(group);
  }
  const open = (title: string): void =>
    load(editable.find((candidate) => candidate.title === title) ?? editable[0]!);
  preset.addEventListener('change', () => open(preset.value));
  language.addEventListener('change', apply);
  markup.addEventListener('input', apply);
  csv.addEventListener('input', () => {
    table = Table.create(parseCsv(read(csv).text));
    apply();
  });
  return { open, refresh: showServerOutput };
}

function patch(current: Element, next: Element): void {
  for (const { name } of Array.from(current.attributes)) {
    if (!next.hasAttribute(name)) current.removeAttribute(name);
  }
  for (const { name, value } of next.attributes) {
    if (current.getAttribute(name) !== value) current.setAttribute(name, value);
  }
  if (next.childElementCount > 0) patchChildren(current, next);
  else if (current.textContent !== next.textContent) current.textContent = next.textContent;
}

function patchChildren(current: Element, next: ParentNode): void {
  const existing = [...current.children];
  [...next.children].forEach((child, i) => {
    const match = existing[i];
    if (!match) current.append(child);
    else if (match.localName === child.localName) patch(match, child);
    else match.replaceWith(child);
  });
  for (const extra of existing.slice(next.children.length)) extra.remove();
}
