<script lang="ts">
  /**
   * Stoppeklokke under analysen, i LCD-stil (sjusegment i SVG, ingen fontfil), som teller opp med tusendeler.
   * Mens den går, er sifrene CSS-animasjoner (striper med 0–9 som glir, som en kilometerteller). De drives av
   * nettleserens egen animasjonstråd, så klokka går jevnt selv når analysen holder JavaScript opptatt.
   * finalMs: analysen er ferdig, klokka står på den målte tiden.
   * mode: 'overlay' = over siden du står på (du blir der), 'page' = mellomside før en ny side.
   * variant (overlay): a = gjennomsiktig, b = 10 % mørkt, c = mørkt og uskarpt (Innstillinger).
   */
  import { fade } from 'svelte/transition';
  let { label, sub = '', mode = 'overlay', variant = 'b', finalMs = null }: {
    label: string; sub?: string; mode?: 'overlay' | 'page'; variant?: 'a' | 'b' | 'c'; finalMs?: number | null;
  } = $props();

  // Sjusegment: a øverst, b/c høyre, d nederst, e/f venstre, g midten. Siffer 10 × 18 i en celle på 12 × 20.
  const SEG: Record<string, string> = {
    a: '1.5,0.8 8.5,0.8 7.3,2.2 2.7,2.2', d: '2.7,15.8 7.3,15.8 8.5,17.2 1.5,17.2',
    g: '2.2,9 3.2,8.1 6.8,8.1 7.8,9 6.8,9.9 3.2,9.9',
    f: '0.8,1.5 2.2,2.7 2.2,7.6 1.2,8.5 0.8,8.1', b: '9.2,1.5 9.2,8.1 8.8,8.5 7.8,7.6 7.8,2.7',
    e: '0.8,9.9 1.2,9.5 2.2,10.4 2.2,15.3 0.8,16.5', c: '9.2,9.9 9.2,16.5 7.8,15.3 7.8,10.4 8.8,9.5',
  };
  const ON: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg' };
  const DIGITS = '0123456789';
  /** Kolonnene: sekunder, punktum, tideler, hundredeler, tusendeler. Varighet per hel omdreining av stripa (ms). */
  const COLS: { per: number }[] = [{ per: 10000 }, { per: 1000 }, { per: 100 }, { per: 10 }];
  const fin = $derived(finalMs === null ? null : [Math.floor(finalMs / 1000) % 10, Math.floor(finalMs / 100) % 10, Math.floor(finalMs / 10) % 10, Math.floor(finalMs) % 10].map(String));
</script>

{#snippet digit(c: string)}
  <svg viewBox="-1 -1 12 20" class="dg" aria-hidden="true">{#each Object.entries(SEG) as [k, pts] (k)}<polygon points={pts} class:on={ON[c]?.includes(k)} />{/each}</svg>
{/snippet}

<div class="ov {mode} {variant}" role="progressbar" aria-label={label} out:fade={{ duration: mode === 'overlay' ? 250 : 0 }}>
  <div class="box">
    <div class="clock" aria-hidden="true">
      {#each COLS as c, i (i)}
        {#if i === 1}<svg viewBox="0 -1 4 20" class="dot"><rect x="0.8" y="15.4" width="1.9" height="1.9" class="on" /></svg>{/if}
        <span class="col">
          {#if fin}{@render digit(fin[i])}
          {:else}<span class="strip" style:animation-duration="{c.per}ms">{#each DIGITS as d (d)}{@render digit(d)}{/each}</span>{/if}
        </span>
      {/each}
    </div>
    <div class="txt"><b>{label}</b><small>{sub}</small></div>
  </div>
</div>

<style>
  .ov { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; pointer-events: all; }
  .ov.overlay.b { background: rgb(0 0 0 / 0.1); }
  .ov.overlay.c { background: rgb(0 0 0 / 0.1); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); }
  .ov.page { background: var(--surface-1); }
  .box { display: flex; flex-direction: column; align-items: center; gap: 12px; }
  .clock { display: flex; align-items: flex-start; --h: 64px; filter: drop-shadow(0 0 2px rgb(255 255 255 / 0.35)) drop-shadow(0 1px 8px rgb(0 0 0 / 0.5)); }
  .col { display: block; width: calc(var(--h) * 0.6); height: var(--h); overflow: hidden; }
  .dg { display: block; width: calc(var(--h) * 0.6); height: var(--h); }
  .dot { display: block; width: calc(var(--h) * 0.2); height: var(--h); }
  /* Stripa med 0–9 glir opp ett siffer om gangen; bare transform, så nettleseren kan animere den uten JavaScript */
  .strip { display: block; animation: run linear infinite; animation-timing-function: steps(10, end); will-change: transform; }
  @keyframes run { from { transform: translateY(0); } to { transform: translateY(calc(var(--h) * -10)); } }
  polygon, rect { fill: rgb(255 255 255 / 0.07); }
  .on { fill: #fff; }
  .txt { display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; color: #fff; text-shadow: 0 1px 6px rgb(0 0 0 / 0.6); }
  .txt b { font-size: 13px; font-weight: 800; font-style: italic; letter-spacing: 0.04em; text-transform: uppercase; }
  .txt small { min-height: 1.3em; font-size: 12px; opacity: 0.8; }
  .ov.page .txt small { color: var(--text-secondary); opacity: 1; }
</style>
