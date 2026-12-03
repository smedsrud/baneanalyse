<script lang="ts">
  /**
   * Kraftkurven: beste snittwatt over hver varighet (5 s til 20 min), logaritmisk tidsakse.
   * Bane heltrukken, inne stiplet (referanse), CP som vannrett strek. Hold over et punkt for tall.
   */
  import { DURATIONS, durLabel } from '../profile';
  let { track, indoor, cp = null }: {
    track: Record<number, number>; indoor: Record<number, number>; cp?: number | null;
  } = $props();

  const W = 440, H = 230, padL = 40, padR = 10, padT = 12, padB = 26;
  const iw = W - padL - padR, ih = H - padT - padB;
  const lx = (d: number) => padL + ((Math.log(d) - Math.log(5)) / (Math.log(1200) - Math.log(5))) * iw;
  const vals = $derived([...Object.values(track), ...Object.values(indoor), cp ?? 0].filter((x) => x > 0));
  const yMax = $derived(Math.ceil(Math.max(200, ...vals) / 200) * 200);
  const ly = (w: number) => padT + ih - (w / yMax) * ih;
  const path = (c: Record<number, number>) => DURATIONS.filter((d) => c[d]).map((d, i) => `${i ? 'L' : 'M'}${lx(d).toFixed(1)} ${ly(c[d]).toFixed(1)}`).join(' ');
  const yTicks = $derived(Array.from({ length: yMax / 200 + 1 }, (_, i) => i * 200));
  const hasIn = $derived(Object.keys(indoor).length > 0);
  let hover = $state<number | null>(null);
</script>

<figure class="pc">
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="Kraftkurve: beste watt over varighet">
    {#each yTicks as t (t)}
      <line x1={padL} x2={W - padR} y1={ly(t)} y2={ly(t)} class="grid" />
      <text x={padL - 6} y={ly(t) + 4} class="tick" text-anchor="end">{t}</text>
    {/each}
    {#each DURATIONS.filter((d) => d !== 10 && d !== 720) as d (d)}
      <text x={lx(d)} y={H - 10} class="tick" text-anchor={d === 1200 ? 'end' : 'middle'}>{d < 60 ? `${d}s` : `${d / 60}m`}</text>
    {/each}
    {#if cp}
      <line x1={padL} x2={W - padR} y1={ly(cp)} y2={ly(cp)} class="cp" />
      <text x={W - padR - 4} y={ly(cp) - 5} class="cpl" text-anchor="end">CP {cp} W</text>
    {/if}
    {#if hasIn}<path d={path(indoor)} class="in" />{/if}
    <path d={path(track)} class="tr" />
    {#each DURATIONS as d (d)}
      {#if track[d]}<circle cx={lx(d)} cy={ly(track[d])} r="4.5" class="dot" />{/if}
      {#if indoor[d]}<circle cx={lx(d)} cy={ly(indoor[d])} r="3.5" class="dotin" />{/if}
      <rect x={lx(d) - 18} y={padT} width="36" height={ih} class="hit" role="presentation" onpointerenter={() => (hover = d)} onpointerleave={() => (hover = null)} />
    {/each}
    {#if hover !== null}<line x1={lx(hover)} x2={lx(hover)} y1={padT} y2={padT + ih} class="xh" />{/if}
  </svg>
  {#if hover !== null}
    <div class="tip"><b>{durLabel(hover)}</b>{#if track[hover]}<span>Bane: {track[hover]} W</span>{/if}{#if indoor[hover]}<span>Inne: {indoor[hover]} W</span>{/if}</div>
  {/if}
  {#if hasIn || cp}
    <figcaption class="legend">
      <span><i class="sw tr"></i>Bane</span>
      {#if hasIn}<span><i class="sw in"></i>Inne (referanse)</span>{/if}
      {#if cp}<span><i class="sw cp"></i>CP</span>{/if}
    </figcaption>
  {/if}
</figure>

<style>
  .pc { position: relative; margin: 12px 0 0; }
  svg { width: 100%; height: auto; display: block; overflow: visible; }
  .grid { stroke: var(--grid); stroke-width: 1; }
  .tick { font-size: 12px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .tr { fill: none; stroke: var(--series-1); stroke-width: 2.5; stroke-linejoin: round; }
  .in { fill: none; stroke: var(--text-secondary); stroke-width: 2; stroke-dasharray: 5 4; }
  .dot { fill: var(--series-1); stroke: var(--surface-1); stroke-width: 2; }
  .dotin { fill: var(--surface-1); stroke: var(--text-secondary); stroke-width: 1.5; }
  .cp { stroke: var(--text-secondary); stroke-width: 1.2; stroke-dasharray: 2 4; }
  .cpl { font-size: 11px; fill: var(--text-secondary); }
  .hit { fill: transparent; }
  .xh { stroke: var(--grid-strong); stroke-width: 1; }
  .tip { position: absolute; top: 6px; left: 50%; transform: translateX(-50%); display: flex; gap: 10px; align-items: baseline; padding: 5px 10px; border-radius: 8px; background: var(--surface-1); border: 1px solid var(--grid-strong); font-size: 12px; white-space: nowrap; pointer-events: none; }
  .legend { display: flex; gap: 14px; justify-content: center; margin-top: 4px; font-size: 12px; color: var(--text-secondary); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .sw { display: inline-block; width: 16px; height: 0; border-top: 2.5px solid var(--series-1); }
  .sw.in { border-top: 2px dashed var(--text-secondary); }
  .sw.cp { border-top: 1.5px dotted var(--text-secondary); }
</style>
