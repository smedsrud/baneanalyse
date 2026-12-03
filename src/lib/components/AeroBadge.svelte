<script lang="ts">
  /**
   * Lite merke ved CdA/Crr: «i» (gjenstår å teste) med en kort oppskrift, eller et «bekreftet»-segl når en test er bekreftet.
   * Trykk eller hold over for teksten. Lukkes ved trykk utenfor eller Esc.
   */
  let { verified, text }: { verified: boolean; text: string } = $props();
  let open = $state(false);
  let root: HTMLSpanElement;
  let pop = $state<HTMLSpanElement>();
  /** Skyv boblen inn hvis den havner utenfor skjermkanten. */
  let shift = $state(0);
  $effect(() => {
    if (!open || !pop) { shift = 0; return; }
    const r = pop.getBoundingClientRect(), w = document.documentElement.clientWidth;
    shift = r.left < 10 ? 10 - r.left : r.right > w - 10 ? w - 10 - r.right : 0;
  });
  function outside(e: PointerEvent) { if (open && root && !root.contains(e.target as Node)) open = false; }
  function key(e: KeyboardEvent) { if (e.key === 'Escape') open = false; }
</script>

<svelte:window onpointerdown={outside} onkeydown={key} />

<span class="ab" bind:this={root} role="presentation" onpointerenter={(e) => { if (e.pointerType === 'mouse') open = true; }} onpointerleave={(e) => { if (e.pointerType === 'mouse') open = false; }}>
  <button type="button" class="ic" class:ok={verified} aria-label={verified ? 'Bekreftet med test' : 'Ikke testet ennå'} aria-expanded={open}
    onclick={(e) => { e.stopPropagation(); open = !open; }}>
    {#if verified}
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path class="seal" d="M12 1.8l2.4 1.8 3-.3 1 2.8 2.6 1.6-.8 2.9 1.2 2.8-2.3 1.9-.3 3-2.9.7-1.8 2.4-2.8-1.1-2.8 1.1-1.8-2.4-2.9-.7-.3-3-2.3-1.9 1.2-2.8-.8-2.9 2.6-1.6 1-2.8 3 .3z" /><path class="chk" d="M7.8 12.3l2.9 2.9 5.5-5.8" /></svg>
    {:else}
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle class="ring" cx="12" cy="12" r="9.2" /><circle class="dot" cx="12" cy="7.6" r="1.35" /><path class="bar" d="M12 11v6" /></svg>
    {/if}
  </button>
  {#if open}
    <span class="pop" role="tooltip" bind:this={pop} style:translate="{shift}px 0"><b>{verified ? 'Bekreftet' : 'Gjenstår'}</b>{text}</span>
  {/if}
</span>

<style>
  .ab { position: relative; display: inline-flex; vertical-align: middle; margin-left: 4px; }
  .ic { display: inline-grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 0; background: none; cursor: pointer; border-radius: 50%; }
  .ic:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 1px; }
  .ring { fill: none; stroke: var(--brand-yellow); stroke-width: 1.8; }
  .dot { fill: var(--brand-yellow); }
  .bar { stroke: var(--brand-yellow); stroke-width: 2.2; stroke-linecap: round; }
  .seal { fill: #3fae5a; }
  .chk { fill: none; stroke: #fff; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
  .pop { position: absolute; z-index: 30; top: calc(100% + 6px); left: 50%; transform: translateX(-50%); width: max-content; max-width: min(270px, 80vw);
    display: flex; flex-direction: column; gap: 3px; padding: 9px 12px; border-radius: 10px; background: var(--surface-1); border: 1px solid var(--grid-strong);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25); font-size: 13px; font-weight: 400; line-height: 1.45; color: var(--text-primary); text-align: left; white-space: normal; }
  .pop b { font-size: 12px; font-weight: 700; color: var(--text-secondary); }
</style>
