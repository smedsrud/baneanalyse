<script lang="ts">
  import { type TrackConfig, radius, pillPath, pointFromFinish, outwardNormal, offsetPath, bendFracAtMeters } from '../track';
  import { lateralToOffset } from '../line';
  import { defaultParams } from '../track3d';
  import { wattColor, type TrailPoint, type PowerMarks } from '../wattColor';

  let { config, meters, active = true, watt = null, lateral = 0, trail = [], marks = null, wattMax = 1000, fill = false }: {
    config: TrackConfig; meters: number; active?: boolean; watt?: number | null;
    /** Sideposisjon: 0 = svart, 0.5 = blå, 1 = vantet. */
    lateral?: number;
    /** Spor bak rytteren, farget etter watt. */
    trail?: TrailPoint[];
    /** Beste 5 s og 10 s og toppwatt for en F200. */
    marks?: PowerMarks | null;
    wattMax?: number;
    fill?: boolean;
  } = $props();

  const S = $derived(config.straight);
  const R = $derived(radius(config));
  const inner = 1.2; // blå sone innenfor svart strek (ca)
  // Banebredde utenfor svart strek sett ovenfra: målt bredde langs dekket × cos(dosering), fra 3D-modellen
  const p3 = $derived(defaultParams(config));
  const width = $derived(p3.widthStraight * Math.cos((p3.bankStraight * Math.PI) / 180));
  const widthBend = $derived(p3.widthBend * Math.cos((p3.bankBend * Math.PI) / 180));
  const pad = 3;
  const wMax = $derived(Math.max(width, widthBend));
  const vb = $derived(`${-S / 2 - R - wMax - pad} ${-R - wMax - pad} ${S + 2 * (R + wMax + pad)} ${2 * (R + wMax + pad)}`);

  // Banebredde utenfor svart strek: jevn overgang fra langside til bredest midt i svingen
  const widthAt = (f: number | null) => (f === null ? width : width + (widthBend - width) * Math.sin(Math.PI * f) ** 2);
  const outerEdge = $derived(offsetPath(config, widthAt));
  // Blå strek: 2,35 m fra svart langs dekket hele veien rundt (målt). Sett ovenfra blir det 2,35 · cos(dosering),
  // så den kommer nærmere svart i svingene. Doseringen går jevnt fra langsiden til midt i svingen, som i 3D.
  const bankAt = (f: number | null) => ((p3.bankStraight + (p3.bankBend - p3.bankStraight) * (f === null ? 0 : Math.sin(Math.PI * f) ** 2)) * Math.PI) / 180;
  const blueAt = (f: number | null) => p3.blueStraight * Math.cos(bankAt(f));
  const blueLine = $derived(offsetPath(config, blueAt));
  /** Rød strek (sprinterstreken), ca 0,65 m over svart langs dekket (UCI-standard). */
  const redLine = $derived(offsetPath(config, (f: number | null) => 0.65 * Math.cos(bankAt(f))));
  const innerEdge = $derived(pillPath(S, R - inner));

  // Tverrstreker ved gitt meter etter start/mål
  function cross(m: number, from = -inner, to = width) {
    const p = pointFromFinish(config, m);
    const n = outwardNormal(config, m);
    return { x1: p.x + n.x * from, y1: p.y + n.y * from, x2: p.x + n.x * to, y2: p.y + n.y * to };
  }
  const finish = $derived(cross(0));
  const hundred = $derived(cross(100));
  const pursuit = $derived(config.pursuit.map((m) => cross(m)));
  /** Punkt sett ovenfra ved meter m (etter start/mål) og høyde lat i banen, eller fast avstand off fra svart. */
  function at(m: number, lat: number, off?: number) {
    const p = pointFromFinish(config, m);
    const f = bendFracAtMeters(config, m);
    const o = off ?? (lat ? lateralToOffset(lat, blueAt(f), widthAt(f)) : 0);
    if (!o) return p;
    const n = outwardNormal(config, m);
    return { x: p.x + n.x * o, y: p.y + n.y * o };
  }
  const dot = $derived(at(meters, lateral));
  // Sporet som korte biter, hver farget etter watt
  const trailSegs = $derived.by(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; c: string }[] = [];
    for (let i = 1; i < trail.length; i++) {
      const a = at(trail[i - 1].m, trail[i - 1].lat), b = at(trail[i].m, trail[i].lat);
      out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, c: wattColor(trail[i].w, wattMax) });
    }
    return out;
  });
  /** Bånd langs svart strek fra m0 til m1, i fast avstand off (negativ = innenfor). */
  function band(m0: number, m1: number, off: number) {
    const pts: string[] = [];
    const n = Math.max(2, Math.ceil(Math.abs(m1 - m0) / 1.5));
    for (let i = 0; i <= n; i++) { const p = at(m0 + ((m1 - m0) * i) / n, 0, off); pts.push(`${p.x.toFixed(2)},${p.y.toFixed(2)}`); }
    return pts.join(' ');
  }
  const band5 = $derived(marks?.best5 ? band(marks.best5.m0, marks.best5.m1, -0.75) : null);
  const band10 = $derived(marks?.best10 ? band(marks.best10.m0, marks.best10.m1, 0.75) : null);
  const star = $derived(marks?.peak ? at(marks.peak.m, 0) : null);
  /** Femtakket stjerne rundt (x, y). */
  function starPath(x: number, y: number, r: number) {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
      pts.push(`${(x + rr * Math.cos(a)).toFixed(2)},${(y + rr * Math.sin(a)).toFixed(2)}`);
    }
    return `M${pts.join('L')}Z`;
  }
  const labelPos = $derived(pointFromFinish(config, 0));
