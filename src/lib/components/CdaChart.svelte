<script lang="ts">
  /**
   * CdA per jevn runde gjennom dagen, med stillingene (sammenhengende runder med lik CdA) som vannrette streker.
   * x er runder etter hverandre, bolk for bolk (pausene tas ut). Rundene står som bokser øverst, nummerert over hele dagen
   * som i dagsgrafen. Tegnes 1:1 som dagsgrafen.
   */
  import type { CdaLap, Stance } from '../profile';
  let { laps, stances, lapCount, sel = null }: {
    laps: CdaLap[];
    stances: Stance[];
    /** Antall runder per bolk (indeks = bolk), for å legge bolkene etter hverandre. */
    lapCount: number[];
    /** Stilling som er uthevet (indeks i stances). */
    sel?: number | null;
  } = $props();

  let cw = $state(680);
  const W = $derived(Math.max(300, Math.round(cw)));
  const padL = 44, padR = 44, GAP = 3;
  const iw = $derived(W - padL - padR);

  /** Bare bolker med målte runder; hver bolk får plass etter antall runder, med litt luft mellom. */
  const used = $derived([...new Set(laps.map((l) => l.block))].sort((a, b) => a - b));
  const offs = $derived.by(() => { const o = new Map<number, number>(); let x = 0; for (const b of used) { o.set(b, x); x += (lapCount[b] ?? 0) + GAP; } return { o, total: Math.max(1, x - GAP) }; });
  /** Runderaden øverst (med «Bolk N» over når det er flere bolker), så grafen. */
  const gt = $derived(used.length > 1 ? 16 : 0);
  const r0 = $derived(2 + gt), r1 = $derived(18 + gt), y0 = $derived(30 + gt), y1 = $derived(212 + gt), H = $derived(222 + gt);
  /** Rundenummer over hele dagen, som i dagsgrafen. */
  const dayLap = (block: number, lap: number) => lapCount.slice(0, block).reduce((a, n) => a + n, 0) + lap;
  const xs = (block: number, lap: number) => padL + (((offs.o.get(block) ?? 0) + lap - 0.5) / offs.total) * iw;
  const range = $derived.by(() => {
    const v = laps.map((l) => l.cda);
    let lo = Math.floor((Math.min(...v) - 0.005) / 0.05) * 0.05, hi = Math.ceil((Math.max(...v) + 0.005) / 0.05) * 0.05;
    if (hi - lo < 0.1) { const m = (hi + lo) / 2; lo = Math.floor((m - 0.05) / 0.05) * 0.05; hi = lo + 0.1; }
    return { lo, hi };
  });
  const ys = (c: number) => y1 - ((c - range.lo) / (range.hi - range.lo)) * (y1 - y0);
  const ticksY = $derived.by(() => { const o: number[] = []; for (let v = range.lo; v <= range.hi + 1e-6; v += 0.05) o.push(Math.round(v * 100) / 100); return o; });
  const boxes = $derived(used.flatMap((b) => Array.from({ length: lapCount[b] ?? 0 }, (_, k) => ({ b, l: k + 1 }))));
  const boxW = $derived(iw / offs.total);
  const nb = (v: number, d = 2) => v.toFixed(d).replace('.', ',');
  const inSel = (l: CdaLap) => sel !== null && stances[sel] && stances[sel].block === l.block && l.lap >= stances[sel].from && l.lap <= stances[sel].to;

  let hover = $state<CdaLap | null>(null);
  function onmove(e: PointerEvent) {
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best: CdaLap | null = null, d = Infinity;
    for (const l of laps) { const dd = Math.abs(xs(l.block, l.lap) - px); if (dd < d) { d = dd; best = l; } }
    hover = d < 24 ? best : null;
  }
</script>

