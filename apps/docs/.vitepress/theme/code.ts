export const HTML = { tag: /<\/?[\w-]+|\/?>/g, value: /"[^"]*"/g, comment: /<!--[\s\S]*?-->/g };

/** Reads an editable element. Browsers insert a <br> for Enter, so this counts each as a line break. */
export function read(element: HTMLElement): {
  text: string;
  range: (start: number, end: number) => Range;
} {
  let text = '';
  const nodes = [...element.childNodes].map((node) => {
    const start = text.length;
    text += node instanceof Text ? node.data : '\n';
    return { node, start };
  });
  const locate = (offset: number): [Node, number] => {
    const { node, start } = nodes.findLast((entry) => entry.start <= offset)!;
    return [node, offset - start];
  };
  return {
    text,
    range: (start, end) => {
      const range = new Range();
      range.setStart(...locate(start));
      range.setEnd(...locate(end));
      return range;
    },
  };
}

/** Colors parts of the text without touching it, through the CSS Custom Highlight API. */
export function highlight(element: HTMLElement, patterns: Readonly<Record<string, RegExp>>): void {
  const { text, range } = read(element);
  for (const [name, pattern] of Object.entries(patterns)) {
    const matches = [...text.matchAll(pattern)];
    const ranges = matches.map(({ index, 0: match }) => range(index, index + match.length));
    CSS.highlights.set(name, new Highlight(...ranges));
  }
}
