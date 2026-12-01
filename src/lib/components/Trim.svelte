<script lang="ts">
  import type { Series } from '../types';
  /**
   * Tidslinje for å merke et drag, som å trimme video: watt som stripe, passeringer som streker, gule håndtak for start
   * og slutt, og hele utvalget kan dras. Håndtakene hopper til nærmeste passering innen 1,5 s.
   * Andre merkede drag i bolken vises som grå felt.
   */
  let { t0, t1, power = null, passings = [], others = [], a = $bindable(), b = $bindable(), cursor = $bindable(0) }: {
    t0: number; t1: number; power?: Series | null; passings?: number[]; others?: { a: number; b: number; label: string }[];
    a: number; b: number; cursor?: number;
  } = $props();

  let w = $state(600);
  const H = 72, pad = 14;
  const x = (t: number) => pad + ((t - t0) / (t1 - t0 || 1)) * (w - 2 * pad);
  const tAt = (px: number) => t0 + ((px - pad) / (w - 2 * pad)) * (t1 - t0);
  const SNAP = 1.5;
  const snap = (t: number) => {
    let best = t, d = SNAP;
    for (const p of passings) if (Math.abs(p - t) < d) { d = Math.abs(p - t); best = p; }
    return best;
  };

  // Watt som fylt stripe
  const area = $derived.by(() => {
    if (!power || !power.t.length) return '';
    let max = 1;
    for (const v of power.v) if (v !== null && v > max) max = v;
    const step = Math.max(1, Math.floor(power.t.length / Math.max(50, w)));
    let d = `M${x(t0)} ${H - 6}`;
    for (let i = 0; i < power.t.length; i += step) {
      const t = power.t[i];
      if (t < t0 || t > t1) continue;
      d += ` L${x(t).toFixed(1)} ${(H - 6 - ((power.v[i] ?? 0) / max) * (H - 18)).toFixed(1)}`;
    }
    return d + ` L${x(t1)} ${H - 6} Z`;
  });

  let drag: 'a' | 'b' | 'body' | null = null, grab = 0, ga = 0, gb = 0;
  function down(e: PointerEvent, what: 'a' | 'b' | 'body') {
    e.stopPropagation();
    drag = what;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    grab = tAt(e.offsetX ?? 0); ga = a; gb = b;
    const r = (e.currentTarget as Element).closest('svg')!.getBoundingClientRect();
    grab = tAt(e.clientX - r.left);
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const r = (e.currentTarget as Element).closest('svg')!.getBoundingClientRect();
    const t = Math.min(t1, Math.max(t0, tAt(e.clientX - r.left)));
    if (drag === 'a') { a = Math.min(snap(t), b - 1); cursor = a; }
    else if (drag === 'b') { b = Math.max(snap(t), a + 1); cursor = b; }
    else {
      const len = gb - ga, d = t - grab;
      let na = Math.min(t1 - len, Math.max(t0, ga + d));
      const sa = snap(na);
      if (sa !== na && sa + len <= t1) na = sa;
      a = na; b = na + len; cursor = a;
    }
  }
  function up() { drag = null; }
  /** Trykk på stripen utenfor utvalget: flytt markøren dit. */
  function tap(e: PointerEvent) {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    cursor = Math.min(t1, Math.max(t0, tAt(e.clientX - r.left)));
  }
  function key(e: KeyboardEvent, what: 'a' | 'b') {
    const st = e.shiftKey ? 5 : 0.5;
    if (e.key === 'ArrowLeft') { e.preventDefault(); if (what === 'a') a = Math.max(t0, a - st); else b = Math.max(a + 1, b - st); }
    if (e.key === 'ArrowRight') { e.preventDefault(); if (what === 'a') a = Math.min(b - 1, a + st); else b = Math.min(t1, b + st); }
  }
</script>

<div class="trim" bind:clientWidth={w}>
  <svg width={w} height={H} role="group" aria-label="Tidslinje for blokken" onpointerdown={tap} onpointermove={move} onpointerup={up} onpointercancel={up}>
    <rect x={pad} y="4" width={Math.max(0, w - 2 * pad)} height={H - 8} rx="8" class="bg" />
    <path d={area} class="pw" />
    {#each passings as p}{#if p >= t0 && p <= t1}<line x1={x(p)} x2={x(p)} y1="8" y2={H - 8} class="pass" />{/if}{/each}
    {#each others as o}
      <rect x={x(o.a)} y="4" width={Math.max(2, x(o.b) - x(o.a))} height={H - 8} rx="6" class="other"><title>{o.label}</title></rect>
    {/each}
    <!-- Mørkt utenfor utvalget, gul ramme rundt -->
    <rect x={pad} y="4" width={Math.max(0, x(a) - pad)} height={H - 8} class="dim" />
    <rect x={x(b)} y="4" width={Math.max(0, w - pad - x(b))} height={H - 8} class="dim" />
    <rect x={x(a)} y="4" width={Math.max(2, x(b) - x(a))} height={H - 8} class="sel" role="slider" tabindex="-1" aria-label="Utvalget, dra for å flytte" aria-valuenow={a} onpointerdown={(e) => down(e, 'body')} />
    <line x1={x(cursor)} x2={x(cursor)} y1="2" y2={H - 2} class="cur" />
    <g class="h" role="slider" tabindex="0" aria-label="Start" aria-valuenow={Math.round(a)} onpointerdown={(e) => down(e, 'a')} onkeydown={(e) => key(e, 'a')}>
      <rect x={x(a) - 12} y="4" width="14" height={H - 8} rx="5" class="hb" /><line x1={x(a) - 5} x2={x(a) - 5} y1={H / 2 - 9} y2={H / 2 + 9} class="hl" />
    </g>
    <g class="h" role="slider" tabindex="0" aria-label="Slutt" aria-valuenow={Math.round(b)} onpointerdown={(e) => down(e, 'b')} onkeydown={(e) => key(e, 'b')}>
      <rect x={x(b) - 2} y="4" width="14" height={H - 8} rx="5" class="hb" /><line x1={x(b) + 5} x2={x(b) + 5} y1={H / 2 - 9} y2={H / 2 + 9} class="hl" />
    </g>
  </svg>
</div>

<style>
  .trim { width: 100%; user-select: none; touch-action: none; }
  svg { display: block; }
  .bg { fill: var(--surface-2); }
  .pw { fill: color-mix(in srgb, var(--series-7) 45%, transparent); stroke: var(--series-7); stroke-width: 1; }
  .pass { stroke: var(--grid-strong); stroke-width: 1; }
  .other { fill: color-mix(in srgb, var(--text-secondary) 25%, transparent); }
  .dim { fill: rgb(0 0 0 / 0.38); pointer-events: none; }
  .sel { fill: transparent; stroke: var(--brand-yellow); stroke-width: 3; cursor: grab; }
  .cur { stroke: var(--text-primary); stroke-width: 1.5; pointer-events: none; }
  .h { cursor: ew-resize; outline: none; }
  .hb { fill: var(--brand-yellow); }
  .h:focus-visible .hb { stroke: var(--text-primary); stroke-width: 2; }
  .hl { stroke: var(--brand-ink); stroke-width: 2; stroke-linecap: round; }
</style>
