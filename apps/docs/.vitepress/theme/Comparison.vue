<script setup lang="ts">
import { Table } from '@strata/core/data';
import { computed, onMounted, ref, watch } from 'vue';
import { measures, missing, results, type Kind, type Measure } from './comparison.ts';

/** Milliseconds that one frame may take at 60 frames per second. */
const LIMIT = 16.7;

const kinds: Record<Kind, string> = { line: 'Line', dots: 'Scatter plot' };
const kind = ref<Kind>('line');
const measure = ref<Measure>('load');
const columns = computed(() => Object.keys(results[kind.value]['Strata']!) as Measure[]);
watch(columns, (all) => {
  if (!all.includes(measure.value)) measure.value = 'load';
});

const ready = ref(false);
onMounted(async () => {
  await import('@strata/core/all');
  ready.value = true;
});

const cellOf = (library: string, name: Measure): readonly number[] =>
  [results[kind.value][library]![name]!].flat();
const libraries = computed(() => Object.keys(results[kind.value]));
const ranking = computed(() =>
  libraries.value
    .map((library) => [library, cellOf(library, measure.value)[0]!] as const)
    .toSorted(([, a], [, b]) => a - b),
);
// Strata and the others are two series, so that they have two colors. Stacked, they share one place.
const table = computed(() =>
  Table.create({
    library: ranking.value.map(([library]) => library),
    strata: ranking.value.map(([library, value]) => (library === 'Strata' ? value : 0)),
    others: ranking.value.map(([library, value]) => (library === 'Strata' ? 0 : value)),
  }),
);
const isPerFrame = computed(() => ['pan', 'hover', 'stream'].includes(measure.value));
/** Next to a very long bar, the limit would lie on top of the short ones. */
const showsLimit = computed(() => isPerFrame.value && ranking.value.at(-1)![1] < LIMIT * 5);
/** Leaves room for a number after the longest bar. */
const max = computed(() => Math.max(ranking.value.at(-1)![1] * 1.22, isPerFrame.value ? LIMIT * 1.12 : 0));

const digits = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 2 });
const format = (value: number): string => (value < 10 ? digits.format(value) : String(value));
const isBest = (library: string, name: Measure): boolean =>
  libraries.value.every((other) => cellOf(other, name)[0]! >= cellOf(library, name)[0]!);
</script>

<template>
  <section class="tool comparison" aria-label="Results">
    <div class="controls">
      <fieldset class="segments">
        <legend class="visually-hidden">Chart</legend>
        <label v-for="(title, name) in kinds" :key="name">
          <input v-model="kind" type="radio" name="kind" :value="name" />{{ title }}
        </label>
      </fieldset>
      <fieldset class="segments">
        <legend class="visually-hidden">Measure</legend>
        <label v-for="name in columns" :key="name">
          <input v-model="measure" type="radio" name="measure" :value="name" />{{ measures[name].title }}
        </label>
      </fieldset>
    </div>

    <p>{{ measures[measure].text }} Shorter is better.</p>
    <div class="ranking" :style="{ '--rows': ranking.length }">
      <chart-root
        v-if="ready"
        :label="`${measures[measure].title}, ${kinds[kind]}`"
        :unit="measures[measure].unit"
        horizontal
        :data="table"
      >
        <chart-axis side="left" />
        <chart-axis side="bottom" :max="max" />
        <chart-bar-series x="library" y="strata" label="Strata" stack="all" radius="0" />
        <chart-bar-series x="library" y="others" label="Others" stack="all" radius="0" class="others" />
        <chart-annotation v-if="showsLimit" :y="LIMIT" label="Limit for 60 fps" />
        <chart-labels />
      </chart-root>
    </div>

    <div class="scroll" tabindex="0" role="region" aria-label="All results">
      <table>
        <thead>
          <tr>
            <th scope="col">Library</th>
            <th v-for="name in columns" :key="name" scope="col" :class="{ chosen: name === measure }">
              {{ measures[name].title }} <small>{{ measures[name].each }}</small>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="library in libraries" :key="library" :class="{ own: library === 'Strata' }">
            <th scope="row">{{ library }}</th>
            <td
              v-for="name in columns"
              :key="name"
              :class="{ chosen: name === measure, best: isBest(library, name) }"
            >
              {{ format(cellOf(library, name)[0]!) }}
              <small v-if="cellOf(library, name).length > 1"
                >{{ format(cellOf(library, name)[1]!) }} fps</small
              >
            </td>
          </tr>
          <tr v-for="(reason, library) in missing[kind]" :key="library">
            <th scope="row">{{ library }}</th>
            <td :colspan="columns.length" class="missing">{{ reason }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
