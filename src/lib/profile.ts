/**
 * Din profil: bygget av alle lagrede treninger.
 * - Kraftkurve (beste watt over 5 s til 20 min), bane og inne hver for seg.
 * - CP og W′ fra kraftkurven (3–20 min).
 * - Sittestillinger: CdA per rolig runde (fart fra faktisk distanse og rundetid), gruppert der stillingen skifter.
 * Hvert tall har en kilde: data (treningen), test (gjenkjent test) eller satt av deg, med dato og fil.
 */
import type { SensorGap } from './feedview';
import { RHO, ETA, G, ROT, CRR_DEFAULT, CRR_OLD } from './constants';
import type { BlockView } from './model';
import type { Ride } from './types';
import type { SessionMeta, TestId } from './tests';

/** Varigheter i kraftkurven (s). */
/** Varighetene i kraftkurven. 180 og 720 s trengs til CP-testen (3 + 12 min), selv om de ikke vises. */
export const DURATIONS = [5, 10, 20, 60, 180, 300, 600, 720, 1200, 1800, 2700, 3600] as const;
/** Varighetene som vises (kurve, tabell). */
export const SHOW_DURS = [5, 10, 20, 60, 300, 600, 1200, 1800, 2700, 3600] as const;
export const durLabel = (d: number) => (d < 60 ? `${d} s` : d === 3600 ? '1 time' : `${d / 60} min`);

/** Beste snittwatt over hver varighet, fra 1 Hz-watt (tidsstempler brukes, hull fylles ikke). */
export function powerCurve(ride: Ride): Record<number, number> {
  return bestOver(ride, (x) => x.power ?? 0);
}
/**
 * Beste snittkraft på pedalen (Nm) over hver varighet: watt / vinkelfart, per sekund. Under 20 rpm er kadensen for
 * usikker (teller som 0). Pedalene sender ett snitt per omdreining, så dette er kraft over omdreiningen, ikke toppen i tråkket.
 */
