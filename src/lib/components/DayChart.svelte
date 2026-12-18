<script lang="ts" module>
  /** part: deler av ett drag (for eksempel 100 m i et tempoløp), nøytrale og uten forklaring. */
  export type DayKind = 'f200' | 'interval' | 'tt' | 'sprint' | 'own' | 'other' | 'part' | 'z1' | 'z2' | 'z3';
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
    /** Sykkeldata uten bane: ingen runder, ingen fart fra banen, ingen steder i banen. */
    noTrack?: boolean;
  }
  /** Én linje i grafen: verdier per bolk, langs tiden (s relativt til bolkens første passering). */
  export interface DayLine {
    key: string;
    label: string;
    /** Venstre akse (watt) eller høyre akse (fart). */
    /** Venstre akse (watt), høyre (fart), pulsaksen ytterst til høyre, eller W′bal (kJ) ytterst til venstre. Kraft (Nm) bruker samme akse som W′bal. */
    axis: 'left' | 'right' | 'hr' | 'kj';
    unit: 'W' | 'km/t' | 'bpm' | 'kJ' | 'Nm' | 'α1' | 'rpm';
    /** Av når grafen åpnes (slås på under grafen). */
    startOff?: boolean;
    color: string;
    /** Trapp: én verdi per intervall (t[i] til t[i+1]), som snittfart per runde. */
    step?: boolean;
    dashed?: boolean;
    /** Sekunder mellom verdiene når de er glisne (α1 hvert 5. s): linja brytes først ved dobbelt så stort hull. */
    every?: number;
    data: { t: number[]; v: (number | null)[] }[];
  }
  export interface DaySeg {
    id: string; block: number; t0: number; t1: number; label: string; kind: DayKind; go: () => void;
    /** Kort tall nederst i feltet i grafen, for eksempel watt inn → ut. */
    note?: string;
    /** Kort tall øverst i feltet, for eksempel puls inn → ut. */
    noteTop?: string;
    /** Tallet nederst til høyre i feltet i stedet for midt på (der linjene ofte ligger lavt midt i draget). */
    noteRight?: boolean;
    /** Eget segment (merket av deg): fargen følger typen, og et lite hjørne viser at det er ditt. Kan slettes. */
    own?: boolean;
  }
  /** Drag som henger sammen (en serie intervaller): fra første til siste, over rundene. */
  /** Markerte felt over hele grafen (for eksempel beste 5 og 10 s), med etikett øverst. */
  export interface DayMark { block: number; t0: number; t1: number; label: string; /** Farge og styrke på feltet (0–1). */ color?: string; strength?: number; /** Punkt på pulslinja i stedet for felt (LT1/LT2). */ hr?: number }
  export interface DayGroup { id: string; label: string; b0: number; t0: number; b1: number; t1: number; go: () => void; kind?: 'interval' | 'f200' }
</script>

