import { describe, expect, test } from 'vite-plus/test';
import { band } from '../src/scale/band.ts';
import { linear, matchDomains, niceDomain } from '../src/scale/linear.ts';
import { log } from '../src/scale/log.ts';
import { inside, position, type Interval, type Scale } from '../src/scale/scale.ts';
import { time } from '../src/scale/time.ts';
import { Locale } from '../src/locale/locale.ts';

const labels = (scale: Scale, domain: Interval, target = 5) =>
  scale.ticks(domain, target).map(({ label }) => label);
const english = Locale.of('en-US', 'UTC');
/** Intl separates some parts with narrow or non-breaking spaces. */
const plain = (text: string) => text.replace(/\s/g, ' ');
const at = (text: string) => Temporal.Instant.from(`${text}Z`).epochMilliseconds;

describe('linear', () => {
  test('uses clean steps without floating point drift', () => {
    expect(labels(linear(english), [0, 0.5])).toEqual(['0.0', '0.1', '0.2', '0.3', '0.4', '0.5']);
    expect(labels(linear(english), [-5, 5])).toEqual(['-4', '-2', '0', '2', '4']);
  });

  test('writes numbers out below ten thousand and compacts the whole axis above', () => {
    expect(labels(linear(english), [0, 4000], 4)).toEqual(['0', '1,000', '2,000', '3,000', '4,000']);
    expect(labels(linear(english), [0, 20_000], 4)).toEqual(['0', '5K', '10K', '15K', '20K']);
  });

  test('rounds a domain outwards and widens an empty one', () => {
    expect(niceDomain([3, 97], 5)).toEqual([0, 100]);
    expect(niceDomain([0, 100], 5)).toEqual([0, 100]);
    expect(niceDomain([10, 10], 5)).toEqual([5, 15]);
    expect(niceDomain([0, 0], 5)).toEqual([0, 1]);
  });
});

test('numbers follow the language and unit', () => {
  const german = Locale.of('de-DE', 'UTC');
  expect(labels(linear(german), [0, 4000], 4)).toEqual(['0', '1.000', '2.000', '3.000', '4.000']);
  expect(plain(linear(german, 'EUR').format(1234.5))).toBe('1.234,50 €');
  expect(labels(linear(english, 'EUR'), [0, 20_000], 2)).toEqual(['€0', '€10K', '€20K']);
  expect(labels(linear(english, 'EUR'), [0, 1], 2)).toEqual(['€0.0', '€0.5', '€1.0']);
  expect(linear(english, 'EUR').format(42)).toBe('€42');
  expect(linear(english, 'percent').format(12.5)).toBe('12.5%');
  expect(linear(english, 'celsius').format(21)).toBe('21°C');
  expect(labels(linear(Locale.of('ar-EG', 'UTC')), [0, 2], 2)).toEqual(['٠', '١', '٢']);
});

test('a missing or malformed language falls back to the default', () => {
  const { locale } = new Intl.NumberFormat().resolvedOptions();
  expect([Locale.of(null).language, Locale.of('').language, Locale.of('en_US').language]).toEqual([
    locale,
    locale,
    locale,
  ]);
});

describe('time', () => {
  const british = time(Locale.of('en-GB', 'UTC'));

  test.each([
    [
      '2026-03-01T10:00:00',
      '2026-03-01T10:01:00',
      ['10:00:00', '10:00:15', '10:00:30', '10:00:45', '10:01:00'],
    ],
    ['2026-03-01T18:00:00', '2026-03-02T06:00:00', ['18:00', '21:00', '2 Mar', '03:00', '06:00']],
    ['2026-01-01T00:00:00', '2027-01-01T00:00:00', ['2026', 'Apr', 'Jul', 'Oct', '2027']],
    ['2006-05-01T00:00:00', '2026-05-01T00:00:00', ['2010', '2015', '2020', '2025']],
  ])('picks calendar steps from %s to %s', (from, to, expected) => {
    expect(labels(british, [at(from), at(to)], 4)).toEqual(expected);
  });

  test('writes times the way the language does', () => {
    const evening: Interval = [at('2026-03-01T18:00:00'), at('2026-03-01T20:00:00')];
    const shown = (language: string) => labels(time(Locale.of(language, 'UTC')), evening, 2).map(plain);
    expect(shown('en-US')).toEqual(['6:00 PM', '7:00 PM', '8:00 PM']);
    expect(shown('de-DE')).toEqual(['18:00', '19:00', '20:00']);
  });

  test('starts weeks on the day the region does', () => {
    const march: Interval = [at('2026-03-01T00:00:00'), at('2026-04-01T00:00:00')];
    const weekdays = (language: string) =>
      time(Locale.of(language, 'UTC'))
        .ticks(march, 5)
        .map(
          ({ value }) => Temporal.Instant.fromEpochMilliseconds(value).toZonedDateTimeISO('UTC').dayOfWeek,
        );
    expect(new Set(weekdays('de-DE'))).toEqual(new Set([1]));
    expect(new Set(weekdays('en-US'))).toEqual(new Set([7]));
  });

  test('puts ticks on local wall clock times', () => {
    const kolkata = time(Locale.of('en-GB', 'Asia/Kolkata'));
    const day: Interval = [at('2026-03-01T00:00:00'), at('2026-03-02T00:00:00')];
    expect(labels(kolkata, day, 4)).toEqual(['06:00', '12:00', '18:00', '2 Mar']);
    expect(kolkata.format(at('2026-03-01T18:30:00'))).toBe('2 Mar 2026');
    const berlin = time(Locale.of('en-GB', 'Europe/Berlin'));
    const summer: Interval = [at('2026-01-01T00:00:00'), at('2027-01-01T00:00:00')];
    expect(labels(berlin, summer, 4)).toEqual(['Apr', 'Jul', 'Oct', '2027']);
  });

  test('keeps hours apart when clocks change', () => {
    const berlin = time(Locale.of('en-GB', 'Europe/Berlin'));
    const ticks = (from: string, to: string) => labels(berlin, [at(from), at(to)], 5);
    // 02:00 to 03:00 does not exist in spring and happens twice in autumn.
    expect(ticks('2026-03-28T23:30:00', '2026-03-29T03:30:00')).toEqual(['01:00', '03:00', '04:00', '05:00']);
    expect(ticks('2026-10-24T22:30:00', '2026-10-25T02:30:00')).toEqual(['01:00', '02:00', '02:00', '03:00']);
  });
});

