<script lang="ts">
  /**
   * CdA på en skala med omtrentlige verdier for ulike stillinger (vindtunnel- og banemålinger), fra det som ikke er
   * mulig for et menneske på sykkel til det som er urimelig høyt. Stillingene dine som merker, beste i profilen stiplet.
   */
  let { marks, best = null }: { marks: { cda: number; label: string }[]; best?: number | null } = $props();

  const LO = 0.1, HI = 0.6;
  const BANDS = [
    { a: 0.1, b: 0.15, name: 'Urealistisk lavt', short: 'Urealistisk', out: true },
    { a: 0.15, b: 0.2, name: 'Elite forfølgelse og timerekord', short: 'Elite' },
    { a: 0.2, b: 0.25, name: 'God tempostilling', short: 'Tempo' },
    { a: 0.25, b: 0.3, name: 'Lav stilling i bøylen', short: 'Lav bøyle' },
    { a: 0.3, b: 0.36, name: 'Bøylen, albuene ut', short: 'Bøyle' },
    { a: 0.36, b: 0.5, name: 'Oppreist', short: 'Oppreist' },
    { a: 0.5, b: 0.6, name: 'Urealistisk høyt', short: 'Urealistisk', out: true },
  ];
  let cw = $state(680);
  const W = $derived(Math.max(300, Math.round(cw)));
  const padL = 12, padR = 12, H = 92, by0 = 34, by1 = 58;
  const xs = (c: number) => padL + ((Math.min(HI, Math.max(LO, c)) - LO) / (HI - LO)) * (W - padL - padR);
  const nb = (v: number) => v.toFixed(2).replace('.', ',');
  /** Merkene sortert, med etiketten flyttet opp en rad når den ville kollidert med forrige. */
  const placed = $derived.by(() => {
    const s = [...marks].sort((a, b) => a.cda - b.cda);
    let last = -Infinity, row = 0;
    return s.map((m) => { const x = xs(m.cda); row = x - last < 34 ? 1 - row : 0; last = x; return { ...m, x, row }; });
  });
</script>

<figure class="cs" bind:clientWidth={cw}>
  <svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="CdA mot typiske verdier">
    {#each BANDS as b, i (i)}
      {@const x0 = xs(b.a)}
      {@const x1 = xs(b.b)}
      <rect x={x0 + 1} y={by0} width={x1 - x0 - 2} height={by1 - by0} rx="3" class="band" class:out={b.out} style:opacity={b.out ? 1 : 0.35 + i * 0.1}><title>{b.name}: {nb(b.a)}–{nb(b.b)}</title></rect>
      {#if x1 - x0 > b.short.length * 6.2 + 6}<text x={(x0 + x1) / 2} y={by1 + 14} class="bl" text-anchor="middle">{b.short}</text>{/if}
      {#if i > 0 && x0 - xs(BANDS[i - 1].a) >= 30}<text x={x0} y={H - 2} class="tick" text-anchor="middle">{nb(b.a)}</text>{/if}
    {/each}
    <text x={xs(HI)} y={H - 2} class="tick" text-anchor="end">{nb(HI)}</text>
    {#if best !== null}<line x1={xs(best)} x2={xs(best)} y1={by0 - 4} y2={by1 + 4} class="best"><title>Beste stilling i profilen: {nb(best)}</title></line>{/if}
    {#each placed as m, k (k)}
      <line x1={m.x} x2={m.x} y1={by0 - 2 - m.row * 12} y2={by1} class="mk" />
      <text x={m.x} y={by0 - 6 - m.row * 12} class="ml" text-anchor="middle">{nb(m.cda)}</text>
    {/each}
  </svg>
</figure>

<style>
  .cs { margin: 8px 0 4px; }
  svg { display: block; max-width: 100%; }
  .band { fill: var(--grid-strong); }
  .band.out { fill: none; stroke: var(--grid-strong); stroke-dasharray: 3 3; }
  .bl { font-size: 11px; fill: var(--text-secondary); }
  .tick { font-size: 10px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .mk { stroke: var(--series-1); stroke-width: 2.5; stroke-linecap: round; }
  .ml { font-size: 11px; font-weight: 600; fill: var(--text-primary); font-variant-numeric: tabular-nums; }
  .best { stroke: var(--text-primary); stroke-width: 1.5; stroke-dasharray: 3 2; }
</style>
