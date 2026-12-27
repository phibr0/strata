import { ChartPart, type ChartFrame } from '@strata/core';

class VisibleAverage extends ChartPart {
  constructor() {
    super();
    this.style.cssText = `
      grid-area: plot-start / plot-start / plot-end / plot-end;
      position: relative; z-index: 2; pointer-events: none; overflow: clip`;
    this.innerHTML = `<div style="position: absolute; inset-inline: 0;
      border-block-start: 2px dashed; text-align: end; padding: 0.125rem 0.25rem"></div>`;
  }

  /** Runs whenever the chart changes, at most once per frame. */
  override render({ model, values: [shown] }: ChartFrame): void {
    const line = this.firstElementChild as HTMLElement;
    line.hidden = !model;
    if (!model || !shown) return;
    const { rows, y } = model.series[0]!;
    let sum = 0;
    for (let row = rows[0]; row < rows[1]; row++) sum += y.at(row);
    const average = sum / (rows[1] - rows[0]);
    line.style.insetBlockStart = `${(1 - (average - shown[0]) / (shown[1] - shown[0])) * 100}%`;
    line.textContent = `Average ${Math.round(average)}`;
  }
}

customElements.define('visible-average', VisibleAverage);

export default function (): void {}
