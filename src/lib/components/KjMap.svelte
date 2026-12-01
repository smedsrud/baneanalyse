<script lang="ts">
  import type { F200Report } from '../analysis';

  import { defaultParams } from '../track3d';
  import { ASKER } from '../track';
  let { report, lane = null }: { report: F200Report; lane?: { x0: number; x1: number; m: number }[] | null } = $props();
  const r = $derived(report);

  const W = 680, padL = 44, padR = 14;
  // Tilløpet fra 700 m før start/mål (eller fra du kom inn på banen, hvis det er kortere), til slutten av 200m
  const X_MAX = $derived(Math.min(700, Math.max(260, Math.ceil(Math.max(0, ...(report.usedCurve ?? []).map((q) => q.x)) / 10) * 10)));
  const X_MIN = -200; // slutten av 200m
  const iw = W - padL - padR;
  const xs = (x: number) => padL + ((X_MAX - x) / (X_MAX - X_MIN)) * iw;

  // Verdi per kJ: stripe langs banen
  const segs = $derived((r.valueMap ?? []).filter((v) => v.fromX <= X_MAX + 10 && v.toX >= X_MIN - 1));
  const vmax = $derived(Math.max(0.01, ...segs.map((v) => v.hsPerKJ ?? 0)));
  const alpha = (v: number | null) => (v === null ? 0.08 : 0.1 + 0.9 * Math.max(0, v) / vmax);

  // Sted-navn langs stripen
  const places = $derived.by(() => {
    const out: { from: number; to: number; label: string }[] = [];
    let cur = '', from = X_MAX;
    for (let x = X_MAX; x >= X_MIN; x -= 2) {
      const p = r.placeAt(x);
      if (p !== cur) {
        if (cur) out.push({ from, to: x, label: cur });
        cur = p; from = x;
      }
    }
    out.push({ from, to: X_MIN, label: cur });
    return out;
  });
  const nice = (p: string) => (p === 'oppløpssiden' ? 'oppløp' : p === 'langsiden bak' ? 'langside bak' : p);

  // Energi brukt: all energi (linjer) og delen over terskel, W′ (skravert), deg mot ideell innsats
  const cur = $derived((r.usedCurve ?? []).filter((q) => q.x <= X_MAX));
  /** Startverdi ved venstre kant, så kurvene starter på 0 der grafen starter. */
  const zero = $derived(cur[0] ?? { you: 0, ideal: 0, youTot: 0, idealTot: 0 });
  const rel = (q: (typeof cur)[number]) => ({ you: q.you - zero.you, ideal: q.ideal - zero.ideal, youTot: q.youTot - zero.youTot, idealTot: q.idealTot - zero.idealTot });
  const ymax = $derived(Math.max(0.5, ...cur.flatMap((q) => { const z = rel(q); return [z.youTot, z.idealTot, z.you, z.ideal]; })) * 1.08);
  const y0 = 100, y1 = 232;
  const ys = (kj: number) => y1 - (kj / ymax) * (y1 - y0);
  const line = (k: 'you' | 'ideal' | 'youTot' | 'idealTot') => cur.map((q, i) => `${i ? 'L' : 'M'}${xs(q.x).toFixed(1)} ${ys(rel(q)[k]).toFixed(1)}`).join(' ');
  /** Din W′ som flate fra 0. */
  const wArea = $derived(cur.length ? `${line('you')} L${xs(cur[cur.length - 1].x).toFixed(1)} ${ys(0)} L${xs(cur[0].x).toFixed(1)} ${ys(0)} Z` : '');
  // Aksen: minus før start/mål, pluss inne i 200m
  // Hele runder: hver gang du passerer start/mål før 200m (200, 400, 600 … m før start/mål)
  const L = 200;
  const laps = $derived(Array.from({ length: Math.floor(X_MAX / L) }, (_, i) => (i + 1) * L).filter((x) => x <= X_MAX));

  // Høyde i banen: eget felt under energien, meter fra svart strek langs dekket
  const tp = defaultParams(ASKER);
  const FENCE_M = Math.max(tp.widthStraight, tp.widthBend), BLUE_M = tp.blueStraight;
  /** Én strek per hel runde: snittet for runden, klippet til grafens bredde. */
  const laneCur = $derived((lane ?? []).filter((q) => q.x1 < X_MAX && q.x0 > X_MIN).map((q) => ({ ...q, a: Math.min(X_MAX, q.x0), b: Math.max(X_MIN, q.x1) })));
  const hasLane = $derived(laneCur.length > 0);
  /** Fra der grafen starter til første passering på start/mål: rullestart uten rundetid, så høyden kan ikke regnes. */
  const noLane = $derived.by(() => {
    if (!hasLane) return null;
    const first = Math.max(...laneCur.map((q) => q.a));
    return first < X_MAX - 5 ? { a: X_MAX, b: first } : null;
  });
  const l0 = 258, l1 = 318;
  const yl = (m: number) => l1 - (Math.min(FENCE_M, Math.max(0, m)) / FENCE_M) * (l1 - l0);
  const axisY = $derived(hasLane ? l1 : y1);
  const H = $derived(axisY + 30);

  const ticks = $derived.by(() => {
    const st = X_MAX - X_MIN > 520 ? 100 : 50;
    const out: number[] = [];
    for (let t = Math.floor(X_MAX / st) * st; t >= X_MIN; t -= st) out.push(t);
    return out;
  });
  const lab = (x: number) => (x > 0 ? `−${Math.round(x)}` : `${Math.round(-x)}`);
  const jumpX = $derived(r.ideal?.jumpX ?? null);

  let hoverX = $state<number | null>(null);
  function onmove(e: PointerEvent) {
    const svg = e.currentTarget as SVGSVGElement;
    const b = svg.getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width) * W;
    const x = X_MAX - ((px - padL) / iw) * (X_MAX - X_MIN);
    hoverX = Math.max(X_MIN, Math.min(X_MAX, x));
  }
  const hover = $derived.by(() => {
    if (hoverX === null) return null;
    const v = segs.find((s) => hoverX! <= s.fromX && hoverX! > s.toX) ?? null;
    let q = null as (typeof cur)[number] | null, d = Infinity;
    for (const c of cur) { const dd = Math.abs(c.x - hoverX); if (dd < d) { d = dd; q = c; } }
    const ln = laneCur.find((c) => hoverX! <= c.a && hoverX! >= c.b) ?? null;
    return { x: hoverX, v, q, ln };
  });
  const atX = (x: number) => (x >= 0 ? `−${Math.round(x)} m (før start/mål)` : `${Math.round(-x)} m inn i 200m`);
