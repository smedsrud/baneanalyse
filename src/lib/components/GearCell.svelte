<script lang="ts">
  /**
   * Gear inches i en tabellcelle. Hovedtallet er rollout-basert (meter per tråkk / π / 0,0254).
   * Trykk for en popup med begge konvensjonene: rollout-basert og 27-tommers (utveksling × 27″, som i gear-kalkulatorer).
   */
  let { front, rear, mpr, phys, estimated }: {
    front: number; rear: number;
    /** Meter per tråkk brukt i analysen (fra oppsettet eller anslått fra rundene). */
    mpr: number;
    /** Meter per tråkk fra klinge, tannhjul og omkrets (fysisk rollout), hvis omkretsen er kjent. */
    phys: number | null;
    /** Tannhjulet er anslått fra rundene og ikke satt av deg. */
    estimated: boolean;
  } = $props();

  const IN = Math.PI * 0.0254;
  const ratio = $derived(front / rear);
  const inRoll = $derived(mpr / IN);
  const in27 = $derived(ratio * 27);
  const physIn = $derived(phys ? phys / IN : null);
  const off = $derived(phys ? (mpr / phys - 1) * 100 : null);
  const f1 = (x: number) => x.toFixed(1).replace('.', ',');
  const f2 = (x: number) => x.toFixed(2).replace('.', ',');
  const f3 = (x: number) => x.toFixed(3).replace('.', ',');

  let open = $state(false);
  let root: HTMLSpanElement;
  let btn = $state<HTMLButtonElement>();
  let pop = $state<HTMLDivElement>();
  let pos = $state({ left: 0, top: 0 });
  /** Fast posisjon ut fra knappen, så tabellens rulling ikke klipper boblen. */
  $effect(() => {
    if (!open || !btn || !pop) return;
    const b = btn.getBoundingClientRect(), w = document.documentElement.clientWidth, h = window.innerHeight, pw = pop.offsetWidth, ph = pop.offsetHeight;
    const left = Math.min(Math.max(10, b.left + b.width / 2 - pw / 2), w - pw - 10);
    const top = b.bottom + 6 + ph > h - 10 ? Math.max(10, b.top - ph - 6) : b.bottom + 6;
    pos = { left, top };
  });
  function outside(e: PointerEvent) { if (open && root && !root.contains(e.target as Node)) open = false; }
  function key(e: KeyboardEvent) { if (e.key === 'Escape') open = false; }
</script>

<svelte:window onpointerdown={outside} onkeydown={key} onscroll={() => (open = false)} />

<span class="gc" bind:this={root}>
  <button type="button" class="val" bind:this={btn} aria-expanded={open} aria-haspopup="dialog" title="Vis gear inches etter begge konvensjonene"
    onclick={(e) => { e.stopPropagation(); open = !open; }}>{f1(inRoll)} in</button>
  {#if open}
    <div class="pop" role="dialog" aria-label="Gear inches" bind:this={pop} style:left="{pos.left}px" style:top="{pos.top}px" onclick={(e) => e.stopPropagation()} onkeydown={() => {}} tabindex="-1">
      <b>Gear inches</b>
      <dl>
        <dt>Gir</dt><dd>{estimated ? 'ca ' : ''}{front}/{rear} · {f3(ratio)} : 1</dd>
        <dt>Rollout-basert</dt><dd><strong>{f1(inRoll)} in</strong> · {f3(mpr)} m per tråkk</dd>
        <dt>27″-konvensjon</dt><dd><strong>{f1(in27)} in</strong> · utveksling × 27″</dd>
        {#if phys && physIn !== null}
          <dt>Fysisk rollout</dt><dd>{f1(physIn)} in · {f3(phys)} m (klinge og tannhjul × omkrets)</dd>
        {/if}
      </dl>
      <p>Rollout-basert er hva sykkelen faktisk ruller per tråkk. 27″-konvensjonen bruker en fast hjuldiameter og brukes i tabeller og gear-kalkulatorer, så den passer til tall fra andre.</p>
      {#if off !== null && Math.abs(off) >= 1}
        <p class="warn">Tallet i analysen avviker {f2(Math.abs(off)).replace(',00', '')} % fra fysisk rollout. {off > 0 ? 'Kadensen teller trolig for få tråkk (anslått fra rundene).' : 'Anslått fra rundene.'}</p>
      {/if}
    </div>
  {/if}
</span>

<style>
  .gc { display: inline-block; }
  .val { font: inherit; color: inherit; background: none; border: 0; padding: 2px 4px; margin: -2px -4px; border-radius: 6px; cursor: pointer; text-decoration: underline dotted; text-underline-offset: 3px; text-decoration-color: var(--text-secondary); }
  .val:hover { background: var(--grid-strong); }
  .val:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 1px; }
  .pop { position: fixed; z-index: 60; width: max-content; max-width: min(340px, 90vw); display: flex; flex-direction: column; gap: 6px; padding: 11px 14px; border-radius: 12px;
    background: var(--surface-1); border: 1px solid var(--grid-strong); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3); font-size: 13px; font-weight: 400; line-height: 1.45; color: var(--text-primary); text-align: left; white-space: normal; }
  .pop b { font-size: 12px; font-weight: 700; color: var(--text-secondary); }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; margin: 0; }
  dt { color: var(--text-secondary); }
  dd { margin: 0; }
  p { margin: 0; font-size: 12px; color: var(--text-secondary); }
  .warn { color: var(--brand-yellow); }
</style>
