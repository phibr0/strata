<script setup lang="ts">
import { useData } from 'vitepress';
import { nextTick, onMounted, onUnmounted, useTemplateRef, watch } from 'vue';
import type { Editor } from './editor.ts';

const root = useTemplateRef('root');
const { isDark } = useData();
let editor: Editor | undefined;

const openFromAddress = (): void => editor?.open(decodeURIComponent(location.hash.slice(1)));

onMounted(async () => {
  const { setUpEditor } = await import('./editor.ts');
  if (!root.value) return;
  editor = setUpEditor(root.value);
  openFromAddress();
  addEventListener('hashchange', openFromAddress);
});
onUnmounted(() => removeEventListener('hashchange', openFromAddress));
watch(isDark, () => nextTick(() => editor?.refresh()));
</script>

<template>
  <section ref="root" class="tool editor" aria-label="Editor">
    <div class="controls">
      <label>
        <span>Start from</span>
        <select id="preset" />
      </label>
      <label>
        <span>Language</span>
        <select id="language">
          <option value="en-US">English</option>
          <option value="de-DE">Deutsch</option>
          <option value="ar-EG">العربية</option>
          <option value="ja-JP">日本語</option>
        </select>
      </label>
    </div>
    <div class="panel">
      <div class="head"><h3 id="markup-label">Markup</h3></div>
      <pre
        id="markup"
        contenteditable="plaintext-only"
        role="textbox"
        aria-multiline="true"
        aria-labelledby="markup-label"
        spellcheck="false"
      />
    </div>
    <div class="panel">
      <div class="head">
        <h3>In the browser</h3>
        <p id="problem" role="status" />
      </div>
      <div id="preview" class="output" />
    </div>
    <div class="panel">
      <div class="head"><h3 id="csv-label">Data as CSV</h3></div>
      <pre
        id="csv"
        contenteditable="plaintext-only"
        role="textbox"
        aria-multiline="true"
        aria-labelledby="csv-label"
        spellcheck="false"
      />
    </div>
    <div class="panel">
      <div class="head">
        <h3>From the server</h3>
        <p id="weight" />
        <button id="hydrate" type="button" />
      </div>
      <div id="server" class="output" />
    </div>
  </section>
</template>
