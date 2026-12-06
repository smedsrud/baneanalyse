<script lang="ts">
  /**
   * Kraftkurven: beste snittwatt over hver varighet, logaritmisk tidsakse, i samme stil som dagsgrafene
   * (piksel for piksel, avlesning under, linjene slås av og på). Bane heltrukken, inne stiplet, og CP-modellen
   * (CP + W′/t) som tynn stiplet kurve fra 2 min. Trykk på et punkt for å åpne treningen.
   */
  import { SHOW_DURS, durLabel } from '../profile';
  import { COLORS } from '../model';
  type Pt = { w: number; day: string; sid: string };
  let { track, indoor, nm = {}, cp = null, wPrime = null, kg, onopen }: {
    track: Record<number, Pt>; indoor: Record<number, Pt>; /** Beste kraft (Nm) over hver varighet, på aksen til høyre. */ nm?: Record<number, Pt>;
    cp?: number | null; wPrime?: number | null; kg: number; onopen?: (sid: string) => void;
  } = $props();

  let cw = $state(680);
  const W = $derived(Math.max(300, Math.round(cw)));
  const H = 260, padL = 44, y0 = 22, y1 = 226;
  const NM = 'var(--series-2)';
  const hasNm = $derived(SHOW_DURS.some((d) => nm[d]));
  const padR = $derived(hasNm ? 44 : 16);
  const iw = $derived(W - padL - padR);
  const d0 = SHOW_DURS[0], d1 = SHOW_DURS[SHOW_DURS.length - 1];
  const lx = (d: number) => padL + ((Math.log(d) - Math.log(d0)) / (Math.log(d1) - Math.log(d0))) * iw;

  let off = $state<Record<string, boolean>>({});
  const hasIn = $derived(SHOW_DURS.some((d) => indoor[d]));
  const model = (d: number) => (cp && wPrime ? cp + wPrime / d : null);
  const vals = $derived([...SHOW_DURS.flatMap((d) => [track[d]?.w ?? 0, indoor[d]?.w ?? 0])].filter((x) => x > 0));
  const step = $derived(Math.max(...vals, 200) > 1000 ? 250 : 200);
  const yMax = $derived(Math.ceil(Math.max(...vals, 200) / step) * step);
  const ly = (w: number) => y1 - (w / yMax) * (y1 - y0);
  const ticks = $derived(Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step));
  /** Kraft (Nm) på egen akse til høyre, samme antall rutenettlinjer som watten. */
  const nmMax = $derived.by(() => { const top = Math.max(10, ...SHOW_DURS.map((d) => nm[d]?.w ?? 0)); const n = ticks.length - 1; return Math.ceil(top / n / 10) * 10 * n; });
  const lyN = (v: number) => y1 - (v / nmMax) * (y1 - y0);
  const nmPath = $derived(SHOW_DURS.filter((d) => nm[d]).map((d, i) => `${i ? 'L' : 'M'}${lx(d).toFixed(1)} ${lyN(nm[d].w).toFixed(1)}`).join(' '));
  const path = (c: Record<number, Pt>) => SHOW_DURS.filter((d) => c[d]).map((d, i) => `${i ? 'L' : 'M'}${lx(d).toFixed(1)} ${ly(c[d].w).toFixed(1)}`).join(' ');
  const modelPath = $derived.by(() => {
    if (!model(120)) return '';
    let s = '';
    for (let d = 120; d <= d1; d *= 1.05) { const w = model(d)!; if (w <= yMax) s += `${s ? 'L' : 'M'}${lx(d).toFixed(1)} ${ly(w).toFixed(1)}`; }
    return s;
  });

  /** Merkene på x-aksen: hopp over et merke som kommer for nær det forrige (fra høyre, så «1 time» alltid står). */
  const xTicks = $derived.by(() => {
    const out: number[] = [];
    for (const d of [...SHOW_DURS].reverse()) if (!out.length || lx(out[out.length - 1]) - lx(d) > 56) out.push(d);
    return out.reverse();
  });
  /** Nærmeste varighet ved musepekeren. */
  let hover = $state<number | null>(null);
  function onmove(e: PointerEvent) {
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    let best: number | null = null, bd = Infinity;
    for (const d of SHOW_DURS) { const dd = Math.abs(lx(d) - x); if (dd < bd) { bd = dd; best = d; } }
    hover = best;
  }
  const nb = (x: number, k = 1) => x.toFixed(k).replace('.', ',');
  const lines = $derived([
    { key: 'tr', label: 'Bane', dashed: false, show: true },
    { key: 'in', label: 'Inne', dashed: true, show: hasIn },
    { key: 'nm', label: 'Kraft (Nm, snitt per omdreining)', dashed: false, show: hasNm },
    { key: 'cp', label: `CP-modell (${cp ?? '–'} W + W′/t)`, dashed: true, show: !!model(120) },
  ].filter((l) => l.show));
