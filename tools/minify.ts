import { readFile } from 'node:fs/promises';
import type { Plugin } from 'vite-plus';

const TOKEN =
  /\/\/[^\n]*|\/\*[\s\S]*?\*\/|\s+|(?<number>0x[\da-f]+[iu]?|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?[iufh]?)|(?<word>[a-z_]\w*)|(?<sign>--|\+\+|.)/giu;

/** Names outside functions stay, because the parts of a program find each other by them. */
export function minifyShader(code: string): string {
  const tokens = [...code.matchAll(TOKEN)].flatMap(({ groups }) => {
    const { number, word, sign } = groups!;
    const text = number?.replace(/(?<=\.\d*)0+$/, '').replace(/^0+(?=\.\d)/, '') ?? word ?? sign;
    return text ? [text] : [];
  });
  const taken = new Set(tokens);
  let output = '';
  let names = new Map<string, string>();
  let depth = 0;
  let inFunction = false;
  tokens.forEach((token, i) => {
    const previous = tokens[i - 1];
    if (depth === 0 && token === 'fn') [inFunction, names] = [true, new Map()];
    if (depth === 0 && /^(struct|var|const|override|alias)$/.test(token)) inFunction = false;
    const attribute = previous === '@' || (previous === '(' && tokens[i - 3] === '@');
    // Parameters stand before a colon outside the body, everything else follows its keyword.
    const declares =
      inFunction &&
      !attribute &&
      (depth === 0 ? tokens[i + 1] === ':' : /^(let|var|const)$/.test(previous ?? ''));
    if (declares && !names.has(token)) names.set(token, shortName(names.size, taken));
    if (token === '{') depth++;
    if (token === '}') depth--;
    const text = (previous !== '.' && tokens[i + 1] !== '(' && !attribute && names.get(token)) || token;
    // Commas before a closing bracket are optional.
    if (/^[)}\]]$/.test(text) && output.endsWith(',')) output = output.slice(0, -1);
    // Two words need a space between them, and so do two minus or plus signs (`--` / `++`).
    const apart = /\w$/.test(output) ? /^(\w|\.\d)/ : output.endsWith('+') ? /^\+$/ : /^-$/;
    output += apart.test(text) && /[\w+-]$/.test(output) ? ` ${text}` : text;
  });
  return output;
}

/** The nth name that the code does not use itself: a to z, then aa and on. */
function shortName(n: number, taken: ReadonlySet<string>): string {
  for (let i = 0; ; i++) {
    const name = i.toString(26).replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 26)));
    if (!taken.has(name) && n-- === 0) return name;
  }
}

/** Drops comments and spaces from a piece of HTML or CSS whose spaces only separate things. */
export function minifyMarkup(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/ ?([{};,>/*~]) ?/g, '$1')
    .replaceAll(': ', ':')
    .replaceAll(';}', '}')
    .replace(/(?<![\w-])0\.(\d)/g, '.$1')
    .replace(/\[([a-z-]+)='([a-z-]+)'\]/g, '[$1=$2]');
}

interface Node {
  readonly type: string;
  readonly start: number;
}

interface Template extends Node {
  readonly quasis: readonly (Node & { readonly value: { readonly raw: string } })[];
}

function templates(node: unknown): Template[] {
  if (typeof node !== 'object' || node === null) return [];
  const inner = Object.values(node).flatMap(templates);
  return (node as Node).type === 'TemplateLiteral' ? [node as Template, ...inner] : inner;
}

/** Shrinks the template literals that a comment marks as HTML or CSS. Others may hold text to be read. */
export function minifyTemplates(code: string, program: unknown): string {
  const texts = templates(program)
    .filter(({ start }) => /\/\* (html|css) \*\/ ?$/.test(code.slice(0, start)))
    .flatMap(({ start, quasis }) => {
      // Some parsers count the opening backtick or bracket as part of the text.
      const opening = quasis[0]!.start === start ? 1 : 0;
      return quasis.map(({ start: at, value: { raw } }) => ({ raw, from: at + opening }));
    })
    .toSorted((a, b) => a.from - b.from);
  let [output, end] = ['', 0];
  for (const { raw, from } of texts) {
    output += code.slice(end, from) + minifyMarkup(raw);
    end = from + raw.length;
  }
  return output + code.slice(end);
}

/**
 * Shrinks code that travels as text, which no bundler does: `.wgsl` files,
 * imported as strings, and the marked template literals in elements/markup. Runs
 * in development too, so tests see what users get.
 */
export const minifyEmbedded = (): Plugin => ({
  name: 'minify-embedded',
  // Vite would otherwise treat shader paths as assets.
  enforce: 'pre',
  async load(id) {
    if (!id.endsWith('.wgsl')) return null;
    // Vite only watches files outside the app's folder by itself when it also reads them.
    this.addWatchFile(id);
    const code = minifyShader(await readFile(id, 'utf8'));
    return { code: `export default ${JSON.stringify(code)};`, moduleType: 'js' };
  },
  transform(code, id) {
    if (!id.includes('/elements/markup/')) return null;
    return { code: minifyTemplates(code, this.parse(code, { lang: 'ts' })), map: null };
  },
});
