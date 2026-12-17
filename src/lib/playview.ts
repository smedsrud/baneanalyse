/**
 * Det som vises i avspillingen mens den går: rundebrikken, merkene i banen, energien i en ideell F200, spøkelset,
 * klokkene på gulvet og kortet etter et drag. Rene funksjoner av tidspunktet og det som er lastet; App kaller dem i
 * $derived.
 */
import type { F200Report, IntervalRow } from './analysis';
import type { TT } from './tt';
import type { TrackConfig } from './track';
import type { Block } from './types';
import type { PowerMarks } from './wattColor';
import { valueAt, type BlockView, type Position } from './model';
import { segmentLabel } from './detect';
import { idealUsedAt } from './ideal';
import { lapLaterals, preStartLateral, postFinishLateral, FENCE } from './line';
import type { Profile as F200Line } from './ideal';

/** Rundebrikken i banevinduet: hvilken runde (av hvor mange) og hva den er i en F200 (tilløp, 200 m, utrulling). */
export function lapInfoOf(inp: { block: Block | null; view: BlockView | null; f200s: F200Report[]; blockIdx: number; cursor: number; pos: Position | null }) {
  const { block, view, f200s, blockIdx, cursor, pos } = inp;
  if (!block || !view) return null;
  const n = block.lapTimes.length, last = block.passings[n];
  // Siste F200 i bolken som har startet (rundene etter 200-en er utrulling resten av bolken, til neste F200 starter)
  const r = f200s.filter((x) => x.segment.block === blockIdx && x.segment.flyingLap != null && cursor >= x.t0 - 1).at(-1)
    ?? (cursor < 0 ? f200s.find((x) => x.segment.block === blockIdx && x.segment.flyingLap != null) : undefined);
  const fly = r?.segment.flyingLap ?? null;
  if (pos?.lap == null) return cursor < 0 ? { lap: 'Rullestart', role: r ? 'F200' : '' } : cursor > last ? { lap: 'Utrulling', role: '' } : null;
  const k = pos.lap - 1;
  // I en F200 telles rundene i tilløpet (rundene etter 200-en er utrulling, ikke en del av løpet)
  if (r && fly !== null && k >= r.segment.lapFrom) {
    const nUp = fly - r.segment.lapFrom;
    if (k < fly) return { lap: `Tilløp ${k - r.segment.lapFrom + 1} av ${nUp}`, role: k === fly - 1 ? 'siste før 200 m' : '' };
    if (k === fly) return { lap: '200 m', role: 'tidtatt' };
    return { lap: 'Utrulling', role: '' };
  }
  return { lap: `Runde ${pos.lap} av ${n}`, role: '' };
}

/** Beste snittwatt over d sekunder mellom t0 og t1, fra sykkelcomputerens watt. */
export function bestPow(view: BlockView | null, t0: number, t1: number, d: number): { t0: number; t1: number; w: number } | null {
  const pw = view?.power[0];
  if (!pw) return null;
  let best: { t0: number; t1: number; w: number } | null = null, j = 0, sum = 0, n = 0;
  for (let i = 0; i < pw.t.length; i++) {
    if (pw.t[i] < t0) continue;
    if (pw.t[i] + d > t1) break;
    if (j < i) { j = i; sum = 0; n = 0; }
    while (j < pw.t.length && pw.t[j] < pw.t[i] + d) { const v = pw.v[j]; if (v !== null) { sum += v; n++; } j++; }
    if (n >= d * 0.8 && (!best || sum / n > best.w)) best = { t0: pw.t[i], t1: pw.t[i] + d, w: sum / n };
    const v0 = pw.v[i]; if (v0 !== null) { sum -= v0; n--; }
  }
  return best;
}

/** Største verdi i en serie mellom t0 og t1. */
export function peakOf(sr: { t: number[]; v: (number | null)[] } | undefined, t0: number, t1: number): { t: number; v: number } | null {
  if (!sr) return null;
  let best: { t: number; v: number } | null = null;
  for (let i = 0; i < sr.t.length; i++) { const v = sr.v[i]; if (sr.t[i] >= t0 && sr.t[i] <= t1 && v !== null && (!best || v > best.v)) best = { t: sr.t[i], v }; }
  return best;
}

