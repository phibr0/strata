# Ranges and error bars

Both show a span from `low` to `high`: a range for a span that changes continuously, error bars for single values.

## Ranges

`<chart-range-series>` from `@strata/core/range` fills the area between two columns. Give it the color of its line to show that they belong together. It takes `curve` and `pattern`.

@example Range around a line

## Error bars

`<chart-error-bar-series>` from `@strata/core/error-bar` sits on the series before it.

@example Error bars

| Attribute   | Default | What it does                                      |
| ----------- | ------- | ------------------------------------------------- |
| `cap`       | `8`     | Width of the ends in pixels                       |
| `width`     | `1.5`   | Width of the lines                                |
| `thickness` | `24`    | The same as for the bars below, so that both meet |
| `gap`       | `2`     | The same as for the bars below                    |

Say what a span means, in the label or next to the chart: a deviation, a confidence interval or the extremes look the same.
