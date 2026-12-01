<script lang="ts">
  import type { Phase } from '../analysis';
  /**
   * Fasene som et bånd langs banen, fra der du kom inn til mål. De tre logostripene «kjører» bortover,
   * og når de passerer slutten av en fase, spretter tiden som gikk tapt der ned under den.
   */
  let { phases, gap = null }: { phases: Phase[]; gap?: number | null } = $props();
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const RIDE = reduce ? 0 : 1.6; // sekunder for hele båndet

  const W = 600, H = 112, padL = 6, padR = 6, y0 = 30, bh = 12;
  const x0 = $derived(phases.length ? phases[0].x0 : 600);
  const x1 = $derived(phases.length ? phases[phases.length - 1].x1 : -200);
  const xs = (x: number) => padL + ((x0 - x) / (x0 - x1 || 1)) * (W - padL - padR);
  /** Andel av båndet ved meter x (for når stripene når dit). */
  const frac = (x: number) => (x0 - x) / (x0 - x1 || 1);
  const fmt = (s: number) => `−${s.toFixed(2)} s`;
</script>

{#if phases.length}
  <div class="ribbon" style:--ride="{RIDE}s">
    <svg viewBox="0 0 {W} {H}" role="img" aria-label="Fasene langs banen og tiden som gikk tapt i hver">
      {#each phases as ph, i (ph.key)}
        {@const a = xs(ph.x0) + (i ? 2 : 0)}
        {@const b = xs(ph.x1) - (i < phases.length - 1 ? 2 : 0)}
        <text x={(a + b) / 2} y="14" class="lab" text-anchor="middle">{i + 1}{b - a > 90 ? ` ${ph.label}` : ''}</text>
        <rect x={a} y={y0} width={Math.max(1, b - a)} height={bh} rx="3" class="seg" />
        <!-- Stripene i logofargene fyller fasen når «rytteren» passerer -->
        <g class="fill" style:animation-delay="{RIDE * frac(ph.x0)}s" style:animation-duration="{RIDE * (frac(ph.x1) - frac(ph.x0))}s">
          <rect x={a} y={y0} width={Math.max(1, b - a)} height={bh / 3} class="s1" />
          <rect x={a} y={y0 + bh / 3} width={Math.max(1, b - a)} height={bh / 3} class="s2" />
          <rect x={a} y={y0 + (2 * bh) / 3} width={Math.max(1, b - a)} height={bh / 3} class="s3" />
        </g>
        {#if ph.lossS != null && ph.lossS >= 0.01}
          {@const r = 13 + Math.min(10, ph.lossS * 60)}
          <g class="drop" style:animation-delay="{RIDE * frac(ph.x1)}s" style:transform-origin="{(a + b) / 2}px {y0 + bh}px">
            <line x1={(a + b) / 2} x2={(a + b) / 2} y1={y0 + bh} y2={y0 + bh + 14} class="stem" />
            <rect x={(a + b) / 2 - r * 2.1} y={y0 + bh + 14} width={r * 4.2} height={r * 1.5} rx={r * 0.75} class="pill" />
            <text x={(a + b) / 2} y={y0 + bh + 14 + r * 0.75 + 4.5} class="pv" text-anchor="middle">{fmt(ph.lossS)}</text>
          </g>
        {/if}
      {/each}
    </svg>
    {#if gap !== null}
      <p class="total" style:animation-delay="{RIDE}s">{gap > 0.01 ? `${gap.toFixed(2)} s fra din ideelle F200` : 'Like raskt som din ideelle F200'}</p>
    {/if}
  </div>
{/if}

<style>
  .ribbon { margin: 4px 0 12px; }
  svg { width: 100%; height: auto; display: block; overflow: visible; }
  .lab { font-size: 13px; font-weight: 600; fill: var(--text-secondary); }
  .seg { fill: var(--grid); }
  .s1 { fill: var(--brand-red); }
  .s2 { fill: var(--brand-yellow); }
  .s3 { fill: var(--brand-cyan); }
  .fill { transform-box: fill-box; transform-origin: left center; animation: ride linear both; }
  @keyframes ride { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  .drop { transform-box: view-box; animation: pop 0.55s cubic-bezier(0.34, 1.7, 0.6, 1) both; }
  @keyframes pop { from { transform: scale(0); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  .stem { stroke: var(--text-secondary); stroke-width: 1.5; }
  .pill { fill: var(--text-primary); }
  .pv { fill: var(--surface-1); font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .total { margin: 2px 0 0; font-size: 14px; font-weight: 700; text-align: right; animation: fadein 0.4s ease both; }
  @keyframes fadein { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .fill, .drop, .total { animation: none; } }
</style>