/** Merker i banen: beste 5 s og 10 s, toppwatt og toppfart. For F200 fra analysen, ellers regnet for draget eller bolken. */
export function powerMarksOf(inp: { view: BlockView; track: TrackConfig; marksF200: F200Report | null; marksCtx: { label: string; t0: number; t1: number } | null }): PowerMarks | null {
  const { view, track, marksF200, marksCtx } = inp;
  const m = (t: number) => view!.positionAt(t).meters;
  const r = marksF200;
  if (!r) {
    const c = marksCtx;
    if (!c) return null;
    const band = (b: { t0: number; t1: number; w: number } | null) => {
      if (!b) return null;
      const m0 = m(b.t0);
      let m1 = m(b.t1);
      while (m1 < m0) m1 += track.length;
      return { m0, m1, w: b.w, t0: b.t0, t1: b.t1 };
    };
    const pk = peakOf(view.power[0], c.t0, c.t1);
    const sp = peakOf(view.speed.length > 1 ? view.speed[0] : undefined, c.t0, c.t1);
    const out: PowerMarks = { best5: band(bestPow(view, c.t0, c.t1, 5)), best10: band(bestPow(view, c.t0, c.t1, 10)), peak: pk ? { m: m(pk.t), w: pk.v } : null, top: sp ? { m: m(sp.t), kmh: sp.v } : null };
    return out.best5 || out.best10 || out.peak || out.top ? out : null;
  }
  // Meter i runden (0–200): går strekningen over start/mål, legg til en runde på slutten så den tegnes framover
  const band = (b: typeof r.best5) => {
    if (!b) return null;
    const m0 = m(b.t0);
    let m1 = m(b.t1);
    while (m1 < m0) m1 += track.length;
    return { m0, m1, w: b.w, t0: b.t0, t1: b.t1 };
  };
  const s200 = r.segment.flyingLap != null ? view.block.passings[r.segment.flyingLap] : null;
  const top = s200 !== null && r.topAt !== null && r.topKmh !== null ? { m: m(s200 + r.topAt), kmh: r.topKmh } : null;
  return { best5: band(r.best5), best10: band(r.best10), peak: r.peakT !== null && r.peakW !== null ? { m: m(r.peakT), w: r.peakW } : null, top };
}

/** Ideell innsats under en F200: W′ ved samme sted i banen, og seksjoner per runde. */
export function idealBatOf(inp: { block: Block | null; f200s: F200Report[]; blockIdx: number; cursor: number; track: TrackConfig }) {
  const { block, f200s, blockIdx, cursor, track } = inp;
  if (!block) return null;
  const r = f200s.find((x) => x.segment.block === blockIdx && x.ideal && cursor >= x.t0 - 1 && cursor <= x.t1 + 25);
  if (!r || !r.ideal || r.balApproach === null) return null;
  const id = r.ideal, start = r.balApproach;
  const lvAt = (x: number) => start - idealUsedAt(id, x);
  const xNow = r.metersAt(Math.min(cursor, r.t1));
  const j = r.segment.flyingLap!;
  const sections: { label: string; from: number; to: number }[] = [];
  const p = block.passings;
  if (r.rollStart !== null && cursor > r.t0) sections.push({ label: 'R', from: lvAt(r.metersAt(r.t0)), to: lvAt(Math.max(xNow, j * track.length)) });
  for (let k = r.segment.lapFrom; k <= j && p[k] < cursor; k++) {
    const xa = (j - k) * track.length, xb = (j - k - 1) * track.length;
    sections.push({ label: `${k + 1}`, from: lvAt(xa), to: lvAt(Math.max(xNow, xb)) });
  }
  const cp0 = id.rider.cp;
  const pNow = id.pts.find((q) => q.x <= xNow)?.p ?? null;
  return { level: lvAt(xNow), sections, drainW: pNow === null ? null : pNow - cp0 };
}

/**
 * F200 på gulvet: tiden som teller gjennom 200m, og tid tapt mot din ideelle F200 (+ = bak, − = foran).
 * Tapt tid måles fra start/mål og ender på det samme som analysen («X s fra din ideelle F200»).
 */
