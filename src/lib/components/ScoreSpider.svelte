<script lang="ts">
  import type { Score } from '../analysis';
  let { scores }: { scores: Score[] } = $props();

  const W = 340, H = 290, cx = W / 2, cy = H / 2 + 4, R = 98;
  const n = $derived(scores.length);
  const ang = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const pt = (i: number, v: number) => ({ x: cx + Math.cos(ang(i)) * R * (v / 100), y: cy + Math.sin(ang(i)) * R * (v / 100) });
  const poly = (vals: number[]) => vals.map((v, i) => { const p = pt(i, v); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ');
  let hover = $state<number | null>(null);
</script>

<div class="spider">
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="Utførelse mot perfekt, edderkoppdiagram">
    {#each [25, 50, 75] as ring}
      <polygon points={poly(scores.map(() => ring))} class="ring" />
    {/each}
    {#each scores as _, i}
      {@const e = pt(i, 100)}
      <line x1={cx} y1={cy} x2={e.x} y2={e.y} class="axis" />
    {/each}
    <polygon points={poly(scores.map(() => 100))} class="perfect" />
    <polygon points={poly(scores.map((s) => Math.max(3, s.value)))} class="you" />
    {#each scores as s, i}
      {@const p = pt(i, Math.max(3, s.value))}
      {@const l = pt(i, 122)}
      <circle cx={p.x} cy={p.y} r="4" class="dot" />
      <circle cx={p.x} cy={p.y} r="14" class="hit" role="presentation"
        onpointerenter={() => (hover = i)} onpointerleave={() => (hover = null)} />
      <text x={l.x} y={l.y - 5} class="lab" text-anchor={Math.abs(l.x - cx) < 8 ? 'middle' : l.x > cx ? 'start' : 'end'}>{s.label}</text>
      <text x={l.x} y={l.y + 9} class="val" text-anchor={Math.abs(l.x - cx) < 8 ? 'middle' : l.x > cx ? 'start' : 'end'}>{s.value}</text>
    {/each}
  </svg>
  <div class="legend">
    <span><i class="sw you"></i>Deg</span>
    <span><i class="sw perfect"></i>Perfekt (100)</span>
  </div>
  {#if hover !== null}
    {@const s = scores[hover]}
    <div class="tip"><b>{s.label}: {s.value}</b><span>Deg: {s.actual}</span><span>Perfekt: {s.perfect}</span></div>
  {/if}
</div>

<style>
  .spider { position: relative; max-width: 420px; margin: 0 auto; }
  svg { width: 100%; height: auto; display: block; overflow: visible; }
  .ring { fill: none; stroke: var(--grid); stroke-width: 1; }
  .axis { stroke: var(--grid); stroke-width: 1; }
  .perfect { fill: none; stroke: var(--text-secondary); stroke-width: 1.5; stroke-dasharray: 4 3; }
  .you { fill: color-mix(in srgb, var(--series-1) 22%, transparent); stroke: var(--series-1); stroke-width: 2; stroke-linejoin: round; }
  .dot { fill: var(--series-1); stroke: var(--surface-1); stroke-width: 2; }
  .hit { fill: transparent; cursor: default; }
  .lab { font-size: 11px; fill: var(--text-secondary); }
  .val { font-size: 12px; font-weight: 700; fill: var(--text-primary); font-variant-numeric: tabular-nums; }
  .legend { display: flex; gap: 14px; justify-content: center; font-size: 12px; color: var(--text-secondary); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .sw { display: inline-block; width: 16px; height: 0; border-top: 2px solid var(--series-1); }
  .sw.perfect { border-top: 1.5px dashed var(--text-secondary); }
  .tip { position: absolute; left: 50%; top: 8px; transform: translateX(-50%); display: flex; flex-direction: column; gap: 2px;
    background: var(--surface-1); border: 1px solid var(--grid-strong); border-radius: 8px; padding: 6px 10px; font-size: 12px;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.12); pointer-events: none; white-space: nowrap; }
  .tip span { color: var(--text-secondary); }
</style>
