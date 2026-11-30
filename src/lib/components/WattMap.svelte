<script lang="ts">
  import type { F200Report } from '../analysis';

  let { report }: { report: F200Report } = $props();
  const r = $derived(report);

  const W = 680, H = 230, padL = 44, padR = 14;
  const X_MAX = 260, X_MIN = -200;
  const iw = W - padL - padR;
  const xs = (x: number) => padL + ((X_MAX - x) / (X_MAX - X_MIN)) * iw;
  const cur = $derived((r.wattCurve ?? []).filter((q) => q.x <= X_MAX && q.x >= X_MIN));
  const ymax = $derived(Math.max(300, ...cur.flatMap((q) => [q.you, q.ideal ?? 0])) * 1.08);
  const y0 = 24, y1 = 196;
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
  const ticks = [250, 200, 150, 100, 50, 0, -50, -100, -150, -200];
  const wt = $derived([0, 500, 1000, 1500].filter((w) => w < ymax));
  const fade = $derived(r.fade);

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
  const atX = (x: number) => (x >= 0 ? `${Math.round(x)} m før start` : `${Math.round(-x)} m inn i 200m`);
</script>

{#if cur.length}
  <div class="wm">
    <svg viewBox="0 0 {W} {H}" role="img" aria-label="Watt langs banen, deg mot perfekt" onpointermove={onmove} onpointerleave={() => (hoverX = null)}>
      <text x={padL} y="12" class="cap">Watt langs banen <tspan class="dim">(deg mot perfekt)</tspan></text>
      {#each wt as w}
        <line x1={padL} x2={W - padR} y1={ys(w)} y2={ys(w)} class="grid" />
        <text x={padL - 6} y={ys(w) + 3} class="tick" text-anchor="end">{w}</text>
      {/each}
      {#if fade}
        <rect x={xs(fade.fromX)} y={y0} width={Math.max(0, xs(-200) - xs(fade.fromX))} height={y1 - y0} class="fadezone" />
        <line x1={padL} x2={W - padR} y1={ys(fade.holdW)} y2={ys(fade.holdW)} class="hold" />
        <text x={xs(fade.fromX) + 4} y={ys(fade.holdW) - 4} class="mark">Beste 10 s: {Math.round(fade.holdW)} W</text>
      {/if}
      <line x1={xs(0)} y1={y0} x2={xs(0)} y2={y1} class="start" />
      <text x={xs(0) + 4} y={y1 - 4} class="mark">Start</text>
      <path d={path('ideal')} class="ideal" />
      <path d={path('you')} class="you" />
      {#each ticks as t}<text x={xs(t)} y={y1 + 14} class="tick" text-anchor="middle">{t}</text>{/each}
      <text x={W - padR} y={H - 2} class="tick" text-anchor="end">meter før start (negativt = inne i 200m)</text>
      {#if hover}<line x1={xs(hover.x)} y1={y0} x2={xs(hover.x)} y2={y1} class="cursor" />{/if}
    </svg>
    <div class="legend"><span><i class="sw you"></i>Deg</span><span><i class="sw ideal"></i>Perfekt</span><span><i class="sw hz"></i>Etter beste 10 s</span></div>
    <p class="read">
      {#if hover}
        <b>{atX(hover.x)}</b> ({r.placeAt(hover.x)}): du {Math.round(hover.you)} W{#if hover.ideal !== null}, perfekt {Math.round(hover.ideal)} W{/if}.
      {:else}
        Hold markøren over figuren for watt. Den stiplede linjen er det modellen mener er best. Det skraverte feltet er etter beste 10 s: der kan du se hvor mye watten faller.
      {/if}
    </p>
  </div>
{/if}

<style>
  .wm { margin: 10px 0 4px; }
  svg { width: 100%; height: auto; display: block; touch-action: pan-y; }
  .cap { font-size: 12px; font-weight: 600; fill: var(--text-primary, currentColor); }
  .dim { font-weight: 400; fill: var(--text-secondary); }
  .grid { stroke: var(--grid); stroke-width: 1; }
  .fadezone { fill: var(--status-warn); opacity: 0.12; }
  .hold { stroke: var(--status-warn); stroke-width: 1.5; stroke-dasharray: 4 3; }
  .ideal { fill: none; stroke: var(--text-secondary); stroke-width: 2; stroke-dasharray: 5 3; }
  .you { fill: none; stroke: var(--series-1); stroke-width: 2.5; }
  .start { stroke: var(--text-secondary); stroke-width: 1; stroke-dasharray: 2 3; }
  .mark { font-size: 11px; fill: var(--text-secondary); }
  .tick { font-size: 10px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .cursor { stroke: var(--text-primary, currentColor); stroke-width: 1; opacity: 0.5; }
  .legend { display: flex; gap: 14px; font-size: 12px; color: var(--text-secondary); margin: 2px 0 0 4px; flex-wrap: wrap; }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .sw { display: inline-block; width: 14px; height: 0; border-top: 3px solid var(--series-1); }
  .sw.ideal { border-top: 2px dashed var(--text-secondary); }
  .sw.hz { height: 8px; border: 0; background: var(--status-warn); opacity: 0.3; border-radius: 2px; }
  .read { margin: 6px 0 0 4px; font-size: 13px; color: var(--text-secondary); min-height: 2.6em; line-height: 1.4; }
  .read b { color: var(--text-primary, currentColor); }
</style>
