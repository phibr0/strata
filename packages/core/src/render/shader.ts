import type { SeriesRenderer } from '../series/renderer.ts';
import common from './common.wgsl';
import morphing from './morphing.wgsl';
import solid from '../primitives/solid.wgsl';
import steady from './steady.wgsl';

export function program(to: SeriesRenderer, origin: SeriesRenderer | null, layer: number): string {
  const { primitive, mark, fill = solid } = to.layers[layer]!;
  const parts = [common, primitive, fill, mark];
  return [...parts, ...(origin ? [renamed(origin.layers[layer]!.mark), morphing] : [steady])].join('\n');
}

/** Renames what the code declares and moves its buffers, so two chart types fit into one program. */
function renamed(mark: string): string {
  const names = [...mark.matchAll(/\b(?:fn|const|struct|var<storage, ?read>) ?(\w+)/g)].map(
    ([, name]) => name,
  );
  const moved = mark.replace(/@binding\((\d)\)/g, (_, binding) => `@binding(${Number(binding) + 1})`);
  return names.length === 0
    ? moved
    : moved.replace(new RegExp(`(?<!\\.)\\b(${names.join('|')})\\b`, 'g'), 'from_$1');
}

export function canMorph(a: SeriesRenderer, b: SeriesRenderer): boolean {
  return (
    a.layers.length === b.layers.length &&
    a.layers.every(({ primitive }, i) => primitive === b.layers[i]!.primitive)
  );
}
