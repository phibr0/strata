# Histograms

`<chart-histogram-series>` counts how often values occur. It needs a single column, `x`, in any order.

@example Histogram

`import '@strata/core/histogram'`

| Attribute                               | Default   | What it does                                       |
| --------------------------------------- | --------- | -------------------------------------------------- |
| `bins`                                  | automatic | About how many bars to form, with round boundaries |
| `gap`, `radius`, `thickness`, `pattern` |           | As for [bars](/charts/bar), only as wide as fits   |

Counting happens once and then only for new rows, so a histogram of [live data](/guide/live-data) stays fast.
