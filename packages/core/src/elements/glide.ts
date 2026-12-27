/** Whether the reader prefers less motion. A server, which loads this too, cannot know. */
export const still: { readonly matches: boolean } = globalThis.matchMedia?.(
  '(prefers-reduced-motion: reduce)',
) ?? { matches: true };

/** Everything that moves together shares this timing. */
export function glide(element: Element, keyframes: Keyframe[]): Animation | null {
  return still.matches ? null : element.animate(keyframes, { duration: 300, easing: 'ease-in-out' });
}
