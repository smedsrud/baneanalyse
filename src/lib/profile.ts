/**
 * Din profil: bygget av alle lagrede treninger.
 * - Kraftkurve (beste watt over 5 s til 20 min), bane og inne hver for seg.
 * - CP og W′ fra kraftkurven (3–20 min).
 * - Sittestillinger: CdA per rolig runde på svart, gruppert der stillingen skifter.
 * Hvert tall har en kilde: data (treningen), test (gjenkjent test) eller satt av deg, med dato og fil.
 */
import type { BlockView } from './model';
import type { Ride } from './types';

/** Varigheter i kraftkurven (s). */
export const DURATIONS = [5, 10, 15, 30, 60, 180, 420, 720, 1200] as const;
export const durLabel = (d: number) => (d < 60 ? `${d} s` : `${d / 60} min`);

/** Beste snittwatt over hver varighet, fra 1 Hz-watt (tidsstempler brukes, hull fylles ikke). */
export function powerCurve(ride: Ride): Record<number, number> {
  const s = ride.samples;
  if (!s.length) return {};
  // Én verdi per sekund
  const t0 = s[0].ms, n = Math.round((s[s.length - 1].ms - t0) / 1000) + 1;
  const p = new Float64Array(n);
  for (const x of s) { const i = Math.round((x.ms - t0) / 1000); if (i >= 0 && i < n) p[i] = x.power ?? 0; }
  const out: Record<number, number> = {};
  for (const d of DURATIONS) {
    if (d > n) continue;
    let sum = 0, best = 0;
    for (let i = 0; i < n; i++) { sum += p[i]; if (i >= d) sum -= p[i - d]; if (i >= d - 1 && sum / d > best) best = sum / d; }
    if (best > 0) out[d] = Math.round(best);
  }
  return out;
}

/** CP og W′ fra kraftkurven: P(t) = CP + W′/t, minste kvadrater på 3–20 min (minst to punkter). */
/** ftpRef: FTP fra fila, når den finnes. 12 min må da være nær FTP (et ekte maksdrag), og CP må ligge innen ±15 % av den. */
export function fitCp(curve: Record<number, number>, ftpRef: number | null = null): { cp: number; wPrime: number } | null {
  // Bare fra ekte maksdrag: 3 min må være klart høyere enn 12 min (ellers er det rolig kjøring, ikke en test)
  if (!curve[180] || !curve[720] || curve[180] < 1.15 * curve[720]) return null;
  if (ftpRef && curve[720] < 0.95 * ftpRef) return null;
  const pts = DURATIONS.filter((d) => d >= 180 && curve[d]).map((d) => ({ x: 1 / d, y: curve[d] }));
  if (pts.length < 2) return null;
  const mx = pts.reduce((a, b) => a + b.x, 0) / pts.length, my = pts.reduce((a, b) => a + b.y, 0) / pts.length;
  const sxx = pts.reduce((a, b) => a + (b.x - mx) ** 2, 0);
  if (sxx <= 0) return null;
  const w = pts.reduce((a, b) => a + (b.x - mx) * (b.y - my), 0) / sxx;
  const cp = my - w * mx;
  if (!(cp > 50 && w > 5000 && w < 80000)) return null;
  if (ftpRef && (cp < 0.85 * ftpRef || cp > 1.15 * ftpRef)) return null;
  return { cp: Math.round(cp), wPrime: Math.round(w) };
}

/** En rolig runde på svart med jevn fart: CdA fra watt og fart. */
export interface CdaLap { block: number; lap: number; t: number; kmh: number; w: number; cda: number }
export interface Stance { cda: number; laps: number; kmh: number; w: number; from: number; to: number; block: number }

const RHO = 1.2, ETA = 0.98, G = 9.81, CRR = 0.004;

/**
 * CdA per runde der farten er jevn og rytteren ligger på svart (runden er ca 200 m langs sykkelens distanse),
 * watt mellom 40 og 110 % av FTP, og utenfor F200 og andre harde drag. Endringen i fart over runden trekkes fra.
 */
