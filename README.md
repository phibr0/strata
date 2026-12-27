# Strata

WebGPU charts as web components. A chart is plain HTML, themed with CSS, and runs at 60 fps with a hundred million points.

```html
<chart-root label="Monthly revenue">
  <chart-axis side="bottom"></chart-axis>
  <chart-axis side="left" grid></chart-axis>
  <chart-bar-series x="month" y="revenue"></chart-bar-series>
</chart-root>
```

[Get started](apps/docs/guide/getting-started.md)

## Development

Needs [Vite+](https://viteplus.dev) and [rustup](https://rustup.rs).

```sh
vp run dev    # docs, editor and stress tests
vp run test
vp check
```
