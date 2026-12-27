# Axes

Add a `<chart-axis>` for each side that should have ticks. `grid` draws lines across the plot, and `label` adds a title.

@example Axes on any side

`ticks` is roughly how many to show. The chart picks round numbers near it, and leaves out labels that would touch.

`min` and `max` fix the ends of a value axis. Without them, it fits the data in view, and moves smoothly when that changes.

## Units

Set `unit` on the chart, or on an axis that differs from it. It takes any currency, such as `EUR`, and [any unit that browsers know](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat#unit_2), such as `celsius`, `percent` or `millisecond`. Ticks, tooltip, table and labels all follow.

## Two value axes

A series with `axis="right"` belongs to a second value axis with its own unit and range. One grid fits both, and the swatches at the titles show which series belongs where.

@example Two value axes

::: tip Use with care
Where two lines cross depends only on how the axes are scaled, not on the data. For comparing shapes, two [linked charts](/guide/exploring#linked-charts) are often clearer.
:::

## Logarithmic scale

Import `@strata/core/log`, and `scale="log"` works on either axis. Values of zero or below have no place on it and leave a gap.

@example Logarithmic scale

`scale="percent"` shows [the shares of a stack](/charts/stack#shares).

## Horizontal

`horizontal` on the chart turns it by a quarter. Every chart type, zooming, labels and the keyboard turn with it.

@example Horizontal

## Time zones

Exact moments (`Temporal.Instant`) are shown in the reader's own time zone, unless the chart names one with `timezone`. Plain dates are the same for everyone.

@example Time zones

## Your own labels

@example Your own labels
