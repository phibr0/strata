# Scripting

Every attribute is also a property, and changing one updates the chart. [JavaScript](/reference/javascript) lists all methods and events.

## Move the view

`chart.view` holds the visible range of `x`, or `null` for everything. `<chart-zoom>` has methods for your own buttons, and `chart-view` reports each change.

@example Buttons for zooming

## Connect it to the page

`chart.point(x)` shows the data at a value as if the reader had pointed at it. `chart-active` tells you what the reader points at.

@example Connected to the page

## Save as an image

`exportImage()` returns the chart as a file, in its current look and at any resolution.

@example Save as an image

Safari cannot write WebP and returns a PNG instead, so name the file after `blob.type`.

## Change the layout

Charts are ordinary elements. Add, move or remove a part or a series, and the chart glides to its new layout. Swap one series for another with the same data, and its marks turn into the new ones.

@example Changing the layout

Readers who [prefer less motion](/guide/accessibility#motion) see the new layout at once.

## Many charts

All charts on a page share one worker and one device, so small charts are cheap. Here are 24 with one table:

@example 24 charts, one worker and one table
