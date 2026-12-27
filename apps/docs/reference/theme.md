# Theme

`@strata/core/theme.css` defines these variables on the page. Any rule of yours wins over them, whatever its place or specificity.

| Variable                                | What it colors                                                                     |
| --------------------------------------- | ---------------------------------------------------------------------------------- |
| `--chart-font`                          | The font of all texts                                                              |
| `--chart-surface`                       | Background, and outlines that separate marks. Match it to what is behind the chart |
| `--chart-ink`                           | Texts                                                                              |
| `--chart-ink-muted`                     | Ticks, titles and annotations                                                      |
| `--chart-grid`                          | Grid lines                                                                         |
| `--chart-axis`                          | The line along an axis and the crosshair                                           |
| `--chart-border`                        | Borders of tooltip and controls                                                    |
| `--chart-focus`                         | The ring around what has the keyboard focus                                        |
| `--chart-series-1` … `--chart-series-8` | Series, in the order of the markup                                                 |
| `--chart-ramp-1` … `--chart-ramp-5`     | Heatmaps, from low to high                                                         |
| `--chart-rise`, `--chart-fall`          | Candles                                                                            |

Texts take their size from the page. To style a series, set `color` on it:

```css
chart-line-series[label='Goal'] {
  color: gray;
}
```

Light and dark variants come from `light-dark()`, so they follow `color-scheme`.
