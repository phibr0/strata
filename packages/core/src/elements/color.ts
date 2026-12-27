import type { Color } from '../render/protocol.ts';

/**
 * Reading a computed style is the most expensive part of a frame, so the color
 * is kept until the probe reports a transition.
 */
export class ColorProbe {
  readonly #element: Element;
  #color: Color | null = null;

  constructor(element: Element, changed: () => void) {
    this.#element = element;
    element.addEventListener('transitionrun', () => {
      this.forget();
      changed();
    });
  }

  get color(): Color {
    return (this.#color ??= parse(getComputedStyle(this.#element).color));
  }

  /** For changes that start no transition, such as moving to another part of the page. */
  forget(): void {
    this.#color = null;
  }
}

export function toCss([red, green, blue, alpha]: Color): string {
  return `color(display-p3 ${red} ${green} ${blue} / ${alpha})`;
}

/** Parses `color(display-p3 r g b / a)`, the only form the probes in markup/root.ts resolve to. */
function parse(color: string): Color {
  const [, components] = /^color\(display-p3 (.+)\)$/.exec(color) ?? [];
  if (!components) throw new Error(`Expected a display-p3 color, got "${color}"`);
  const [red = 0, green = 0, blue = 0, alpha = 1] = components.split(/[ /]+/).map(Number);
  return [red, green, blue, alpha];
}