</script>

<svg viewBox={vb} class="track" class:fill role="img" aria-label="Banen med posisjon">
  <!-- Banedekke -->
  <path d="{outerEdge} {innerEdge}" class="surface" fill-rule="evenodd" />
  <!-- Sikkerhetssone innenfor -->
  <path d={pillPath(S, R - inner - 0.6 - 2)} class="safety" stroke-width="4" />
  <!-- Blå sone (côte d'azur) -->
  <path d={pillPath(S, R - inner / 2)} class="azur" stroke-width={inner} />
  <!-- Svart strek (200 m) og blå strek -->
  <path d={pillPath(S, R)} class="black" />
  <path d={redLine} class="red" />
  <path d={blueLine} class="blue" />

  {#each pursuit as p}<line {...p} class="pursuit" />{/each}
  <line {...hundred} class="hundred" />
  <line {...finish} class="finish-w" />
  <line {...cross(0, width * 0.42, width * 0.58)} class="finish-b" />

  <text x={labelPos.x} y={labelPos.y + width + 2.4} class="label">Start/mål</text>
  <text x={pointFromFinish(config, 100).x} y={pointFromFinish(config, 100).y - width - 1} class="label">100 m</text>

  <!-- Merker for F200: beste 5 s innenfor svart, beste 10 s utenfor, stjerne ved toppwatt -->
  {#if band5}<polyline points={band5} class="m5"><title>Beste 5 s: {Math.round(marks!.best5!.w)} W</title></polyline>{/if}
  {#if band10}<polyline points={band10} class="m10"><title>Beste 10 s: {Math.round(marks!.best10!.w)} W</title></polyline>{/if}

  <!-- Spor bak rytteren, farget etter watt -->
  {#each trailSegs as g}<line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke={g.c} class="trail" />{/each}

  {#if star}<path d={starPath(star.x, star.y, 1.6)} class="star"><title>Toppwatt: {Math.round(marks!.peak!.w)} W</title></path>{/if}

  <!-- Watt midt i banen -->
  <text x="0" y="1.5" class="watt">{watt === null ? '–' : Math.round(watt)}</text>
  <text x="0" y="7" class="watt-unit">watt</text>

  <circle cx={dot.x} cy={dot.y} r="2.6" class="dot-ring" class:inactive={!active} />
  <circle cx={dot.x} cy={dot.y} r="1.8" class="dot" class:inactive={!active} />
</svg>

<style>
  .track { width: 100%; height: auto; display: block; }
  .track.fill { height: 100%; }
  .surface { fill: var(--track-surface); stroke: none; }
  .safety { fill: none; stroke: var(--track-safety); }
  .azur { fill: none; stroke: var(--track-azur); }
  .black { fill: none; stroke: var(--track-line); stroke-width: 0.22; }
  .red { fill: none; stroke: var(--track-red); stroke-width: 0.18; }
  .blue { fill: none; stroke: var(--track-blue); stroke-width: 0.22; }
  .pursuit { stroke: var(--track-red); stroke-width: 0.15; }
  .hundred { stroke: var(--track-line); stroke-width: 0.15; }
  .finish-w { stroke: var(--track-white); stroke-width: 0.35; }
  .finish-b { stroke: var(--track-line); stroke-width: 0.35; }
  .label { font-size: 2.2px; fill: var(--text-secondary); text-anchor: middle; }
  .watt { font-size: 13px; font-weight: 700; fill: var(--text-primary); text-anchor: middle; dominant-baseline: middle; font-variant-numeric: tabular-nums; }
  .watt-unit { font-size: 3px; fill: var(--text-secondary); text-anchor: middle; dominant-baseline: middle; }
  .trail { stroke-width: 0.9; stroke-linecap: round; }
  .m5 { fill: none; stroke: var(--marker-5); stroke-width: 0.55; stroke-linecap: round; }
  .m10 { fill: none; stroke: var(--marker-10); stroke-width: 0.55; stroke-dasharray: 1.2 0.8; }
  .star { fill: var(--marker-star); stroke: var(--surface-1); stroke-width: 0.3; }
  .dot { fill: var(--series-1); }
  .dot-ring { fill: var(--surface-1); }
  .dot.inactive { fill: var(--text-secondary); }
</style>
