<script lang="ts">
  /**
   * Pulsbelte-opptaket over tid: puls slag for slag (60000 / RR) som strek på venstre akse, og DFA-α1 (glidende 2 min,
   * hvert 5. s, fra appen) på høyre akse, fast 0–1,5 med strek ved 0,75 (LT1) og 0,5 (LT2). RMSSD står i avlesningen. Feilslag står som svake prikker og er tatt ut av streken. x er minutter fra start.
   * Tegnes som de andre grafene (CdaChart): SVG med rutenett, avlesning under grafen.
   */
  import { rmssd, dfaA1, type Beat, type DfaPoint, type Lt } from '../hrm.svelte';
  let { beats, startMs, a1, lt1 = null, lt2 = null }: {
    beats: Beat[]; startMs: number;
    /** α1 hvert 5. s (dfaSeries), regnet én gang i appen. */
    a1: DfaPoint[];
    /** Tersklene i puls, markert på pulsstreken der snittpulsen først nådde dem. */
    lt1?: Lt | null; lt2?: Lt | null;
  } = $props();

  let cw = $state(680);
  const W = $derived(Math.max(300, Math.round(cw)));
  const padL = 44, padR = 44, y0 = 10, y1 = 200, H = 222;
  const iw = $derived(W - padL - padR);
  const bpm = (b: Beat) => 60000 / b.rr;

  const good = $derived(beats.filter((b) => !b.bad));
  const span = $derived(Math.max(60_000, (beats.at(-1)?.ms ?? startMs) - startMs));
  const xs = (ms: number) => padL + ((ms - startMs) / span) * iw;

  /** Puls: venstre akse, rundet til 10 bpm. */
  const hrR = $derived.by(() => {
    if (!good.length) return { lo: 50, hi: 100 };
    let lo = Infinity, hi = -Infinity;
    for (const b of good) { const v = bpm(b); if (v < lo) lo = v; if (v > hi) hi = v; }
    lo = Math.floor((lo - 3) / 10) * 10; hi = Math.ceil((hi + 3) / 10) * 10;
    if (hi - lo < 30) hi = lo + 30;
    return { lo, hi };
  });
  const yh = (v: number) => y1 - ((Math.min(hrR.hi, Math.max(hrR.lo, v)) - hrR.lo) / (hrR.hi - hrR.lo)) * (y1 - y0);
  const ticksH = $derived.by(() => { const o: number[] = []; const st = hrR.hi - hrR.lo > 80 ? 20 : 10; for (let v = hrR.lo; v <= hrR.hi; v += st) o.push(v); return o; });

  /** DFA-α1 hvert 5. s over siste 2 min; brytes der den er for usikker (null). Høyre akse 0–1,5. */
  const A_HI = 1.5;
  const ya = (v: number) => y1 - (Math.min(A_HI, Math.max(0, v)) / A_HI) * (y1 - y0);

  const ticksX = $derived.by(() => { const min = span / 60_000; const st = [1, 2, 5, 10, 15, 30, 60].find((s) => min / s <= 8) ?? 120; const o: number[] = []; for (let m = 0; m <= min; m += st) o.push(m); return o; });

  /** Pulsstreken gjennom gode slag; brytes der det er mer enn 3 s mellom dem (tapte meldinger, feilslag i rad). */
  const hrPath = $derived.by(() => {
    let d = '', prev = -Infinity;
    for (const b of good) { d += `${b.ms - prev > 3000 ? 'M' : 'L'}${xs(b.ms).toFixed(1)} ${yh(bpm(b)).toFixed(1)}`; prev = b.ms; }
    return d;
  });
  const aPath = $derived.by(() => { let d = '', up = false; for (const p of a1) { if (p.v === null) { up = false; continue; } d += `${up ? 'L' : 'M'}${xs(p.ms).toFixed(1)} ${ya(p.v).toFixed(1)}`; up = true; } return d; });
  const badDots = $derived(beats.filter((b) => b.bad).map((b) => `M${xs(b.ms).toFixed(1)} ${yh(bpm(b)).toFixed(1)}h0`).join(''));

  let hover = $state<Beat | null>(null);
  function onmove(e: PointerEvent) {
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const ms = startMs + ((((e.clientX - r.left) / r.width) * W - padL) / iw) * span;
    let lo = 0, hi = beats.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (beats[m].ms <= ms) lo = m; else hi = m; }
    const b = beats[Math.abs(beats[lo]?.ms - ms) < Math.abs(beats[hi]?.ms - ms) ? lo : hi];
    hover = b && Math.abs(xs(b.ms) - xs(ms)) < 24 ? b : null;
  }
  const clock = (ms: number) => new Date(ms).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const rmNow = $derived(hover ? rmssd(beats, hover.ms) : null);
  const aNow = $derived(hover ? dfaA1(beats, hover.ms) : null);
  const nb = (v: number, d = 2) => v.toFixed(d).replace('.', ',');
