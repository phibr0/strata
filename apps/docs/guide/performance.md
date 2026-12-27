# Performance

What makes Strata fast, what it costs, and where it ends. For other libraries, see the [comparison](/comparison).

## Why it is fast

- **The page's thread stays free.** One worker with one connection to the graphics card draws all charts. The page only handles input, axes and text.
- **Data is never copied to the worker.** Tables live in shared memory, which both sides read.
- **Only what fits on the screen is drawn.** WebAssembly reduces a line of any length to about one mark per pixel. Peaks and dips stay visible. Where a mark covers 256 rows or more, it reads the lowest and highest value of each block of 256 instead of every row. The value axis finds its highest and lowest point the same way.
- **Work is kept while you move.** Lines are reduced in tiles, like the pieces of a map. Panning only adds the tiles that come into view, and everything else stays on the graphics card.
- **Dots are counted, not piled up.** In [crowded scatter plots](/charts/scatter#millions-of-dots), the graphics card counts the dots per pixel instead of drawing one over the other.
- **The first chart does not wait.** As soon as the page is idle, Strata starts its worker and draws a tiny picture nobody sees, so that everything for the imported chart types is ready. A chart that is created before that takes 10 to 20 ms longer.
- **Resting charts do nothing**, and charts off screen update about once a second.

## Download size

A line chart with axes, tooltip and zoom takes **37 kB** (gzip), including shaders and 4 kB of WebAssembly. Every other import adds between 0.4 and 2.4 kB, and all of them together make 52 kB.

## Where it ends

Some of the [stress tests](/stress), all in motion, on an Apple M4 Pro. All of them run at 60 fps, which leaves 16.7 ms per frame for each column:

| Scene                                   | Main thread | Worker  | GPU     |
| --------------------------------------- | ----------- | ------- | ------- |
| 1 line, 100 million points              | 2.3 ms      | 0.3 ms  | 1.0 ms  |
| 50 lines, 1 million points each         | 3.8 ms      | 1.1 ms  | 5.5 ms  |
| 1,000 lines, 10,000 points each         | 5.9 ms      | 3.5 ms  | 8.7 ms  |
| 200 lines with new data on every frame  | 3.2 ms      | 6.3 ms  | 6.4 ms  |
| 50 million dots                         | 2.7 ms      | 0.4 ms  | 6.0 ms  |
| 40 point clouds, 500,000 dots each      | 0.6 ms      | 0.3 ms  | 13.9 ms |
| 10 million candles                      | 2.9 ms      | 0.4 ms  | 0.3 ms  |
| 400 charts with new data on every frame | 4.6 ms      | 13.1 ms | 9.8 ms  |

What costs time is the number of series and charts, and for dots the graphics card. The length of a line hardly matters. A computer with a weaker graphics card reaches its limit sooner in the scenes with 10 ms and more. Even then the page itself stays responsive, because the main thread does not wait for the other two.

## What you can do

- **Create a table once** and append to it. A new table on every render copies all data again.
- **Share one table** between charts that show the same data. It is stored only once.
- **Set a `capacity`** for [live data](/guide/live-data), so that memory stays limited.
- **Pass numbers as `Float32Array`** if you have many. They take 4 bytes each, and those in a plain array 8.
- **Import only what you use.** `@strata/core/all` is meant for trying things out.

## Measure your own charts

With the attribute `profile`, a chart reports what each frame cost:

```html
<chart-root label="Temperature" profile>
  <chart-line-series x="time" y="value"></chart-line-series>
</chart-root>
```

```js
document.addEventListener(
  'chart-sample',
  ({ target, detail }) => console.log(target.label, `worker ${detail.cpu} ms, GPU ${detail.gpu} ms`),
  true,
);
```

The [stress tests](/stress) read their times this way.