<script lang="ts">
  import type { DaySel } from './SegmentDialog.svelte';
  import type { Snippet } from 'svelte';
  import { placeName, type TrackConfig } from '../track';
  import { xmode } from '../xmode.svelte';
  /**
   * Hele dagen i én graf: watt på venstre akse, fart på høyre (sensor og snitt per runde fra banen), bolkene etter
   * hverandre og pausene mellom dem klemt sammen. Linjene slås av og på under grafen. Under grafen en stripe med
   * dragene analysen fant, som i energikartet på F200. Trykk på et drag for å åpne det.
   */
  let { blocks, lines, segs, hrMax = null, onsegment, hidden = [], onlyDrag = false, onhide, ondelete, ononly, links, groups = [], wholeLabel = 'Vis hele dagen', posAt, track, marks = [], lapLabel, distAt, placeLaps = 2 }: {
    blocks: DayBlock[]; lines: DayLine[]; segs: DaySeg[];
    /** Lagre utsnittet som segment (vises når du har zoomet inn). */
    onsegment?: (sel: DaySel) => void;
    /** Makspuls, til prosenten bak pulsen når du holder over grafen. */
    hrMax?: number | null;
    /** Drag som er skjult (id-er): tas ut av grafen og klemmes sammen som pausene. */
    hidden?: string[];
    /** Vis bare dragene: kjøringen mellom dem (og rolige bolker) tas ut. */
    onlyDrag?: boolean;
    /** Skjul eller vis et drag igjen. */
    onhide?: (id: string, hide: boolean) => void;
    /** Slett et eget drag (spør først). */
    ondelete?: (id: string) => void;
    ononly?: (v: boolean) => void;
    /** Serier som markeres over rundene. */
    groups?: DayGroup[];
    /** Egne lenker i raden over grafen. */
    links?: Snippet;
    /** Teksten på lenken som zoomer ut igjen. */
    wholeLabel?: string;
    /** Meter etter start/mål i runden ved en tid i en bolk (null utenfor rundene), og banen: til stedene i banen når du ser på en runde eller to. */
    posAt?: (bi: number, t: number) => number | null;
    track?: TrackConfig;
    /** Markerte felt over hele grafen. */
    marks?: DayMark[];
    /** Tekst etter rundenummeret i rundeboksen (for eksempel rundetid og snittwatt), eller null. bi = bolk i grafen, k = runde i bolken. */
    lapLabel?: (bi: number, k: number) => string | null;
    /** Meter fra start ved tid t (for eksempel i et tempoløp), vist når du holder over grafen. */
    distAt?: (bi: number, t: number) => number | null;
    /** Vis stedene i banen (svinger, streker) når høyst så mange runder er synlige (2; tempoløpet viser hele løpet). */
    placeLaps?: number;
  } = $props();
  const clipId = `dc${Math.random().toString(36).slice(2, 8)}`;

  /** Bredden i piksler: SVG-en tegnes 1:1, så teksten har samme størrelse på mobil og desktop. */
  let cw = $state(680);
  const W = $derived(Math.max(300, Math.round(cw)));
  const GAP = 12;
  /** Plass til venstre: wattaksen, og W′bal-aksen utenfor den når W′bal vises. */
  /** Venstre side: watt innerst, fart utenfor. Høyre side: puls innerst, W′bal utenfor. To akser på en side gir mer plass. */
  const shownAxis = (a: DayLine['axis']) => lines.some((l) => l.axis === a && !off[l.key]);
  const padL = $derived.by(() => (shownAxis('left') && shownAxis('right') ? 74 : 40));
  /** Plass til høyre: fartsaksen, og pulsaksen utenfor den når puls vises. */
  const padR = $derived.by(() => (shownAxis('hr') && shownAxis('kj') ? 74 : 40));
  /** Rundene (grå bokser) øverst, så grafen, stripen med dragene, knappene under dem og klokkeslettene. */
  /** Raden med serier øverst skyver resten ned når den finnes. */
  const gt = $derived(groups.length ? 24 : 0);
  const g0 = 16, g1 = 34;
  const r0 = $derived(18 + gt), r1 = $derived(34 + gt), p0 = $derived(38 + gt), p1 = $derived(52 + gt), y0 = $derived(66 + gt), y1 = $derived(246 + gt);
  /** Stripen med dragene (og knappene under) bare når det er drag å vise. */
  const hasStripe = $derived(segs.length > 0);
  const s0 = $derived(hasStripe ? y1 + 12 : y1);
  /** Overlappende drag (for eksempel et eget segment inne i et intervall) får hver sin rad i stripen, med knappene i samme rad. */
  const laneN = 1;
  const laneH = $derived(laneN > 1 ? 22 : 28);
  const rowH = $derived(hasStripe ? laneH + 22 : 0);
  const s1 = $derived(hasStripe ? s0 + laneN * rowH - 22 : y1);
  const axisY = $derived(hasStripe ? s0 + laneN * rowH + 14 : y1 + 16);
  const H = $derived(axisY + 8);
  const segY = (lane: number) => s0 + lane * rowH;
  const actY = (lane: number) => s0 + lane * rowH + laneH + 11;
  const iw = $derived(W - padL - padR);
  /** Pausene mellom bolkene: klemt sammen (standard) eller vist i ekte lengde. */
  let pauses = $state(false);

  const hid = $derived(new Set(hidden));
  /** Stykkene som vises: bolkene minus skjulte drag, eller bare dragene. Hvert stykke ligger i én bolk. */
  type Piece = { bi: number; a: number; b: number };
  const merge = (iv: [number, number][]) => {
    const s = [...iv].filter(([x, y]) => y > x).sort((p, q) => p[0] - q[0]);
    const out: [number, number][] = [];
    for (const [x, y] of s) { const l = out[out.length - 1]; if (l && x <= l[1] + 0.5) l[1] = Math.max(l[1], y); else out.push([x, y]); }
    return out;
  };
  const pieces = $derived.by((): Piece[] => {
    const out: Piece[] = [];
    blocks.forEach((b, bi) => {
      let iv: [number, number][];
      if (onlyDrag) {
        iv = merge(segs.filter((s) => s.block === bi && s.kind !== 'other' && !hid.has(s.id)).map((s): [number, number] => [Math.max(b.a, s.t0), Math.min(b.b, s.t1)]));
      } else {
        iv = [[b.a, b.b]];
        for (const s of segs) {
          if (s.block !== bi || !hid.has(s.id)) continue;
          iv = iv.flatMap(([x, y]) => {
            const parts: [number, number][] = s.t1 <= x || s.t0 >= y ? [[x, y]] : [[x, Math.max(x, s.t0)], [Math.min(y, s.t1), y]];
            return parts.filter(([p, q]) => q - p > 0.5);
          });
        }
      }
      for (const [x, y] of iv) if (y - x >= 1) out.push({ bi, a: x, b: y });
    });
    // I tidsrekkefølge (perioder uten bane ligger sist i blokklista)
    return out.sort((p, q) => abs(p, p.a) - abs(q, q.a));
  });
  // Skjuler du noe eller bytter til bare drag, gjelder ikke zoomen lenger (men den står når du lagrer et segment)
  const pieceKey = $derived(`${[...hidden].sort().join(',')}|${onlyDrag}`);
  $effect(() => { void pieceKey; zoom = null; });

  const abs = (p: { bi: number }, t: number) => (blocks[p.bi].startMs - blocks[0].startMs) / 1000 + t;
  /**
   * x etter distanse (valg felles for alle grafer): tiden gjøres om til «virtuelle sekunder» = meter på banen / snittfart,
   * med rundene fra passeringene (lik lengde per runde). Uten bane, eller etter tid: vanlige sekunder.
   */
  const hasLaps = $derived(blocks.some((b) => !b.noTrack && b.passings.length > 1));
  const byDist = $derived(xmode.dist && hasLaps);
  const LT = $derived(track?.length ?? 200);
  const vref = $derived.by(() => {
    let d = 0, s = 0;
    for (const b of blocks) if (!b.noTrack && b.passings.length > 1) { d += (b.passings.length - 1) * LT; s += b.passings[b.passings.length - 1] - b.passings[0]; }
    return s > 0 ? d / s : 1;
  });
  function U(bi: number, t: number): number {
    const b = blocks[bi], p = b.passings, n = p.length;
    if (!byDist || b.noTrack || n < 2) return t;
    let m: number;
    if (t < p[0]) m = ((t - p[0]) * LT) / (p[1] - p[0]);
    else if (t >= p[n - 1]) m = (n - 1) * LT + ((t - p[n - 1]) * LT) / (p[n - 1] - p[n - 2]);
    else {
      let k = 0;
      while (k + 2 < n && p[k + 1] <= t) k++;
      // Meter i runden fra posisjonen (med 100 m-passeringen når den finnes), ellers jevnt over rundetiden
      const pm = posAt?.(bi, t);
      m = k * LT + (pm != null && pm >= 0 && pm <= LT ? pm : ((t - p[k]) / (p[k + 1] - p[k])) * LT);
    }
    return p[0] + m / vref;
  }
  /** Tilbake fra virtuell tid til tid (U øker alltid, så halvering holder). */
  function Uinv(bi: number, u: number, a: number, b: number): number {
    if (!byDist) return u;
    let lo = a, hi = b;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (U(bi, mid) < u) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  const lenOf = (p: Piece) => U(p.bi, p.b) - U(p.bi, p.a);
  /** Skjermpiksel for tid t i stykke pi, og tid for en piksel. */
  const xIn = (pi: number, t: number) => left[pi] + (U(pieces[pi].bi, t) - U(pieces[pi].bi, pieces[pi].a)) * pxPerS;
  const tIn = (pi: number, px: number) => { const p = pieces[pi]; return Uinv(p.bi, U(p.bi, p.a) + (px - left[pi]) / pxPerS, p.a, p.b); };
  /** Pauser i ekte lengde gir ikke mening etter distanse. */
  const pz = $derived(pauses && !byDist);
  const span = $derived(pieces.length ? abs(pieces[pieces.length - 1], pieces[pieces.length - 1].b) - abs(pieces[0], pieces[0].a) : 1);
  const total = $derived(pieces.reduce((s, p) => s + Math.max(1, lenOf(p)), 0));
  /** Hele utvalget uten zoom: piksler per sekund og venstre kant for hvert stykke. */
  const pxPerS0 = $derived(pz ? iw / Math.max(1, span) : (iw - GAP * Math.max(0, pieces.length - 1)) / Math.max(1, total));
  const left0 = $derived.by(() => {
    const out: number[] = [];
    if (pz) { for (const p of pieces) out.push(padL + (abs(p, p.a) - abs(pieces[0], pieces[0].a)) * pxPerS0); return out; }
    let x = padL;
    for (const p of pieces) { out.push(x); x += Math.max(1, lenOf(p)) * pxPerS0 + GAP; }
    return out;
  });
  /** Zoom: utsnittet som andel av hele utvalget (0–1). Dra i grafen for å velge, klikk for å gå tilbake. */
  let zoom = $state<{ f0: number; f1: number } | null>(null);
  const zk = $derived(zoom ? 1 / Math.max(0.002, zoom.f1 - zoom.f0) : 1);
  const zoff = $derived(zoom ? padL + zoom.f0 * iw : padL);
  /** Fra hele-utvalget-piksel til skjermpiksel, og tilbake. */
  const zx = (x: number) => padL + (x - zoff) * zk;
  const unzx = (x: number) => zoff + (x - padL) / zk;
  const pxPerS = $derived(pxPerS0 * zk);
  const left = $derived(left0.map(zx));
  const gapHalf = $derived((GAP * zk) / 2);
  const widthOf = (pi: number) => Math.max(1, lenOf(pieces[pi])) * pxPerS;
  /** Pausene (og skjulte deler) som felter, når de vises i ekte lengde. */
  const gaps = $derived(pz ? pieces.slice(1).map((_, i) => ({ x0: left[i] + widthOf(i), x1: left[i + 1] })).filter((g) => g.x1 - g.x0 > 1) : []);
  /** Skjermpiksel for en tid i en bolk; i en skjult del havner den på nærmeste kant av et synlig stykke. */
  function xOf(bi: number, t: number): number {
    let best = NaN, d = Infinity;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.bi !== bi) continue;
      if (t >= p.a && t <= p.b) return xIn(i, t);
      const dd = t < p.a ? p.a - t : t - p.b;
      if (dd < d) { d = dd; best = t < p.a ? left[i] : left[i] + widthOf(i); }
    }
    return best;
  }

  /** Linjer som er slått av (trykk i forklaringen). */
  // svelte-ignore state_referenced_locally
  let off = $state<Record<string, boolean>>(Object.fromEntries(lines.filter((l) => l.startOff).map((l) => [l.key, true])));
  const shown = $derived(lines.filter((l) => !off[l.key]));
  /** Slå en linje av eller på. Linjer med ulik enhet på samme akse (W′bal og kraft) vises én om gangen. */
  function toggle(l: DayLine) {
    const next = { ...off, [l.key]: !off[l.key] };
    if (!next[l.key]) for (const o of lines) if (o.axis === l.axis && o.unit !== l.unit) next[o.key] = true;
    off = next;
  }

  type Pt = { x: number; v: number | null };
  /**
   * Snitt i små tidsbøtter (minst 2 s og minst 2 px), så linja verken blir en vegg av punkter eller hakkete.
   * Tomme bøtter hoppes over; linja brytes bare der det mangler verdier i mer enn 5 s (null = brudd).
   */
  function bucket(pi: number, d: { t: number[]; v: (number | null)[] } | undefined, every = 1): Pt[] {
    const p = pieces[pi];
    if (!d) return [];
    const bs = Math.max(1, 2 / pxPerS);
    const n = Math.max(1, Math.ceil((p.b - p.a) / bs));
    const sum = new Float64Array(n), cnt = new Uint32Array(n);
    for (let i = 0; i < d.t.length; i++) {
      const v = d.v[i];
      if (v === null || d.t[i] < p.a || d.t[i] > p.b) continue;
      const k = Math.min(n - 1, Math.floor((d.t[i] - p.a) / bs));
      sum[k] += v; cnt[k]++;
    }
    const pts: Pt[] = [];
    let lastT = -Infinity;
    const x = (t: number) => xIn(pi, t);
    for (let k = 0; k < n; k++) {
      if (!cnt[k]) continue;
      const t = p.a + (k + 0.5) * bs;
      if (t - lastT > Math.max(5, 2 * every, bs * 2.5) && pts.length) pts.push({ x: x(t), v: null });
      pts.push({ x: x(t), v: sum[k] / cnt[k] });
      lastT = t;
    }
    return pts;
  }
  /** Trapp: vannrett strek per intervall, klippet til stykket, med brudd mellom (punktpar). */
  function steps(pi: number, d: { t: number[]; v: (number | null)[] } | undefined): Pt[] {
    if (!d) return [];
    const p = pieces[pi], x = (t: number) => xIn(pi, t);
    const pts: Pt[] = [];
    for (let i = 0; i + 1 < d.t.length; i++) {
      const v = d.v[i], ta = Math.max(p.a, d.t[i]), tb = Math.min(p.b, d.t[i + 1]);
      if (tb <= ta) continue;
      if (v === null) { pts.push({ x: 0, v: null }); continue; }
      pts.push({ x: x(ta), v }, { x: x(tb), v });
    }
    return pts;
  }
  const pts = $derived(lines.map((l) => pieces.map((pc, pi) => (l.step ? steps(pi, l.data[pc.bi]) : bucket(pi, l.data[pc.bi], l.every)))));

  /** Fem like rutenett-linjer, og tallene på hver akse på samme høyde. */
  const N_GRID = 4;
  /** Aksene: watt fra 0, fart fra 20 km/t (eller lavere hvis du kjørte saktere), toppen rundet opp. */
  function range(side: 'left' | 'right' | 'hr' | 'kj') {
    // Skalaen regnes fra alle linjene på aksen, også de som er slått av, så den ikke hopper når du slår linjer av og på
    // Ulike enheter på samme akse (W′bal og kraft): skalaen følger den som vises
    const vis = shown.find((l) => l.axis === side);
    const ls = lines.filter((l) => l.axis === side && (!vis || l.unit === vis.unit));
    if (!ls.length || !vis) return null;
    let hi = -Infinity, lo = Infinity;
    for (const l of ls) for (const bl of pts[lines.indexOf(l)]) for (const p of bl) if (p.v !== null) { hi = Math.max(hi, p.v); lo = Math.min(lo, p.v); }
    // DFA-α1: fast 0–1,6, så 0,75 (LT1) og 0,5 (LT2) ligger på samme sted hver gang
    if (vis.unit === 'α1') return { min: 0, max: 1.6, unit: vis.unit, color: vis.color };
    // W′bal: fra 0 til toppen (batteriets størrelse), 5 kJ om gangen
    if (side === 'kj') {
      const g = Math.max(1, Math.ceil((Number.isFinite(hi) ? Math.max(hi, 1) : 20) / N_GRID));
      return { min: Math.min(0, Math.floor(Number.isFinite(lo) ? lo : 0)), max: Math.max(g * N_GRID, 0), unit: ls[0].unit, color: ls[0].color };
    }
    // Puls: bare spennet du faktisk hadde (typisk 60–180), med runde tall på rutenettet
    if (side === 'hr') {
      if (!Number.isFinite(hi)) return { min: 60, max: 180, unit: ls[0].unit, color: ls[0].color };
      for (const g of [10, 15, 20, 25, 30, 40, 50]) {
        const min = Math.floor(lo / g) * g;
        if (min + g * N_GRID >= hi) return { min, max: min + g * N_GRID, unit: ls[0].unit, color: ls[0].color };
      }
      return { min: 0, max: 200, unit: ls[0].unit, color: ls[0].color };
    }
    // Runde tall på hver rutenett-linje: 50 W, 5 km/t eller 10 Nm om gangen. Kraft (Nm) fra 0.
    // Kraft (Nm) og kadens (rpm) fra 0, 10 om gangen
    const nm = ls[0].unit === 'Nm' || ls[0].unit === 'rpm';
    const unitStep = side === 'left' ? 50 : nm ? 10 : 5;
    if (!Number.isFinite(hi)) return { min: 0, max: unitStep * N_GRID, unit: ls[0].unit, color: ls[0].color };
    const min = side === 'left' || nm ? 0 : Math.max(0, Math.min(20, Math.floor(lo / 10) * 10));
    const g = Math.max(unitStep, Math.ceil((hi - min) / N_GRID / unitStep) * unitStep);
    return { min, max: min + g * N_GRID, unit: ls[0].unit, color: ls[0].color };
  }
  const axL = $derived(range('left'));
  const axR = $derived(range('right'));
  const axH = $derived(range('hr'));
  const axK = $derived(range('kj'));
  const ysOf = (ax: { min: number; max: number } | null) => (v: number) => (ax ? y1 - ((v - ax.min) / (ax.max - ax.min)) * (y1 - y0) : y1);
  const ysL = $derived(ysOf(axL));
  const ysR = $derived(ysOf(axR));
  const ysH = $derived(ysOf(axH));
  const ysK = $derived(ysOf(axK));
  const gridY = $derived(Array.from({ length: N_GRID + 1 }, (_, i) => y1 - (i / N_GRID) * (y1 - y0)));
  const tickVal = (ax: { min: number; max: number }, i: number) => ax.min + (i / N_GRID) * (ax.max - ax.min);
  const tickTxt = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1).replace('.', ','));

  const paths = $derived(lines.map((l, li) => {
    const ys = l.axis === 'left' ? ysL : l.axis === 'hr' ? ysH : l.axis === 'kj' ? ysK : ysR;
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
  /** Stykker uten noen synlige verdier. */
  const empty = $derived(pieces.map((_, pi) => !shown.some((l) => pts[lines.indexOf(l)][pi].some((p) => p.v !== null))));

  /** Én grå boks per runde, som segmentene på Strava (klippet til stykkene som vises). */
  const laps = $derived(pieces.flatMap((pc, pi) => {
    const b = blocks[pc.bi], x = (t: number) => xIn(pi, t);
    return b.passings.slice(0, -1).map((p, k) => ({ bi: pc.bi, k, pi, n: b.lap0 + k, t0: p, t1: b.passings[k + 1] }))
      .filter((l) => l.t1 > pc.a + 0.2 && l.t0 < pc.b - 0.2)
      .map((l) => ({ ...l, x0: x(Math.max(pc.a, l.t0)), x1: x(Math.min(pc.b, l.t1)) }));
  }));
  /** Perioder uten bane: én boks i runderaden. */
  const noTracks = $derived(pieces.flatMap((pc, pi) => (blocks[pc.bi].noTrack ? [{ pi, x0: left[pi], x1: left[pi] + widthOf(pi) }] : [])));
  /** Rullestarten før første passering i en bolk (ingen rundetid ennå): egen boks i runderaden. */
  const rollouts = $derived(pieces.flatMap((pc, pi) => {
    const first = blocks[pc.bi].passings[0];
    if (first === undefined || blocks[pc.bi].noTrack || pc.a >= first - 0.5) return [];
    const x = (t: number) => xIn(pi, t);
    return [{ pi, x0: x(pc.a), x1: x(Math.min(pc.b, first)) }];
  }));
  const placed = $derived(segs.filter((s) => s.block < blocks.length && !hid.has(s.id) && !(onlyDrag && s.kind === 'other'))
    .map((s) => ({ ...s, x0: xOf(s.block, s.t0), x1: xOf(s.block, s.t1) })).filter((s) => Number.isFinite(s.x0) && s.x1 - s.x0 > 0.5));
  /**
   * Stedene i banen når du ser på høyst to runder: sving 1, 2, langsiden, sving 3, 4, oppløpet, og streker for
   * pursuit-linjene og 100 m. Regnes piksel for piksel fra posisjonen i runden.
   */
  const NICE: Record<string, string> = { 'oppløpssiden': 'oppløp', 'langsiden bak': 'bakside' };
  const places = $derived.by(() => {
    if (!posAt || !track) return null;
    const vis = laps.filter((l) => l.x1 > padL + 2 && l.x0 < W - padR - 2);
    if (!vis.length || vis.length > placeLaps) return null;
    const spans: { x0: number; x1: number; name: string }[] = [];
    const marks: { x: number; label: string }[] = [];
    // Pursuit-linjen på oppløpssiden (over halve runden) er «front», den på langsiden bak er «back»
    const lines = [...track.pursuit.map((m) => ({ m, label: m > track.length / 2 ? 'pursuit front' : 'pursuit back' })), { m: 100, label: '100 m' }];
    // 200 m-bane: start/mål og midt i svingene (40 og 140 m). Andre baner har andre mål i svingene.
    if (track.length === 200) {
      const bend = (track.length - 2 * track.straight) / 2, mid = track.straight - track.finishAt + bend / 2;
      lines.push({ m: 0, label: 'start/mål' }, { m: Math.round(mid), label: 'midt i sving' }, { m: Math.round(mid + track.length / 2), label: 'midt i sving' });
    }
    let prevM: number | null = null, prevName = '';
    for (let x = padL; x <= W - padR; x += 1) {
      const a = at(x);
      const m = a ? posAt(a.bi, a.t) : null;
      if (m === null) { prevM = null; prevName = ''; continue; }
      const mm = ((m % track.length) + track.length) % track.length;
      const name = NICE[placeName(track, mm)] ?? placeName(track, mm);
      if (name !== prevName || !spans.length) spans.push({ x0: x, x1: x, name }); else spans[spans.length - 1].x1 = x;
      prevName = name;
      if (prevM !== null) {
        const cur = mm < prevM - track.length / 2 ? mm + track.length : mm;
        for (const ln of lines) for (const b of [ln.m, ln.m + track.length]) if (prevM < b && cur >= b) marks.push({ x, label: ln.label });
      }
      prevM = mm;
    }
    // Streker tett i tett (pursuit og start/mål ligger 10 m fra hverandre) får én felles etikett
    const labels: { x: number; text: string }[] = [];
    for (const mk of [...marks].sort((a, b) => a.x - b.x)) {
      const last = labels[labels.length - 1];
      if (last && mk.x - last.x < 34) last.text += ` · ${mk.label}`; else labels.push({ x: mk.x, text: mk.label });
    }
    // Bare etiketter det er plass til (ca 5,5 px per tegn); strekene står uansett
    const fit: typeof labels = [];
    for (const lb of labels) { const prev = fit[fit.length - 1]; if (!prev || lb.x > prev.x + prev.text.length * 5.5 + 10) fit.push(lb); }
    return { spans, marks, labels: fit };
  });
  const groupsP = $derived(groups.map((g) => ({ ...g, x0: xOf(g.b0, g.t0), x1: xOf(g.b1, g.t1) })).filter((g) => Number.isFinite(g.x0) && Number.isFinite(g.x1) && g.x1 - g.x0 > 1));
  /** Alle drag på én linje i stripen; egne drag tegnes sist, så de ligger oppå et drag de overlapper. */
  const placedL = $derived([...placed].sort((a, b) => Number(!!a.own) - Number(!!b.own)).map((s) => ({ ...s, lane: 0 })));
  /** Skjulte drag, til lista under grafen (vis igjen). */
  const hiddenSegs = $derived(segs.filter((s) => hid.has(s.id)));
  const kinds = $derived([...new Set(placed.map((s) => s.kind))].filter((k) => k !== 'part'));
  const KIND_LABEL: Record<DayKind, string> = { f200: 'F200', interval: 'Intervall / hardt drag', tt: 'Tempoløp', sprint: 'Sprint', own: 'Egne drag', other: 'Rolig bolk', part: '', z1: 'Sone 1 (under LT1)', z2: 'Sone 2 (LT1–LT2)', z3: 'Sone 3 (over LT2)' };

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
    pieces.forEach((p, pi) => {
      const x = left[pi];
      if (x - last < 38) return;
      out.push({ x, text: clock(blocks[p.bi].startMs + p.a * 1000) });
      last = x;
    });
    return out;
  });

  let hover = $state<{ bi: number; t: number; x: number } | null>(null);
  /** Bolk og tid ved en skjermpiksel. */
  function at(px: number): { bi: number; t: number } | null {
    let pi = -1;
    for (let i = 0; i < pieces.length; i++) if (px >= left[i] - gapHalf) pi = i;
    if (pi < 0) return null;
    const p = pieces[pi];
    return { bi: p.bi, t: Math.min(p.b, Math.max(p.a, tIn(pi, px))) };
  }
  const pxOf = (e: PointerEvent) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * W; };
  const pyOf = (e: PointerEvent) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); return ((e.clientY - r.top) / r.height) * H; };
  /** Utsnittet som dras opp (skjermpiksler). Startet i rundeboksene: låst til hele runder (indekser i laps). */
  let drag = $state<{ x0: number; x1: number; lap0?: number; lap1?: number } | null>(null);
  /** Runden ved en skjermpiksel (nærmeste hvis du står i et mellomrom). */
  function lapAt(px: number): number {
    let best = -1, d = Infinity;
    laps.forEach((l, i) => { const dd = px < l.x0 ? l.x0 - px : px > l.x1 ? px - l.x1 : 0; if (dd < d) { d = dd; best = i; } });
    return best;
  }
  /** Rundene som er markert mens du drar i rundeboksene. */
  const lapSel = $derived(drag && drag.lap0 !== undefined && drag.lap1 !== undefined ? [Math.min(drag.lap0, drag.lap1), Math.max(drag.lap0, drag.lap1)] : null);
  function onmove(e: PointerEvent) {
    const px = pxOf(e);
    if (drag) drag = { ...drag, x1: Math.max(padL, Math.min(W - padR, px)), ...(drag.lap0 !== undefined ? { lap1: lapAt(px) } : {}) };
    const a = at(px);
    hover = a ? { ...a, x: xOf(a.bi, a.t) } : null;
  }
  /** Skalering for trykket: 2,5 px mindre på hver led, uansett hvor bred eller høy boksen er. */
  const press = (px: number) => String(Math.max(0.6, 1 - 2.5 / Math.max(1, px)));
  function ondown(e: PointerEvent) {
    if ((e.target as Element).closest('.seg, .act, .grp') || e.button > 0) return;
    const px = pxOf(e);
    if (px < padL || px > W - padR) return;
    const py = pyOf(e);
    if (py >= r0 - 4 && py <= r1 + 4 && laps.length) { const i = lapAt(px); drag = { x0: px, x1: px, lap0: i, lap1: i }; }
    else drag = { x0: px, x1: px };
    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
  }
  function onup() {
    if (!drag) return;
    // Rundeboksene: zoom nøyaktig til rundene (én runde ved klikk)
    if (lapSel) {
      const a = laps[lapSel[0]], b = laps[lapSel[1]];
      drag = null;
      if (a && b) {
        const f0 = (unzx(a.x0) - padL) / iw, f1 = (unzx(b.x1) - padL) / iw;
        zoom = { f0: Math.max(0, f0), f1: Math.min(1, f1) };
      }
      return;
    }
    const a = Math.min(drag.x0, drag.x1), b = Math.max(drag.x0, drag.x1);
    drag = null;
    if (b - a > 6) {
      const f0 = (unzx(a) - padL) / iw, f1 = (unzx(b) - padL) / iw;
      zoom = { f0: Math.max(0, f0), f1: Math.min(1, f1) };
    } else if (zoom) zoom = null;
  }
  /** Zoom til et tidsrom i en bolk (deler av et drag under grafen, som rundene over). */
  function zoomTo(bi: number, t0: number, t1: number) {
    const a = xOf(bi, t0), b = xOf(bi, t1);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return;
    const f0 = (unzx(a) - padL) / iw, f1 = (unzx(b) - padL) / iw;
    zoom = { f0: Math.max(0, f0), f1: Math.min(1, f1) };
  }
  const openSeg = (s: DaySeg) => (s.kind === 'part' ? zoomTo(s.block, s.t0, s.t1) : s.go());
  /** Utsnittet som vises (zoomet inn): stykket av hver bolk som er synlig, og rundene. */
  const sel = $derived.by((): DaySel | null => {
    if (!zoom) return null;
    const xa = padL, xb = W - padR;
    const parts: DaySel['parts'] = [];
    pieces.forEach((p, pi) => {
      const l = left[pi], r = l + widthOf(pi);
      if (r <= xa + 0.5 || l >= xb - 0.5) return;
      const t0 = tIn(pi, l + Math.max(0, xa - l)), t1 = tIn(pi, l + Math.min(r - l, xb - l));
      if (t1 - t0 > 0.5) parts.push({ block: p.bi, t0, t1 });
    });
    if (!parts.length) return null;
    const first = parts[0], last = parts[parts.length - 1];
    // Rundene som ligger mest innenfor utsnittet
    const inside = laps.filter((l) => parts.some((p) => p.block === l.bi && Math.min(p.t1, l.t1) - Math.max(p.t0, l.t0) > 0.5 * (l.t1 - l.t0)));
    return {
      parts, startMs: blocks[first.block].startMs + first.t0 * 1000, endMs: blocks[last.block].startMs + last.t1 * 1000,
      dur: parts.reduce((s, p) => s + p.t1 - p.t0, 0), lapFrom: inside[0]?.n ?? null, lapTo: inside[inside.length - 1]?.n ?? null,
    };
  });
  const fmt = (v: number, unit: DayLine['unit']) => unit === 'α1' ? `α1 ${v.toFixed(2).replace('.', ',')}` : unit === 'Nm' || unit === 'rpm' ? `${Math.round(v)} ${unit}` : unit === 'kJ' ? `${v.toFixed(1).replace('.', ',')} kJ` : unit === 'W' ? `${Math.round(v)} W`
    : unit === 'bpm' ? `${Math.round(v)} bpm${hrMax ? ` (${Math.round((100 * v) / hrMax)} %)` : ''}`
    : `${v.toFixed(1).replace('.', ',')} km/t`;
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
    return { lap, time: clock(blocks[h.bi].startMs + h.t * 1000), vals, seg, block: h.bi + 1, m: distAt?.(h.bi, h.t) ?? null };
  });
