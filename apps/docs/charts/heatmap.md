# Heatmaps

`<chart-heatmap-series>` colors a grid of cells. `x` and `y` name the columns with their places, and `value` the one that becomes a color.

@example Heatmap

`import '@strata/core/heatmap'`

| Attribute | Default | What it does              |
| --------- | ------- | ------------------------- |
| `gap`     | `1`     | Space between two cells   |
| `radius`  | `2`     | Rounding of their corners |

Both `x` and `y` can be numbers, dates or categories. Rows can come in any order, and a missing one leaves its cell empty. The arrow keys walk from cell to cell.

The colors run from `--chart-ramp-1` for the lowest value to `--chart-ramp-5` for the highest. The legend explains them.
