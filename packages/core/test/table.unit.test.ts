import { describe, expect, test } from 'vite-plus/test';
import { BLOCK, Table } from '../src/data/table.ts';

const ramp = (count: number, from = 0) => Float64Array.from({ length: count }, (_, i) => from + i);

describe('Table', () => {
  test('recognises numbers, times and categories', () => {
    const instants = [5, 9].map((time) => Temporal.Instant.fromEpochMilliseconds(time));
    const days = ['1970-01-02', '1970-01-03'].map((day) => Temporal.PlainDate.from(day));
    const table = Table.create({ n: [1, 2], t: instants, d: days, c: ['a', 'b'] });
    expect(['n', 't', 'd', 'c'].map((name) => table.column(name).kind)).toEqual([
      'number',
      'instant',
      'plain',
      'category',
    ]);
    expect(table.column('t').at(1)).toBe(9);
    expect(table.column('c').categories).toEqual(['a', 'b']);
  });

  test('gives a repeated category the same code', () => {
    const column = Table.create({ c: ['a', 'b', 'a'] }).column('c');
    expect([0, 1, 2].map((row) => column.at(row))).toEqual([0, 1, 0]);
  });

  test('drops the oldest rows once full, and keeps row numbers stable', () => {
    const table = Table.create({ x: ramp(1000) });
    table.append({ x: ramp(300, 1000) });
    expect(table.rows).toEqual([300, 1300]);
    expect(table.column('x').at(300)).toBe(300);
    expect(table.column('x').at(1299)).toBe(1299);
  });

  test('extents match a plain scan after wrapping many times', () => {
    const table = Table.create({ x: [], y: new Float32Array() }, { capacity: 3000 });
    const all: number[] = [];
    for (let batch = 0; batch < 40; batch++) {
      const y = Float32Array.from({ length: 217 }, (_, i) => Math.sin(batch * 217 + i) * (batch + 1));
      all.push(...y);
      table.append({ x: ramp(217, batch * 217), y });
    }
    const [start, end] = table.rows;
    for (const range of [
      [start, end],
      [start + 5, start + 40],
      [end - BLOCK - 3, end - 1],
    ] as const) {
      const expected = all.slice(...range);
      expect(table.column('y').extent(range)).toEqual([Math.min(...expected), Math.max(...expected)]);
    }
  });

  test('extents of long ranges match a plain scan, while old rows make room for new ones', () => {
    const table = Table.create({ x: [], y: new Float32Array() }, { capacity: 300_000 });
    const all = Float32Array.from({ length: 700_000 }, (_, i) =>
      i % 1000 === 7 ? NaN : Math.sin(i / 90_000) * 50 + Math.sin(i * 7) - 20,
    );
    const column = table.column('y');
    for (let from = 0; from < all.length; from += 140_000) {
      const y = all.subarray(from, from + 140_000);
      table.append({ x: ramp(y.length, from), y });
      const [start, end] = table.rows;
      for (const [first, last] of [
        [start, end],
        [start + 1, end - 1],
        [start + 70_000, end],
        [65_536 * Math.ceil(start / 65_536), end - 300],
      ] as const) {
        for (const above of [-Infinity, 0, 28]) {
          const seen = all.subarray(first, last).filter((value) => value > above);
          const expected =
            seen.length > 0
              ? [seen.reduce((a, b) => Math.min(a, b)), seen.reduce((a, b) => Math.max(a, b))]
              : null;
          expect(column.extent([first, last], above)).toEqual(expected);
        }
      }
    }
  });

  test('blocks match a plain scan in any order, while old rows make room for new ones', () => {
    const table = Table.create({ x: [], y: new Float32Array() }, { capacity: 20_000 });
    const all = Float32Array.from({ length: 90_000 }, (_, i) => Math.sin(i * 7) * (i % 5000));
    let seed = 1;
    const random = (limit: number) => (seed = (seed * 48_271) % 2_147_483_647) % limit;
    for (let from = 0; from < all.length; from += 1500) {
      const y = all.subarray(from, from + 1500);
      table.append({ x: ramp(y.length, from), y });
      const [first, last] = [Math.ceil(table.rows[0] / BLOCK), Math.floor(table.rows[1] / BLOCK)];
      for (let i = 0; i < 6 && first < last; i++) {
        const start = first + random(last - first);
        // The last block may be incomplete.
        const end = Math.min(table.rows[1], (start + 1 + random(last - start + 1)) * BLOCK - random(2) * 100);
        const read = (what: 'first' | 'lows' | 'highs') => {
          const target = new Float32Array(Math.ceil((end - start * BLOCK) / BLOCK));
          table.column('y').readBlocks(what, [start * BLOCK, end], target);
          return [...target];
        };
        const blocks = read('first').map((_, k) =>
          all.subarray((start + k) * BLOCK, Math.min(end, (start + k + 1) * BLOCK)),
        );
        expect(read('first')).toEqual(blocks.map((block) => block[0]));
        expect(read('lows')).toEqual(blocks.map((block) => Math.min(...block)));
        expect(read('highs')).toEqual(blocks.map((block) => Math.max(...block)));
      }
    }
  });

  test('reads across the seam of the ring in order', () => {
    const table = Table.create({ x: ramp(500) });
    for (let i = 1; i < 9; i++) table.append({ x: ramp(500, i * 500) });
    const target = new Float64Array(500);
    table.column('x').read(table.rows, target);
    expect(target).toEqual(ramp(500, 4000));
  });

  test('ignores missing values in extents', () => {
    const column = Table.create({ y: [Number.NaN, 3, Number.NaN, -1] }).column('y');
    expect(column.extent([0, 4])).toEqual([-1, 3]);
    expect(column.extent([0, 1])).toBeNull();
  });

  test('finds the first row at or after a value', () => {
    const table = Table.create({ x: [1, 3, 3, 7] });
    const find = (value: number) => table.column('x').lowerBound(value, table.rows);
    expect([0, 1, 2, 3, 8].map(find)).toEqual([0, 0, 1, 1, 4]);
  });

  test('a second reader sees appended rows without copying', async () => {
    const writer = Table.create({ x: [1] }, { capacity: 10 });
    const reader = Table.open(writer.handle);
    const changed = reader.changed(1);
    writer.append({ x: [2] });
    await changed;
    expect(reader.column('x').at(1)).toBe(2);
  });

  test('rejects uneven columns and unknown names', () => {
    const table = Table.create({ x: [1], y: [1] });
    expect(() => table.append({ x: [1, 2], y: [1] })).toThrow('same number of rows');
    expect(() => table.append({ x: [1] })).toThrow('every column');
    expect(() => table.column('z')).toThrow('Available: x, y');
  });

  test('keeps block summaries accurate when an append exceeds capacity', () => {
    const table = Table.create({ y: [1, 2] }, { capacity: 300 });
    const batch = Float64Array.from({ length: 400 }, () => 50);
    table.append({ y: batch });
    expect(table.column('y').extent(table.rows)).toEqual([50, 50]);
    expect(table.column('y').extent(table.rows, 60)).toBeNull();
  });
});
