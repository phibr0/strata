# Bars

`<chart-bar-series>` compares amounts. Its axis always includes zero, because the length of a bar is what people read. Several series stand side by side.

@example Your own colors

`import '@strata/core/bar'`

| Attribute   | Default | What it does                                                           |
| ----------- | ------- | ---------------------------------------------------------------------- |
| `thickness` | `24`    | Largest width in pixels. Bars get thinner when room is short           |
| `radius`    | `4`     | Rounding of the free end                                               |
| `gap`       | `2`     | Space between bars                                                     |
| `pattern`   |         | [`stripes`, `stripes-back`, `cross` or `dots`](/guide/colors#patterns) |
| `stack`     |         | Name of the [stack](/charts/stack) it belongs to                       |

For long names, [turn the chart](/guide/axes#horizontal). To write the values on the bars, add [`<chart-labels>`](/guide/labels#values-on-bars).

Where there are more bars than pixels, neighbors are drawn as one that reaches from the lowest to the highest of their values, so no peak gets lost.