</script>

{#if segs.length && cur.length}
  <div class="kjmap">
    <svg viewBox="0 0 {W} {H}" role="img" aria-label="Hvor en ekstra kJ er verdt mest langs banen, og kJ brukt mot ideell innsats" onpointermove={onmove} onpointerleave={() => (hoverX = null)}>
      <text x={padL} y="12" class="cap">Hvor energi er mest verdt <tspan class="dim">(mørkere = 1 kJ ekstra gir raskere tid)</tspan></text>
      {#each segs as s}
        <rect x={xs(s.fromX)} y="20" width={Math.max(0.5, xs(s.toX) - xs(s.fromX)) + 0.4} height="30" class="val" style:opacity={alpha(s.hsPerKJ)} />
      {/each}
      {#each places as p}
        {@const a = xs(Math.min(p.from, X_MAX))}
        {@const b = xs(Math.max(p.to, X_MIN))}
        <line x1={a} y1="20" x2={a} y2="56" class="sep" />
        {#if b - a > 70}<text x={(a + b) / 2} y="66" class="place" text-anchor="middle">{nice(p.label)}</text>{/if}
      {/each}

      <text x={padL} y="88" class="cap">Energi brukt (kJ) <tspan class="dim">fra venstre kant, skravert = over terskel (W′)</tspan></text>
      <path d={wArea} class="wfill" />
      <path d={line('ideal')} class="idealw" />
      <path d={line('idealTot')} class="ideal" />
      <path d={line('youTot')} class="you" />

      {#each laps as x}
        <line x1={xs(x)} y1={y0} x2={xs(x)} y2={y1} class="lap" />
        {#if hasLane}<line x1={xs(x)} y1={l0} x2={xs(x)} y2={l1} class="lap" />{/if}
      {/each}
      {#if hasLane}
        <text x={padL} y={l0 - 8} class="cap">Høyde i banen <tspan class="dim">snitt per runde, meter fra svart, fra rundelengden</tspan></text>
        <line x1={padL} x2={W - padR} y1={yl(0)} y2={yl(0)} class="lblack" />
        <line x1={padL} x2={W - padR} y1={yl(BLUE_M)} y2={yl(BLUE_M)} class="lblue" />
        <line x1={padL} x2={W - padR} y1={yl(FENCE_M)} y2={yl(FENCE_M)} class="lfence" />
        <text x={padL - 6} y={yl(0) + 3} class="tick" text-anchor="end">svart</text>
        <text x={padL - 6} y={yl(BLUE_M) + 3} class="tick" text-anchor="end">blå</text>
        <text x={padL - 6} y={yl(FENCE_M) + 3} class="tick" text-anchor="end">vant</text>
        {#if noLane}
          <rect x={xs(noLane.a)} y={l0} width={xs(noLane.b) - xs(noLane.a)} height={l1 - l0} class="nolane" />
          <text x={(xs(noLane.a) + xs(noLane.b)) / 2} y={(l0 + l1) / 2 + 3} class="nolanet" text-anchor="middle">{xs(noLane.b) - xs(noLane.a) > 150 ? 'Rullestart fra sikkerhetssonen: høyde ikke målt' : 'Høyde ikke målt'}</text>
        {/if}
        {#each laneCur as q}
          <line x1={xs(q.a) + 1.5} x2={xs(q.b) - 1.5} y1={yl(q.m)} y2={yl(q.m)} class="lane" />
          {#if xs(q.b) - xs(q.a) > 44}<text x={(xs(q.a) + xs(q.b)) / 2} y={yl(q.m) - 5} class="lanev" text-anchor="middle">{q.m.toFixed(1)} m</text>{/if}
        {/each}
      {/if}
      <line x1={xs(0)} y1="20" x2={xs(0)} y2={axisY} class="start" />
      <text x={xs(0) + 4} y={y1 - 4} class="mark">Start</text>
      {#if jumpX !== null && jumpX <= X_MAX}
        <line x1={xs(jumpX)} y1={y0} x2={xs(jumpX)} y2={y1} class="jump" />
        <text x={xs(jumpX) + 4} y={y0 + 10} class="mark">Ideell innsats: full gass herfra</text>
      {/if}

      {#each ticks as t}
        <text x={xs(t)} y={axisY + 14} class="tick" text-anchor="middle">{lab(t)}</text>
      {/each}
      <text x={W - padR} y={H - 2} class="tick" text-anchor="end">meter fra start (minus = før start/mål)</text>
      <text x={padL - 6} y={ys(0) + 3} class="tick" text-anchor="end">0</text>
      <text x={padL - 6} y={ys(ymax / 1.08) + 3} class="tick" text-anchor="end">{(ymax / 1.08).toFixed(0)}</text>

      {#if hover}
        <line x1={xs(hover.x)} y1="20" x2={xs(hover.x)} y2={axisY} class="cursor" />
      {/if}
    </svg>
    <div class="legend">
      <span><i class="sw you"></i>Deg, all energi</span><span><i class="sw ideal"></i>Ideell innsats, all energi</span><span><i class="sw wfc"></i>Deg over terskel (W′)</span><span><i class="sw idw"></i>Ideell innsats over terskel</span><span><i class="sw lapc"></i>Hel runde</span>{#if hasLane}<span><i class="sw lanec"></i>Høyde i banen, snitt per runde</span>{/if}
    </div>
    <p class="read">
      {#if hover}
        <b>{atX(hover.x)}</b> ({r.placeAt(hover.x)}).
        {#if hover.v?.hsPerKJ != null}1 kJ ekstra her gir ca {hover.v.hsPerKJ.toFixed(0)} hundredeler raskere 200.{/if}
        {#if hover.q}{@const z = rel(hover.q)}Du har brukt {z.youTot.toFixed(1)} kJ, {z.you.toFixed(1)} av dem over terskel. Ideell innsats: {z.idealTot.toFixed(1)} kJ, {z.ideal.toFixed(1)} over terskel.{/if}
        {#if hover.ln}Snitthøyde denne runden ca {hover.ln.m.toFixed(1)} m fra svart.{/if}
      {:else}
        Hold markøren over figuren for tall. Fargen øverst viser hvor mye raskere 200m blir hvis du hadde brukt 1 kJ ekstra akkurat der. Linjene er all energi du har tråkket fra venstre kant, det skraverte feltet er delen over terskel (W′), som er den som tømmes i en sprint. Ideell innsats kjører med din watt fram til opptrappingen.
      {/if}
    </p>
  </div>
{/if}

<style>
  .kjmap { margin: 4px 0 2px; }
  svg { width: 100%; height: auto; display: block; touch-action: pan-y; }
  .cap { font-size: 12px; font-weight: 600; fill: var(--text-primary, currentColor); }
  .dim { font-weight: 400; fill: var(--text-secondary); }
  .val { fill: var(--series-2); }
  .sep { stroke: var(--grid-strong, var(--grid)); stroke-width: 1; }
  .place { font-size: 11px; fill: var(--text-secondary); }
  .wfill { fill: var(--series-1); opacity: 0.22; }
  .idealw { fill: none; stroke: var(--text-secondary); stroke-width: 1.2; stroke-dasharray: 1.5 3; opacity: 0.9; }
  .ideal { fill: none; stroke: var(--text-secondary); stroke-width: 2; stroke-dasharray: 5 3; }
  .you { fill: none; stroke: var(--series-1); stroke-width: 2.5; }
  .start { stroke: var(--text-secondary); stroke-width: 1; stroke-dasharray: 2 3; }
  .jump { stroke: var(--text-secondary); stroke-width: 1; stroke-dasharray: 2 3; opacity: 0.8; }
  .mark { font-size: 11px; fill: var(--text-secondary); }
  .tick { font-size: 10px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .lap { stroke: var(--grid-strong); stroke-width: 1; }
  .lblack { stroke: var(--text-primary, currentColor); stroke-width: 1; opacity: 0.5; }
  .lblue { stroke: var(--track-blue); stroke-width: 1; opacity: 0.8; }
  .lfence { stroke: var(--grid-strong); stroke-width: 1; stroke-dasharray: 3 3; }
  .lane { stroke: var(--series-2); stroke-width: 3; stroke-linecap: round; }
  .nolane { fill: color-mix(in srgb, var(--text-secondary) 10%, transparent); }
  .nolanet { font-size: 10px; font-style: italic; fill: var(--text-secondary); }
  .lanev { font-size: 10px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .sw.lapc { width: 0; height: 12px; border-top: 0; border-left: 1px solid var(--grid-strong); }
  .sw.lanec { border-top: 3px solid var(--series-2); }
  .cursor { stroke: var(--text-primary, currentColor); stroke-width: 1; opacity: 0.5; }
  .legend { display: flex; gap: 14px; font-size: 12px; color: var(--text-secondary); margin: 2px 0 0 4px; flex-wrap: wrap; }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .sw { display: inline-block; width: 14px; height: 0; border-top: 3px solid var(--series-1); }
  .sw.ideal { border-top: 2px dashed var(--text-secondary); }
  .sw.wfc { height: 8px; border: 0; background: var(--series-1); opacity: 0.3; border-radius: 2px; }
  .sw.idw { border-top: 1.5px dotted var(--text-secondary); }
  .read { margin: 6px 0 0 4px; font-size: 13px; color: var(--text-secondary); min-height: 2.6em; line-height: 1.4; }
  .read b { color: var(--text-primary, currentColor); }
</style>
