import type { Plugin } from 'vite-plus';
import { defineConfig } from 'vitepress';
import { minifyEmbedded } from '../../../tools/minify.ts';
import { expandExamples } from '../examples/markdown.ts';

/** Both are required for SharedArrayBuffer. Hosts read them from public/_headers instead. */
const isolation: Plugin = {
  name: 'cross-origin-isolation',
  configureServer({ middlewares }) {
    // VitePress leaves out Vite's `server.headers` on its pages.
    middlewares.use((_, response, next) => {
      response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
      next();
    });
  },
};

export default defineConfig({
  title: 'Strata',
  description: 'Composable WebGPU charts as native web components',
  lang: 'en-US',
  cleanUrls: true,
  head: [['link', { rel: 'icon', href: '/logo.svg' }]],

  themeConfig: {
    logo: '/logo.svg',
    search: { provider: 'local' },
    outline: [2, 3],
    nav: [
      { text: 'Guide', link: '/guide/getting-started', activeMatch: '/guide/' },
      { text: 'Charts', link: '/charts/line', activeMatch: '/charts/' },
      { text: 'Reference', link: '/reference/elements', activeMatch: '/reference/' },
      { text: 'Comparison', link: '/comparison' },
      { text: 'Editor', link: '/editor' },
      { text: 'Stress tests', link: '/stress' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting started', link: '/guide/getting-started' },
          { text: 'Data', link: '/guide/data' },
          { text: 'Live data', link: '/guide/live-data' },
          { text: 'Axes', link: '/guide/axes' },
          { text: 'Colors and patterns', link: '/guide/colors' },
          { text: 'Notes and labels', link: '/guide/labels' },
          { text: 'Exploring', link: '/guide/exploring' },
          { text: 'Scripting', link: '/guide/scripting' },
          { text: 'Server rendering', link: '/guide/server-rendering' },
          { text: 'Languages', link: '/guide/languages' },
          { text: 'Accessibility', link: '/guide/accessibility' },
          { text: 'Your own types and parts', link: '/guide/extending' },
          { text: 'Performance', link: '/guide/performance' },
          { text: 'Browser support', link: '/guide/browsers' },
        ],
      },
      {
        text: 'Charts',
        items: [
          { text: 'Lines and areas', link: '/charts/line' },
          { text: 'Bars', link: '/charts/bar' },
          { text: 'Stacks', link: '/charts/stack' },
          { text: 'Scatter plots', link: '/charts/scatter' },
          { text: 'Heatmaps', link: '/charts/heatmap' },
          { text: 'Histograms', link: '/charts/histogram' },
          { text: 'Candlesticks', link: '/charts/candlestick' },
          { text: 'Ranges and error bars', link: '/charts/range' },
          { text: 'Pies and donuts', link: '/charts/pie' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Elements', link: '/reference/elements' },
          { text: 'JavaScript', link: '/reference/javascript' },
          { text: 'Theme', link: '/reference/theme' },
        ],
      },
    ],
  },

  markdown: {
    config: (md) => {
      md.core.ruler.before('normalize', 'examples', (state) => {
        state.src = expandExamples(state.src);
      });
    },
  },

  vue: { template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('chart-') } } },

  vite: {
    plugins: [minifyEmbedded(), isolation],
    worker: { format: 'es', plugins: () => [minifyEmbedded()] },
    build: { target: 'esnext', chunkSizeWarningLimit: 1000 },
  },
});
