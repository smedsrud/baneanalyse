<script module lang="ts">
  import type { Snippet } from 'svelte';
  export interface Slide { key: string; label: string; body: Snippet }
</script>

<script lang="ts">
  import { fade } from 'svelte/transition';
  /**
   * Visualiseringer som lysbilder:
   * - smal skjerm (mobil): sveip mellom dem, med prikker og faner som følger med
   * - middels: faner
   * - bred: alle ved siden av hverandre
   */
  let { slides, swipeMax = 700, gridMin = 1440 }: { slides: Slide[]; swipeMax?: number; gridMin?: number } = $props();
  let w = $state(0);
  const mode = $derived(slides.length > 1 && w >= gridMin ? 'grid' : w < swipeMax ? 'swipe' : 'tabs');
  let idx = $state(0);
  let scroller = $state<HTMLDivElement | null>(null);
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function onScroll() {
    if (scroller) idx = Math.min(slides.length - 1, Math.max(0, Math.round(scroller.scrollLeft / scroller.clientWidth)));
  }
  function go(i: number) {
    idx = i;
    scroller?.scrollTo({ left: i * scroller.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(Math.min(slides.length - 1, idx + 1)); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(Math.max(0, idx - 1)); }
  }
  // Når modus byttes til sveip: vis samme bilde som valgt fane
  $effect(() => { if (mode === 'swipe' && scroller) scroller.scrollLeft = idx * scroller.clientWidth; });
</script>

<div class="slides m-{mode}" bind:clientWidth={w}>
  {#if mode !== 'grid' && slides.length > 1}
    <div class="tabs" role="tablist" aria-label="Visning" tabindex="-1" onkeydown={key}>
      {#each slides as s, i (s.key)}
        <button role="tab" aria-selected={i === idx} class:sel={i === idx} tabindex={i === idx ? 0 : -1} onclick={() => go(i)}>{s.label}</button>
      {/each}
    </div>
  {/if}

  {#if mode === 'swipe'}
    <div class="strip" bind:this={scroller} onscroll={onScroll}>
      {#each slides as s, i (s.key)}
        <div class="slide" role="tabpanel" aria-label={s.label} aria-hidden={i !== idx}>{@render s.body()}</div>
      {/each}
    </div>
    {#if slides.length > 1}
      <div class="dots" aria-hidden="true">
        {#each slides as s, i (s.key)}<button tabindex="-1" class:on={i === idx} onclick={() => go(i)} aria-label={s.label}></button>{/each}
      </div>
    {/if}
  {:else if mode === 'tabs'}
    {#key idx}
      <div class="panel" role="tabpanel" in:fade={{ duration: reduce ? 0 : 160 }}>{@render slides[Math.min(idx, slides.length - 1)].body()}</div>
    {/key}
  {:else}
    <div class="grid" style:--n={slides.length}>
      {#each slides as s (s.key)}
        <section><h4>{s.label}</h4>{@render s.body()}</section>
      {/each}
    </div>
  {/if}
</div>

<style>
  .slides { min-width: 0; }
  .tabs { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; margin-bottom: 8px; }
  .tabs button { flex: none; padding: 6px 14px; border-radius: 999px; font-size: 13px; }
  .tabs button.sel { background: var(--brand-ink); color: var(--brand-cream); border-color: var(--brand-ink); }
  @media (prefers-color-scheme: dark) { .tabs button.sel { background: var(--brand-cream); color: var(--brand-ink); border-color: var(--brand-cream); } }

  .strip { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; overscroll-behavior-x: contain; }
  .strip::-webkit-scrollbar { display: none; }
  .slide { flex: 0 0 100%; min-width: 0; scroll-snap-align: start; scroll-snap-stop: always; box-sizing: border-box; padding: 0 2px; }
  /* Grafene lar nettleseren ta sveipet sidelengs */
  .strip :global(svg) { touch-action: pan-x pan-y; }
  .dots { display: flex; justify-content: center; gap: 8px; margin-top: 10px; }
  .dots button { width: 8px; height: 8px; padding: 0; border-radius: 50%; border: 0; background: var(--grid-strong); }
  .dots button.on { background: var(--text-primary); width: 22px; border-radius: 4px; }

  .panel { max-width: 1000px; margin: 0 auto; }
  .grid { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 14px; }
  .grid section { min-width: 0; border: 1px solid var(--grid); border-radius: 12px; padding: 10px 12px; }
  .grid h4 { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.04em; }
</style>
