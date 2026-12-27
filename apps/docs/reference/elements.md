# Elements

Every attribute is also a property with the same name in JavaScript.

## `<chart-root>`

The chart. Everything else goes inside, in any order.

| Attribute    | What it does                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| `label`      | Name of the chart for screen readers                                                                      |
| `unit`       | [Unit](/guide/axes#units) of the values, such as `EUR`                                                    |
| `timezone`   | [Time zone](/guide/axes#time-zones) of exact moments, such as `Europe/Berlin`. The property is `timeZone` |
| `lang`       | [Language](/guide/languages), if it differs from the page's                                               |
| `horizontal` | Lets `x` run [from top to bottom](/guide/axes#horizontal)                                                 |
| `follow`     | How much of the [newest data](/guide/live-data) to keep in view, in units of `x`. Milliseconds for times  |
| `profile`    | Reports the [timings](/reference/javascript#events) of each frame                                         |

## Series

The middle of the name is the import: `@strata/core/line` for `<chart-line-series>`.

### Every series

| Attribute | What it does                                                                                 |
| --------- | -------------------------------------------------------------------------------------------- |
| `x`       | Column with the positions                                                                    |
| `label`   | Name in legend, tooltip and table. By default the name of its column                         |
| `axis`    | `right` for the [second value axis](/guide/axes#two-value-axes), `top` in a horizontal chart |
| `hidden`  | Leaves it out until the reader adds it in the legend                                         |

### Each type

| Element                                                | Columns                        | Options and defaults                                                    |
| ------------------------------------------------------ | ------------------------------ | ----------------------------------------------------------------------- |
| [`<chart-line-series>`](/charts/line)                  | `y`                            | `width="2"`, `curve="straight"`, `dash`                                 |
| [`<chart-area-series>`](/charts/line#areas)            | `y`                            | `width="2"`, `curve="straight"`, `dash`, `pattern`, `stack`             |
| [`<chart-range-series>`](/charts/range)                | `low`, `high`                  | `curve="straight"`, `pattern`                                           |
| [`<chart-bar-series>`](/charts/bar)                    | `y`                            | `thickness="24"`, `radius="4"`, `gap="2"`, `pattern`, `stack`           |
| [`<chart-error-bar-series>`](/charts/range#error-bars) | `low`, `high`                  | `thickness="24"`, `cap="8"`, `gap="2"`, `width="1.5"`                   |
| [`<chart-histogram-series>`](/charts/histogram)        |                                | `bins`, `radius="2"`, `gap="1"`, `thickness`, `pattern`                 |
| [`<chart-scatter-series>`](/charts/scatter)            | `y`                            | `radius="4"`, `ring="1"`                                                |
| [`<chart-heatmap-series>`](/charts/heatmap)            | `y`, `value`                   | `gap="1"`, `radius="2"`                                                 |
| [`<chart-candlestick-series>`](/charts/candlestick)    | `open`, `high`, `low`, `close` | `variant="candle"`, `radius="1"`, `gap="2"`, `width="1.5"`, `thickness` |
| [`<chart-pie-series>`](/charts/pie)                    | `y`                            | `inner="0"`, `gap="2"`                                                  |

All lengths are in CSS pixels, apart from `inner`, which is a share.

## Parts

### `<chart-axis>` {#chart-axis}

`import '@strata/core/axis'` · [Guide](/guide/axes)

| Attribute    | Default  | What it does                                                                                  |
| ------------ | -------- | --------------------------------------------------------------------------------------------- |
| `side`       | `bottom` | `top`, `right`, `bottom` or `left`                                                            |
| `label`      |          | Title                                                                                         |
| `grid`       |          | Draws a line across the plot at each tick                                                     |
| `ticks`      |          | Roughly how many ticks to show                                                                |
| `unit`       |          | Unit, if it differs from the chart's                                                          |
| `min`, `max` |          | Fixed ends                                                                                    |
| `scale`      | `linear` | `linear`, `time`, `percent` for shares of a stack, or `log` after `import '@strata/core/log'` |

### `<chart-legend>` {#chart-legend}

`import '@strata/core/legend'`

Names the series, or the slices of a pie, and hides them on a click. For a heatmap, it explains the colors. `side="bottom"` places it below the chart.

### `<chart-tooltip>` {#chart-tooltip}

`import '@strata/core/tooltip'` · [Guide](/guide/exploring#tooltip)

Shows the data at the pointer or the keyboard cursor.

### `<chart-annotation>` {#chart-annotation}

`import '@strata/core/annotation'` · [Guide](/guide/labels#annotations)

Takes `x`, `y`, `x2`, `y2`, `label`, and `axis` for the second value axis.

### `<chart-labels>` {#chart-labels}

`import '@strata/core/labels'` · [Guide](/guide/labels#values-on-bars)

Writes values at bars and at the end of lines. `names` adds the names of the lines.

### `<chart-zoom>` {#chart-zoom}

`import '@strata/core/zoom'` · [Guide](/guide/exploring#zoom)

Lets readers pan and zoom.

### `<chart-overview>` {#chart-overview}

`import '@strata/core/overview'` · [Guide](/guide/exploring#zoom)

A strip with all data and a window over the part in view.

### `<chart-link>` {#chart-link}

`import '@strata/core/link'` · [Guide](/guide/exploring#linked-charts)

Shares hover and zoom with every chart whose link has the same `group`.

### `<chart-table>` {#chart-table}

`import '@strata/core/table'` · [Guide](/guide/labels#a-table)

The data in view as a table, with at most `rows` rows. The default is 100.