export function torqueCurve(ride: Ride): Record<number, number> {
  return bestOver(ride, (x) => (x.power && x.cadence && x.cadence >= 20 ? x.power / ((2 * Math.PI * x.cadence) / 60) : 0));
}
function bestOver(ride: Ride, val: (x: Ride['samples'][number]) => number): Record<number, number> {
  const s = ride.samples;
  if (!s.length) return {};
  // Én verdi per sekund
  const t0 = s[0].ms, n = Math.round((s[s.length - 1].ms - t0) / 1000) + 1;
  const p = new Float64Array(n);
  for (const x of s) { const i = Math.round((x.ms - t0) / 1000); if (i >= 0 && i < n) p[i] = val(x); }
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
/**
 * cpSe og wSe: standardfeil fra regresjonen (minst tre punkter, ellers null). Punktene på kraftkurven kommer ofte fra
 * de samme dragene, så standardfeilen er heller for liten enn for stor.
 */
export function fitCp(curve: Record<number, number>, ftpRef: number | null = null): { cp: number; wPrime: number; cpSe: number | null; wSe: number | null } | null {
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
  const n = pts.length, sse = pts.reduce((a, p) => a + (p.y - (cp + w * p.x)) ** 2, 0);
  const s = n >= 3 ? Math.sqrt(sse / (n - 2)) : null;
  return { cp: Math.round(cp), wPrime: Math.round(w), cpSe: s === null ? null : s * Math.sqrt(1 / n + (mx * mx) / sxx), wSe: s === null ? null : s / Math.sqrt(sxx) };
}

/** En rolig runde med jevn fart: CdA fra watt og fart. */
export interface CdaLap { block: number; lap: number; t: number; kmh: number; w: number; cda: number }
export interface Stance { cda: number; laps: number; kmh: number; w: number; from: number; to: number; block: number }

export { CRR_DEFAULT };

/** En jevn runde på svart: fart, snittwatt og effekten som gikk til å endre farten. */
export interface SteadyLap { block: number; lap: number; t: number; kmh: number; w: number; acc: number }

/**
 * Jevne runder, utenfor F200 og andre harde drag. Farten er distansen du faktisk kjørte (kadens × utvikling) delt på
 * rundetiden fra tidtakingen, så linjen i banen spiller ingen rolle: også rolige runder kjøres ofte over svart.
 */
export function steadyLaps(views: BlockView[], massKg: number, skip: (block: number, lap: number) => boolean, trackLength = 200): SteadyLap[] {
  const out: SteadyLap[] = [];
  for (const v of views) {
    const b = v.block, pw = v.power[0];
    if (!pw || !v.lapDist) continue;
    const lt = b.lapTimes, p = b.passings;
    // Distanse per runde fra sykkelen; urimelige verdier (hull i dataene) gir ingen runde
    const dist = lt.map((_, i) => { const d = v.lapDist![i]; return d > trackLength * 0.97 && d < trackLength * 1.25 ? d : NaN; });
    const kmh = lt.map((x, i) => (dist[i] / x) * 3.6);
    for (let i = 1; i < lt.length - 1; i++) {
      if (b.slowLaps[i] || skip(b.index, i)) continue;
      if (!Number.isFinite(kmh[i - 1] + kmh[i] + kmh[i + 1])) continue;
      const vPrev = kmh[i - 1] / 3.6, vNow = kmh[i] / 3.6, vNext = kmh[i + 1] / 3.6;
      if (Math.abs(vNext - vPrev) / vNow > 0.06) continue; // ikke jevn fart
      let sum = 0, n = 0;
      for (let k = 0; k < pw.t.length; k++) { const t = pw.t[k]; if (t >= p[i] && t < p[i + 1] && pw.v[k] !== null) { sum += pw.v[k]!; n++; } }
      if (n < lt[i] * 0.6) continue;
      const w = sum / n;
      // Effekt som gikk til å endre farten (fra runden før til runden etter)
      const acc = (0.5 * massKg * ROT * (vNext * vNext - vPrev * vPrev)) / (2 * lt[i]);
      out.push({ block: b.index, lap: i + 1, t: p[i], kmh: kmh[i], w, acc });
    }
  }
  return out;
}

/** CdA per rolig runde (watt mellom 40 og 110 % av FTP), med gitt rullemotstand. */
export function cdaLaps(laps: SteadyLap[], massKg: number, ftp: number, crr = CRR_DEFAULT): CdaLap[] {
  const out: CdaLap[] = [];
  for (const l of laps) {
    if (l.w < 0.4 * ftp || l.w > 1.1 * ftp) continue;
    const v = l.kmh / 3.6;
    const cda = (ETA * l.w - l.acc - crr * massKg * G * v) / (0.5 * RHO * v ** 3);
    if (cda > 0.12 && cda < 0.6) out.push({ block: l.block, lap: l.lap, t: l.t, kmh: l.kmh, w: Math.round(l.w), cda });
  }
  return out;
}

/** CdA ut fra watt og fart på svart (jevn fart). */
export const cdaFrom = (w: number, kmh: number, massKg: number, crr = CRR_DEFAULT) => { const v = kmh / 3.6; return (ETA * w - crr * massKg * G * v) / (0.5 * RHO * v ** 3); };
/** Watt som trengs for å holde en fart med en gitt CdA (jevn fart på svart). */
export const wattAt = (kmh: number, cda: number, massKg: number, crr = CRR_DEFAULT) => { const v = kmh / 3.6; return (crr * massKg * G * v + 0.5 * RHO * cda * v ** 3) / ETA; };

/** Gjenkjent CdA/Crr-test: jevne drag i tydelig ulik fart i samme stilling. */
export interface DragTest {
  id: string;
  cda: number;
  crr: number;
  /** Dragene som inngår: runder, fart og watt (median). */
  blocks: { block: number; from: number; to: number; laps: number; kmh: number; w: number }[];
  /** Hvor godt én CdA og én Crr forklarer alle rundene (største avvik per drag, i watt). */
  maxErrW: number;
}

/**
 * Chung-metoden på banen: η·P − akselerasjon = Crr·m·g·v + ½·ρ·CdA·v³. Delt på v blir det en rett linje i v²:
 * y = Crr·m·g + ½·ρ·CdA·v². Krever minst tre jevne drag (5+ runder) i minst tre farter som spenner over 8 km/t,
 * og at linjen treffer hvert drag innen noen få watt (ellers er stillingen trolig ikke den samme).
 */
export function dragTest(laps: SteadyLap[], massKg: number): DragTest | null {
  // Drag: sammenhengende runder (samme bolk, uten hull) med farten innen ±2,5 % av dragets snitt
  const runs: SteadyLap[][] = [];
  for (const l of laps) {
    const r = runs[runs.length - 1], prev = r?.[r.length - 1];
    const mean = r ? r.reduce((a, x) => a + x.kmh, 0) / r.length : 0;
    if (prev && prev.block === l.block && l.lap - prev.lap === 1 && Math.abs(l.kmh - mean) / mean < 0.025) r.push(l); else runs.push([l]);
  }
  const blocks = runs.filter((r) => r.length >= 5).map((r) => {
    const ws = r.map((x) => x.w), mw = ws.reduce((a, b) => a + b, 0) / ws.length;
    const cv = Math.sqrt(ws.reduce((a, b) => a + (b - mw) ** 2, 0) / ws.length) / mw;
    return { laps: r, kmh: median(r.map((x) => x.kmh)), w: median(ws), cv };
  }).filter((b) => b.cv < 0.12 && b.w > 60);
  type B = (typeof blocks)[number];
  /** Én linje gjennom alle rundene i dragene: CdA, Crr og største snittavvik per drag (W). */
  const fit = (use: B[]) => {
    // Farter: minst tre nivåer med 3+ km/t mellom, og minst 8 km/t fra laveste til høyeste
    const levels = [...new Set(use.map((b) => Math.round(b.kmh)))].sort((a, b) => a - b).filter((x, i, a) => i === 0 || x - a[i - 1] >= 3);
    if (use.length < 3 || levels.length < 3 || levels[levels.length - 1] - levels[0] < 8) return null;
    const pts = use.flatMap((b) => b.laps).map((l) => { const v = l.kmh / 3.6; return { x: v * v, y: (ETA * l.w - l.acc) / v }; });
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
    if (sxx <= 0) return null;
    const slope = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx, icpt = my - slope * mx;
    const cda = slope / (0.5 * RHO), crr = icpt / (massKg * G);
    const errs = use.map((b) => {
      const e = b.laps.map((l) => { const v = l.kmh / 3.6; return ETA * l.w - l.acc - (crr * massKg * G * v + 0.5 * RHO * cda * v ** 3); });
      return Math.abs(e.reduce((a, x) => a + x, 0) / e.length) / ETA;
    });
    const sane = cda > 0.15 && cda < 0.5 && crr > 0.0008 && crr < 0.006;
    return { use, cda, crr, maxErrW: sane ? Math.max(...errs) : Infinity };
  };
  // Passer ikke alle dragene (annen stilling, f.eks. oppreist i pausen), tas det draget ut som gir best linje uten seg
  let cur = fit(blocks), use = blocks;
  while (!cur || cur.maxErrW > 10) {
    if (use.length <= 3) return null;
    const tries = use.map((_, i) => fit(use.filter((__, j) => j !== i))).filter((x) => x !== null);
    if (!tries.length) return null;
    cur = tries.sort((a, b) => a!.maxErrW - b!.maxErrW)[0]!;
    use = cur.use;
  }
  const f = use[0].laps[0];
  return {
    id: `drag-${f.block}-${f.lap}`, cda: cur.cda, crr: cur.crr, maxErrW: cur.maxErrW,
    blocks: use.map((b) => ({ block: b.laps[0].block, from: b.laps[0].lap, to: b.laps[b.laps.length - 1].lap, laps: b.laps.length, kmh: b.kmh, w: Math.round(b.w) })),
  };
}

/** Vektet median av [verdi, vekt]. */
const wmedian = (a: [number, number][]) => { const s = [...a].sort((x, y) => x[0] - y[0]), tot = s.reduce((t, x) => t + x[1], 0); let c = 0; for (const [v, w] of s) { c += w; if (c >= tot / 2) return v; } return s[s.length - 1]?.[0] ?? 0; };
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };

