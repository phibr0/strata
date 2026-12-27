export interface Preset {
  readonly title: string;
  readonly text: string;
  readonly markup: string;
  /** Read by every chart in the markup. Without it, a script brings the data. */
  readonly csv?: string;
  /** Name of a file in scripts/, for what takes more than HTML. */
  readonly script?: string;
}

const csv = (header: string, count: number, row: (i: number) => readonly (string | number)[]): string =>
  [header, ...Array.from({ length: count }, (_, i) => row(i).join(','))].join('\n');

/** Looks random, but gives the same numbers on every visit. From -1 to 1. */
const noise = (i: number): number => (Math.sin(i * 12.9898) * 43758.5453) % 1;
const spread = (i: number): number => noise(i) + noise(i + 0.3) + noise(i + 0.6);

const midnight = Temporal.PlainDateTime.from('2026-03-01T00:00');
const time = (minutes: number): string => midnight.add({ minutes }).toString({ smallestUnit: 'minute' });
const date = (days: number): string => midnight.toPlainDate().add({ days }).toString();

const AXES = `<chart-axis side="bottom"></chart-axis>
  <chart-axis side="left" grid></chart-axis>`;

const MONTHS = `month,online,shops,partners
Jan,32,54,12
Feb,38,50,15
Mar,45,52,11
Apr,41,47,18
May,52,44,22
Jun,60,46,20
Jul,58,41,27
Aug,71,38,30`;

const PRICES = csv('day,open,high,low,close', 45, (i) => {
  const [open, close] = [i, i + 1].map((day) => 100 + 9 * Math.sin(day / 7) + day / 4 + 2.5 * noise(day));
  const [top, bottom] = [Math.max(open!, close!), Math.min(open!, close!)];
  const wicks = [Math.abs(noise(i + 0.5)), Math.abs(noise(i + 0.7))].map((length) => 0.3 + 2 * length);
  return [date(i), open!, top + wicks[0]!, bottom - wicks[1]!, close!].map((value) =>
    typeof value === 'number' ? value.toFixed(2) : value,
  );
});

const VISITS = csv('time,visitors', 14 * 24, (i) => [
  time(i * 60),
  Math.round(520 - 380 * Math.cos((i / 12) * Math.PI) + 60 * noise(i) + 4 * i),
]);