test('a tick keeps its number while the view moves', () => {
  const day = 86_400_000;
  const cases: [Scale, Interval, number][] = [
    [linear(english), [0, 100], 7],
    [time(english), [at('2026-03-01T00:00:00'), at('2026-03-01T06:00:00')], 5_000_000],
    [time(english), [at('2026-03-01T00:00:00'), at('2026-03-09T00:00:00')], 2.5 * day],
    [time(english), [at('2026-01-01T00:00:00'), at('2026-06-01T00:00:00')], 40 * day],
    [band(Array.from({ length: 200 }, (_, i) => `${i}`)), [0, 60], 13],
  ];
  for (const [scale, [start, end], shift] of cases) {
    const before = new Map(scale.ticks([start, end], 5).map(({ value, index }) => [value, index]));
    const after = scale.ticks([start + shift, end + shift], 5);
    const shared = after.filter(({ value }) => before.has(value));
    expect(shared.length).toBeGreaterThan(1);
    for (const { value, index } of shared) expect(index).toBe(before.get(value));
    after.slice(1).forEach(({ index }, i) => expect(index).toBe(after[i]!.index + 1));
  }
});

test('band thins long category lists evenly', () => {
  const names = Array.from({ length: 30 }, (_, i) => `c${i}`);
  expect(labels(band(names.slice(0, 4)), [-0.5, 3.5])).toEqual(['c0', 'c1', 'c2', 'c3']);
  expect(labels(band(names), [-0.5, 29.5]).slice(0, 3)).toEqual(['c0', 'c3', 'c6']);
  expect(labels(band(names.slice(0, 4)), [1e-15, 3 - 1e-15])).toEqual(['c0', 'c1', 'c2', 'c3']);
});

test('locale separates number and date formatter caches and validates time zones', () => {
  const loc = Locale.of('en-US', 'UTC');
  expect(loc.number().format(1234)).toBe('1,234');
  expect(loc.date({}).format(at('2026-03-01T00:00:00'))).toContain('2026');
  expect(Locale.of('en-US', 'Invalid/Zone').timeZone).toBe(Temporal.Now.timeZoneId());
});

test('linear stays distinct on zoomed large ranges and handles decimal fixed matches', () => {
  const zoomed = labels(linear(english), [1_000_000, 1_000_050], 5);
  expect(new Set(zoomed).size).toBe(zoomed.length);
  expect(labels(linear(english), [5, 5], 5)).toEqual(['5']);
  expect(
    matchDomains(
      [
        [0, 0.3],
        [0, 10],
      ],
      3,
      [true, false],
    )?.[0]!.domain[1],
  ).toBeCloseTo(0.3);
});

test('log guards degenerate domains, negative positions and logarithmic inside()', () => {
  const scale = log(english);
  expect(scale.domain!([0, 1], 5)).toEqual([1, 10]);
  expect(scale.domain!([10, 10], 5)).toEqual([1, 100]);
  expect(Number.isNaN(position(-5, [-10, -1], scale))).toBe(true);
  expect(inside(0.0001, [0.001, 1_000_000], scale)).toBe(false);
  expect(inside(0.001, [0.001, 1_000_000], scale)).toBe(true);
  expect(time(english).format(at('2026-03-01T10:00:00') + 125)).toContain('.125');
  expect(time(english).format(Number.NaN)).toBe('');
});