/**
 * Deler rundene i stillinger. Per sammenhengende strekk (samme bolk, ingen store hull) finnes de skiftene som best
 * forklarer alle rundene samlet: minst mulig spredning innen hver stilling, med en straff per ekstra skifte, så
 * støy fra runde til runde (±0,02) ikke gir nye stillinger. Korte strekk (2–3 runder) tas med, merket som korte.
 */
export function stances(laps: CdaLap[], minLen = 2, penalty = 0.0016): Stance[] {
  const out: Stance[] = [];
  // Sammenhengende strekk
  const runs: CdaLap[][] = [];
  for (const l of laps) {
    const r = runs[runs.length - 1], prev = r?.[r.length - 1];
    if (prev && prev.block === l.block && l.lap - prev.lap <= 3) r.push(l); else runs.push([l]);
  }
  for (const r0 of runs) {
    // Enkeltrunder som skiller seg ut fra naborundene (et rykk, en forbikjøring) er ikke en stilling: ta dem ut
    const r = r0.filter((x, i) => {
      const nb = [...r0.slice(Math.max(0, i - 2), i), ...r0.slice(i + 1, i + 3)].map((y) => y.cda);
      return nb.length < 2 || Math.abs(x.cda - median(nb)) <= 0.05;
    });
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
export function speedAt(w: number, cda: number, massKg: number, crr = CRR_DEFAULT): number {
  let lo = 1, hi = 30;
  for (let i = 0; i < 50; i++) { const v = (lo + hi) / 2; const need = (crr * massKg * G * v + 0.5 * RHO * cda * v ** 3) / ETA; if (need > w) hi = v; else lo = v; }
  return (lo + hi) / 2;
}

/** Sammendrag av én trening, lagret med økta, så profilen kan bygges uten å analysere alt på nytt. */
export interface SessionSummary {
  version: 1;
  kind: 'track' | 'indoor';
  startMs: number;
  curve: Record<number, number>;
  /** Beste snittkraft (Nm) over hver varighet. Mangler i eldre sammendrag. */
  nm?: Record<number, number>;
  /** Modellversjonen sammendraget ble laget med (mangler = 1.0). */
  mv?: string;
  maxHr: number | null;
  ftpFile: number | null;
  /** Stillinger funnet i rolige strekk (bane). */
  stances: Stance[];
  /** Sprint-CdA og toppwatt i F200 (bane). */
  f200: { id: string; label: string; time: number; cdA: number | null; peak: number | null }[];
  /** Gjenkjent stillingstest: minst tre stillinger med tydelig ulik CdA i samme trening. */
  stanceTest: boolean;
  /** Rullemotstand og masse stillingene ble regnet med (mangler i eldre sammendrag: 0,004). */
  crr?: number;
  massKg?: number;
  /** Bekreftet CdA/Crr-test i treningen. */
  dragTest?: DragTest | null;
  /** Brukeren har bekreftet at stillingene (CdA) skal inngå i profilen og modellen. */
  cdaOk?: boolean;
  /** Gjenkjent CdA/Crr-test (bekreftet eller ikke), til sjekken når treningen merkes som test. */
  dragFound?: DragTest | null;
  /** Spurtene i treningen (til sjekken av sprinttest). Mangler i eldre sammendrag. */
  sprints?: SprintEffort[];
  /** Trappa i treningen (til sjekken av progressiv belastningstest). Mangler i eldre sammendrag. */
  steps?: StepTest | null;
  /** Versjonen av trapperegelen steps ble funnet med (mangler eller lavere enn STEP_RULE: finnes på nytt). */
  stepRule?: number;
  /** Funnene slik de ble vist (radene på funnsiden), så feeden kan vise alle dager uten å analysere på nytt. */
  feed?: FeedSummary;
  /** Varslene feeden viser under dagen (bolker uten sensordata, synk uten lap-trykk). Mangler i sammendrag fra før 18.12. */
  notes?: DayNotes;
}

/** Varslene for én dag, lagret så feeden viser det samme for alle dager, ikke bare den som er åpen. */
export interface DayNotes {
  /** Bolker uten sensordata (tomme eller utenfor sykkelfila). */
  gaps: SensorGap[];
  /** Sykkeldata uten lap-trykk: tiden er justert mot klokka og farten. */
  noLapPress: boolean;
  /** Forskyvningen og spennet fra synken, når den finnes. */
  lapSync: { offsetMs: number; rangeMs: [number, number] } | null;
  /** CdA/Crr-testen i treningen (dragFound) er bekreftet. */
  dragOk: boolean;
}

/** Funnene for én dag i feeden. rows er funnradene fra appen (lagret som de er). */
export interface FeedSummary { kicker: string; ftp: number | null; nF200: number; rows: unknown[] }

export function summarize(kind: 'track' | 'indoor', ride: Ride | null, startMs: number, st: Stance[] = [], f200: SessionSummary['f200'] = [], extra: Pick<SessionSummary, 'crr' | 'massKg' | 'dragTest' | 'feed' | 'cdaOk' | 'dragFound' | 'mv' | 'notes'> = {}): SessionSummary {
  const hr = ride ? Math.max(0, ...ride.samples.map((s) => s.hr ?? 0)) : 0;
  const distinct = [...st].sort((a, b) => a.cda - b.cda).filter((x, i, a) => i === 0 || x.cda - a[i - 1].cda > 0.02);
  return { version: 1, kind, startMs, curve: ride ? powerCurve(ride) : {}, nm: ride ? torqueCurve(ride) : {}, maxHr: hr > 0 ? hr : null, ftpFile: ride?.ftp ?? null, stances: st, f200, stanceTest: distinct.length >= 3, sprints: ride ? sprintEfforts(ride) : [], steps: ride ? stepTest(ride) : null, stepRule: STEP_RULE, ...extra };
}

/** En spurt: start, lengde over terskelen (s) og beste 5 s i spurten. */
export interface SprintEffort { ms: number; dur: number; peak5: number }
/**
 * Spurtene i en trening: sammenhengende strekk der watten ligger over 60 % av treningens beste 5 s (minst 300 W),
 * med opphold på inntil 2 s. Strekk kortere enn 4 s tas ikke med.
 */
export function sprintEfforts(ride: Ride): SprintEffort[] {
  const s = ride.samples;
  if (!s.length) return [];
  const t0 = s[0].ms, n = Math.round((s[s.length - 1].ms - t0) / 1000) + 1;
  const p = new Float64Array(n);
  for (const x of s) { const i = Math.round((x.ms - t0) / 1000); if (i >= 0 && i < n) p[i] = x.power ?? 0; }
  const best5 = (a: number, b: number) => { let sum = 0, best = 0; for (let i = a; i < b; i++) { sum += p[i]; if (i - a >= 5) sum -= p[i - 5]; if (i - a >= 4) best = Math.max(best, sum / 5); } return best; };
  const top = best5(0, n), thr = Math.max(300, 0.6 * top);
  const out: SprintEffort[] = [];
  let a = -1, last = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && p[i] >= thr;
    if (on) { if (a < 0) a = i; last = i; }
    else if (a >= 0 && (i === n || i - last > 2)) {
      const dur = last - a + 1;
      if (dur >= 4) out.push({ ms: t0 + a * 1000, dur, peak5: Math.round(best5(a, last + 1)) });
      a = -1;
    }
  }
  return out;
}

/** Trapperegelen: øk når stepTest endres, så lagrede treninger sjekkes på nytt (2: krever topp til slutt og minst 12 min, 17.12). */
export const STEP_RULE = 2;
/** En trapp: start, antall hele trinn, lengde per trinn (s), økning per trinn (W), første og siste trinn (W), og hvert trinn (også et kort siste). */
export interface StepTest { ms: number; n: number; stepS: number; stepW: number; fromW: number; toW: number; steps: { ms: number; end: number; w: number }[] }
/**
 * Lengste trapp i treningen: trinn med jevn watt der hvert trinn er like langt (±15 s) og øker omtrent like mye
 * (minst 10 W, innen 10 W eller 30 % av medianøkningen). Siste trinn kan være kortere (stoppet når det ble for
 * tungt). Det som kommer før (oppvarming) spiller ingen rolle. Trinnene finnes fra 10-s-medianer: blokker som ligger
 * innen 6 W eller 5 % av trinnets median hører til samme trinn, trinn under 40 s er overganger. Minst 4 hele trinn og
 * minst 12 min, og ingen 60 s etter trappa over siste trinn (en oppvarmingsrampe før intervaller er ingen test).
 */
export function stepTest(ride: Ride): StepTest | null {
  const s = ride.samples;
  if (!s.length) return null;
  const t0 = s[0].ms, n = Math.round((s[s.length - 1].ms - t0) / 1000) + 1;
  const p = new Float64Array(n);
  for (const x of s) { const i = Math.round((x.ms - t0) / 1000); if (i >= 0 && i < n) p[i] = x.power ?? 0; }
  const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
  const groups: { a: number; b: number; w: number[] }[] = [];
  for (let i = 0; i + 10 <= n; i += 10) {
    const m = med(Array.from(p.subarray(i, i + 10)));
    const g = groups.at(-1), gm = g ? med(g.w) : 0;
    if (g && g.b === i && Math.abs(m - gm) <= Math.max(6, 0.05 * gm)) { g.w.push(m); g.b = i + 10; } else groups.push({ a: i, b: i + 10, w: [m] });
  }
  const st = groups.filter((g) => g.b - g.a >= 40 && med(g.w) >= 50).map((g) => ({ a: g.a, b: g.b, w: med(g.w) }));
  /** Beste snitt over 60 s fra og med sekund a. */
  const best60 = (a: number) => { let sum = 0, top = 0; for (let j = a; j < n; j++) { sum += p[j]; if (j - a >= 60) sum -= p[j - 60]; if (j - a >= 59) top = Math.max(top, sum / 60); } return top; };
  let best: StepTest | null = null;
  for (let i = 0; i < st.length; i++) {
    // Trinnlengden fra start til start (overgangen hører til trinnet), økningen fra første par
    const len = (k: number) => st[k + 1].a - st[k].a;
    if (i + 1 >= st.length) break;
    const L = len(i), dW = st[i + 1].w - st[i].w;
    if (dW < 10) continue;
    let k = i + 1;
    const ups = [dW];
    for (; k + 1 < st.length; k++) {
      const d = st[k + 1].w - st[k].w;
      if (Math.abs(len(k) - L) > 15 || d < 10 || Math.abs(d - med(ups)) > Math.max(10, 0.3 * med(ups))) break;
      ups.push(d);
    }
    // k er siste trinn: helt eller kortere (stoppet)
    const full = st[k].b - st[k].a >= L - 30 ? k - i + 1 : k - i;
    // En test går til toppen: minst 12 min med hele trinn, og ingenting etterpå er tyngre enn siste trinn
    // (ellers er det en oppvarmingsrampe før intervaller)
    if (full * L < 720 || best60(st[k].b) > 1.05 * st[k].w) continue;
    if (full >= 4 && (!best || full > best.n)) best = { ms: t0 + st[i].a * 1000, n: full, stepS: Math.round(L / 30) * 30, stepW: Math.round(med(ups)), fromW: Math.round(st[i].w), toW: Math.round(st[k].w),
      steps: st.slice(i, k + 1).map((g, j) => ({ ms: t0 + g.a * 1000, end: t0 + (i + j < k ? st[i + j + 1].a : g.b) * 1000, w: Math.round(g.w) })) };
  }
  return best;
}

/** Kilde for et tall i profilen. */
export interface Src { kind: 'data' | 'test' | 'user'; sid?: string; day?: string; file?: string; note?: string }
export interface ProfileRow { key: string; label: string; value: string; src: Src; hint?: string }

export interface ProfileInput { sid: string; day: string; file: string; summary: SessionSummary; meta?: SessionMeta; /** Tester treningen er merket som og som består sjekken. */ testOk?: TestId[] }

/** Beste verdi per varighet de siste 90 dagene (eller fra alle, hvis ingen nyere), bane og inne hver for seg. */
export function bestCurve(list: ProfileInput[], kind: 'track' | 'indoor', days = 90, field: 'curve' | 'nm' = 'curve') {
  const items = list.filter((x) => x.summary.kind === kind);
  // Bare gyldige datoer: én trening uten dato skal ikke gjøre «nyeste» ugyldig og slik tømme hele kurven
  const items2 = items.filter((x) => Number.isFinite(x.summary.startMs));
  const newest = Math.max(0, ...items2.map((x) => x.summary.startMs));
  const recent = items2.filter((x) => newest - x.summary.startMs <= days * 864e5);
  const out: Record<number, { w: number; from: ProfileInput }> = {};
  for (const x of recent) for (const d of DURATIONS) { const w = x.summary[field]?.[d]; if (w && (!out[d] || w > out[d].w)) out[d] = { w, from: x }; }
  return out;
}

/** Siste bekreftede CdA/Crr-test i profilen. */
export function latestDragTest(list: ProfileInput[]) {
  const t = list.filter((x) => x.summary.dragTest).sort((a, b) => b.summary.startMs - a.summary.startMs)[0];
  return t ? { test: t.summary.dragTest!, from: t } : null;
}

/** Spredning i CdA fra runde til runde (typisk), og variasjon fra dag til dag når bare én dag finnes (lufttetthet, stilling). */
const CDA_LAP_SD = 0.02, CDA_DAY_SD = 0.01;
/**
 * Standardfeil for CdA i en stilling: runde-til-runde (spredning / √runder) eller dag-til-dag (spredning mellom
 * stillingene / √antall), den største. Med bare én stilling brukes en antatt dag-til-dag-variasjon. Fanger ikke
 * systematiske feil (hjulkjøring, lufttetthet), bare tilfeldig spredning.
 */
function cdaSe(cdas: number[], laps: number): number {
  const lap = CDA_LAP_SD / Math.sqrt(Math.max(1, laps));
  if (cdas.length < 2) return Math.max(lap, CDA_DAY_SD);
  const m = cdas.reduce((a, b) => a + b, 0) / cdas.length;
  const sd = Math.sqrt(cdas.reduce((a, b) => a + (b - m) ** 2, 0) / (cdas.length - 1));
  return Math.max(lap, sd / Math.sqrt(cdas.length));
}

/** Hvor mange dager en stilling må være sett på (uten bekreftelse) før den går inn i modellen automatisk. */
export const STANCE_MIN_DAYS = 4;

/**
 * Stillinger på tvers av treninger: grupper med CdA innen ca 0,014, sortert fra lavest. CdA regnes om til samme Crr.
 * En gruppe går inn i modellen når den er sett på minst STANCE_MIN_DAYS dager, eller når brukeren har bekreftet en av
 * treningene. Med all: true kommer også grupper som ikke er med ennå (sett bare én gang).
 *
 * Type per trening: ritt tas ikke med (mye hjulkjøring). En trening merket som posisjonstest eller CdA/Crr-test, og
 * som består sjekken (testOk), følger regler for utførelse, så den regnes som bekreftet og veier dobbelt. CdA i gruppen er
 * vektet median etter antall runder.
 */
export function stanceGroups(list: ProfileInput[], crr = CRR_DEFAULT, massKg?: number, all = false) {
  const isTest = (x: ProfileInput) => !!x.testOk?.some((t) => t === 'stance' || t === 'cdacrr');
  const items = list.filter((x) => x.meta?.kind !== 'ritt').flatMap((x) => x.summary.stances.map((s) => {
    const m = x.summary.massKg ?? massKg ?? 90, v = s.kmh / 3.6;
    const cda = s.cda + (((x.summary.crr ?? CRR_OLD) - crr) * m * G) / (0.5 * RHO * v * v);
    return { ...s, cda, from: x, wt: s.laps * (isTest(x) ? 2 : 1) };
  }));
  items.sort((a, b) => a.cda - b.cda);
  const groups: { cda: number; laps: number; kmh: number; items: typeof items }[] = [];
  for (const s of items) {
    const g = groups[groups.length - 1];
    if (g && s.cda - g.cda <= 0.014) { g.items.push(s); g.laps += s.laps; g.cda = wmedian(g.items.map((x) => [x.cda, x.wt])); g.kmh = median(g.items.map((x) => x.kmh)); }
    else groups.push({ cda: s.cda, laps: s.laps, kmh: s.kmh, items: [s] });
  }
  const out = groups.map((g) => ({ ...g, days: new Set(g.items.map((x) => x.from.sid)).size, confirmed: g.items.some((x) => x.from.summary.cdaOk || isTest(x.from)), se: cdaSe(g.items.map((x) => x.cda), g.laps) }))
    .map((g) => ({ ...g, inModel: g.laps >= 4 && (g.confirmed || g.days >= STANCE_MIN_DAYS) }));
  return all ? out : out.filter((g) => g.inModel);
}
