# Browser support

Strata uses what current browsers can do and has no second way to draw. It needs WebGPU, `Temporal`, `SharedArrayBuffer` with [its two headers](/guide/getting-started#headers), and CSS anchor positioning.

| Browser         | Tested with | Differences                                                                                                                                                          |
| --------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome and Edge | 161         | None                                                                                                                                                                 |
| Safari          | 27          | Labels of annotations can sit a few pixels off in server-rendered charts until the data arrives. [Images](/guide/scripting#save-as-an-image) cannot be saved as WebP |
| Firefox         | 162         | Marks look slightly paler than the legend, because Firefox does not support wide colors on WebGPU yet                                                                |

These differences come from the browsers and go away once they are fixed there.

Where a chart cannot draw, it shows why in its place and sends a [`chart-error`](/reference/javascript#events) event. The axes, legend and table of a [server-rendered](/guide/server-rendering) chart stay readable.
