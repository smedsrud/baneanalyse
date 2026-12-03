<script lang="ts">
  import type { Score } from '../analysis';
  let { scores, refLabel = 'Ideell innsats (100)' }: { scores: Score[]; refLabel?: string } = $props();

  const W = 400, H = 300, cx = W / 2, cy = H / 2 + 4, R = 98;
  /** Lange etiketter på to linjer, så de får plass innenfor figuren. */
  function lines(t: string): string[] {
    if (t.length <= 13) return [t];
    const w = t.split(' ');
    let best = [t], score = Infinity;
    for (let i = 1; i < w.length; i++) {
      const a = w.slice(0, i).join(' '), b = w.slice(i).join(' ');
      const m = Math.max(a.length, b.length);
      if (m < score) { score = m; best = [a, b]; }
    }
    return best;
  }
  const n = $derived(scores.length);
  const ang = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const pt = (i: number, v: number) => ({ x: cx + Math.cos(ang(i)) * R * (v / 100), y: cy + Math.sin(ang(i)) * R * (v / 100) });
  const poly = (vals: number[]) => vals.map((v, i) => { const p = pt(i, v); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ');
  /** Formen går bare gjennom aksene som har tall; akser uten tall står grå med «–». */
  const youPts = $derived(scores.map((s, i) => ({ s, i })).filter((x) => !x.s.missing).map(({ s, i }) => { const p = pt(i, Math.max(3, s.value)); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' '));
  let hover = $state<number | null>(null);
  /** Spideren vokser først når den faktisk vises (på mobil ligger den i en sveipbar rekke og er skjult til du sveiper dit). */
  let seen = $state(false);
  function onView(node: HTMLElement) {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting && e.intersectionRatio > 0.5)) { seen = true; io.disconnect(); } }, { threshold: [0, 0.5, 1] });
    io.observe(node);
    return { destroy: () => io.disconnect() };
  }
</script>

<div class="spider" class:seen use:onView>
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="Utførelse mot ideell innsats, edderkoppdiagram">
    {#each [25, 50, 75] as ring}
      <polygon points={poly(scores.map(() => ring))} class="ring" />
    {/each}
    {#each scores as _, i}
      {@const e = pt(i, 100)}
      <line x1={cx} y1={cy} x2={e.x} y2={e.y} class="axis" />
    {/each}
    <polygon points={poly(scores.map(() => 100))} class="perfect" />
    <polygon points={youPts} class="you" />
    {#each scores as s, i}
      {@const p = s.missing ? pt(i, 100) : pt(i, Math.max(3, s.value))}
      {@const l = pt(i, 122)}
      {#if !s.missing}<circle cx={p.x} cy={p.y} r="4" class="dot" />{/if}
      <circle cx={p.x} cy={p.y} r="14" class="hit" role="presentation"
        onpointerenter={() => (hover = i)} onpointerleave={() => (hover = null)} />
      {@const ls = lines(s.label)}
      {@const anchor = Math.abs(l.x - cx) < 8 ? 'middle' : l.x > cx ? 'start' : 'end'}
      {@const top = l.y < cy - 20 ? l.y - 5 - (ls.length - 1) * 12 : l.y - 5}
      <text x={l.x} y={top} class="lab" class:miss={s.missing} text-anchor={anchor}>{#each ls as line, k}<tspan x={l.x} dy={k ? 12 : 0}>{line}</tspan>{/each}</text>
      <text x={l.x} y={top + (ls.length - 1) * 12 + 14} class="val" class:miss={s.missing} text-anchor={anchor}>{s.missing ? '–' : s.value}</text>
    {/each}
  </svg>
  <div class="legend">
    <span><i class="sw me"></i>Deg</span>
    <span><i class="sw perfect"></i>{refLabel}</span>
  </div>
  {#if hover !== null}
    {@const s = scores[hover]}
    <div class="tip"><b>{s.label}: {s.missing ? 'ikke maksdrag ennå' : s.value}</b><span>Deg: {s.actual}</span><span>{refLabel.replace(' (100)', '')}: {s.perfect}</span></div>
  {/if}
</div>

<style>
  .spider { position: relative; max-width: 480px; margin: 0 auto; }
  svg { width: 100%; height: auto; display: block; overflow: visible; }
  .ring { fill: none; stroke: var(--grid); stroke-width: 1; }
  .axis { stroke: var(--grid); stroke-width: 1; }
  .perfect { fill: none; stroke: var(--text-secondary); stroke-width: 1.5; stroke-dasharray: 4 3; }
  /* Spideren vokser ut fra midten når den vises */
  svg .you, svg .dot { transform-origin: 200px 154px; transform: scale(0); opacity: 0; }
  .seen svg .you, .seen svg .dot { animation: grow 0.7s cubic-bezier(0.34, 1.4, 0.6, 1) both; }
  @keyframes grow { from { transform: scale(0); opacity: 0; } to { transform: none; opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { svg .you, svg .dot { animation: none; transform: none; opacity: 1; } }
  /* Ved nedlasting som bilde eller PDF: vis spideren ferdig tegnet */
  :global(body.exporting) svg .you, :global(body.exporting) svg .dot { animation: none; transform: none; opacity: 1; }
  .you { fill: color-mix(in srgb, var(--series-1) 22%, transparent); stroke: var(--series-1); stroke-width: 2; stroke-linejoin: round; }
  .dot { fill: var(--series-1); stroke: var(--surface-1); stroke-width: 2; }
  .hit { fill: transparent; cursor: default; }
  .lab { font-size: 11px; fill: var(--text-secondary); }
  .lab.miss, .val.miss { fill: var(--text-muted, var(--text-secondary)); opacity: 0.55; }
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
