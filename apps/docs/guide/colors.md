# Colors and patterns

Strata takes its colors from CSS. Import its theme once, and it follows the `color-scheme` of your page:

```js
import '@strata/core/theme.css';
```

## Your own colors

Set variables for everything or for one chart, and `color` for one series. Changes show right away, and CSS transitions work.

@example Your own colors

The most important ones:

| Variable                                 | Colors                      |
| ---------------------------------------- | --------------------------- |
| `--chart-series-1` to `--chart-series-8` | Series, in their order      |
| `--chart-surface`                        | The background of the chart |
| `--chart-ink`, `--chart-ink-muted`       | Texts and ticks             |
| `--chart-ramp-1` to `--chart-ramp-5`     | Heatmaps, from low to high  |
| `--chart-rise`, `--chart-fall`           | Candles                     |

[Theme](/reference/theme) lists all of them.

::: tip Keep the order
The eight series colors are chosen so that neighbors stay apart for people with color blindness. If you pick your own, check them again. A ninth series gets the last color, so better group or split charts with that many.
:::

## Light and dark

The theme has colors for both. The page's `color-scheme` decides, and a chart can have its own:

@example Always dark

## Patterns

`pattern` fills bars, areas, ranges and histograms with `stripes`, `stripes-back`, `cross` or `dots`. They help when a chart is printed in gray or read by someone who cannot tell its colors apart. Legend and tooltip show them as well.

@example Pattern fills