export function idealClocksOf(f200s: F200Report[]) {
  return new Map(f200s.map((r) => {
    const pts = r.ideal?.pts ?? [];
    const st = r.ideal?.rider.stretchAt;
    const xs: number[] = [], ts: number[] = [];
    let t = 0;
    // Tid langs modellens vei: høyt i banen er veien lengre (samme strekk som modellen brukte)
    for (let i = 0; i < pts.length; i++) { if (i) t += (0.5 * (pts[i].x > 0 && st ? st(pts[i].x) : 1)) / Math.max(0.5, pts[i].v); xs.push(pts[i].x); ts.push(t); }
    const at = (x: number) => {
      if (!xs.length) return 0;
      let lo = 0, hi = xs.length - 1;
      if (x >= xs[0]) return ts[0];
      if (x <= xs[hi]) return ts[hi];
      while (hi - lo > 1) { const mm = (lo + hi) >> 1; if (xs[mm] > x) lo = mm; else hi = mm; }
      return ts[lo] + ((ts[hi] - ts[lo]) * (xs[lo] - x)) / (xs[lo] - xs[hi] || 1);
    };
    /** Meter før start/mål etter tid τ fra modellens start (første passering i tilløpet). */
    const xAt = (tau: number) => {
      if (!xs.length) return null;
      if (tau <= 0) return xs[0];
      let lo = 0, hi = ts.length - 1;
      if (tau >= ts[hi]) return xs[hi];
      while (hi - lo > 1) { const mm = (lo + hi) >> 1; if (ts[mm] < tau) lo = mm; else hi = mm; }
      return xs[lo] + ((xs[hi] - xs[lo]) * (tau - ts[lo])) / (ts[hi] - ts[lo] || 1);
    };
    return [r.segment.id, Object.assign(at, { xAt, end: ts[ts.length - 1] ?? 0 })] as const;
  }));
}

/** Spøkelsesrytteren (din ideelle F200) i banen: meter i runden og høyde, synkronisert ved start/mål. */
export function ghostOf(inp: { ghostOn: boolean; block: Block | null; view: BlockView | null; views: BlockView[]; f200s: F200Report[]; idealClock: ReturnType<typeof idealClocksOf>; blockIdx: number; cursor: number; track: TrackConfig; refDist: number | null; toHeight: Parameters<typeof lapLaterals>[3] }): { meters: number; lateral: number } | null {
  const { ghostOn, block, view, views, f200s, idealClock, blockIdx, cursor, track, refDist, toHeight } = inp;
  if (!ghostOn || !block || !view) return null;
  for (const r of f200s) {
    const sg = r.segment, id = r.ideal, clk = idealClock.get(sg.id);
    if (sg.block !== blockIdx || sg.flyingLap == null || !id || !clk) continue;
    // Synkronisert ved start/mål: spøkelset krysser streken samtidig med deg, så avstanden i 200m er tid tapt der
    const s200 = block.passings[sg.flyingLap], e200 = block.passings[sg.flyingLap + 1];
    const tau = clk(0) + (cursor - s200);
    if (tau < 0 || cursor > Math.max(e200, s200 + clk.end - clk(0)) + 3) continue;
    const x = clk.xAt(tau);
    if (x === null) return null;
    const L = track.length, j = sg.flyingLap, pr = id.profile;
    // Høyde: din snitthøyde per runde i tilløpet, så modellens linje: opp til vantet, rundt toppen, dykk ned til svart
    const v = views[sg.block];
    const lats = v.lapDist && refDist ? lapLaterals(v.lapDist, refDist, L, toHeight) : null;
    const hk = lats ? lats[Math.max(sg.lapFrom, Math.min(j - 1, j - Math.ceil(x / L)))] ?? 0 : 0;
    const h = x > pr.upFrom ? hk
      : x > pr.upTo ? hk + ((FENCE - hk) * (pr.upFrom - x)) / (pr.upFrom - pr.upTo)
      : x > pr.diveFrom ? FENCE
      : x > pr.diveTo ? (FENCE * (x - pr.diveTo)) / (pr.diveFrom - pr.diveTo)
      : 0;
    return { meters: (((-x) % L) + L) % L, lateral: h };
  }
  return null;
}