export function cdaLaps(views: BlockView[], massKg: number, ftp: number, skip: (block: number, lap: number) => boolean, trackLength = 200): CdaLap[] {
  const out: CdaLap[] = [];
  for (const v of views) {
    const b = v.block, pw = v.power[0];
    if (!pw || !v.lapDist) continue;
    const lt = b.lapTimes, p = b.passings;
    const kmh = lt.map((x) => (trackLength / x) * 3.6);
    for (let i = 1; i < lt.length - 1; i++) {
      if (b.slowLaps[i] || skip(b.index, i)) continue;
      if (Math.abs(v.lapDist[i] - trackLength) > trackLength * 0.015) continue; // ikke på svart
      const vPrev = kmh[i - 1] / 3.6, vNow = kmh[i] / 3.6, vNext = kmh[i + 1] / 3.6;
      if (Math.abs(vNext - vPrev) / vNow > 0.06) continue; // ikke jevn fart
      let sum = 0, n = 0;
      for (let k = 0; k < pw.t.length; k++) { const t = pw.t[k]; if (t >= p[i] && t < p[i + 1] && pw.v[k] !== null) { sum += pw.v[k]!; n++; } }
      if (n < lt[i] * 0.6) continue;
      const w = sum / n;
      if (w < 0.4 * ftp || w > 1.1 * ftp) continue;
      // Effekt som gikk til å endre farten (fra runden før til runden etter)
      const acc = (0.5 * massKg * 1.03 * (vNext * vNext - vPrev * vPrev)) / (2 * lt[i]);
      const cda = (ETA * w - acc - CRR * massKg * G * vNow) / (0.5 * RHO * vNow ** 3);
      if (cda > 0.12 && cda < 0.6) out.push({ block: b.index, lap: i + 1, t: p[i], kmh: kmh[i], w: Math.round(w), cda });
    }
  }
  return out;
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/**
 * Deler rundene i stillinger. Per sammenhengende strekk (samme bolk, ingen store hull) finnes de skiftene som best
 * forklarer alle rundene samlet: minst mulig spredning innen hver stilling, med en straff per ekstra skifte, så
 * støy fra runde til runde (±0,02) ikke gir nye stillinger. Minst 4 runder per stilling.
 */
export function stances(laps: CdaLap[], minLen = 4, penalty = 0.0016): Stance[] {
  const out: Stance[] = [];
  // Sammenhengende strekk
  const runs: CdaLap[][] = [];
  for (const l of laps) {
    const r = runs[runs.length - 1], prev = r?.[r.length - 1];
    if (prev && prev.block === l.block && l.lap - prev.lap <= 2) r.push(l); else runs.push([l]);
  }
  for (const r of runs) {
    const n = r.length;
    if (n < minLen) continue;
    // Kumulative summer for spredning (SSE) i [a, b)
    const c1 = [0], c2 = [0];
    for (const x of r) { c1.push(c1[c1.length - 1] + x.cda); c2.push(c2[c2.length - 1] + x.cda * x.cda); }
    const sse = (a: number, b: number) => { const k = b - a, m = (c1[b] - c1[a]) / k; return c2[b] - c2[a] - k * m * m; };
    const best = new Array(n + 1).fill(Infinity), from = new Array(n + 1).fill(-1);
    best[0] = -penalty;
    for (let b = minLen; b <= n; b++) for (let a = 0; a <= b - minLen; a++) {
      if (best[a] === Infinity) continue;
      const v = best[a] + penalty + sse(a, b);
      if (v < best[b]) { best[b] = v; from[b] = a; }
    }
    if (best[n] === Infinity) continue;
    const cuts: [number, number][] = [];
    for (let b = n; b > 0; b = from[b]) cuts.unshift([from[b], b]);
    for (const [a, b] of cuts) {
      const seg = r.slice(a, b);
      out.push({ cda: median(seg.map((x) => x.cda)), laps: seg.length, kmh: median(seg.map((x) => x.kmh)), w: Math.round(median(seg.map((x) => x.w))), from: seg[0].lap, to: seg[seg.length - 1].lap, block: seg[0].block });
    }
  }
  return out;
}

/** Fart (m/s) som gir watt w med en gitt CdA (på svart, jevn fart). */
export function speedAt(w: number, cda: number, massKg: number): number {
  let lo = 1, hi = 30;
  for (let i = 0; i < 50; i++) { const v = (lo + hi) / 2; const need = (CRR * massKg * G * v + 0.5 * RHO * cda * v ** 3) / ETA; if (need > w) hi = v; else lo = v; }
  return (lo + hi) / 2;
}

/** Sammendrag av én trening, lagret med økta, så profilen kan bygges uten å analysere alt på nytt. */
export interface SessionSummary {
  version: 1;
  kind: 'track' | 'indoor';
  startMs: number;
  curve: Record<number, number>;
  maxHr: number | null;
  ftpFile: number | null;
  /** Stillinger funnet i rolige strekk (bane). */
  stances: Stance[];
  /** Sprint-CdA og toppwatt i F200 (bane). */
  f200: { id: string; label: string; time: number; cdA: number | null; peak: number | null }[];
  /** Gjenkjent stillingstest: minst tre stillinger med tydelig ulik CdA i samme trening. */
  stanceTest: boolean;
}

export function summarize(kind: 'track' | 'indoor', ride: Ride, startMs: number, st: Stance[] = [], f200: SessionSummary['f200'] = []): SessionSummary {
  const hr = Math.max(0, ...ride.samples.map((s) => s.hr ?? 0));
  const distinct = [...st].sort((a, b) => a.cda - b.cda).filter((x, i, a) => i === 0 || x.cda - a[i - 1].cda > 0.02);
  return { version: 1, kind, startMs, curve: powerCurve(ride), maxHr: hr > 0 ? hr : null, ftpFile: ride.ftp ?? null, stances: st, f200, stanceTest: distinct.length >= 3 };
}

/** Kilde for et tall i profilen. */
export interface Src { kind: 'data' | 'test' | 'user'; sid?: string; day?: string; file?: string; note?: string }
export interface ProfileRow { key: string; label: string; value: string; src: Src; hint?: string }

export interface ProfileInput { sid: string; day: string; file: string; summary: SessionSummary }

/** Beste verdi per varighet de siste 90 dagene (eller fra alle, hvis ingen nyere), bane og inne hver for seg. */
export function bestCurve(list: ProfileInput[], kind: 'track' | 'indoor', days = 90) {
  const items = list.filter((x) => x.summary.kind === kind);
  const newest = Math.max(0, ...items.map((x) => x.summary.startMs));
  const recent = items.filter((x) => newest - x.summary.startMs <= days * 864e5);
  const out: Record<number, { w: number; from: ProfileInput }> = {};
  for (const x of recent) for (const d of DURATIONS) { const w = x.summary.curve[d]; if (w && (!out[d] || w > out[d].w)) out[d] = { w, from: x }; }
  return out;
}

/** Stillinger på tvers av treninger: grupper med CdA innen ca 0,02, sortert fra lavest. */
export function stanceGroups(list: ProfileInput[]) {
  const all = list.flatMap((x) => x.summary.stances.map((s) => ({ ...s, from: x })));
  all.sort((a, b) => a.cda - b.cda);
  const groups: { cda: number; laps: number; kmh: number; items: typeof all }[] = [];
  for (const s of all) {
    const g = groups[groups.length - 1];
    if (g && s.cda - g.cda <= 0.014) { g.items.push(s); g.laps += s.laps; g.cda = median(g.items.map((x) => x.cda)); g.kmh = median(g.items.map((x) => x.kmh)); }
    else groups.push({ cda: s.cda, laps: s.laps, kmh: s.kmh, items: [s] });
  }
  return groups.filter((g) => g.laps >= 4);
}