</script>

<figure class="pc" bind:clientWidth={cw}>
  <svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="Wattkurve: beste watt over varighet" onpointermove={onmove} onpointerleave={() => (hover = null)}>
    {#each ticks as t (t)}
      <line x1={padL} x2={W - padR} y1={ly(t)} y2={ly(t)} class="grid" />
      <text x={padL - 6} y={ly(t) + 3} class="tick" text-anchor="end">{t}</text>
    {/each}
    {#if hasNm && !off.nm}
      {#each ticks as t, i (t)}<text x={W - padR + 6} y={ly(t) + 3} class="tick">{Math.round((i * nmMax) / (ticks.length - 1))}</text>{/each}
      <text x={W - padR + 6} y={y0 - 10} class="unit" style:fill={NM}>Nm</text>
    {/if}
    <text x={padL - 6} y={y0 - 10} class="unit" text-anchor="end" style:fill={COLORS.power}>W</text>
    {#each xTicks as d (d)}<text x={lx(d)} y={H - 18} class="tick" text-anchor={d === d1 ? 'end' : d === d0 ? 'start' : 'middle'}>{durLabel(d)}</text>{/each}
    {#if !off.cp && modelPath}<path d={modelPath} class="ln model" />{/if}
    {#if hasNm && !off.nm}<path d={nmPath} class="ln" style:stroke={NM} />{#each SHOW_DURS as d (d)}{#if nm[d]}<circle cx={lx(d)} cy={lyN(nm[d].w)} r="3" class="dot" style:fill={NM} />{/if}{/each}{/if}
    {#if hasIn && !off.in}<path d={path(indoor)} class="ln dashed" style:stroke={COLORS.power} />{/if}
    {#if !off.tr}
      <path d={path(track)} class="ln" style:stroke={COLORS.power} />
      {#each SHOW_DURS as d (d)}
        {#if track[d]}
          <circle cx={lx(d)} cy={ly(track[d].w)} r={hover === d ? 5 : 3.5} class="dot" style:fill={COLORS.power} role="button" tabindex="0" aria-label="Åpne {track[d].day}"
            onclick={() => onopen?.(track[d].sid)} onkeydown={(e) => { if (e.key === 'Enter') onopen?.(track[d].sid); }} />
        {/if}
      {/each}
    {/if}
    {#if hover !== null}<line x1={lx(hover)} x2={lx(hover)} y1={y0} y2={y1} class="cursor" />{/if}
  </svg>
  <div class="legend">
    {#each lines as l (l.key)}
      <button type="button" class="tog" class:off={off[l.key]} aria-pressed={!off[l.key]} onclick={() => (off = { ...off, [l.key]: !off[l.key] })}>
        <i class="sw" class:dashed={l.dashed} style:border-color={l.key === 'cp' ? 'var(--text-secondary)' : l.key === 'nm' ? NM : COLORS.power}></i>{l.label}
      </button>
    {/each}
  </div>
  <p class="read">
    {#if hover !== null}
      {@const t = track[hover]}
      {@const i = indoor[hover]}
      <b>{durLabel(hover)}</b>{#if t}{' · '}<b>{t.w} W</b> · {nb(t.w / kg)} W/kg · {t.day}{/if}{#if i}{' · '}inne {i.w} W{/if}{#if nm[hover] && !off.nm}{' · '}{nm[hover].w} Nm{/if}{#if model(hover) && hover >= 120}{' · '}modell {Math.round(model(hover)!)} W{/if}
    {/if}
  </p>
</figure>

<style>
  .pc { margin: 12px 0 6px; }
  svg { display: block; max-width: 100%; touch-action: pan-y; }
  .grid { stroke: var(--grid); stroke-width: 1; }
  .tick { font-size: 11px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .unit { font-size: 11px; font-weight: 600; }
  .ln { fill: none; stroke-width: 2; stroke-linejoin: round; }
  .ln.dashed { stroke-dasharray: 5 3; }
  .ln.model { stroke: var(--text-secondary); stroke-width: 1.2; stroke-dasharray: 2 3; }
  .dot { stroke: var(--surface-1); stroke-width: 2; cursor: pointer; }
  .cursor { stroke: var(--text-primary, currentColor); stroke-width: 1; opacity: 0.45; pointer-events: none; }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 6px 0 0 4px; font-size: 12px; }
  .tog { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-size: 12px; cursor: pointer; }
  .tog:hover { border-color: var(--text-secondary); }
  .tog.off { color: var(--text-secondary); opacity: 0.55; text-decoration: line-through; }
  .sw { display: inline-block; width: 16px; height: 0; border-top: 2px solid; }
  .sw.dashed { border-top-style: dashed; }
  .read { margin: 6px 0 0 4px; font-size: 13px; color: var(--text-secondary); min-height: 1.4em; }
  .read b { color: var(--text-primary); }
</style>
