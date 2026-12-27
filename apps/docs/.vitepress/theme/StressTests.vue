<script setup lang="ts">
import { onMounted, onUnmounted, useTemplateRef } from 'vue';

const root = useTemplateRef('root');
const stop = new AbortController();

onMounted(async () => {
  const { setUpStress } = await import('./stress.ts');
  if (stop.signal.aborted) return;
  const worker = new Worker(new URL('./data.worker.ts', import.meta.url), { type: 'module' });
  stop.signal.addEventListener('abort', () => worker.terminate());
  setUpStress(root.value!, worker, stop.signal);
});
onUnmounted(() => stop.abort());
</script>

<template>
  <section id="stress" ref="root" class="tool" aria-label="Scenes">
    <div class="controls">
      <select aria-label="Scene" />
      <label class="switch"><input type="checkbox" role="switch" /> Keep moving</label>
    </div>
    <div class="readouts" />
    <div class="charts" />
  </section>
</template>