/** F200 på gulvet: klokka gjennom 200 m og tid tapt mot din ideelle F200. */
export function floorF200Of(inp: { block: Block | null; f200s: F200Report[]; idealClock: ReturnType<typeof idealClocksOf>; blockIdx: number; cursor: number; track: TrackConfig }): { timer: number; delta: number | null; done: boolean } | null {
  const { block, f200s, idealClock, blockIdx, cursor, track } = inp;
  if (!block) return null;
  for (const r of f200s) {
    const sg = r.segment;
    if (sg.block !== blockIdx || sg.flyingLap == null) continue;
    const s200 = block.passings[sg.flyingLap], e200 = block.passings[sg.flyingLap + 1];
    if (cursor < s200 || cursor > e200 + 25) continue;
    const t = Math.min(cursor, e200);
    const at = idealClock.get(sg.id);
    let delta: number | null = null;
    if (at && r.ideal) {
      const x = r.metersAt(t), frac = Math.min(1, Math.max(0, -x / track.length));
      const raw = (t - s200) - (at(x) - at(0));
      const gap = r.losses ? r.lapTime - r.losses.fromP2 : r.lapTime - r.ideal.time200;
      // Modellens tid for 200m er ikke din målte tid: fordel forskjellen jevnt, så tallet ender på analysens tapte tid
      const bias = (r.lapTime - r.ideal.time200) - gap;
      delta = raw - bias * frac;
    }
    return { timer: cursor > e200 ? r.lapTime : cursor - s200, delta, done: cursor > e200 };
  }
  return null;
}

/** Meter fra start i et tempoløp ved tid t (fra passeringene og 100 m-sløyfa, ikke sykkelens fart). */
export function ttCovered(tt: TT, p: number[], v: BlockView, L: number, t: number): number {
  const firstT = tt.ts + tt.firstPassS;
  const iFirst = p.findIndex((x) => Math.abs(x - firstT) < 0.01);
  const m = v.positionAt(t).meters;
  if (t < firstT || iFirst < 0) return Math.min(tt.firstPassM, (((m - tt.startAt) % L) + L) % L);
  let i = iFirst;
  while (i + 1 < p.length && p[i + 1] <= t) i++;
  return tt.firstPassM + (i - iFirst) * L + m;
}

/** Tempoløp i avspillingen: klokke fra start og meter igjen til mål (regnet fra passeringene, ikke sykkelens fart). */
export function floorTTOf(inp: { block: Block | null; view: BlockView | null; tts: TT[]; blockIdx: number; cursor: number; track: TrackConfig }): { timer: number; done: boolean; remain: number } | null {
  const { block, view, tts, blockIdx, cursor, track } = inp;
  if (!block || !view) return null;
  for (const tt of tts) {
    if (tt.block !== blockIdx || cursor < tt.ts || cursor > tt.tf + 25) continue;
    const p = block.passings, L = track.length;
    if (cursor >= tt.tf) return { timer: tt.time, done: true, remain: 0 };
    const covered = ttCovered(tt, p, view, L, cursor);
    return { timer: cursor - tt.ts, done: false, remain: Math.max(0, Math.round(tt.dist - covered)) };
  }
  return null;
}

/** Kort rapport på banen: under og like etter en F200 eller et intervall. */
export function cardOf(inp: { block: Block | null; f200s: F200Report[]; intervalRows: IntervalRow[]; blockIdx: number; cursor: number }) {
  const { block, f200s, intervalRows, blockIdx, cursor } = inp;
  if (!block) return null;
  for (const r of f200s) {
    const s = r.segment;
    if (s.block !== blockIdx) continue;
    const a = block.passings[s.flyingLap!], e = block.passings[s.flyingLap! + 1];
    if (cursor >= a && cursor < e) return { kind: 'live' as const, title: `${segmentLabel(s)} pågår`, time: cursor - a };
    if (cursor >= e && cursor <= e + 25) return { kind: 'f200' as const, title: segmentLabel(s), r };
  }
  for (const row of intervalRows) {
    const s = row.segment;
    if (s.block === blockIdx && cursor >= s.t1 && cursor <= s.t1 + 15) return { kind: 'interval' as const, title: segmentLabel(s), row };
  }
  return null;
}