</script>

{#if blocks.length && lines.length}
  <figure class="day" bind:clientWidth={cw}>
    {#if hasLaps || blocks.length > 1 || (ononly && segs.some((x) => x.kind !== 'other')) || zoom || links}<p class="cap">{@render links?.()}{#if hasLaps}<button type="button" class="lnk" onclick={() => { xmode.dist = !xmode.dist; zoom = null; }}>{xmode.dist ? 'Etter tid' : 'Etter distanse'}</button>{/if}{#if blocks.length > 1 && !byDist}<button type="button" class="lnk" onclick={() => { pauses = !pauses; zoom = null; }}>{pauses ? 'Klem sammen pauser' : 'Vis pauser'}</button>{/if}{#if ononly && segs.some((x) => x.kind !== 'other')}<button type="button" class="lnk" onclick={() => ononly?.(!onlyDrag)} >{onlyDrag ? 'Vis alt' : 'Vis bare drag'}</button>{/if}{#if zoom}<button type="button" class="lnk" onclick={() => (zoom = null)}>{wholeLabel}</button>{#if onsegment && sel}<button type="button" class="lnk" onclick={() => sel && onsegment?.(sel)}>Lagre utsnitt som segment</button>{/if}{/if}</p>{/if}
    <svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="Hele dagen: {lines.map((l) => l.label.toLowerCase()).join(', ')}, med dragene analysen fant" onpointermove={onmove} onpointerleave={() => (hover = null)} onpointerdown={ondown} onpointerup={onup} onpointercancel={() => (drag = null)} class:zoomed={!!zoom}>
      <defs><clipPath id={clipId}><rect x={padL} y="0" width={iw} height={H} /></clipPath></defs>
      {#each gridY as gy, i (i)}
        <line x1={padL} x2={W - padR} y1={gy} y2={gy} class="grid" />
        {#if axL}<text x={padL - 6} y={gy + 3} class="tick" text-anchor="end" style:fill={axL.color}>{tickTxt(tickVal(axL, i))}</text>{/if}
        {#if axR}<text x={padL - (axL ? 40 : 6)} y={gy + 3} class="tick" text-anchor="end" style:fill={axR.color}>{tickTxt(tickVal(axR, i))}</text>{/if}
        {#if axH}<text x={W - padR + 6} y={gy + 3} class="tick" style:fill={axH.color}>{tickTxt(tickVal(axH, i))}</text>{/if}
        {#if axK}<text x={W - padR + (axH ? 38 : 6)} y={gy + 3} class="tick" style:fill={axK.color}>{tickTxt(tickVal(axK, i))}</text>{/if}
      {/each}
      <text x={padL - 6} y={(r0 + r1) / 2 + 4} class="tick" text-anchor="end">Runde</text>
      {#if axL}<text x={padL - 6} y={y0 - 14} class="unit" text-anchor="end" style:fill={axL.color}>{axL.unit}</text>{/if}
      {#if axR}<text x={padL - (axL ? 40 : 6)} y={y0 - 14} class="unit" text-anchor="end" style:fill={axR.color}>{axR.unit}</text>{/if}
      {#if axH}<text x={W - padR + 6} y={y0 - 14} class="unit" style:fill={axH.color}>{axH.unit}</text>{/if}
      {#if axK}<text x={W - padR + (axH ? 38 : 6)} y={y0 - 14} class="unit" style:fill={axK.color}>{axK.unit === 'Nm' || axK.unit === 'α1' ? axK.unit : 'W′ kJ'}</text>{/if}
      <g clip-path="url(#{clipId})">
      {#each groupsP as g (g.id)}
        <g class="grp {g.kind ?? 'interval'}" role="button" tabindex="0" aria-label="Åpne {g.label}" onclick={g.go} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); g.go(); } }}>
          <rect x={g.x0} y={g0} width={g.x1 - g.x0} height={g1 - g0} rx="3" />
          {#if g.x1 - g.x0 > g.label.length * 6.5 + 8}<text x={(g.x0 + g.x1) / 2} y={(g0 + g1) / 2 + 4} text-anchor="middle">{g.label}</text>{/if}
        </g>
      {/each}
      {#each noTracks as nt (nt.pi)}
        <rect x={nt.x0 + 0.5} y={r0} width={Math.max(1, nt.x1 - nt.x0 - 1)} height={r1 - r0} rx="2" class="lapb nt" />
        {#if nt.x1 - nt.x0 > 60}<text x={(nt.x0 + nt.x1) / 2} y={(r0 + r1) / 2 + 4} class="lapn roll" text-anchor="middle">uten bane</text>{/if}
      {/each}
      {#each rollouts as ro (ro.pi)}
        <rect x={ro.x0 + 0.5} y={r0} width={Math.max(1, ro.x1 - ro.x0 - 1)} height={r1 - r0} rx="2" class="lapb roll" />
        {#if ro.x1 - ro.x0 > 50}<text x={(ro.x0 + ro.x1) / 2} y={(r0 + r1) / 2 + 4} class="lapn roll" text-anchor="middle">rollout</text>{/if}
      {/each}
      {#each laps as l (l.bi + ':' + l.k)}
        <rect x={l.x0 + 0.5} y={r0} width={Math.max(1, l.x1 - l.x0 - 1)} height={r1 - r0} rx="2" class="lapb" style:--sx={press(l.x1 - l.x0 - 1)} style:--sy={press(r1 - r0)} class:cur={!!hover && hover.bi === l.bi && hover.t >= l.t0 && hover.t < l.t1} class:sel={!!lapSel && laps.indexOf(l) >= lapSel[0] && laps.indexOf(l) <= lapSel[1]} class:press={drag?.lap0 !== undefined && drag.lap1 !== undefined && laps.indexOf(l) >= Math.min(drag.lap0, drag.lap1) && laps.indexOf(l) <= Math.max(drag.lap0, drag.lap1)} />
        {@const lx = lapLabel?.(l.bi, l.k)}
        {@const lt = lx && l.x1 - l.x0 > (String(l.n).length + lx.length + 3) * 6.5 + 8 ? `${l.n} · ${lx}` : String(l.n)}
        {#if l.x1 - l.x0 > lt.length * 7 + 6 || (lt !== String(l.n) && l.x1 - l.x0 > lt.length * 6.5 + 8)}<text x={(l.x0 + l.x1) / 2} y={(r0 + r1) / 2 + 4} class="lapn" text-anchor="middle">{lt}</text>{/if}
      {/each}
      {#if places}
        {#each places.spans as sp, i (i)}
          {#if i > 0}<line x1={sp.x0} x2={sp.x0} y1={p0} y2={p1} class="psep" />{/if}
          {#if sp.x1 - sp.x0 > sp.name.length * 6 + 6}<text x={(sp.x0 + sp.x1) / 2} y={p1 - 3} class="pname" text-anchor="middle">{sp.name}</text>{/if}
        {/each}
        {#each places.marks as mk, i (i)}<line x1={mk.x} x2={mk.x} y1={y0} y2={y1} class="pmark" />{/each}
        {#each places.labels as lb, i (i)}<text x={lb.x + 3} y={y0 - 3} class="plab">{lb.text}</text>{/each}
      {/if}
      {#each gaps as g, i (i)}<rect x={g.x0} y={y0} width={g.x1 - g.x0} height={y1 - y0} class="gap" />{/each}
      {#if lines.some((l) => l.unit === 'α1' && !off[l.key])}
        {#each [0.75, 0.5] as v (v)}<line x1={padL} x2={W - padR} y1={ysK(v)} y2={ysK(v)} class="thr" />{/each}
      {/if}
      {#each marks as m, i (i)}
        {#if !off[`m:${m.label}`]}
        {@const mx0 = xOf(m.block, m.t0)}
        {@const mx1 = xOf(m.block, m.t1)}
        {#if Number.isFinite(mx0) && m.hr != null}
          <circle cx={mx0} cy={ysH(m.hr)} r="5" class="ltp" />
          <text x={mx0} y={ysH(m.hr) - 9} class="marklab" text-anchor="middle">{m.label}</text>
        {:else if Number.isFinite(mx0) && Number.isFinite(mx1)}
          <rect x={mx0} y={y0} width={Math.max(1, mx1 - mx0)} height={y1 - y0} class="mark" style:fill={m.color} style:opacity={m.strength ?? 0.08} />
          <line x1={mx0} x2={mx0} y1={y0} y2={y1} class="markedge" style:stroke={m.color} /><line x1={mx1} x2={mx1} y1={y0} y2={y1} class="markedge" style:stroke={m.color} />
          <text x={mx0 + 4} y={y0 + 12 + i * 14} class="marklab">{m.label}</text>
        {/if}
        {/if}
      {/each}
      {#each placed as s (s.id)}
        <rect x={s.x0} y={y0} width={Math.max(1, s.x1 - s.x0)} height={y1 - y0} class="band {s.kind}" />
        {#if s.note && s.x1 - s.x0 > s.note.length * 6 + 8}<text x={s.noteRight ? s.x1 - 6 : (s.x0 + s.x1) / 2} y={y1 - 6} class="bnote" text-anchor={s.noteRight ? 'end' : 'middle'}>{s.note}</text>{/if}
        {#if s.noteTop && s.x1 - s.x0 > s.noteTop.length * 6 + 8}<text x={(s.x0 + s.x1) / 2} y={y0 + 14} class="bnote" text-anchor="middle">{s.noteTop}</text>{/if}
      {/each}
      {#each lines as l, li (l.key)}
        {#if !off[l.key]}
          {#each paths[li] as p, bi (bi)}<path d={p} class="line" class:dashed={l.dashed} class:step={l.step} style:stroke={l.color} />{/each}
        {/if}
      {/each}
      {#each pieces as _, pi (pi)}
        {#if empty[pi] && widthOf(pi) > 34}
          {@const cx = left[pi] + widthOf(pi) / 2}
          {@const cy = (y0 + y1) / 2}
          <text x={cx} y={cy} class="none" text-anchor="middle" transform="rotate(-90 {cx} {cy})">ingen data</text>
        {/if}
        {#if pi > 0 && !pz}<line x1={left[pi] - gapHalf} x2={left[pi] - gapHalf} y1={y0} y2={s1} class="brk" />{/if}
      {/each}

      {#each placedL as s (s.id)}
        <g class="seg {s.kind}" role="button" tabindex="0" aria-label="{s.kind === 'part' ? 'Vis' : 'Åpne'} {s.label}" onclick={() => openSeg(s)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSeg(s); } }}>
          <rect x={s.x0} y={segY(s.lane)} width={Math.max(3, s.x1 - s.x0)} height={laneH} rx="3" />
          {#if s.x1 - s.x0 > s.label.length * 6.5 + 8}<text x={(s.x0 + s.x1) / 2} y={segY(s.lane) + laneH / 2 + 4} text-anchor="middle">{s.label}</text>{/if}
          {#if s.own && s.x1 - s.x0 > 12}<path d="M{s.x1 - 8} {segY(s.lane)} L{s.x1} {segY(s.lane)} L{s.x1} {segY(s.lane) + 8} Z" class="ownmark" />{/if}
        </g>
        <!-- «Rolig» som noe annet ligger oppå, får ikke eget skjul-øye (det ville stått ved siden av det andre) -->
        {#if onhide && !(s.kind === 'other' && placedL.some((o) => o !== s && o.kind !== 'other' && o.x0 < s.x1 && o.x1 > s.x0))}
          {@const cx = (s.x0 + s.x1) / 2}
          {@const own = !!s.own && !!ondelete}
          <g class="act" role="button" tabindex="0" aria-label="Skjul {s.label}" transform="translate({own ? cx - 11 : cx} {actY(s.lane)})"
            onclick={() => onhide?.(s.id, true)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onhide?.(s.id, true); } }}>
            <title>Skjul {s.label}</title>
            <rect x="-9" y="-9" width="18" height="18" rx="4" class="hit" />
            <path d="M-6.5 0c1.6-2.8 3.9-4.2 6.5-4.2S4.9-2.8 6.5 0C4.9 2.8 2.6 4.2 0 4.2S-4.9 2.8-6.5 0z" /><circle r="1.8" /><path d="M-6 5.5 6-5.5" />
          </g>
          {#if own}
            <g class="act del" role="button" tabindex="0" aria-label="Slett {s.label}" transform="translate({cx + 11} {actY(s.lane)})"
              onclick={() => ondelete?.(s.id)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ondelete?.(s.id); } }}>
              <title>Slett {s.label}</title>
              <rect x="-9" y="-9" width="18" height="18" rx="4" class="hit" />
              <path d="M-4.5-4.5 4.5 4.5M4.5-4.5-4.5 4.5" />
            </g>
          {/if}
        {/if}
      {/each}

      {#if lapSel}
        {@const a = laps[lapSel[0]]}
        {@const b = laps[lapSel[1]]}
        {#if a && b}<rect x={a.x0} y={r0} width={Math.max(1, b.x1 - a.x0)} height={s1 - r0} class="brush" />{/if}
      {:else if drag && Math.abs(drag.x1 - drag.x0) > 2}<rect x={Math.min(drag.x0, drag.x1)} y={r0} width={Math.abs(drag.x1 - drag.x0)} height={s1 - r0} class="brush" />{/if}
      </g>
      {#each xLabels as l (l.x)}<text x={l.x} y={axisY + 4} class="tick">{l.text}</text>{/each}
      {#if hover}<line x1={hover.x} x2={hover.x} y1={y0} y2={s1} class="cursor" />{/if}
    </svg>
    <div class="legend">
      {#each lines as l (l.key)}
        <button type="button" class="tog" class:off={off[l.key]} aria-pressed={!off[l.key]} onclick={() => toggle(l)} title={off[l.key] ? `Vis ${l.label.toLowerCase()}` : `Skjul ${l.label.toLowerCase()}`}>
          <i class="sw ln" class:dashed={l.dashed} style:border-color={l.color}></i>{l.label}
        </button>
      {/each}
      {#each marks as m (m.label)}
        {@const k = `m:${m.label}`}
        <button type="button" class="tog" class:off={off[k]} aria-pressed={!off[k]} onclick={() => (off = { ...off, [k]: !off[k] })}>{#if m.hr != null}<i class="sw dot"></i>{:else}<i class="sw box" style:background={m.color} style:opacity={Math.min(1, (m.strength ?? 0.08) * 3)}></i>{/if}{m.label}</button>
      {/each}
      {#each kinds as k (k)}<span><i class="sw box {k}"></i>{KIND_LABEL[k]}</span>{/each}
      {#if pz}<span><i class="sw box gapc"></i>Pause</span>{:else if pieces.length > 1}<span><i class="sw brkc"></i>{onlyDrag || hidden.length ? 'Tatt ut' : 'Pause mellom bolker'}</span>{/if}
      {#if hiddenSegs.length && onhide}
        <span class="hidl">
        <span>Skjult:</span>
        {#each hiddenSegs as s (s.id)}
          <button type="button" class="tog" onclick={() => onhide?.(s.id, false)} title="Vis {s.label} igjen">
            <svg viewBox="-8 -8 16 16" width="14" height="14" aria-hidden="true"><path d="M-6.5 0c1.6-2.8 3.9-4.2 6.5-4.2S4.9-2.8 6.5 0C4.9 2.8 2.6 4.2 0 4.2S-4.9 2.8-6.5 0z" /><circle r="1.8" /></svg>{s.label}
          </button>
        {/each}
        {#if hiddenSegs.length > 1}<button type="button" class="lnk" onclick={() => hiddenSegs.forEach((s) => onhide?.(s.id, false))}>Vis alle</button>{/if}
        </span>
      {/if}
    </div>
    {#if !pieces.length}<p class="read">Alt er skjult. {#if onlyDrag}<button type="button" class="lnk" onclick={() => ononly?.(false)}>Vis alt</button>{/if}</p>{/if}
    <p class="read">
      {#if read}
        <b>{read.time}</b>{#if read.m !== null}{' · '}<b>{read.m} m</b>{/if} · bolk {read.block}{#if read.lap}{' · '}runde {read.lap.n} ({(read.lap.t1 - read.lap.t0).toFixed(2).replace('.', ',')} s){/if}{#each read.vals as v (v.l.key)}{' · '}<span style:color={v.l.color}>{v.l.label}</span> {v.text}{/each}{#if read.seg && read.m === null}{' · '}<b>{read.seg.label}</b>{/if}
      {/if}
    </p>
  </figure>
{/if}

<style>
  .day { margin: 14px 0 6px; }
  svg { display: block; max-width: 100%; touch-action: pan-y; }
  .cap { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 0 0 2px 4px; min-height: 1.2em; font-size: 13px; color: var(--text-secondary); }
  svg { cursor: crosshair; user-select: none; -webkit-user-select: none; }
  svg.zoomed { cursor: zoom-out; }
  .brush { fill: color-mix(in srgb, var(--brand-cyan) 18%, transparent); stroke: var(--brand-cyan); stroke-width: 1; pointer-events: none; }
  .lapb { fill: var(--grid-strong); opacity: 0.55; }
  /* Trykkes litt inn under fingeren og fjærer tilbake, som en fysisk knapp */
  /* Trykkes inn og spretter ut igjen én gang, som myk gummi: like mange piksler inn på hver led (--sx, --sy) */
  .lapb { transform-box: fill-box; transform-origin: center; }
  .lapb.press { animation: squish 520ms cubic-bezier(0.3, 0.7, 0.4, 1); }
  @keyframes squish {
    0% { transform: scale(1, 1); }
    18% { transform: scale(var(--sx), var(--sy)); }
    42% { transform: scale(calc(1 + (1 - var(--sx)) * 0.4), calc(1 + (1 - var(--sy)) * 0.4)); }
    64% { transform: scale(calc(1 - (1 - var(--sx)) * 0.15), calc(1 - (1 - var(--sy)) * 0.15)); }
    82% { transform: scale(calc(1 + (1 - var(--sx)) * 0.05), calc(1 + (1 - var(--sy)) * 0.05)); }
    100% { transform: scale(1, 1); }
  }
  .lapb.cur { opacity: 1; }
  .lapb.roll { opacity: 0.3; }
  .lapb.nt { opacity: 0.18; }
  .lapn.roll { fill: var(--text-secondary); font-style: italic; }
  .lapb.sel { fill: var(--brand-cyan); opacity: 0.7; }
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
  .ltp { fill: var(--text-primary); stroke: var(--surface-1); stroke-width: 2; }
  .sw.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-primary); }
  .thr { stroke: var(--c-a1); stroke-width: 1; stroke-dasharray: 3 4; opacity: 0.5; }
  .mark { fill: var(--text-primary); opacity: 0.08; }
  .markedge { stroke: var(--text-secondary); stroke-width: 1; opacity: 0.8; }
  .marklab { font-size: 11px; font-weight: 700; fill: var(--text-primary); paint-order: stroke; stroke: var(--surface-1); stroke-width: 3px; stroke-linejoin: round; }
  .band.f200, .seg.f200 rect, .box.f200 { fill: var(--brand-red); background: var(--brand-red); }
  .band.interval, .seg.interval rect, .box.interval { fill: var(--brand-cyan); background: var(--brand-cyan); }
  .band.sprint, .seg.sprint rect, .box.sprint { fill: var(--series-7); background: var(--series-7); }
  .band.tt, .seg.tt rect, .box.tt { fill: var(--series-3); background: var(--series-3); }
  .band.own, .seg.own rect, .box.own { fill: var(--brand-yellow); background: var(--brand-yellow); }
  .band.other, .band.part, .band.z1, .band.z2, .band.z3 { opacity: 0; }
  /* Seilers tre soner (trinnene i en trappetest): én varm farge, sterkere jo høyere sone, bare i stripen */
  .seg.z1 rect, .box.z1 { fill: color-mix(in srgb, var(--c-zone) 30%, var(--surface-1)); background: color-mix(in srgb, var(--c-zone) 30%, var(--surface-1)); }
  .seg.z2 rect, .box.z2 { fill: color-mix(in srgb, var(--c-zone) 60%, var(--surface-1)); background: color-mix(in srgb, var(--c-zone) 60%, var(--surface-1)); }
  .seg.z3 rect, .box.z3 { fill: var(--c-zone); background: var(--c-zone); }
  .seg.z1 text, .seg.z2 text { fill: var(--text-primary); }
  .seg.part rect { fill: var(--grid-strong); }
  .seg.part text { fill: var(--text-primary); font-weight: 600; }
  .seg.other rect, .box.other { fill: var(--grid-strong); background: var(--grid-strong); }
  .seg.other text { fill: var(--text-secondary); font-weight: 500; }
  .ownmark { fill: rgb(255 255 255 / 0.9); pointer-events: none; }
  .none { font-size: 11px; font-style: italic; fill: var(--text-secondary); }
  .seg { cursor: pointer; }
  .seg rect { stroke: var(--surface-1); stroke-width: 2; }
  .seg:hover rect, .seg:focus-visible rect { stroke: var(--text-primary, currentColor); }
  .seg:focus { outline: none; }
  .seg text { font-size: 12px; font-weight: 700; fill: #fff; pointer-events: none; }
  .seg.interval text, .seg.own text { fill: #10161c; }
  .grp { cursor: pointer; }
  .grp rect { fill: color-mix(in srgb, var(--brand-cyan) 45%, var(--surface-1)); stroke: var(--surface-1); stroke-width: 2; }
  .grp.f200 rect { fill: color-mix(in srgb, var(--brand-red) 45%, var(--surface-1)); }
  .grp.f200 text { fill: #fff; }
  .grp:hover rect, .grp:focus-visible rect { stroke: var(--text-primary, currentColor); }
  .grp:focus { outline: none; }
  .grp text { font-size: 11px; font-weight: 700; fill: #10161c; pointer-events: none; }
  .bnote { font-size: 11px; font-weight: 600; fill: var(--text-primary, currentColor); opacity: 0.85; pointer-events: none; font-variant-numeric: tabular-nums; }
  .psep { stroke: var(--grid-strong); stroke-width: 1; }
  .pname { font-size: 11px; fill: var(--text-secondary); }
  .pmark { stroke: var(--text-secondary); stroke-width: 1; stroke-dasharray: 2 3; opacity: 0.7; }
  .plab { font-size: 10px; fill: var(--text-secondary); }
  .act { cursor: pointer; }
  .act .hit { fill: transparent; stroke: var(--grid-strong); stroke-width: 1; }
  .act path { fill: none; stroke: var(--text-secondary); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .act circle { fill: var(--text-secondary); }
  .act:hover .hit, .act:focus-visible .hit { stroke: var(--text-primary, currentColor); }
  .act:hover path { stroke: var(--text-primary, currentColor); }
  .act:hover circle { fill: var(--text-primary, currentColor); }
  .act:focus { outline: none; }
  .hidl { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-left: 6px; padding-left: 14px; border-left: 1px solid var(--grid-strong); }
  .hidl svg { fill: none; stroke: currentColor; stroke-width: 1.5; }
  .hidl svg circle { fill: currentColor; stroke: none; }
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
