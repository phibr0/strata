# Pies and donuts

`<chart-pie-series>` shows the parts of a whole. `x` names them and `y` is their size. Rows with the same name are added up.

@example Pie

`import '@strata/core/pie'`

| Attribute | Default | What it does                                          |
| --------- | ------- | ----------------------------------------------------- |
| `inner`   | `0`     | Radius of the hole as a share of the whole, up to `1` |
| `gap`     | `2`     | Space between slices in pixels                        |

A click in the legend leaves a slice out, and the shares of the others are worked out anew.

## Donuts

With more than eight names, the seven largest keep their slice and the rest becomes "Other".

@example Donut

::: tip
People compare lengths better than angles. If the differences matter, use [bars](/charts/bar).
:::
