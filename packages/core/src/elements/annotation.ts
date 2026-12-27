import { placeAnnotation, reachOf } from '../chart/annotation.ts';
import { annotationContent, annotationMarkup } from './markup/annotation.ts';
import { ChartPart, reflect, shadowOf, type ChartFrame } from './part.ts';

/**
 * Marks something that is not in the data. `y` or `x` alone gives a line, with
 * `y2` or `x2` a range, and `x` with `y` a point. The value axis makes room for it.
 */
export class ChartAnnotation extends ChartPart {
  static readonly observedAttributes = ['x', 'y', 'x2', 'y2', 'label', 'axis'];

  /** A number, a category, or a date such as `2026-03-01` or `2026-03-01T12:00Z`. */
  declare x: string | null;
  declare y: string | null;
  declare x2: string | null;
  declare y2: string | null;
  declare label: string | null;
  /** Side of the value axis that `y` belongs to. */
  declare axis: string | null;

  readonly #content: Element;
  #html: string | null = null;

  static {
    reflect(this.prototype, { x: null, y: null, x2: null, y2: null, label: null, axis: null });
  }

  constructor() {
    super();
    this.#content = shadowOf(this, this.attachInternals(), () => annotationMarkup('')).lastElementChild!;
  }

  override reach(): ReturnType<typeof reachOf> {
    return this.hidden ? [] : reachOf(this);
  }

  override render(frame: ChartFrame): void {
    // Server-rendered content stays until the first data arrives.
    if (!frame.model && this.#html === null) return;
    const html = annotationContent(
      frame.model && placeAnnotation(this, frame.model, frame),
      this.label ?? '',
    );
    if (html === this.#html) return;
    this.#html = html;
    this.#content.innerHTML = html;
  }
}
