<script lang="ts">
  import type { F200Report } from '../analysis';

  let { report }: { report: F200Report } = $props();
  const r = $derived(report);

  /** Bredden i piksler: tegnes 1:1 som dagsgrafen, så teksten har samme størrelse på mobil og desktop. */
  let cw = $state(680);
  const W = $derived(Math.max(300, Math.round(cw)));
  const H = 228, padL = 40, padR = 14;
  // Hele tilløpet fra du kommer inn på banen, til slutten av 200m
  const X_MAX = $derived(Math.max(260, Math.ceil(Math.max(0, ...(report.wattCurve ?? []).map((q) => q.x)) / 10) * 10));
  const X_MIN = -200;
  const iw = $derived(W - padL - padR);
  const xs = (x: number) => padL + ((X_MAX - x) / (X_MAX - X_MIN)) * iw;
  const cur = $derived((r.wattCurve ?? []).filter((q) => q.x <= X_MAX && q.x >= X_MIN));
  const ymax = $derived(Math.max(300, ...cur.flatMap((q) => [q.you, q.ideal ?? 0])) * 1.08);
  const y0 = 22, y1 = 194;
  const ys = (w: number) => y1 - (w / ymax) * (y1 - y0);
  const path = (k: 'you' | 'ideal') => {
    let d = '', pen = false;
    for (const q of cur) {
      const v = q[k];
      if (v === null) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${xs(q.x).toFixed(1)} ${ys(v).toFixed(1)} `;
      pen = true;
    }
    return d;
  };
  // Aksen: minus før start/mål, pluss inne i 200m
  const ticks = $derived.by(() => {
    const st = X_MAX - X_MIN > 520 ? 100 : 50;
    const out: number[] = [];
    for (let t = Math.floor(X_MAX / st) * st; t >= X_MIN; t -= st) out.push(t);
    return out;
  });
  const lab = (x: number) => (x > 0 ? `−${Math.round(x)}` : `${Math.round(-x)}`);
  const wt = $derived([0, 500, 1000, 1500].filter((w) => w < ymax));
  const b10 = $derived(r.best10);

  let hoverX = $state<number | null>(null);
  function onmove(e: PointerEvent) {
    const b = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width) * W;
    hoverX = Math.max(X_MIN, Math.min(X_MAX, X_MAX - ((px - padL) / iw) * (X_MAX - X_MIN)));
  }
  const hover = $derived.by(() => {
    if (hoverX === null) return null;
    let q = null as (typeof cur)[number] | null, d = Infinity;
    for (const c of cur) { const dd = Math.abs(c.x - hoverX); if (dd < d) { d = dd; q = c; } }
    return q;
  });
  const atX = (x: number) => (x >= 0 ? `−${Math.round(x)} m (før start/mål)` : `${Math.round(-x)} m inn i 200m`);
</script>

{#if cur.length}
  <div class="wm" bind:clientWidth={cw}>
    <p class="cap"><b>Watt langs banen</b> deg mot ideell innsats</p>
    <svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="Watt langs banen, deg mot ideell innsats" onpointermove={onmove} onpointerleave={() => (hoverX = null)}>
      {#each wt as w}
        <line x1={padL} x2={W - padR} y1={ys(w)} y2={ys(w)} class="grid" />
        <text x={padL - 6} y={ys(w) + 3} class="tick wt" text-anchor="end">{w}</text>
      {/each}
      <text x={padL - 6} y={y0 - 10} class="unit" text-anchor="end">W</text>
      {#if b10}
        {@const xa = xs(Math.min(X_MAX, b10.mFrom))}
        {@const xb = xs(Math.max(X_MIN, b10.mTo))}
        <rect x={xa} y={y0} width={Math.max(0, xb - xa)} height={y1 - y0} class="b10zone" />
        <line x1={xa} x2={xb} y1={ys(b10.w)} y2={ys(b10.w)} class="hold" />
        <text x={(xa + xb) / 2} y={y0 + 11} class="mark" text-anchor="middle">Beste 10 s: {Math.round(b10.w)} W</text>
      {/if}
      <line x1={xs(0)} y1={y0} x2={xs(0)} y2={y1} class="start" />
      <text x={xs(0) + 4} y={y1 - 4} class="mark">Start</text>
      <path d={path('ideal')} class="ideal" />
      <path d={path('you')} class="you" />
      {#each ticks as t}<text x={xs(t)} y={y1 + 14} class="tick" text-anchor="middle">{lab(t)}</text>{/each}
      <text x={W - padR} y={H - 2} class="tick" text-anchor="end">meter fra start (minus = før start/mål)</text>
      {#if hover}<line x1={xs(hover.x)} y1={y0} x2={xs(hover.x)} y2={y1} class="cursor" />{/if}
    </svg>
    <div class="legend"><span><i class="sw you"></i>Deg</span><span><i class="sw ideal"></i>Ideell innsats</span><span><i class="sw hz"></i>Beste 10 s (snitt)</span></div>
    <p class="read">
      {#if hover}
        <b>{atX(hover.x)}</b> ({r.placeAt(hover.x)}): du {Math.round(hover.you)} W{#if hover.ideal !== null}, ideell innsats {Math.round(hover.ideal)} W{/if}.
      {:else}
        Hold markøren over figuren for watt. Den stiplede linjen er ideell innsats fra modellen: watten trappes opp over et halvt sekund eller så, og faller jevnt med trettheten inne i 200m. Det skraverte feltet er dine beste 10 s, med snittet som strek.
      {/if}
    </p>
  </div>
{/if}

<style>
  .wm { margin: 4px 0 2px; }
  svg { display: block; max-width: 100%; touch-action: pan-y; }
  .cap { margin: 0 0 4px 4px; font-size: 13px; color: var(--text-secondary); }
  .cap b { color: var(--text-primary); }
  .grid { stroke: var(--grid); stroke-width: 1; }
  .b10zone { fill: var(--marker-10); opacity: 0.12; }
  .hold { stroke: var(--marker-10); stroke-width: 1.5; stroke-dasharray: 4 3; }
  .ideal { fill: none; stroke: var(--text-secondary); stroke-width: 2; stroke-dasharray: 5 3; }
  .you { fill: none; stroke: var(--series-7); stroke-width: 1.8; stroke-linejoin: round; }
  .start { stroke: var(--text-secondary); stroke-width: 1; stroke-dasharray: 2 3; }
  .mark { font-size: 11px; fill: var(--text-secondary); }
  .unit { font-size: 11px; font-weight: 600; fill: var(--series-7); }
  .tick.wt { fill: var(--series-7); }
  .tick { font-size: 11px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .cursor { stroke: var(--text-primary, currentColor); stroke-width: 1; opacity: 0.5; }
  .legend { display: flex; gap: 14px; font-size: 12px; color: var(--text-secondary); margin: 2px 0 0 4px; flex-wrap: wrap; }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .sw { display: inline-block; width: 16px; height: 0; border-top: 2px solid var(--series-7); }
  .sw.ideal { border-top: 2px dashed var(--text-secondary); }
  .sw.hz { height: 8px; border: 0; background: var(--marker-10); opacity: 0.35; border-radius: 2px; }
  .read { margin: 6px 0 0 4px; font-size: 13px; color: var(--text-secondary); min-height: 2.6em; line-height: 1.4; }
  .read b { color: var(--text-primary, currentColor); }
</style>
