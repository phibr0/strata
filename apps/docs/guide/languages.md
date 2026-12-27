# Languages

Numbers, dates and the first day of the week follow the closest `lang` attribute, usually the one of your page. Without one, the browser's language decides.

@example Languages

## Words

Strata has a few words of its own, mostly for screen readers. They are English until you add others:

```js
import { defineMessages } from '@strata/core';

defineMessages('de', {
  legend: 'Datenreihen',
  openTable: 'Als Tabelle anzeigen',
  other: 'Sonstige',
  points: (count, text) => `${text} ${count === 1 ? 'Punkt' : 'Punkte'}`,
  // …
});
```

Any word you leave out falls back to English. `de` also serves `de-AT` and `de-CH`. The repository has a complete German one in `apps/docs/.vitepress/theme/translations.ts`.

## Right to left

Legend, tooltip and table follow the direction of the page. In the plot, `x` always grows to the right, because that is how charts are read in Arabic and Hebrew, too. Choose Arabic in the [editor](/editor) to see it.
