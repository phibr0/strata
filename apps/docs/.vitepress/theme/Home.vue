<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue';
import { presetNamed } from '../../examples/presets.ts';
import { highlight, HTML } from './code.ts';
import Example from './Example.vue';

const first = 'Bars and a line';
const gallery = [
  ['Stacked areas', 'Lines and areas', '/charts/line'],
  ['Three clusters, 150,000 points', 'Scatter plots', '/charts/scatter'],
  ['Heatmap', 'Heatmaps', '/charts/heatmap'],
  ['Candlesticks', 'Candlesticks', '/charts/candlestick'],
  ['Histogram', 'Histograms', '/charts/histogram'],
  ['Pie', 'Pies and donuts', '/charts/pie'],
] as const;
const code = useTemplateRef('code');

onMounted(() => highlight(code.value!, HTML));
</script>

<template>
  <div class="home">
    <header>
      <h1>Chart 100 million points in a few lines of HTML</h1>
      <p>
        Strata draws on the graphics card, takes its look from CSS and leaves the main thread to your page.
      </p>
      <nav aria-label="First steps">
        <a class="primary" href="/guide/getting-started">Get started</a>
        <a href="/stress">Try the stress tests</a>
      </nav>
    </header>

    <section class="panel first" aria-label="A chart and its markup">
      <pre ref="code">{{ presetNamed(first).markup }}</pre>
      <Example :title="first" bare />
      <a :href="`/editor#${encodeURIComponent(first)}`">Change it in the editor</a>
    </section>

    <dl class="facts">
      <div>
        <dt>60 fps</dt>
        <dd>while moving through 100 million points, <a href="/stress">see for yourself</a></dd>
      </div>
      <div>
        <dt>37 kB</dt>
        <dd>for a line chart with axes, tooltip and zoom, <a href="/guide/performance">all included</a></dd>
      </div>
      <div>
        <dt>No script</dt>
        <dd>
          needed before axes, legend and labels show, <a href="/guide/server-rendering">as plain HTML</a>
        </dd>
      </div>
    </dl>

    <section aria-labelledby="types">
      <h2 id="types">Ten chart types, one way to write them</h2>
      <ul class="gallery">
        <li v-for="[title, name, link] in gallery" :key="title" class="panel">
          <h3>
            <a :href="link">{{ name }}</a>
          </h3>
          <Example :title="title" bare />
        </li>
      </ul>
    </section>

    <section class="promises" aria-labelledby="platform">
      <h2 id="platform">At home in the browser</h2>
      <div>
        <h3>In any framework, or in none</h3>
        <p>
          A chart is an element, and so are its axes, legend and tooltip. Every part has its own import, so
          you only load what you use.
        </p>
        <a href="/guide/getting-started">Getting started</a>
      </div>
      <div>
        <h3>For every reader</h3>
        <p>
          Keyboard, screen readers, high contrast, reduced motion and the reader's own language and time zone
          work from the start.
        </p>
        <a href="/guide/accessibility">Accessibility</a>
      </div>
      <div>
        <h3>Live by nature</h3>
        <p>
          Append rows from the page or a worker, and every chart follows on its own. Nothing is copied on the
          way.
        </p>
        <a href="/guide/live-data">Live data</a>
      </div>
      <div>
        <h3>Yours to extend</h3>
        <p>A few lines of shader code make a new chart type, complete with tooltip, legend and keyboard.</p>
        <a href="/guide/extending">Your own types and parts</a>
      </div>
    </section>
  </div>
</template>
