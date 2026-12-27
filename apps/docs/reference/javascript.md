# JavaScript

## The chart

`<chart-root>` has all its [attributes](/reference/elements#chart-root) as properties, and these:

| Property               | What it is                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------ |
| `data`                 | The [`Table`](#table) of all series that have none of their own                      |
| `view`                 | The visible range of `x` as `[start, end]`, or `null` for everything. Can be set     |
| `domain`, `fullDomain` | The range of `x` as drawn, and without any zoom                                      |
| `series`               | All series in the order of the markup, hidden ones too                               |
| `active`               | The data at the pointer or keyboard cursor: a list with `series`, `row`, `x` and `y` |
| `plot`                 | The element that receives pointer and keyboard                                       |

| Method         | What it does                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| `point(x)`     | Shows the data at a value or category, as if the reader pointed at it. `null` shows none                |
| `invalidate()` | Draws again. Only needed after changes a chart cannot see, such as in your own [part](/guide/extending) |

Positions on a time axis are epoch milliseconds. Those on an axis of categories count from 0.

### Events

| Event          | `detail`                                                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `chart-active` | What is pointed at now, like `active`                                                                                                         |
| `chart-view`   | The new `view`                                                                                                                                |
| `chart-error`  | Why the chart cannot draw                                                                                                                     |
| `chart-sample` | With `profile`: `time`, `cpu` and `reduce` in the worker, `gpu` where the browser measures it, all in milliseconds, and the number of `marks` |

They do not bubble. To listen to many charts, use `{ capture: true }` on an element around them.

## Series

`document.createElement('chart-line-series')` has its attributes as properties. In addition, `series.data` gives it a table of its own.

## Axis

`axis.format = (value) => text` replaces the labels of an axis. See [your own labels](/guide/axes#your-own-labels).

## Zoom

`zoom.zoom(factor, around)` shows `factor` times as much, around a point between 0 and 1. `zoom.pan(fraction)` moves by a fraction of what is in view.

## Table

From `@strata/core`, or from `@strata/core/data` in workers and on servers. [What a column can hold](/guide/data#what-a-column-can-hold).

| Member                           | What it does                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| `Table.create(columns, options)` | Copies the columns into shared memory. `options.capacity` is the most rows to keep         |
| `Table.open(handle)`             | Opens a table made on another thread                                                       |
| `table.append(columns)`          | Adds rows, and drops the oldest beyond the capacity                                        |
| `table.handle`                   | What to send to another thread                                                             |
| `table.rows`                     | First row and end, as `[start, end]`. Dropped rows keep their numbers                      |
| `table.column(name).at(row)`     | A value as a number: epoch milliseconds for times, the position of the name for categories |

## Functions

| Function                           | Import                             | What it does                                                                                                                           |
| ---------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `exportImage(chart, options)`      | `@strata/core/export`              | [Saves the chart](/guide/scripting#save-as-an-image) as a `Blob`. Options: `scale` (2), `type` (`image/png`), `quality`, `transparent` |
| `renderChart(options)`             | `@strata/core/ssr`                 | [HTML for a server](/guide/server-rendering)                                                                                           |
| `defineMessages(language, words)`  | `@strata/core`, `@strata/core/ssr` | [Translates](/guide/languages#words) the words of Strata                                                                               |
| `defineSeries({ spec, renderer })` | `@strata/core`                     | Registers [your own chart type](/guide/extending#a-chart-type)                                                                         |
| `ChartPart`                        | `@strata/core`                     | Base class for [your own part](/guide/extending#a-part)                                                                                |

The types describe every option, with a comment on each.
