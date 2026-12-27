# Getting started

Strata draws charts with WebGPU and describes them in HTML. A chart is an element, and what belongs to it goes inside.

@example Bars and a line

## Install

```sh
npm install @strata/core
```

Strata is not published yet. Until then, build it from the repository with `vp run build` and install the folder `packages/core`.

## Allow shared memory {#headers}

Every page with a chart has to be served with these two headers:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

They unlock `SharedArrayBuffer`. In return, your data exists only once: the page, the worker that draws and your own workers all read the same memory.

::: warning Check your embeds
With these headers, the browser blocks videos, maps, ads and images from other sites unless those sites allow it. Try them on a page of yours before you decide for Strata.
:::

::: code-group

```ts [Vite]
// vite.config.ts
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default {
  // Without no-store, Safari blocks the worker when it asks for it again.
  server: { headers: { ...headers, 'Cache-Control': 'no-store' } },
  preview: { headers },
};
```

```text [Netlify, Cloudflare Pages]
# _headers
/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
```

```nginx [nginx]
add_header Cross-Origin-Opener-Policy same-origin always;
add_header Cross-Origin-Embedder-Policy require-corp always;
```

:::

GitHub Pages cannot send headers of its own, so charts do not work there.

## Write a chart

```html
<chart-root label="Monthly revenue">
  <chart-axis side="bottom"></chart-axis>
  <chart-axis side="left" grid></chart-axis>
  <chart-bar-series x="month" y="revenue" label="Revenue"></chart-bar-series>
  <chart-tooltip></chart-tooltip>
</chart-root>

<script type="module">
  import { Table } from '@strata/core';
  import '@strata/core/axis';
  import '@strata/core/bar';
  import '@strata/core/tooltip';
  import '@strata/core/theme.css';

  document.querySelector('chart-root').data = Table.create({
    month: ['Jan', 'Feb', 'Mar'],
    revenue: [42, 31, 48],
  });
</script>
```

1. **The markup** says what to show. `x` and `y` name columns of your data.
2. **The imports** bring the elements. Each is named after the middle of its element: `@strata/core/bar` for `<chart-bar-series>`.
3. **The table** holds the data. [Data](/guide/data) explains what goes in.

`label` names the chart for people who cannot see it, so always set one.

::: tip Forgot an import?
The console tells you which one is missing. While you try things out, `import '@strata/core/all'` brings everything.
:::

## In a framework

Strata needs no wrapper. Frameworks write the elements like any others, and all imports load on a server, too.

::: code-group

```tsx [React]
'use client';

import { Table } from '@strata/core';
import '@strata/core/axis';
import '@strata/core/line';
import { useEffect, useRef } from 'react';

export function Sales({ columns }) {
  const chart = useRef(null);
  useEffect(() => {
    chart.current.data = Table.create(columns);
  }, [columns]);

  return (
    <chart-root ref={chart} label="Sales">
      <chart-axis side="bottom" />
      <chart-axis side="left" grid />
      <chart-line-series x="month" y="sales" />
    </chart-root>
  );
}
```

```vue [Vue]
<script setup>
import '@strata/core/axis';
import '@strata/core/line';

defineProps(['table']);
</script>

<template>
  <chart-root label="Sales" :data="table">
    <chart-axis side="bottom" />
    <chart-axis side="left" grid />
    <chart-line-series x="month" y="sales" />
  </chart-root>
</template>
```

```svelte [Svelte]
<script>
  import '@strata/core/axis';
  import '@strata/core/line';

  let { table } = $props();
</script>

<chart-root label="Sales" data={table}>
  <chart-axis side="bottom"></chart-axis>
  <chart-axis side="left" grid></chart-axis>
  <chart-line-series x="month" y="sales"></chart-line-series>
</chart-root>
```

:::

- **React** needs version 19 or later. Set `data` in an effect, as above: on server-rendered pages, React ignores objects such as `data={table}`, and the chart would stay empty. In apps without server rendering, `data={table}` works. For TypeScript, `examples/react/strata.d.ts` in the repository shows how to declare the elements.
- **Vue** has to know that `chart-` elements are not components. Set `isCustomElement: (tag) => tag.startsWith('chart-')` in the template options of its plugin.
- **On a server,** this sends the elements without axes and labels, which then appear together with the marks. To send them finished, use [`renderChart()`](/guide/server-rendering#in-a-framework).

Create the table once and keep it. A new table on every render would copy the data each time.

## Size

A chart is as wide as its container and 20rem high. Set the height in CSS:

```css
chart-root {
  block-size: 12rem;
}
```
