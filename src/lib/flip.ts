import { crossfade, fade } from 'svelte/transition';
import { backOut } from 'svelte/easing';

/**
 * Felles overgang mellom skjermer: et element (f.eks. tiden på et F200-kort) flyr til samme element på neste skjerm
 * (den store tiden på F200-siden) og spretter litt forbi før det legger seg. Uten motpart: kort toning.
 */
const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const [send, receive] = crossfade({
  duration: reduce ? 0 : 650,
  easing: backOut,
  fallback: (node) => fade(node, { duration: reduce ? 0 : 150 }),
});