/** Everything Strata can do, one example per feature. Pages show one with a line such as `@example Heatmap`. */
export const sections: Readonly<Record<string, readonly Preset[]>> = {
  'Chart types': [
    {
      title: 'Bars and a line',
      text: 'Any types share one chart. Point at a month to compare its values.',
      markup: `<chart-root label="Budget" unit="EUR">
  <chart-legend></chart-legend>
  ${AXES}

  <!-- Try line instead of bar -->
  <chart-bar-series x="month" y="revenue" label="Revenue"></chart-bar-series>
  <chart-bar-series x="month" y="cost" label="Cost"></chart-bar-series>
  <chart-line-series x="month" y="target" label="Target"></chart-line-series>

  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `month,revenue,cost,target
Jan,42000,35000,40000
Feb,31000,34000,42000
Mar,48000,36000,44000
Apr,53000,38000,46000
May,50000,37000,48000
Jun,61000,41000,50000`,
    },
    {
      title: 'Lines over time',
      text: 'The axis switches from days to hours and minutes as you zoom in.',
      markup: `<chart-root label="Temperatures" unit="celsius">
  <chart-legend side="bottom"></chart-legend>
  ${AXES}
  <chart-line-series x="time" y="inside" label="Inside" width="3"></chart-line-series>
  <chart-line-series x="time" y="outside" label="Outside"></chart-line-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
</chart-root>`,
      csv: csv('time,inside,outside', 193, (i) => [
        time(i * 15),
        (21 + Math.sin(i / 9)).toFixed(1),
        (6 - 5 * Math.cos((i / 96) * 2 * Math.PI)).toFixed(1),
      ]),
    },
    {
      title: 'Area',
      text: 'A line with its area filled down to zero.',
      markup: `<chart-root label="Visitors per hour">
  ${AXES}
  <chart-area-series x="time" y="visitors" label="Visitors"></chart-area-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
</chart-root>`,
      csv: VISITS,
    },
    {
      title: 'Range around a line',
      text: 'Fills between a low and a high column, here the usual span of each day.',
      markup: `<chart-root label="Delivery time" unit="day">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-range-series x="day" low="fastest" high="slowest" label="Usual span" curve="smooth"
    style="color: var(--chart-series-1)"></chart-range-series>
  <chart-line-series x="day" y="average" label="Average" curve="smooth"
    style="color: var(--chart-series-1)"></chart-line-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: csv('day,average,fastest,slowest', 30, (i) => {
        const average = 3 + Math.sin(i / 4) + 0.3 * noise(i);
        const width = 0.6 + 0.4 * Math.abs(noise(i + 0.5));
        return [date(i), ...[average, average - width, average + 1.4 * width].map((v) => v.toFixed(2))];
      }),
    },
    {
      title: 'Scatter plot',
      text: 'Both axes hold numbers. An outline keeps overlapping dots apart.',
      markup: `<chart-root label="Leaves" unit="centimeter">
  <chart-axis side="bottom" label="Length"></chart-axis>
  <chart-axis side="left" label="Width" grid></chart-axis>
  <chart-scatter-series x="length" y="width" label="Width" radius="6" ring="1.5"></chart-scatter-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
</chart-root>`,
      csv: csv('length,width', 160, (i) => {
        const length = 7 + 1.4 * spread(i);
        return [length.toFixed(2), (length * 0.4 + 0.4 * spread(i + 0.1)).toFixed(2)];
      }),
    },
    {
      title: 'Heatmap',
      text: 'Values become colors. The legend shows the lowest and the highest.',
      markup: `<chart-root label="Visits by weekday and hour">
  <chart-legend></chart-legend>
  <chart-axis side="bottom"></chart-axis>
  <chart-axis side="left"></chart-axis>
  <chart-heatmap-series x="hour" y="weekday" value="visits" label="Visits" gap="2" radius="3"></chart-heatmap-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: csv('hour,weekday,visits', 7 * 24, (i) => {
        const [day, hour] = [Math.floor(i / 24), i % 24];
        const peak = Math.exp(-(((hour - 13) / 4.5) ** 2)) * (day < 2 ? 45 : 90);
        return [
          hour,
          ['Sun', 'Sat', 'Fri', 'Thu', 'Wed', 'Tue', 'Mon'][day]!,
          Math.round(peak + 6 + 5 * noise(i)),
        ];
      }),
    },
    {
      title: 'Histogram',
      text: 'Counts how often values occur. Without bins, it picks a fitting number of them.',
      markup: `<chart-root label="Order values">
  <chart-axis side="bottom" label="Order value"></chart-axis>
  <chart-axis side="left" label="Orders" grid></chart-axis>
  <chart-histogram-series x="value" label="Orders" bins="24"
    thickness="20" radius="4" gap="3"></chart-histogram-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: csv('value', 1500, (i) => [Math.round(60 * Math.exp(spread(i) / 2.6))]),
    },
    {
      title: 'Candlesticks',
      text: 'Rising days are hollow and falling ones filled, so they differ by more than color.',
      markup: `<chart-root label="Share price" unit="EUR">
  ${AXES}
  <chart-candlestick-series x="day" open="open" high="high" low="low" close="close" label="Price"
    radius="2" gap="3"></chart-candlestick-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
</chart-root>`,
      csv: PRICES,
    },
    {
      title: 'Open, high, low, close',
      text: 'The same prices as ticks: open on the left, close on the right.',
      markup: `<chart-root label="Share price" unit="EUR">
  ${AXES}
  <chart-candlestick-series variant="ohlc" thickness="24" width="2" x="day"
    open="open" high="high" low="low" close="close" label="Price"></chart-candlestick-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
</chart-root>`,
      csv: PRICES,
    },
    {
      title: 'Error bars',
      text: 'They sit on the series before them. Without one, they stand alone.',
      markup: `<chart-root label="Test results" unit="percent">
  <chart-axis side="bottom"></chart-axis>
  <chart-axis side="left" grid max="100"></chart-axis>
  <chart-bar-series x="group" y="score" label="Score" thickness="48" gap="4"></chart-bar-series>
  <chart-error-bar-series x="group" low="low" high="high" label="95% sure" thickness="48" gap="4" cap="14" width="2"></chart-error-bar-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `group,score,low,high
Control,54,49,59
Method A,68,61,75
Method B,72,68,76
Both,81,70,92`,
    },
    {
      title: 'Pie',
      text: 'Click a name in the legend to leave its slice out.',
      markup: `<chart-root label="Orders by country">
  <chart-legend></chart-legend>
  <chart-pie-series x="country" y="orders" label="Orders"></chart-pie-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `country,orders
Germany,420
France,310
Italy,180
Spain,150
Poland,90`,
    },
    {
      title: 'Donut',
      text: 'With more than eight slices, the smallest become “Other”.',
      markup: `<chart-root label="Spending" unit="EUR">
  <chart-legend side="bottom"></chart-legend>
  <chart-pie-series x="item" y="amount" label="Amount" inner="0.6" gap="4"></chart-pie-series>
  <chart-tooltip></chart-tooltip>
  <chart-table></chart-table>
</chart-root>`,
      csv: `item,amount
Salaries,48000
Rent,14000
Marketing,11000
Software,8200
Travel,6100
Training,4000
Hardware,3900
Insurance,2100
Coffee,900
Postage,400`,
    },
  ],

  Looks: [
    {
      title: 'Curves',
      text: 'How a line gets from point to point. Smooth lines never overshoot the data.',
      markup: `<chart-root label="Five curves">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-line-series x="x" y="a" label="straight" curve="straight"></chart-line-series>
  <chart-line-series x="x" y="b" label="smooth" curve="smooth"></chart-line-series>
  <chart-line-series x="x" y="c" label="step" curve="step"></chart-line-series>
  <chart-line-series x="x" y="d" label="step-before" curve="step-before"></chart-line-series>
  <chart-line-series x="x" y="e" label="step-after" curve="step-after"></chart-line-series>
</chart-root>`,
      csv: csv('x,a,b,c,d,e', 10, (i) => [
        i,
        ...[4, 3, 2, 1, 0].map((row) => row * 10 + [2, 7, 3, 5, 1][i % 5]!),
      ]),
    },
    {
      title: 'Dashes',
      text: 'A dash and a gap in pixels. The legend shows the same pattern.',
      markup: `<chart-root label="Forecasts">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-area-series x="year" y="worst" label="Worst case" dash="1 3"></chart-area-series>
  <chart-line-series x="year" y="now" label="So far" width="3"></chart-line-series>
  <chart-line-series x="year" y="likely" label="Likely" dash="6 4"></chart-line-series>
  <chart-line-series x="year" y="best" label="Best case" dash="2 3"></chart-line-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `year,worst,now,likely,best
2021-01-01,,12,,
2022-01-01,,15,,
2023-01-01,,19,,
2024-01-01,,21,,
2025-01-01,26,26,26,26
2026-01-01,25,,29,33
2027-01-01,23,,33,41
2028-01-01,24,,36,50`,
    },
    {
      title: 'Pattern fills',
      text: 'For print and for readers who cannot tell the colors apart.',
      markup: `<chart-root label="Energy by source" unit="percent">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-bar-series x="year" y="wind" label="Wind" pattern="stripes"></chart-bar-series>
  <chart-bar-series x="year" y="solar" label="Solar" pattern="dots"></chart-bar-series>
  <chart-bar-series x="year" y="water" label="Water" pattern="cross"></chart-bar-series>
  <chart-bar-series x="year" y="gas" label="Gas" pattern="stripes-back"></chart-bar-series>
  <chart-bar-series x="year" y="other" label="Other"></chart-bar-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `year,wind,solar,water,gas,other
Y2024,31,14,5,17,33
Y2025,33,17,4,16,30
Y2026,35,21,5,14,25`,
    },
    {
      title: 'Your own colors',
      text: 'Change the CSS variables of the theme, or the color of one series.',
      markup: `<chart-root
  label="Visitors"
  style="
    --chart-series-1: rebeccapurple;
    --chart-grid: transparent;
    --chart-font: ui-serif, serif;
  "
>
  <chart-legend></chart-legend>
  ${AXES}
  <chart-bar-series x="day" y="web" label="Web" thickness="40" radius="12" gap="6"></chart-bar-series>
  <chart-bar-series x="day" y="app" label="App" thickness="40" radius="12" gap="6"
    style="color: hotpink"></chart-bar-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `day,web,app
Mon,320,210
Tue,410,260
Wed,380,310
Thu,450,330
Fri,520,480`,
    },
    {
      title: 'Always dark',
      text: 'Set color-scheme on a chart, and it keeps that look on any page.',
      markup: `<chart-root
  label="Visitors per hour"
  style="color-scheme: dark; background: var(--chart-surface); padding: 1rem; border-radius: 0.5rem"
>
  ${AXES}
  <chart-area-series x="time" y="visitors" label="Visitors" width="1.5" curve="step"></chart-area-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: VISITS,
    },
  ],

  Stacks: [
    {
      title: 'Stacked bars',
      text: 'Series with the same stack stand on each other. Negative values hang below zero.',
      markup: `<chart-root label="Sales and returns" unit="EUR">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-bar-series x="month" y="online" label="Online" stack="sales"></chart-bar-series>
  <chart-bar-series x="month" y="shops" label="Shops" stack="sales"></chart-bar-series>
  <chart-bar-series x="month" y="returns" label="Returns" stack="sales"></chart-bar-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `month,online,shops,returns
Jan,320,540,-60
Feb,380,500,-80
Mar,450,520,-50
Apr,410,470,-90
May,520,440,-70
Jun,600,460,-110`,
    },
    {
      title: 'Stacked areas',
      text: 'Shows how parts add up over time. Patterns work here, too.',
      markup: `<chart-root label="Sales" unit="EUR">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-area-series x="month" y="online" label="Online" stack="all" curve="smooth"></chart-area-series>
  <chart-area-series x="month" y="shops" label="Shops" stack="all" curve="smooth"></chart-area-series>
  <chart-area-series x="month" y="partners" label="Partners" stack="all" curve="smooth" pattern="stripes"></chart-area-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: MONTHS,
    },
    {
      title: 'Shares',
      text: 'scale="percent" makes every stack equally high.',
      markup: `<chart-root label="Share of sales">
  <chart-legend></chart-legend>
  <chart-axis side="bottom"></chart-axis>
  <chart-axis side="left" grid scale="percent"></chart-axis>
  <chart-bar-series x="month" y="online" label="Online" stack="all"></chart-bar-series>
  <chart-bar-series x="month" y="shops" label="Shops" stack="all"></chart-bar-series>
  <chart-bar-series x="month" y="partners" label="Partners" stack="all"></chart-bar-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: MONTHS,
    },
  ],

  Axes: [
    {
      title: 'Two value axes',
      text: 'The swatches at each title say which series belongs to it. One grid fits both.',
      markup: `<chart-root label="Sales and margin" unit="EUR">
  <chart-legend></chart-legend>
  <chart-axis side="bottom"></chart-axis>
  <chart-axis side="left" label="Sales" grid></chart-axis>
  <chart-axis side="right" label="Margin" unit="percent" min="0" max="40"></chart-axis>
  <chart-bar-series x="month" y="sales" label="Sales"></chart-bar-series>
  <chart-line-series x="month" y="margin" label="Margin" axis="right"></chart-line-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `month,sales,margin
Jan,32000,18
Feb,38000,21
Mar,45000,19
Apr,41000,24
May,52000,23
Jun,60000,27`,
    },
    {
      title: 'Logarithmic scale',
      text: 'Equal distances multiply instead of add, so small and large values fit into one chart.',
      markup: `<chart-root label="Growth">
  <chart-legend></chart-legend>
  <chart-axis side="bottom" label="Days"></chart-axis>
  <chart-axis side="left" grid scale="log"></chart-axis>
  <chart-line-series x="day" y="fast" label="Doubles every 3 days"></chart-line-series>
  <chart-line-series x="day" y="slow" label="Doubles every 10 days"></chart-line-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: csv('day,fast,slow', 61, (i) => [
        i,
        Math.round(10 * 2 ** (i / 3)),
        Math.round(10 * 2 ** (i / 10)),
      ]),
    },
    {
      title: 'Horizontal',
      text: 'One attribute turns any chart, which gives long names the room they need.',
      markup: `<chart-root label="Costs" unit="EUR" horizontal>
  <chart-legend></chart-legend>
  <chart-axis side="left"></chart-axis>
  <chart-axis side="bottom" grid ticks="4"></chart-axis>
  <chart-bar-series x="item" y="now" label="This year"></chart-bar-series>
  <chart-bar-series x="item" y="before" label="Last year"></chart-bar-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `item,now,before
Office furniture,42000,38000
Software licences,61000,52000
Travel,18000,24000
Training,9000,12000
Events and conferences,27000,21000`,
    },
    {
      title: 'Axes on any side',
      text: 'Here at the top and on the right, with about ten ticks and a fixed start and end.',
      markup: `<chart-root label="Water level" unit="meter">
  <chart-axis side="top" label="Day" ticks="10"></chart-axis>
  <chart-axis side="right" label="Level" ticks="10" min="2" max="6" grid></chart-axis>
  <chart-line-series x="day" y="level" label="Level"></chart-line-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: csv('day,level', 90, (i) => [i + 1, (4 + Math.sin(i / 9) + 0.2 * noise(i)).toFixed(2)]),
    },
    {
      title: 'Missing values',
      text: 'An empty cell leaves a gap instead of a line to zero.',
      markup: `<chart-root label="Sensor with outages" unit="celsius">
  ${AXES}
  <chart-area-series x="time" y="value" label="Temperature"></chart-area-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: csv('time,value', 97, (i) => [
        time(i * 15),
        (i > 30 && i < 42) || (i > 70 && i < 75)
          ? ''
          : (14 + 4 * Math.sin(i / 14) + 0.5 * noise(i)).toFixed(1),
      ]),
    },
    {
      title: 'Time zones',
      text: 'The same moments, read in New York and in Tokyo. Without the attribute, readers see their own time.',
      markup: `<h4>New York</h4>
<chart-root label="Visitors, New York time" timezone="America/New_York" style="block-size: 8rem">
  <chart-axis side="bottom"></chart-axis>
  <chart-line-series x="moment" y="visitors" label="Visitors"></chart-line-series>
  <chart-tooltip></chart-tooltip>
  <chart-link group="zones"></chart-link>
</chart-root>
<h4>Tokyo</h4>
<chart-root label="Visitors, Tokyo time" timezone="Asia/Tokyo" style="block-size: 8rem">
  <chart-axis side="bottom"></chart-axis>
  <chart-line-series x="moment" y="visitors" label="Visitors"></chart-line-series>
  <chart-tooltip></chart-tooltip>
  <chart-link group="zones"></chart-link>
</chart-root>`,
      csv: csv('moment,visitors', 73, (i) => [
        `${time(i * 60)}Z`,
        Math.round(500 - 300 * Math.cos((i / 12) * Math.PI) + 50 * noise(i)),
      ]),
    },
    {
      title: 'Languages',
      text: 'Numbers, dates and screen reader texts follow lang, here Japanese.',
      markup: `<chart-root lang="ja-JP" label="売上" unit="JPY">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-line-series x="day" y="sales" label="売上"></chart-line-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
</chart-root>`,
      csv: csv('day,sales', 60, (i) => [
        date(i),
        Math.round(820_000 + 260_000 * Math.sin(i / 8) + 60_000 * noise(i)),
      ]),
    },
  ],

  'Notes and labels': [
    {
      title: 'Annotations',
      text: 'A line, a range or a point, given as numbers, dates or categories. They show without JavaScript.',
      markup: `<chart-root label="Visitors and speed">
  <chart-axis side="bottom"></chart-axis>
  <chart-axis side="left" label="Visitors" min="0" max="1200" grid></chart-axis>
  <chart-axis side="right" label="Load time" unit="second" min="0" max="12"></chart-axis>
  <chart-line-series x="day" y="visitors" label="Visitors"></chart-line-series>
  <chart-line-series x="day" y="seconds" label="Load time" axis="right"></chart-line-series>
  <chart-annotation y="850" label="Goal"></chart-annotation>
  <chart-annotation x="2026-03-12" x2="2026-03-17" label="Sale"></chart-annotation>
  <chart-annotation x="2026-03-22" label="Relaunch"></chart-annotation>
  <chart-annotation x="2026-03-15" y="980" label="Record"></chart-annotation>
  <chart-annotation y="0" y2="3" axis="right" label="Fast"></chart-annotation>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: csv('day,visitors,seconds', 31, (i) => [
        date(i),
        i === 14 ? 980 : Math.round(600 + 5 * i + (i > 10 && i < 17 ? 220 : 0) + 50 * noise(i)),
        ((i < 21 ? 4.5 : 1.5) + 0.3 * noise(i + 0.5)).toFixed(2),
      ]),
    },
    {
      title: 'Values on bars',
      text: 'Written wherever they fit, inside stacks as well.',
      markup: `<chart-root label="Sales" unit="EUR">
  <chart-legend></chart-legend>
  <chart-axis side="bottom"></chart-axis>
  <chart-bar-series x="month" y="online" label="Online" stack="all" thickness="44"></chart-bar-series>
  <chart-bar-series x="month" y="shops" label="Shops" stack="all" thickness="44"></chart-bar-series>
  <chart-bar-series x="month" y="partners" label="Partners" stack="all" thickness="44"></chart-bar-series>
  <chart-labels></chart-labels>
</chart-root>`,
      csv: MONTHS,
    },
    {
      title: 'Names at the end of lines',
      text: 'Replaces the legend. Labels move apart where lines end close together.',
      markup: `<chart-root label="Sales" unit="EUR">
  ${AXES}
  <chart-line-series x="month" y="online" label="Online"></chart-line-series>
  <chart-line-series x="month" y="shops" label="Shops"></chart-line-series>
  <chart-line-series x="month" y="partners" label="Partners"></chart-line-series>
  <chart-labels names></chart-labels>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: MONTHS,
    },
    {
      title: 'Table',
      text: 'Open it below the chart. It lists what is in view, up to a number of rows you choose.',
      markup: `<chart-root label="Visitors per hour">
  ${AXES}
  <chart-line-series x="time" y="visitors" label="Visitors"></chart-line-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
  <chart-table rows="12"></chart-table>
</chart-root>`,
      csv: VISITS,
    },
  ],

  'Exploring data': [
    {
      title: 'Zoom and overview',
      text: 'Drag or swipe to pan, pinch or Ctrl/⌘-scroll to zoom, double-click to reset. The strip below shows where you are.',
      markup: `<chart-root label="Visitors per hour">
  ${AXES}
  <chart-area-series x="time" y="visitors" label="Visitors"></chart-area-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
  <chart-overview></chart-overview>
</chart-root>`,
      csv: VISITS,
    },
    {
      title: 'Linked charts',
      text: 'Point at one or zoom it, and the others follow. Their plots line up, too.',
      markup: ['requests', 'latency', 'errors']
        .map((name, i) => {
          const [title, unit] = [
            ['Requests', ''],
            ['Response time', ' unit="millisecond"'],
            ['Failed requests', ' unit="percent"'],
          ][i]!;
          return `<h4>${title}</h4>
<chart-root label="${title}"${unit} style="block-size: 8rem">
  <chart-axis side="bottom"></chart-axis>
  <chart-axis side="left" ticks="3" grid></chart-axis>
  <chart-line-series x="time" y="${name}" label="${title}" style="color: var(--chart-series-${[1, 2, 8][i]})"></chart-line-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
  <chart-link group="server"></chart-link>
</chart-root>`;
        })
        .join('\n'),
      csv: csv('time,requests,latency,errors', 289, (i) => {
        const incident = Math.exp(-(((i / 12 - 14) / 0.6) ** 2));
        return [
          time(i * 5),
          Math.round(900 - 700 * Math.cos((i / 144) * Math.PI) + 60 * noise(i)),
          Math.round(95 + 15 * noise(i + 0.3) + 640 * incident),
          (0.45 + 0.15 * noise(i + 0.6) + 9 * incident).toFixed(2),
        ];
      }),
    },
    {
      title: 'Hidden at first',
      text: 'Click “Partners” in the legend to add it. The axis makes room.',
      markup: `<chart-root label="Sales" unit="EUR">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-line-series x="month" y="partners" label="Partners" hidden></chart-line-series>
  <chart-line-series x="month" y="online" label="Online"></chart-line-series>
  <chart-line-series x="month" y="shops" label="Shops"></chart-line-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: MONTHS,
    },
    {
      title: 'When something is wrong',
      text: 'The chart says what to fix, here a column that does not exist.',
      markup: `<chart-root label="Sales">
  ${AXES}
  <chart-line-series x="month" y="onlin"></chart-line-series>
</chart-root>`,
      csv: MONTHS,
    },
  ],

  'With a script': [
    {
      title: 'Live data',
      text: 'New rows arrive 20 times a second. follow keeps the last 30 seconds in view.',
      markup: `<chart-root label="Live sensor readings" follow="30000" unit="celsius">
  <chart-legend></chart-legend>
  <chart-axis side="bottom" ticks="5"></chart-axis>
  <chart-axis side="left" grid></chart-axis>
  <chart-line-series x="time" y="inlet" label="Inlet"></chart-line-series>
  <chart-line-series x="time" y="outlet" label="Outlet"></chart-line-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      script: 'live',
    },
    {
      title: 'Buttons for zooming',
      text: 'zoom() and pan() move the view, and chart-view reports it.',
      markup: `<p class="buttons">
  <button type="button">Earlier</button>
  <button type="button">Later</button>
  <button type="button">Closer</button>
  <button type="button">Further</button>
  <button type="button">All</button>
  <output></output>
</p>
<chart-root label="Visitors per hour">
  ${AXES}
  <chart-line-series x="time" y="visitors" label="Visitors"></chart-line-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
</chart-root>`,
      csv: VISITS,
      script: 'view',
    },
    {
      title: 'Connected to the page',
      text: 'Point at a name or at a bar. point() goes one way, chart-active the other.',
      markup: `<p class="buttons"></p>
<chart-root label="Orders by country">
  ${AXES}
  <chart-bar-series x="country" y="orders" label="Orders"></chart-bar-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `country,orders
Germany,420
France,310
Italy,180
Spain,150
Poland,90`,
      script: 'point',
    },
    {
      title: 'Save as an image',
      text: 'Includes axes, legend and labels, in the chart’s current look.',
      markup: `<p class="buttons">
  <button type="button" value="png">PNG</button>
  <button type="button" value="jpeg">JPEG</button>
  <button type="button" value="webp">WebP</button>
</p>
<chart-root label="Sales" unit="EUR">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-area-series x="month" y="online" label="Online" stack="all"></chart-area-series>
  <chart-area-series x="month" y="shops" label="Shops" stack="all" pattern="dots"></chart-area-series>
  <chart-annotation x="May" label="New shop"></chart-annotation>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: MONTHS,
      script: 'export',
    },
    {
      title: 'Your own labels',
      text: 'format turns a value on an axis into any text.',
      markup: `<chart-root label="Ratings">
  <chart-axis side="bottom"></chart-axis>
  <chart-axis side="left" ticks="5" min="0" max="5" grid></chart-axis>
  <chart-bar-series x="shop" y="rating" label="Rating"></chart-bar-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `shop,rating
Online,4.6
Mitte,3.9
Nord,4.2
West,2.8`,
      script: 'format',
    },
    {
      title: 'Your own chart type',
      text: 'A few lines of WGSL draw a new kind of mark. Tooltip, legend and keyboard come with it.',
      markup: `<chart-root label="Rain" unit="millimeter">
  ${AXES}
  <chart-lollipop-series x="month" y="rain" label="Rain"></chart-lollipop-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: `month,rain
Jan,42
Feb,33
Mar,40
Apr,37
May,54
Jun,69
Jul,56
Aug,58`,
      script: 'own-type',
    },
    {
      title: 'Your own part',
      text: 'The dashed line is the average of what you see, so it moves as you zoom.',
      markup: `<chart-root label="Visitors per hour">
  ${AXES}
  <chart-line-series x="time" y="visitors" label="Visitors"></chart-line-series>
  <visible-average></visible-average>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
</chart-root>`,
      csv: VISITS,
      script: 'own-part',
    },
    {
      title: 'Changing the layout',
      text: 'Add, move or remove a part, and the chart glides to its new layout.',
      markup: `<p class="buttons">
  <button type="button">Move legend</button>
  <button type="button">Toggle axis</button>
  <button type="button">Bars or line</button>
</p>
<chart-root label="Sales" unit="EUR">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-bar-series x="month" y="online" label="Online"></chart-bar-series>
  <chart-tooltip></chart-tooltip>
</chart-root>`,
      csv: MONTHS,
      script: 'layout',
    },
    {
      title: 'Three clusters, 150,000 points',
      text: 'Each series has its own table. Zoom in until single dots appear.',
      markup: `<chart-root label="Three point clusters">
  <chart-legend></chart-legend>
  ${AXES}
  <chart-scatter-series x="x" y="y" label="North" radius="1.5"></chart-scatter-series>
  <chart-scatter-series x="x" y="y" label="East" radius="1.5"></chart-scatter-series>
  <chart-scatter-series x="x" y="y" label="South" radius="1.5"></chart-scatter-series>
  <chart-tooltip></chart-tooltip>
  <chart-zoom></chart-zoom>
</chart-root>`,
      script: 'clusters',
    },
    {
      title: '24 charts, one worker and one table',
      text: 'Small charts without axes, each showing its own column.',
      markup: '<div class="many"></div>',
      script: 'many',
    },
  ],
};

export function presetNamed(title: string): Preset {
  const preset = Object.values(sections)
    .flat()
    .find((candidate) => candidate.title === title);
  if (!preset) throw new Error(`There is no example called "${title}".`);
  return preset;
}
