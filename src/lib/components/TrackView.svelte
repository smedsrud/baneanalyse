<script lang="ts">
  import { type TrackConfig, radius, pillPath, pointFromFinish, outwardNormal, offsetPath, bendFracAtMeters } from '../track';
  import { lateralToOffset } from '../line';
  import { defaultParams } from '../track3d';
  import { wattColor, type TrailPoint, type PowerMarks } from '../wattColor';

  let { config, meters, active = true, watt = null, time = 0, timer = null, delta = null, remain = null, ghost = null, lateral = 0, trail = [], marks = null, wattMax = 1000, fill = false, pin = null, onpin, pins = [], pinLats = [], onpins }: {
    config: TrackConfig; meters: number; active?: boolean; watt?: number | null;
    /** Sideposisjon: 0 = svart, 0.5 = blå, 1 = vantet. */
    lateral?: number;
    /** Spor bak rytteren, farget etter watt. */
    trail?: TrailPoint[];
    /** Beste 5 s og 10 s og toppwatt for en F200. */
    marks?: PowerMarks | null;
    wattMax?: number;
    fill?: boolean;
    time?: number;
    timer?: number | null;
    delta?: number | null;
    /** Meter igjen til mål i et tempoløp. */
    remain?: number | null;
    ghost?: { meters: number; lateral: number } | null;
    /** Et sted i banen (meter etter start/mål) som noe skal pekes på; posisjonen i forelderen sendes til onpin. */
    pin?: number | null;
    onpin?: (p: { x: number; y: number } | null) => void;
    /** Flere steder; posisjonene sendes samlet til onpins. */
    pins?: number[];
    /** Høyden i banen for hvert sted (samme mål som lateral); uten den: litt over blå strek. */
    pinLats?: number[];
    onpins?: (ps: ({ x: number; y: number } | null)[]) => void;
  } = $props();
  let svgEl: SVGSVGElement;
  let sizeTick = $state(0);
  $effect(() => {
    const ro = new ResizeObserver(() => sizeTick++);
    ro.observe(svgEl);
    return () => ro.disconnect();
  });
  // Hvor stedet havner på skjermen, i forhold til forelderen
  $effect(() => {
    void sizeTick;
    if (!onpin) return;
    if (pin === null || !svgEl) { onpin(null); return; }
    const q = at(pin, 0, blueAt(bendFracAtMeters(config, pin)) + 0.8);
    const m = svgEl.getScreenCTM(), host = svgEl.parentElement!.getBoundingClientRect();
    if (!m) return;
    const pt = new DOMPoint(q.x, q.y).matrixTransform(m);
    onpin({ x: pt.x - host.left, y: pt.y - host.top });
  });
  $effect(() => {
    void sizeTick;
    if (!onpins) return;
    if (!svgEl) { onpins(pins.map(() => null)); return; }
    const m = svgEl.getScreenCTM(), host = svgEl.parentElement!.getBoundingClientRect();
    if (!m) return;
    onpins(pins.map((x, i) => { const q = pinLats[i] != null ? at(x, pinLats[i]) : at(x, 0, blueAt(bendFracAtMeters(config, x)) + 0.8); const pt = new DOMPoint(q.x, q.y).matrixTransform(m); return { x: pt.x - host.left, y: pt.y - host.top }; }));
  });

  const S = $derived(config.straight);
  const R = $derived(radius(config));
  const inner = 1.6; // côte d'azur innenfor svart strek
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
  /** Tverrstrek fra svart strek til vantet (ikke over côte d'azur). */
  function cross(m: number, from = 0, to = width) {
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
  const gdot = $derived(ghost ? at(ghost.meters, ghost.lateral) : null);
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
  /** Flate i sprinterfeltet (svart til blå) fra m0 til m1, som polygon sett ovenfra. */
  function lane(m0: number, m1: number) {
    const n = Math.max(2, Math.ceil(Math.abs(m1 - m0) / 1.5));
    const lo: string[] = [], hi: string[] = [];
    for (let i = 0; i <= n; i++) {
      const m = m0 + ((m1 - m0) * i) / n, f = bendFracAtMeters(config, m);
      const a = at(m, 0, 0.15), b = at(m, 0, blueAt(f) - 0.15);
      lo.push(`${a.x.toFixed(2)},${a.y.toFixed(2)}`); hi.unshift(`${b.x.toFixed(2)},${b.y.toFixed(2)}`);
    }
    return [...lo, ...hi].join(' ');
  }
  /** Dekket fra blå strek og ut, for nøkkelfunnet. */
  function deck(m0: number, m1: number) {
    const n = Math.max(2, Math.ceil(Math.abs(m1 - m0) / 1.5));
    const lo: string[] = [], hi: string[] = [];
    for (let i = 0; i <= n; i++) {
      const m = m0 + ((m1 - m0) * i) / n, f = bendFracAtMeters(config, m);
      const a = at(m, 0, blueAt(f) + 0.1), b = at(m, 0, width - 0.2);
      lo.push(`${a.x.toFixed(2)},${a.y.toFixed(2)}`); hi.unshift(`${b.x.toFixed(2)},${b.y.toFixed(2)}`);
    }
    return [...lo, ...hi].join(' ');
  }
  const bandF = $derived(marks?.focus ? deck(marks.focus.m0, marks.focus.m1) : null);
  const onF = $derived(!!marks?.focus && time >= marks.focus.t0 && time <= marks.focus.t1);
  const band5 = $derived(marks?.best5 ? lane(marks.best5.m0, marks.best5.m1) : null);
  const band10 = $derived(marks?.best10 ? lane(marks.best10.m0, marks.best10.m1) : null);
  const star = $derived(marks?.peak ? at(marks.peak.m, 0, blueAt(bendFracAtMeters(config, marks.peak.m)) + 1.4) : null);
  const on5 = $derived(!!marks?.best5 && time >= marks.best5.t0 && time <= marks.best5.t1);
  const on10 = $derived(!!marks?.best10 && time >= marks.best10.t0 && time <= marks.best10.t1);
  /** Tekst rett utenfor blå strek ved meter m. */
  const labelAt = (m: number, row: number) => { const f = bendFracAtMeters(config, m); return at(m, 0, blueAt(f) + 1.2 + row * 1.9); };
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

<svg bind:this={svgEl} viewBox={vb} class="track" class:fill role="img" aria-label="Banen med posisjon">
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
  <line {...finish} class="finish-b" />

  <text x={labelPos.x} y={labelPos.y + width + 2.4} class="label">Start/mål</text>
  <text x={pointFromFinish(config, 100).x} y={pointFromFinish(config, 100).y - width - 1} class="label">100 m</text>

  <!-- Merker for F200: beste 5 s rød flate, beste 10 s gul skravering, begge over sprinterfeltet; lyn ved toppwatt -->
  <defs>
    <pattern id="hatch10" patternUnits="userSpaceOnUse" width="1.2" height="1.2" patternTransform="rotate(45)">
      <rect width="0.5" height="1.2" class="hatch" />
    </pattern>
  </defs>
  {#if bandF}<polygon points={bandF} class="mf" class:good={marks!.focus!.good} class:blink={onF} />{/if}
  {#if band5}<polygon points={band5} class="m5" class:blink={on5}><title>Beste 5 s: {Math.round(marks!.best5!.w)} W</title></polygon>{/if}
  {#if band10}<polygon points={band10} class="m10" class:blink={on10} fill="url(#hatch10)"><title>Beste 10 s: {Math.round(marks!.best10!.w)} W</title></polygon>{/if}
  {#if marks?.best10}{@const p = labelAt(marks.best10.m0, 0)}<text x={p.x} y={p.y} class="mlab">10 s · {Math.round(marks.best10.w)} W</text>{/if}
  {#if marks?.best5}{@const p = labelAt(marks.best5.m0, 1)}<text x={p.x} y={p.y} class="mlab">5 s · {Math.round(marks.best5.w)} W</text>{/if}

  <!-- Spor bak rytteren, farget etter watt -->
  {#each trailSegs as g}<line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke={g.c} class="trail" />{/each}

  {#if marks?.top}
    {@const q = at(marks.top.m, 0, blueAt(bendFracAtMeters(config, marks.top.m)) + 1.4)}
    {@const q2 = at(marks.top.m + 1, 0, blueAt(bendFracAtMeters(config, marks.top.m + 1)) + 1.4)}
    {@const ang = (Math.atan2(q2.y - q.y, q2.x - q.x) * 180) / Math.PI}
    <!-- Dobbel pil i kjøreretningen, teksten et stykke foran -->
    <text x={q.x} y={q.y} class="topchev" text-anchor="middle" dominant-baseline="central" transform="rotate({ang} {q.x} {q.y})">»<title>Toppfart: {marks.top.kmh.toFixed(1)} km/t</title></text>
    {@const p = at(marks.top.m + 10, 0, blueAt(bendFracAtMeters(config, marks.top.m + 10)) + 1.4)}<text x={p.x} y={p.y + 0.8} class="mlab big">{marks.top.kmh.toFixed(1).replace('.', ',')} km/t</text>
  {/if}
  {#if star}
    <path d="M{star.x + 0.2} {star.y - 2.4} L{star.x - 1.4} {star.y + 0.3} L{star.x - 0.2} {star.y + 0.3} L{star.x - 0.7} {star.y + 2.6} L{star.x + 1.5} {star.y - 0.5} L{star.x + 0.2} {star.y - 0.5} L{star.x + 0.9} {star.y - 2.4} Z" class="bolt"><title>Toppwatt: {Math.round(marks!.peak!.w)} W</title></path>
    {@const p = at(marks!.peak!.m + 5, 0, blueAt(bendFracAtMeters(config, marks!.peak!.m + 5)) + 1.4)}<text x={p.x} y={p.y + 0.8} class="mlab big">{Math.round(marks!.peak!.w)} W</text>
  {/if}

  <!-- Watt midt i banen -->
  {#if timer === null}
    <text x="0" y="1.5" class="watt">{watt === null ? '–' : Math.round(watt)}</text>
    <text x="0.5" y="7" class="watt-unit">WATT</text>
  {:else}
    <text x="0" y="-1" class="watt">{watt === null ? '–' : Math.round(watt)}</text>
    <text x="-2" y="7.5" class="watt f200t tl">{timer.toFixed(2)}</text>
    {#if remain !== null}<text x="2" y="7.5" class="watt f200t tr">{remain} m</text>{/if}
    {#if delta !== null}<text x="2" y="7.5" class="watt f200t tr" class:behind={delta > 0.005}>{delta >= 0 ? '+' : '−'}{Math.abs(delta).toFixed(2)}</text>{/if}
  {/if}

  {#if gdot}<circle cx={gdot.x} cy={gdot.y} r="1.3" class="ghost"><title>Din ideelle F200</title></circle><path d="M{gdot.x + 0.9} {gdot.y - 0.9} Q{gdot.x + 2.5} {gdot.y - 4.8} {gdot.x + 5.4} {gdot.y - 5.7}" class="ghostline" /><text x={gdot.x + 5.8} y={gdot.y - 5.3} class="ghostlab">Ideell</text>{/if}
  <circle cx={dot.x} cy={dot.y} r="1.55" class="dot-ring" class:inactive={!active} />
  <circle cx={dot.x} cy={dot.y} r="1.05" class="dot" class:inactive={!active} />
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
  .finish-w { stroke: var(--track-white); stroke-width: 0.72; }
  .finish-b { stroke: var(--track-line); stroke-width: 0.08; }
  .label { font-size: 2.2px; fill: var(--text-secondary); text-anchor: middle; }
  /* Samme skrift som på gulvet i 3D: kursiv og tung, WATT med luft mellom bokstavene */
  .watt, .watt-unit { font-family: system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif; font-style: italic; }
  .watt { font-size: 13px; font-weight: 800; fill: var(--text-primary); text-anchor: middle; dominant-baseline: middle; font-variant-numeric: tabular-nums; }
  .watt-unit { font-size: 3px; font-weight: 700; letter-spacing: 0.28em; fill: var(--text-secondary); text-anchor: middle; dominant-baseline: middle; }
  .trail { stroke-width: 0.9; stroke-linecap: round; }
  .m5 { fill: var(--brand-red); opacity: 0.4; }
  .mf { fill: #fff; opacity: 0.45; }
  .mf.good { fill: var(--brand-yellow); }
  .ghostlab { font-size: 1.9px; font-weight: 800; font-style: italic; fill: var(--brand-cream); paint-order: stroke; stroke: rgb(0 0 0 / 0.5); stroke-width: 0.35px; }
  .ghostline { fill: none; stroke: var(--brand-cream); stroke-width: 0.22; stroke-dasharray: 0.7 0.5; opacity: 0.85; }
  .ghost { fill: var(--brand-cream); fill-opacity: 0.45; stroke: var(--brand-cream); stroke-width: 0.4; stroke-dasharray: 0.8 0.6; }
  .blink { animation: blink 0.7s ease-in-out infinite; }
  @keyframes blink { 50% { opacity: 0.15; } }
  .f200t { font-size: 6px; }
  .f200t.tl { text-anchor: end; }
  .f200t.tr { text-anchor: start; }
  .f200t.behind { fill: var(--brand-red); }
  .hatch { fill: var(--brand-yellow); }
  .bolt { fill: var(--brand-yellow); stroke: #111; stroke-width: 0.3; stroke-linejoin: round; }
  .mlab.big { font-size: 2.6px; }
  .topchev { font-size: 4.2px; font-weight: 900; fill: var(--brand-cyan); paint-order: stroke; stroke: #111; stroke-width: 0.4px; }
  .mlab { font-size: 1.7px; font-weight: 800; font-style: italic; fill: var(--text-primary); text-anchor: middle; paint-order: stroke; stroke: var(--surface-1); stroke-width: 0.35px; }
  .dot { fill: var(--series-1); }
  .dot-ring { fill: var(--surface-1); }
  .dot.inactive { fill: var(--text-secondary); }
</style>
