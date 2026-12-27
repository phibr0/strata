import { barLabels, endLabels } from '../chart/labels.ts';
import { toCss } from './color.ts';
import { labelsContent, labelsMarkup } from './markup/labels.ts';
import { escapeHtml, swatchMarkup } from './markup/shared.ts';
import { ChartPart, reflect, shadowOf, type ChartFrame } from './part.ts';

/** Height of a label in CSS pixels. */
const LINE = 16;

/** Writes the latest value next to each line, and values at bars as long as all of them fit. */
export class ChartLabels extends ChartPart {
  static readonly observedAttributes = ['names'];

  readonly #content: Element;
  #html: string | null = null;

  constructor() {
    super();
    this.#content = shadowOf(this, this.attachInternals(), () => labelsMarkup('')).lastElementChild!;
  }

  static {
    reflect(this.prototype, { names: false });
  }

  /** Whether lines also show the name of their series. */
  declare names: boolean;

  override render(frame: ChartFrame): void {
    const { model, height, horizontal } = frame;
    if (!model && this.#html === null) return;
    const html = model
      ? labelsContent(
          barLabels(model, frame),
          endLabels(model, frame, horizontal || height === 0 ? 0 : LINE / height),
          horizontal,
          ({ spec, color, attribute, label }) =>
            swatchMarkup(spec, toCss(color), attribute) +
            (this.names ? `<bdi>${escapeHtml(label)}</bdi> ` : ''),
        )
      : '';
    if (html === this.#html) return;
    this.#html = html;
    this.#content.innerHTML = html;
  }
}
