# Server rendering

`renderChart()` turns a chart into HTML. Axes, grid, legend, annotations, labels and table are finished in it and need no script. The marks follow once the page has loaded Strata and set the data.

```js
import { renderChart } from '@strata/core/ssr';
import { Table } from '@strata/core/data';

const table = Table.create({ month: ['Jan', 'Feb', 'Mar'], sales: [42, 31, 48] });

const html = renderChart({
  label: 'Monthly sales',
  data: table,
  lang: 'en-US',
  timeZone: 'Europe/Berlin',
  unit: 'EUR',
  axes: [{ side: 'bottom' }, { side: 'left', grid: true }],
  series: [{ kind: 'bar', x: 'month', y: 'sales', label: 'Sales' }],
  legend: true,
  tooltip: true,
});
```

Put the HTML into your page. In the browser, import the same parts and set `data`:

```js
import { Table } from '@strata/core';
import '@strata/core/axis';
import '@strata/core/bar';
import '@strata/core/legend';
import '@strata/core/tooltip';

document.querySelector('chart-root').data = Table.create(await (await fetch('/sales.json')).json());
```

Nothing jumps when the marks appear: the chart keeps the size, ticks and labels it had. The charts in these docs work this way. Turn JavaScript off and reload to see it, or open the [editor](/editor), which shows both side by side.

## In a framework

Frameworks do not know what belongs inside the chart elements, so call `renderChart()` on the server and insert its HTML as it is:

::: code-group

```tsx [React, page.tsx]
import { Table } from '@strata/core/data';
import { renderChart } from '@strata/core/ssr';
import { SalesChart } from './sales-chart';

export default async function Page() {
  const columns = await loadSales();
  const html = renderChart({
    label: 'Sales',
    data: Table.create(columns),
    axes: [{ side: 'bottom' }, { side: 'left', grid: true }],
    series: [{ kind: 'bar', x: 'month', y: 'sales' }],
  });
  return <SalesChart html={html} columns={columns} />;
}
```

```tsx [React, sales-chart.tsx]
'use client';

import { Table } from '@strata/core';
import '@strata/core/axis';
import '@strata/core/bar';
import { useEffect, useRef } from 'react';

export function SalesChart({ html, columns }) {
  const container = useRef(null);
  useEffect(() => {
    container.current.querySelector('chart-root').data = Table.create(columns);
  }, [columns]);

  return <div ref={container} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
```

```vue [Vue]
<script setup>
import { Table } from '@strata/core';
import '@strata/core/axis';
import '@strata/core/bar';
import { onMounted, useTemplateRef } from 'vue';

const { html, columns } = defineProps(['html', 'columns']);
const container = useTemplateRef('container');
onMounted(() => {
  container.value.querySelector('chart-root').data = Table.create(columns);
});
</script>

<template>
  <div ref="container" v-html="html" />
</template>
```

:::

`suppressHydrationWarning` is needed because the browser has already turned parts of the HTML into shadow roots when React compares it. When a reader gets to the page through a link instead, the browser builds the axes itself, and Chromium logs a harmless warning about `shadowrootmode`.

## Good to know

- **Language and time zone:** a server cannot know them, so pass both. Otherwise it uses `en-US` and `UTC`. They are written to the element, and the browser formats everything the same way.
- **Without JavaScript,** a short notice takes the place of the marks. A `table: true` keeps the numbers readable.
- **Linked charts** line up once scripts run, because the server renders each on its own.
- **Inserting it later:** `innerHTML` ignores the finished parts. Use `element.setHTMLUnsafe(html)`, and only with HTML you trust.
- It runs wherever `Temporal` and `SharedArrayBuffer` exist, such as Node.js 26.
