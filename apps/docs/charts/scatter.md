# Scatter plots

`<chart-scatter-series>` draws a dot for each row and shows how two numbers relate. Rows can come in any order.

@example Scatter plot

`import '@strata/core/scatter'`

| Attribute | Default | What it does                                                         |
| --------- | ------- | -------------------------------------------------------------------- |
| `radius`  | `4`     | Radius in pixels                                                     |
| `ring`    | `1`     | Width of the outline that keeps overlapping dots apart, `0` for none |

## Millions of dots

While dots can be told apart, each is drawn with its outline. As they start to cover each other, the outlines fade, and then their density decides how strong an area looks. A single dot far from the others always stays visible.

@example Three clusters, 150,000 points

The graphics card counts the dots of every pixel, so the time per frame depends on the number of rows, and hardly on the size of the dots. The [stress tests](/stress) go up to 50 million.
