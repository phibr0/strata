---
title: Comparison
aside: false
sidebar: false
outline: false
pageClass: results
prev: false
next: false
---

# Comparison

Nine open source libraries draw the same chart with one million points.

<Comparison />

## What stands out

- **With a million dots, Strata leads in everything except hovering and download.** ChartGPU is faster at hovering. TanStack Charts is the smallest download, but takes more than 30 seconds to draw them.
- **For a line, Strata leads in panning and new data.** Its first chart is also the fastest after a pause, but not at page load, because its worker and the graphics card have to start first.
- **For a plain line, uPlot is smaller,** needs less memory, and is faster at later renders and hovering.
- **Strata is not the fastest to react to the pointer.** Its tooltip is an HTML element, so every move costs the browser some layout, about 0.6 ms here.
- **With a few thousand points, all of them are fast enough.**

## How it was measured

- One chart of 960 × 400 px on a 2x display, on an Apple M4 Pro in Chromium, on December 22 and 23, 2026. All numbers are medians of three runs, each in a different order.
- When the page is idle, Strata starts its worker and prepares its shaders. ChartGPU gets its connection to the graphics card as soon as its script has loaded, as its documentation suggests.
- Time on the main thread covers scripts, layout and paint. Work elsewhere is not in the table: Strata's worker takes about 0.4 ms per frame for this line, and Strata, ChartGPU and Plotly also use the graphics card.
- uPlot and Lightweight Charts have no tooltip. They show the values in a legend and on the axes.
- The first time a page changes under the pointer, macOS takes 10 to 20 ms, whatever the library. This is not counted. Neither is the time it takes to check whether the marks are visible.
- Memory is read a few seconds after the chart came to rest.
- Every library runs in the fastest setup that its documentation or a test showed. For the line, the app itself first reduces the rows for TanStack Charts and Recharts, because they pan at about 1 fps with all of them. ECharts draws the dots in eight steps, and only complete pictures count.
- ChartGPU draws thinner lines and smaller dots than the others when there are this many. Its version 0.4.0 shows only some of the dots that are added to a chart, so it gets all of them again on every frame. Its own way of adding them would take 2.1 ms instead of 20.
- Commercial libraries are left out. `vp run compare` and `vp run compare:memory` in the repository repeat all of this.
