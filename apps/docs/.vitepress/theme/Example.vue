<script setup lang="ts">
import { Table } from '@strata/core/data';
import { onMounted, useTemplateRef } from 'vue';
import { parseCsv } from '../../examples/csv.ts';
import { presetNamed } from '../../examples/presets.ts';
import { renderOnServer } from '../../examples/server.ts';

const { title, bare = false } = defineProps<{ title: string; bare?: boolean }>();
const preset = presetNamed(title);

/** The built pages hold the finished axes, legends and labels, so they show before any script runs. */
function finished(): string {
  try {
    return renderOnServer(preset.markup, Table.create(parseCsv(preset.csv!)), 'en-US', 'UTC');
  } catch {
    // One example has a mistake on purpose, which the chart itself then explains.
    return preset.markup;
  }
}

const html = import.meta.env.SSR && preset.csv && !preset.script ? finished() : '';
const target = useTemplateRef('target');

onMounted(async () => {
  const { run } = await import('../../examples/run.ts');
  const element = target.value;
  if (!element) return;
  // Pages opened through a link are built in the browser and have no server HTML.
  if (!element.querySelector('chart-root')) element.innerHTML = preset.markup;
  run(element, preset);
});
</script>

<template>
  <div :class="['example', { bare }]">
    <div ref="target" class="stage vp-raw" v-html="html" />
    <p v-if="!bare && !preset.script" class="edit">
      <a :href="`/editor#${encodeURIComponent(title)}`">Open in the editor</a>
    </p>
    <slot />
  </div>
</template>