</script>

<figure class="rc" bind:clientWidth={cw}>
  <svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="Puls og DFA-α1" onpointermove={onmove} onpointerleave={() => (hover = null)}>
    {#each ticksH as t (t)}
      <line x1={padL} x2={W - padR} y1={yh(t)} y2={yh(t)} class="grid" />
      <text x={padL - 6} y={yh(t) + 3} class="tick hr" text-anchor="end">{t}</text>
    {/each}
    {#each [{ v: 1, l: '1,0' }, { v: 0.75, l: '0,75 LT1' }, { v: 0.5, l: '0,5 LT2' }] as g (g.v)}
      {#if g.v < 1}<line x1={padL} x2={W - padR} y1={ya(g.v)} y2={ya(g.v)} class="thr" />{/if}
      <text x={W - padR + 6} y={ya(g.v) + 3} class="tick rm">{g.l}</text>
    {/each}
    <text x={padL - 6} y={H - 4} class="tick hr" text-anchor="end">bpm</text>
    <text x={W - padR + 6} y={H - 4} class="tick rm">α1</text>
    {#each ticksX as m (m)}
      <text x={xs(startMs + m * 60_000)} y={H - 4} class="tick" text-anchor="middle">{m} min</text>
    {/each}
    <path d={badDots} class="bad" />
    <path d={aPath} class="ln rml" />
    <path d={hrPath} class="ln hrl" />
    {#each [{ l: 'LT1', t: lt1 }, { l: 'LT2', t: lt2 }] as m (m.l)}
      {#if m.t?.ms != null}
        <circle cx={xs(m.t.ms)} cy={yh(m.t.hr)} r="5" class="ltp" />
        <text x={xs(m.t.ms)} y={yh(m.t.hr) - 9} class="ltl" text-anchor="middle">{m.l} {m.t.w != null ? `${Math.round(m.t.w)} W` : Math.round(m.t.hr)}</text>
      {/if}
    {/each}
    {#if hover}
      <line x1={xs(hover.ms)} x2={xs(hover.ms)} y1={y0} y2={y1} class="cursor" />
      <circle cx={xs(hover.ms)} cy={yh(bpm(hover))} r="4" class="hv" />
    {/if}
  </svg>
  <p class="read">
    {#if hover}<b>{clock(hover.ms)}</b> · {Math.round(bpm(hover))} bpm · RR {hover.rr} ms{hover.bad ? ' · feilslag' : ''}{#if aNow !== null} · α1 {nb(aNow)}{/if}{#if rmNow !== null} · RMSSD {Math.round(rmNow)} ms{/if}{/if}
  </p>
</figure>

<style>
  .rc { margin: 10px 0 6px; }
  svg { display: block; max-width: 100%; touch-action: pan-y; }
  .grid { stroke: var(--grid); stroke-width: 1; }
  .thr { stroke: var(--series-1); stroke-width: 1; stroke-dasharray: 3 4; opacity: 0.5; }
  .tick { font-size: 11px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .tick.hr { fill: var(--series-8); }
  .tick.rm { fill: var(--series-1); }
  .ln { fill: none; stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
  .hrl { stroke: var(--series-8); }
  .rml { stroke: var(--series-1); stroke-width: 2; opacity: 0.85; }
  .bad { fill: none; stroke: var(--text-secondary); stroke-width: 3; stroke-linecap: round; opacity: 0.4; }
  .ltp { fill: var(--surface-1); stroke: var(--text-primary); stroke-width: 2; }
  .ltl { font-size: 11px; font-weight: 700; fill: var(--text-primary); paint-order: stroke; stroke: var(--surface-1); stroke-width: 3px; }
  .hv { fill: var(--series-8); stroke: var(--surface-1); stroke-width: 2; }
  .cursor { stroke: var(--text-primary); stroke-width: 1; opacity: 0.45; pointer-events: none; }
  .read { margin: 6px 0 0 4px; font-size: 13px; color: var(--text-secondary); min-height: 1.4em; }
  .read b { color: var(--text-primary); }
</style>