/** W′-batteriet i avspillingen: energien per runde (og rullestart) fram til markøren, for draget som pågår. */
export function batSectionsOf(inp: { wbalView: Parameters<typeof valueAt>[0] | null; block: Block | null; view: BlockView | null; cursor: number }) {
  const { wbalView, block, view, cursor } = inp;

  if (!wbalView || !block) return [];
  const p = block.passings;
  const lv = (t: number) => valueAt(wbalView, t);
  // Runder (og rullestart) fram til markøren
  const laps: { label: string; a: number; b: number }[] = [];
  if (view?.moveStart != null && cursor > view.moveStart) laps.push({ label: 'R', a: view.moveStart, b: Math.min(p[0], cursor) });
  for (let k = 0; k < p.length - 1 && p[k] < cursor; k++) laps.push({ label: `${k + 1}`, a: p[k], b: Math.min(p[k + 1], cursor) });
  const secs = laps.map((l) => ({ label: l.label, from: lv(l.a) ?? 0, to: lv(l.b) ?? 0 }));
  // Bare draget som pågår: gå bakover så lenge rundene tappet
  let i = secs.length - 1;
  while (i > 0 && secs[i - 1].from - secs[i - 1].to > 0.05) i--;
  return secs.slice(Math.max(i, secs.length - 12));
}

/** Høyden i banen per runde i en F200 (fra distansen per runde), som felt langs meterne før start/mål. */
export function laneOfF200(r: F200Report, deckAll: (number[] | null)[], track: TrackConfig): { x0: number; x1: number; m: number }[] | null {
  const deck = deckAll[r.segment.block];
  if (!deck || r.segment.flyingLap == null) return null;
  const j = r.segment.flyingLap, L = track.length;
  const out: { x0: number; x1: number; m: number }[] = [];
  for (let k = 0; k < deck.length; k++) {
    const x0 = (j - k) * L, x1 = (j - k - 1) * L;
    if (x1 > r.metersAt(r.t0) || x0 < r.metersAt(r.t1)) continue;
    out.push({ x0, x1, m: deck[k] });
  }
  return out;
}

/** Høyde i banen ved tid t, også i rullestarten, etter siste passering og rundt en F200 (opp til vantet og dykket). */
export function latAtOf(t: number, p: Position | null, inp: { view: BlockView | null; block: Block | null; lineAt: (t: number) => number; f200s: F200Report[]; blockIdx: number; profile: F200Line; track: TrackConfig }): number {
  const { view, block, lineAt, f200s, blockIdx, profile, track } = inp;
  // Rullestart før første passering: sikkerhetssonen, så opp på banen og til linjen ved start/mål
  if (view?.moveStart != null && p && p.lap === null && t < 0) return preStartLateral(p.meters, lineAt(0));
  // Etter siste passering: ned i sikkerhetssonen på langsiden bak
  const lastPass = block ? block.passings[block.passings.length - 1] : Infinity;
  if (view?.hasRide && p && p.lap === null && t > lastPass) return postFinishLateral(p.meters, lineAt(lastPass));
  // Runden før en F200: høyden per runde er et snitt, men vi vet at du går opp til vantet før dykket.
  // Samme linje som spøkelset: opp fra midt på langsiden bak, langs vantet inn i sving 3, dykk ned til svart før start/mål.
  if (p && block && view?.hasRide) {
    const r = f200s.find((x) => x.segment.block === blockIdx && x.segment.flyingLap != null && t >= block.passings[x.segment.flyingLap - 1] && t < block.passings[x.segment.flyingLap]);
    if (r) {
      const pr = r.ideal?.profile ?? profile, x = track.length - p.meters, h0 = lineAt(t);
      if (x <= pr.upFrom) {
        const ss = (f: number) => { const q = Math.min(1, Math.max(0, f)); return q * q * (3 - 2 * q); };
        if (x > pr.upTo) return h0 + (FENCE - h0) * ss((pr.upFrom - x) / (pr.upFrom - pr.upTo));
        if (x > pr.diveFrom) return FENCE;
        if (x > pr.diveTo) return FENCE * ss((x - pr.diveTo) / (pr.diveFrom - pr.diveTo));
        return 0;
      }
    }
    // Første del av den flygende runden: dykket endte på svart ved streken, så gli derfra opp til snitthøyden for runden
    // (ellers hopper syklisten ved start/mål)
    const fly = f200s.find((x) => x.segment.block === blockIdx && x.segment.flyingLap != null && t >= block.passings[x.segment.flyingLap] && t < block.passings[x.segment.flyingLap + 1]);
    if (fly && p.meters < 25) {
      const q = Math.min(1, Math.max(0, p.meters / 25));
      return lineAt(t) * q * q * (3 - 2 * q);
    }
  }
  return lineAt(t);
}
