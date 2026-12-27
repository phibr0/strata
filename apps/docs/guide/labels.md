# Notes and labels

## Annotations

`<chart-annotation>` marks something in the plot. What you give decides its form:

| Attributes                 | Marks              |
| -------------------------- | ------------------ |
| `y` or `x`                 | A line             |
| `y` and `y2`, `x` and `x2` | A range            |
| `x` and `y`                | A point            |
| `axis="right"`             | On the second axis |

@example Annotations

Values are written like the data: numbers, categories, or dates such as `2026-03-12`. A value axis makes room for them.

## Values on bars

`<chart-labels>` writes the values where there is room, and leaves out the ones that would not fit.

@example Values on bars

## Names instead of a legend

For lines, it writes the latest value at the end. With `names`, the name comes along, and readers no longer have to match colors with a legend.

@example Names at the end of lines

## A table

`<chart-table>` offers the data in view as a table below the chart. Large data is sampled evenly down to `rows` rows.

@example Table
