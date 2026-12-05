<script lang="ts" module>
  export type DayKind = 'f200' | 'interval' | 'tt' | 'sprint' | 'own' | 'other';
  export interface DayBlock {
    /** Klokketid for bolkens første passering (epoch ms). */
    startMs: number;
    /** Fra og til (s relativt til første passering). */
    a: number;
    b: number;
    /** Passeringer på start/mål (s relativt til første passering): rundene ligger mellom dem. */
    passings: number[];
    /** Nummeret til bolkens første runde i dagen (1-basert). */
    lap0: number;
  }
  /** Én linje i grafen: verdier per bolk, langs tiden (s relativt til bolkens første passering). */
  export interface DayLine {
    key: string;
    label: string;
    /** Venstre akse (watt) eller høyre akse (fart). */
    axis: 'left' | 'right';
    unit: 'W' | 'km/t';
    color: string;
    /** Trapp: én verdi per intervall (t[i] til t[i+1]), som snittfart per runde. */
    step?: boolean;
    dashed?: boolean;
    data: { t: number[]; v: (number | null)[] }[];
  }
  export interface DaySeg { id: string; block: number; t0: number; t1: number; label: string; kind: DayKind; go: () => void }
</script>

<script lang="ts">
  /**
   * Hele dagen i én graf: watt på venstre akse, fart på høyre (sensor og snitt per runde fra banen), bolkene etter
   * hverandre og pausene mellom dem klemt sammen. Linjene slås av og på under grafen. Under grafen en stripe med
   * dragene analysen fant, som i energikartet på F200. Trykk på et drag for å åpne det.
   */
  let { blocks, lines, segs }: { blocks: DayBlock[]; lines: DayLine[]; segs: DaySeg[] } = $props();
  const clipId = `dc${Math.random().toString(36).slice(2, 8)}`;

  /** Bredden i piksler: SVG-en tegnes 1:1, så teksten har samme størrelse på mobil og desktop. */
  let cw = $state(680);
  const W = $derived(Math.max(300, Math.round(cw)));
  const padL = 40, padR = 40, GAP = 12;
  /** Rundene (grå bokser) øverst, så grafen, stripen med dragene og klokkeslettene. */
  const r0 = 18, r1 = 34, y0 = 66, y1 = 246, s0 = 258, s1 = 286, axisY = 300, H = 308;
  const iw = $derived(W - padL - padR);
  /** Pausene mellom bolkene: klemt sammen (standard) eller vist i ekte lengde. */
  let pauses = $state(false);
  const abs = (b: DayBlock, t: number) => (b.startMs - blocks[0].startMs) / 1000 + t;
  const span = $derived(blocks.length ? abs(blocks[blocks.length - 1], blocks[blocks.length - 1].b) - abs(blocks[0], blocks[0].a) : 1);
  const total = $derived(blocks.reduce((s, b) => s + Math.max(1, b.b - b.a), 0));
  /** Hele dagen uten zoom: piksler per sekund og venstre kant for hver bolk. */
  const pxPerS0 = $derived(pauses ? iw / Math.max(1, span) : (iw - GAP * Math.max(0, blocks.length - 1)) / Math.max(1, total));
  const left0 = $derived.by(() => {
    const out: number[] = [];
    if (pauses) { for (const b of blocks) out.push(padL + (abs(b, b.a) - abs(blocks[0], blocks[0].a)) * pxPerS0); return out; }
    let x = padL;
    for (const b of blocks) { out.push(x); x += Math.max(1, b.b - b.a) * pxPerS0 + GAP; }
    return out;
  });
  /** Zoom: utsnittet som andel av hele dagen (0–1). Dra i grafen for å velge, klikk for å gå tilbake. */
  let zoom = $state<{ f0: number; f1: number } | null>(null);
  const zk = $derived(zoom ? 1 / Math.max(0.002, zoom.f1 - zoom.f0) : 1);
  const zoff = $derived(zoom ? padL + zoom.f0 * iw : padL);
  /** Fra hele-dagen-piksel til skjermpiksel, og tilbake. */
  const zx = (x: number) => padL + (x - zoff) * zk;
  const unzx = (x: number) => zoff + (x - padL) / zk;
  const pxPerS = $derived(pxPerS0 * zk);
  const left = $derived(left0.map(zx));
  const gapHalf = $derived((GAP * zk) / 2);
  /** Pausene som felter (px), når de vises i ekte lengde. */
  const gaps = $derived(pauses ? blocks.slice(1).map((_, i) => ({ x0: left[i] + widthOf(i), x1: left[i + 1] })).filter((g) => g.x1 - g.x0 > 1) : []);
  const xOf = (bi: number, t: number) => left[bi] + (Math.min(blocks[bi].b, Math.max(blocks[bi].a, t)) - blocks[bi].a) * pxPerS;
  const widthOf = (bi: number) => Math.max(1, blocks[bi].b - blocks[bi].a) * pxPerS;

  /** Linjer som er slått av (trykk i forklaringen). */
  let off = $state<Record<string, boolean>>({});
  const shown = $derived(lines.filter((l) => !off[l.key]));

  type Pt = { x: number; v: number | null };
  /**
   * Snitt i små tidsbøtter (minst 2 s og minst 2 px), så linja verken blir en vegg av punkter eller hakkete.
   * Tomme bøtter hoppes over; linja brytes bare der det mangler verdier i mer enn 5 s (null = brudd).
   */
  function bucket(bi: number, d: { t: number[]; v: (number | null)[] } | undefined): Pt[] {
    const b = blocks[bi];
    if (!d) return [];
    const bs = Math.max(1, 2 / pxPerS);
    const n = Math.max(1, Math.ceil((b.b - b.a) / bs));
    const sum = new Float64Array(n), cnt = new Uint32Array(n);
    for (let i = 0; i < d.t.length; i++) {
      const v = d.v[i];
      if (v === null || d.t[i] < b.a || d.t[i] > b.b) continue;
      const k = Math.min(n - 1, Math.floor((d.t[i] - b.a) / bs));
      sum[k] += v; cnt[k]++;
    }
    const pts: Pt[] = [];
    let lastT = -Infinity;
    for (let k = 0; k < n; k++) {
      if (!cnt[k]) continue;
      const t = b.a + (k + 0.5) * bs;
      if (t - lastT > Math.max(5, bs * 2.5) && pts.length) pts.push({ x: xOf(bi, t), v: null });
      pts.push({ x: xOf(bi, t), v: sum[k] / cnt[k] });
      lastT = t;
    }
    return pts;
  }
  /** Trapp: vannrett strek per intervall, med brudd mellom (punktpar). */
  function steps(bi: number, d: { t: number[]; v: (number | null)[] } | undefined): Pt[] {
    if (!d) return [];
    const pts: Pt[] = [];
    for (let i = 0; i + 1 < d.t.length; i++) {
      const v = d.v[i];
      if (v === null) { pts.push({ x: 0, v: null }); continue; }
      pts.push({ x: xOf(bi, d.t[i]), v }, { x: xOf(bi, d.t[i + 1]), v });
    }
    return pts;
  }
  const pts = $derived(lines.map((l) => blocks.map((_, bi) => (l.step ? steps(bi, l.data[bi]) : bucket(bi, l.data[bi])))));

  /** Fem like rutenett-linjer, og tallene på hver akse på samme høyde. */
  const N_GRID = 4;
  /** Aksene: watt fra 0, fart fra 20 km/t (eller lavere hvis du kjørte saktere), toppen rundet opp. */
  function range(side: 'left' | 'right') {
    const ls = shown.filter((l) => l.axis === side);
    if (!ls.length) return null;
    let hi = -Infinity, lo = Infinity;
    for (const l of ls) for (const bl of pts[lines.indexOf(l)]) for (const p of bl) if (p.v !== null) { hi = Math.max(hi, p.v); lo = Math.min(lo, p.v); }
    // Runde tall på hver rutenett-linje: 50 W eller 5 km/t om gangen
    const unitStep = side === 'left' ? 50 : 5;
    if (!Number.isFinite(hi)) return { min: 0, max: unitStep * N_GRID, unit: ls[0].unit, color: ls[0].color };
    const min = side === 'left' ? 0 : Math.max(0, Math.min(20, Math.floor(lo / 10) * 10));
    const g = Math.max(unitStep, Math.ceil((hi - min) / N_GRID / unitStep) * unitStep);
    return { min, max: min + g * N_GRID, unit: ls[0].unit, color: ls[0].color };
  }
  const axL = $derived(range('left'));
  const axR = $derived(range('right'));
  const ysOf = (ax: { min: number; max: number } | null) => (v: number) => (ax ? y1 - ((v - ax.min) / (ax.max - ax.min)) * (y1 - y0) : y1);
  const ysL = $derived(ysOf(axL));
  const ysR = $derived(ysOf(axR));
  const gridY = Array.from({ length: N_GRID + 1 }, (_, i) => y1 - (i / N_GRID) * (y1 - y0));
  const tickVal = (ax: { min: number; max: number }, i: number) => ax.min + (i / N_GRID) * (ax.max - ax.min);
  const tickTxt = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1).replace('.', ','));

  const paths = $derived(lines.map((l, li) => {
    const ys = l.axis === 'left' ? ysL : ysR;
    return pts[li].map((bl) => {
      let d = '', pen = false;
      for (const p of bl) {
        if (p.v === null) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${p.x.toFixed(1)} ${ys(p.v).toFixed(1)}`;
        pen = true;
      }
      return d;
    });
  }));
  /** Bolker uten noen synlige verdier. */
  const empty = $derived(blocks.map((_, bi) => !shown.some((l) => pts[lines.indexOf(l)][bi].some((p) => p.v !== null))));

  /** Én grå boks per runde, som segmentene på Strava. */
  const laps = $derived(blocks.flatMap((b, bi) => b.passings.slice(0, -1).map((p, k) => ({ bi, k, n: b.lap0 + k, t0: p, t1: b.passings[k + 1], x0: xOf(bi, p), x1: xOf(bi, b.passings[k + 1]) }))));
  const placed = $derived(segs.filter((s) => s.block < blocks.length).map((s) => ({ ...s, x0: xOf(s.block, s.t0), x1: xOf(s.block, s.t1) })));
  const kinds = $derived([...new Set(placed.map((s) => s.kind))]);
  const KIND_LABEL: Record<DayKind, string> = { f200: 'F200', interval: 'Intervall / hardt drag', tt: 'Tempoløp', sprint: 'Sprint', own: 'Egne drag', other: 'Rolig bolk' };

  const clock = (ms: number) => new Date(ms).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' });
  const clockS = (ms: number) => new Date(ms).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Oslo' });
  /** Klokkeslett under hver bolk, uten at de kolliderer. Zoomet inn: jevnt fordelt, med sekunder. */
  const xLabels = $derived.by(() => {
    const out: { x: number; text: string }[] = [];
    if (zoom) {
      for (let x = padL; x <= W - padR - 50; x += 120) { const a = at(x); if (a) out.push({ x, text: clockS(blocks[a.bi].startMs + a.t * 1000) }); }
      return out;
    }
    let last = -Infinity;
    blocks.forEach((b, bi) => {
      const x = left[bi];
      if (x - last < 38) return;
      out.push({ x, text: clock(b.startMs + b.a * 1000) });
      last = x;
    });
    return out;
  });

  let hover = $state<{ bi: number; t: number; x: number } | null>(null);
  /** Bolk og tid ved en skjermpiksel. */
  function at(px: number): { bi: number; t: number } | null {
    let bi = -1;
    for (let i = 0; i < blocks.length; i++) if (px >= left[i] - gapHalf) bi = i;
    if (bi < 0) return null;
    const b = blocks[bi];
    return { bi, t: Math.min(b.b, Math.max(b.a, b.a + (px - left[bi]) / pxPerS)) };
  }
  const pxOf = (e: PointerEvent) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * W; };
  /** Utsnittet som dras opp (skjermpiksler). */
  let drag = $state<{ x0: number; x1: number } | null>(null);
  function onmove(e: PointerEvent) {
    const px = pxOf(e);
    if (drag) drag = { ...drag, x1: Math.max(padL, Math.min(W - padR, px)) };
    const a = at(px);
    hover = a ? { ...a, x: xOf(a.bi, a.t) } : null;
  }
  function ondown(e: PointerEvent) {
    if ((e.target as Element).closest('.seg') || e.button > 0) return;
    const px = pxOf(e);
    if (px < padL || px > W - padR) return;
    drag = { x0: px, x1: px };
    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
  }
  function onup() {
    if (!drag) return;
    const a = Math.min(drag.x0, drag.x1), b = Math.max(drag.x0, drag.x1);
    drag = null;
    if (b - a > 6) {
      const f0 = (unzx(a) - padL) / iw, f1 = (unzx(b) - padL) / iw;
      zoom = { f0: Math.max(0, f0), f1: Math.min(1, f1) };
    } else if (zoom) zoom = null;
  }
  const fmt = (v: number, unit: 'W' | 'km/t') => (unit === 'W' ? `${Math.round(v)} W` : `${v.toFixed(1).replace('.', ',')} km/t`);
  /** Verdien til en linje der markøren står. */
  function valueAt(l: DayLine, bi: number, t: number): number | null {
    const d = l.data[bi];
    if (!d || !d.t.length) return null;
    if (l.step) {
      for (let i = 0; i + 1 < d.t.length; i++) if (t >= d.t[i] && t < d.t[i + 1]) return d.v[i];
      return null;
    }
    let best: number | null = null, dist = Infinity;
    const lo = Math.max(0, d.t.findIndex((x) => x >= t - 3));
    for (let i = lo; i < d.t.length && d.t[i] <= t + 3; i++) if (d.v[i] !== null && Math.abs(d.t[i] - t) < dist) { dist = Math.abs(d.t[i] - t); best = d.v[i]; }
    return best;
  }
  const read = $derived.by(() => {
    if (!hover) return null;
    const h = hover;
    const vals = shown.map((l) => { const v = valueAt(l, h.bi, h.t); return v === null ? null : { l, text: fmt(v, l.unit) }; }).filter((x) => x !== null);
    const seg = placed.find((s) => s.block === h.bi && h.t >= s.t0 && h.t <= s.t1) ?? null;
    const lap = laps.find((l) => l.bi === h.bi && h.t >= l.t0 && h.t < l.t1) ?? null;
    return { lap, time: clock(blocks[h.bi].startMs + h.t * 1000), vals, seg, block: h.bi + 1 };
  });
</script>

{#if blocks.length && lines.length}
  <figure class="day" bind:clientWidth={cw}>
    <p class="cap"><b>Hele dagen</b> {pauses ? 'med pausene mellom bolkene' : 'pausene mellom bolkene klemt sammen'} · <button type="button" class="lnk" onclick={() => { pauses = !pauses; zoom = null; }}>{pauses ? 'Klem sammen pauser' : 'Vis pauser'}</button>{#if zoom}{' · '}<button type="button" class="lnk" onclick={() => (zoom = null)}>Vis hele dagen</button>{/if}</p>
    <svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="Hele dagen: {lines.map((l) => l.label.toLowerCase()).join(', ')}, med dragene analysen fant" onpointermove={onmove} onpointerleave={() => (hover = null)} onpointerdown={ondown} onpointerup={onup} onpointercancel={() => (drag = null)} class:zoomed={!!zoom}>
      <defs><clipPath id={clipId}><rect x={padL} y="0" width={iw} height={H} /></clipPath></defs>
      {#each gridY as gy, i (i)}
        <line x1={padL} x2={W - padR} y1={gy} y2={gy} class="grid" />
        {#if axL}<text x={padL - 6} y={gy + 3} class="tick" text-anchor="end" style:fill={axL.color}>{tickTxt(tickVal(axL, i))}</text>{/if}
        {#if axR}<text x={W - padR + 6} y={gy + 3} class="tick" style:fill={axR.color}>{tickTxt(tickVal(axR, i))}</text>{/if}
      {/each}
      <text x={padL - 6} y={(r0 + r1) / 2 + 4} class="tick" text-anchor="end">Runde</text>
      {#if axL}<text x={padL - 6} y={y0 - 14} class="unit" text-anchor="end" style:fill={axL.color}>{axL.unit}</text>{/if}
      {#if axR}<text x={W - padR + 6} y={y0 - 14} class="unit" style:fill={axR.color}>{axR.unit}</text>{/if}
      <g clip-path="url(#{clipId})">
      {#each laps as l (l.bi + ':' + l.k)}
        <rect x={l.x0 + 0.5} y={r0} width={Math.max(1, l.x1 - l.x0 - 1)} height={r1 - r0} rx="2" class="lapb" class:cur={!!hover && hover.bi === l.bi && hover.t >= l.t0 && hover.t < l.t1} />
        {#if l.x1 - l.x0 > String(l.n).length * 7 + 6}<text x={(l.x0 + l.x1) / 2} y={(r0 + r1) / 2 + 4} class="lapn" text-anchor="middle">{l.n}</text>{/if}
      {/each}
      {#each gaps as g, i (i)}<rect x={g.x0} y={y0} width={g.x1 - g.x0} height={y1 - y0} class="gap" />{/each}
      {#each placed as s (s.id)}
        <rect x={s.x0} y={y0} width={Math.max(1, s.x1 - s.x0)} height={y1 - y0} class="band {s.kind}" />
      {/each}
      {#each lines as l, li (l.key)}
        {#if !off[l.key]}
          {#each paths[li] as p, bi (bi)}<path d={p} class="line" class:dashed={l.dashed} class:step={l.step} style:stroke={l.color} />{/each}
        {/if}
      {/each}
      {#each blocks as _, bi (bi)}
        {#if empty[bi] && widthOf(bi) > 34}
          {@const cx = left[bi] + widthOf(bi) / 2}
          {@const cy = (y0 + y1) / 2}
          <text x={cx} y={cy} class="none" text-anchor="middle" transform="rotate(-90 {cx} {cy})">ingen data</text>
        {/if}
        {#if bi > 0 && !pauses}<line x1={left[bi] - gapHalf} x2={left[bi] - gapHalf} y1={y0} y2={s1} class="brk" />{/if}
      {/each}

      {#each placed as s (s.id)}
        <g class="seg {s.kind}" role="button" tabindex="0" aria-label="Åpne {s.label}" onclick={s.go} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.go(); } }}>
          <rect x={s.x0} y={s0} width={Math.max(3, s.x1 - s.x0)} height={s1 - s0} rx="3" />
          {#if s.x1 - s.x0 > s.label.length * 6.5 + 8}<text x={(s.x0 + s.x1) / 2} y={(s0 + s1) / 2 + 4} text-anchor="middle">{s.label}</text>{/if}
        </g>
      {/each}

      {#if drag && Math.abs(drag.x1 - drag.x0) > 2}<rect x={Math.min(drag.x0, drag.x1)} y={r0} width={Math.abs(drag.x1 - drag.x0)} height={s1 - r0} class="brush" />{/if}
      </g>
      {#each xLabels as l (l.x)}<text x={l.x} y={axisY + 4} class="tick">{l.text}</text>{/each}
      {#if hover}<line x1={hover.x} x2={hover.x} y1={y0} y2={s1} class="cursor" />{/if}
    </svg>
    <div class="legend">
      {#each lines as l (l.key)}
        <button type="button" class="tog" class:off={off[l.key]} aria-pressed={!off[l.key]} onclick={() => (off = { ...off, [l.key]: !off[l.key] })} title={off[l.key] ? `Vis ${l.label.toLowerCase()}` : `Skjul ${l.label.toLowerCase()}`}>
          <i class="sw ln" class:dashed={l.dashed} style:border-color={l.color}></i>{l.label}
        </button>
      {/each}
      {#each kinds as k (k)}<span><i class="sw box {k}"></i>{KIND_LABEL[k]}</span>{/each}
      {#if pauses}<span><i class="sw box gapc"></i>Pause</span>{:else}<span><i class="sw brkc"></i>Pause mellom bolker</span>{/if}
    </div>
    <p class="read">
      {#if read}
        <b>{read.time}</b> · bolk {read.block}{#if read.lap}{' · '}runde {read.lap.n} ({(read.lap.t1 - read.lap.t0).toFixed(2).replace('.', ',')} s){/if}{#each read.vals as v (v.l.key)}{' · '}<span style:color={v.l.color}>{v.l.label}</span> {v.text}{/each}{#if read.seg}{' · '}<b>{read.seg.label}</b>{/if}
      {:else}
        {zoom ? 'Zoomet inn. Klikk i grafen for å gå tilbake til hele dagen, eller dra for å zoome mer.' : 'Dra over et utsnitt i grafen for å zoome inn. Hold over for tall, trykk på watt eller fart under grafen for å slå dem av og på, og på et drag i stripen for å åpne det.'}
      {/if}
    </p>
  </figure>
{/if}

<style>
  .day { margin: 14px 0 6px; }
  svg { display: block; max-width: 100%; touch-action: pan-y; }
  .cap { margin: 0 0 2px 4px; font-size: 13px; color: var(--text-secondary); }
  .cap b { color: var(--text-primary); }
  svg { cursor: crosshair; user-select: none; -webkit-user-select: none; }
  svg.zoomed { cursor: zoom-out; }
  .brush { fill: color-mix(in srgb, var(--brand-cyan) 18%, transparent); stroke: var(--brand-cyan); stroke-width: 1; pointer-events: none; }
  .lapb { fill: var(--grid-strong); opacity: 0.55; }
  .lapb.cur { opacity: 1; }
  .lapn { font-size: 10px; fill: var(--text-primary); pointer-events: none; font-variant-numeric: tabular-nums; }
  .lnk { all: unset; cursor: pointer; color: var(--brand-cyan); font-weight: 600; }
  .lnk:hover { text-decoration: underline; }
  .lnk:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; border-radius: 3px; }
  .gap, .sw.gapc { fill: color-mix(in srgb, var(--text-secondary) 8%, transparent); background: color-mix(in srgb, var(--text-secondary) 14%, transparent); }
  .grid { stroke: var(--grid); stroke-width: 1; }
  .tick { font-size: 11px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .unit { font-size: 11px; font-weight: 600; }
  .line { fill: none; stroke-width: 1.5; stroke-linejoin: round; }
  .line.step { stroke-width: 2; }
  .line.dashed { stroke-dasharray: 5 3; }
  .brk { stroke: var(--grid-strong); stroke-width: 1; stroke-dasharray: 2 3; }
  .band { opacity: 0.12; }
  .band.f200, .seg.f200 rect, .box.f200 { fill: var(--brand-red); background: var(--brand-red); }
  .band.interval, .seg.interval rect, .box.interval { fill: var(--brand-cyan); background: var(--brand-cyan); }
  .band.sprint, .seg.sprint rect, .box.sprint { fill: var(--series-7); background: var(--series-7); }
  .band.tt, .seg.tt rect, .box.tt { fill: var(--series-3); background: var(--series-3); }
  .band.own, .seg.own rect, .box.own { fill: var(--brand-yellow); background: var(--brand-yellow); }
  .band.other { opacity: 0; }
  .seg.other rect, .box.other { fill: var(--grid-strong); background: var(--grid-strong); }
  .seg.other text { fill: var(--text-secondary); font-weight: 500; }
  .none { font-size: 11px; font-style: italic; fill: var(--text-secondary); }
  .seg { cursor: pointer; }
  .seg rect { stroke: var(--surface-1); stroke-width: 2; }
  .seg:hover rect, .seg:focus-visible rect { stroke: var(--text-primary, currentColor); }
  .seg:focus { outline: none; }
  .seg text { font-size: 12px; font-weight: 700; fill: #fff; pointer-events: none; }
  .seg.interval text, .seg.own text { fill: #10161c; }
  .cursor { stroke: var(--text-primary, currentColor); stroke-width: 1; opacity: 0.45; pointer-events: none; }
  .legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin: 6px 0 0 4px; font-size: 12px; color: var(--text-secondary); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .tog { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--grid-strong); background: transparent;
    color: var(--text-primary); font: inherit; font-size: 12px; cursor: pointer; }
  .tog:hover { border-color: var(--text-secondary); }
  .tog:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 1px; }
  .tog.off { color: var(--text-secondary); opacity: 0.55; text-decoration: line-through; }
  .sw { display: inline-block; width: 16px; height: 0; }
  .sw.ln { border-top: 2px solid; }
  .sw.ln.dashed { border-top-style: dashed; }
  .sw.box { height: 10px; border-radius: 3px; }
  .sw.brkc { width: 0; height: 12px; border-left: 1px dashed var(--grid-strong); }
  .read { margin: 6px 0 0 4px; font-size: 13px; color: var(--text-secondary); min-height: 1.4em; }
  .read b { color: var(--text-primary); }
</style>