<figure class="cc" bind:clientWidth={cw}>
  <svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="CdA per runde" onpointermove={onmove} onpointerleave={() => (hover = null)}>
    {#each ticksY as t (t)}
      <line x1={padL} x2={W - padR} y1={ys(t)} y2={ys(t)} class="grid" />
      <text x={padL - 6} y={ys(t) + 3} class="tick" text-anchor="end">{nb(t)}</text>
    {/each}
    {#each used as b, i (b)}
      {#if i > 0}{@const x = padL + (((offs.o.get(b) ?? 0) - GAP / 2) / offs.total) * iw}<line x1={x} x2={x} y1={y0} y2={y1} class="sep" />{/if}
      {#if used.length > 1}<text x={xs(b, 1) - boxW / 2} y={r0 - 5} class="tick">Bolk {b + 1}</text>{/if}
    {/each}
    <text x={padL - 6} y={(r0 + r1) / 2 + 4} class="tick" text-anchor="end">Runde</text>
    {#each boxes as x (x.b + '-' + x.l)}
      {@const n = String(dayLap(x.b, x.l))}
      {@const on = laps.some((l) => l.block === x.b && l.lap === x.l)}
      <rect x={xs(x.b, x.l) - boxW / 2 + 0.5} y={r0} width={Math.max(1, boxW - 1)} height={r1 - r0} rx="2" class="lapb" class:off={!on} class:cur={hover?.block === x.b && hover?.lap === x.l} class:sel={sel !== null && !!stances[sel] && stances[sel].block === x.b && x.l >= stances[sel].from && x.l <= stances[sel].to} />
      {#if boxW > n.length * 7 + 6}<text x={xs(x.b, x.l)} y={(r0 + r1) / 2 + 4} class="lapn" text-anchor="middle">{n}</text>{/if}
    {/each}
    {#each laps as l (l.block + '-' + l.lap)}
      <circle cx={xs(l.block, l.lap)} cy={ys(l.cda)} r={hover === l ? 5 : 4} class="pt" class:dim={sel !== null && !inSel(l)} />
    {/each}
    {#each stances as s, k (k)}
      {@const xa = xs(s.block, s.from) - 4}
      {@const xb = xs(s.block, s.to) + 4}
      <line x1={xa} x2={xb} y1={ys(s.cda)} y2={ys(s.cda)} class="st" class:dim={sel !== null && sel !== k} />
      <text x={xb + 5} y={ys(s.cda) + 4} class="sl" class:dim={sel !== null && sel !== k}>{nb(s.cda)}</text>
    {/each}
    {#if hover}<line x1={xs(hover.block, hover.lap)} x2={xs(hover.block, hover.lap)} y1={y0} y2={y1} class="cursor" />{/if}
  </svg>
  <p class="read">
    {#if hover}<b>Runde {dayLap(hover.block, hover.lap)}</b> · CdA {nb(hover.cda, 3)} · {nb(hover.kmh, 1)} km/t · {hover.w} W{/if}
  </p>
</figure>

<style>
  .cc { margin: 10px 0 6px; }
  svg { display: block; max-width: 100%; touch-action: pan-y; }
  .grid { stroke: var(--grid); stroke-width: 1; }
  .sep { stroke: var(--grid-strong); stroke-width: 1; stroke-dasharray: 2 3; }
  .tick { font-size: 11px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .lapb { fill: var(--grid-strong); opacity: 0.55; }
  .lapb.off { opacity: 0.2; }
  .lapb.cur { opacity: 1; }
  .lapb.sel { fill: var(--brand-cyan); opacity: 0.7; }
  .lapn { font-size: 10px; fill: var(--text-primary); pointer-events: none; font-variant-numeric: tabular-nums; }
  .pt { fill: var(--text-secondary); stroke: var(--surface-1); stroke-width: 2; opacity: 0.75; }
  .st { stroke: var(--series-1); stroke-width: 2.5; stroke-linecap: round; }
  .sl { font-size: 12px; font-weight: 600; fill: var(--text-primary); font-variant-numeric: tabular-nums; }
  .dim { opacity: 0.25; }
  .cursor { stroke: var(--text-primary); stroke-width: 1; opacity: 0.45; pointer-events: none; }
  .read { margin: 6px 0 0 4px; font-size: 13px; color: var(--text-secondary); min-height: 1.4em; }
  .read b { color: var(--text-primary); }
</style>
