import type { BlockView } from './model';
import { valueAt } from './model';
import type { Segment } from './detect';
import { mean, energyKJ, max, cv, aboveKJ } from './stats';
import type { Series } from './types';
import { kineticKJ } from './wbal';
import { type TrackConfig, placeName } from './track';
import { gearInches } from './gear';
import { estimateCdA, idealF200, fitSprint, pCap, cadFactorAt, PHYS, type Profile, idealWkj, idealKmhAt, idealUsedAt, kjValueMap, hillCompare, diveTable, type DiveRow, type HillCase, holdPowerGain, idealWattAt, idealTotalAt, type ValueSeg, type IdealResult } from './ideal';

export type Verdict = 'good' | 'warn' | 'info';
export interface Check { label: string; value: string; verdict: Verdict; note: string }

/**
 * Tommelfingerregler for F200 (ikke validerte terskler, juster etter erfaring):
 * - Fokus er fartsøkningen: hvor farten begynner å stige markant mot toppfarten, og hvor langt før startstreken.
 * - Toppfart rundt starten av 200.
 * - Fart bør falle lite gjennom 200 m.
 * Kilder: Craig & Norton 2001 (Characteristics of Track Cycling); PMC7966696 (Using field based data to model sprint track cycling).
 */
export const F200_RULES = {
  topSpeedWindow: [-1.5, 2] as [number, number],
  dropGood: 5, // % fartsfall gjennom 200
  dropBad: 10,
  /** Fartsøkningen starter når farten har steget 10 % av veien fra bunnen til toppen. */
  accelFrac: 0.1,
  /** Minste økning (km/t) som regnes som markant. */
  accelMinKmh: 3,
};

export interface Rise {
  /** Start relativt til 200-start (s). */
  at: number;
  /** Meter før startstreken langs svart strek (negativ = etter). */
  meters: number;
  place: string;
  fromKmh: number;
  toKmh: number;
  /** Fra start til toppen av økningen (s). */
  duration: number;
  avgW: number | null;
  /** W′ brukt i økningen (kJ over terskel). */
  wkj: number | null;
}

/** Beste snitt over et vindu: tid (bolkens tid), watt, meter før streken (fra, til) og sted. */
export interface BestWindow { t0: number; t1: number; w: number; mFrom: number; mTo: number; place: string }

/** Ett mål for utførelsen, 0–100 (100 = estimert maks). */
export interface Score {
  key: string;
  label: string;
  value: number;
  actual: string;
  perfect: string;
  note: string;
  /** Vekt i samlet poeng (standard 1). */
  weight?: number;
}

/** Energi på en strekning, målt i meter før startstreken langs svart strek (negativ = inne i 200). */
export interface Split {
  fromM: number;
  toM: number;
  t0: number;
  t1: number;
  kj: number | null;
  avgW: number | null;
  kmhIn: number | null;
  kmhOut: number | null;
  /** Svingene strekningen går gjennom, f.eks. "sving 3–4". */
  where: string;
  /** Del av den tidtatte 200m. */
  flying: boolean;
  /** Tappet fra batteriet (kJ over terskel, uten lading). */
  wkj: number | null;
  /** Batteriet (kJ) inn og ut av strekningen. */
  balIn: number | null;
  balOut: number | null;
  /** Estimert maks: W′ brukt (kJ) og fart inn/ut. */
  idealWkj: number | null;
  idealKmhIn: number | null;
  idealKmhOut: number | null;
}

export interface F200Report {
  segment: Segment;
  lapTime: number;
  kmh: number;
  maxW: number | null;
  avgW: number | null;
  kjFlying: number | null;
  kjApproach: number | null;
  topKmh: number | null;
  /** Tid for toppfart relativt til 200-start (s), meter før startstreken og sted. */
  topAt: number | null;
  topMeters: number | null;
  topPlace: string | null;
  /** Toppwatt i tilløp og 200, med tid, meter før startstreken og sted. */
  peakW: number | null;
  peakAt: number | null;
  peakMeters: number | null;
  peakPlace: string | null;
  entryKmh: number | null;
  exitKmh: number | null;
  dropPct: number | null;
  /** Fartsøkningen: start relativt til 200-start (s, negativ = før), meter før startstreken (langs svart strek) og sted i banen. */
  accelAt: number | null;
  accelMeters: number | null;
  accelPlace: string | null;
  accelFromKmh: number | null;
  /** Snittwatt gjennom fartsøkningen. */
  accelW: number | null;
  /** Alle markante fartsøkninger fra tilløpet til toppfarten. Den siste er fartsøkningen opp til toppfart. */
  rises: Rise[];
  /** Energi per halve og hele runde, fra tilløpet til mål. */
  splitsHalf: Split[];
  splitsLap: Split[];
  /** Batteri (kJ) ved start av tilløpet, ved startstreken og ved mål, og størrelsen. */
  balApproach: number | null;
  balStart: number | null;
  balFinish: number | null;
  balSize: number | null;
  /** Tappet over terskel i tilløpet og på 200 (kJ). */
  wkjApproach: number | null;
  wkjFlying: number | null;
  /** Bevegelsesenergi ved startstreken (kJ), fra fart og vekt. */
  keStart: number | null;
  /** Luftmotstand (m²) anslått fra 200m. */
  cdA: number | null;
  /** Estimert maks med samme fart ved streken (fysikkmodell). */
  ideal: IdealResult | null;
  /** Hvor i banen hoppet i estimert maks starter. */
  idealJumpPlace: string | null;
  /** Beste 5 s og 10 s watt i tilløp og 200 (bolkens tid), med sted. */
  best5: BestWindow | null;
  best10: BestWindow | null;
  /** Tid for toppwatt (bolkens tid). */
  peakT: number | null;
  /** Kadens (rpm) på toppen (inn i sving 3) i virkeligheten. */
  topCadActual: number | null;
  /** Snittwatt på 200m mot det du har vist du klarer etter like lang tid i full innsats (sprintmodellen), og den kapasiteten. */
  capacityPct: number | null;
  capacityW: number | null;
  /** Utveksling i bolken: meter per pedalomdreining og gear inches. */
  mpr: number | null;
  gearInches: number | null;
  /** Meter før streken ved tid t (for å sammenligne med estimert maks underveis). */
  metersAt: (t: number) => number;
  /** Start av tilløpet og slutt på 200 (bolkens tid). */
  t0: number;
  t1: number;
  scores: Score[];
  /** Samlet, 0–100. */
  scoreTotal: number | null;
  /** Kort tekst om utførelsen. */
  summary: string[];
  /** Rullestart før første passering (s, negativ), med energi og toppwatt. null hvis tilløpet ikke starter i bolkens første runde. */
  rollStart: number | null;
  rollKJ: number | null;
  rollPeakW: number | null;
  /** Ekstra meter per runde i tilløpet (høyde i banen). */
  approachExtra: number[] | null;
  checks: Check[];
  /** Verdi av en ekstra kJ langs banen (hundredeler per kJ), rundt det du faktisk gjorde. */
  valueMap: ValueSeg[] | null;
  /** W′ brukt (kJ) fram til hvert punkt, deg mot estimert maks. x = meter før startstreken. */
  /** W′ (you, ideal) og all energi (youTot, idealTot) i kJ fram til hvert punkt. */
  usedCurve: { x: number; you: number; ideal: number; youTot: number; idealTot: number }[] | null;
  /** Watt langs banen, deg mot estimert maks. */
  wattCurve: { x: number; you: number; ideal: number | null }[] | null;
  /** Hva watt-fallet etter beste 10 s koster, mot å holde snittwatten fra beste 10 s inn til mål. */
  /** Hva som mangler når vurderingen mot estimert maks ikke kan lages (vises til brukeren). */
  missing: string[];
  fade: { fromX: number; holdW: number; gainS: number; extraKJ: number } | null;
  /** To måter å ta bakken på for samme fart ved streken. */
  hill: { fall: HillCase; hold: HillCase; w140: HillCase | null } | null;
  /** Hvor lav fart ut av sving 4 som går, for samme fart ved start. */
  dive: { rows: DiveRow[]; targetKmh: number; actualKmh: number | null } | null;
  /** Sted i banen (f.eks. "sving 3") for meter før startstreken. */
  placeAt: (x: number) => string;
  /** Korte setninger øverst: hva som kan spares og hvor kreftene lønner seg. */
  headline: string[];
}

/** Svingene mellom to posisjoner (meter etter start/mål), som "sving 3–4". */
function bendsBetween(track: TrackConfig, m0: number, m1: number): string {
  const seen: string[] = [];
  for (let m = m0; m < m1; m += 2) {
    const p = placeName(track, m);
    if (p.startsWith('sving') && !seen.includes(p)) seen.push(p);
  }
  if (!seen.length) return 'langside';
  const n = seen.map((x) => x.slice(6));
  return n.length === 1 ? `sving ${n[0]}` : `sving ${n[0]}–${n[n.length - 1]}`;
}
const dist = (m: number | null) => (m === null ? '–' : m >= 0 ? `${Math.round(m)} m før startstreken` : `${Math.round(-m)} m etter startstreken`);
const signed = (s: number) => (s < 0 ? `${(-s).toFixed(1)} s før` : `${s.toFixed(1)} s etter`);

export interface F200Options {
  ftp: number | null;
  lapExtra: number[] | null;
  /** Batteriet (W′bal, kJ) i bolkens tid. */
  wbal?: Series | null;
  /** Batteriets størrelse (kJ). */
  wbalSize?: number | null;
  /** Rytter og sykkel (kg). */
  massKg?: number | null;
  /** Målt toppwatt i økta (W). */
  pmax?: number | null;
  /** Høydeprofil for tilløpet i estimert maks. */
  profile?: Profile | null;
  /** Beste wattsnitt i økta, indeks = sekunder (se meanMax). */
  mmp?: number[] | null;
  /** Meter per pedalomdreining i bolken (fastnav). */
  mpr?: number | null;
  /** Beste kadens for sprintwatt (fra fitCadence). */
  cadOpt?: number | null;
}

export function f200Report(view: BlockView, seg: Segment, track: TrackConfig, o: F200Options): F200Report {
  const { ftp, lapExtra } = o;
  const wb = o.wbal ?? null;
  const balAt = (t: number) => (wb ? valueAt(wb, t) : null);
  const over = (a: number, b: number) => (ftp ? aboveKJ(view.power[0], a, b, ftp) : null);
  const L = track.length;
  const p = view.block.passings;
  const j = seg.flyingLap!;
  const s200 = p[j], e200 = p[j + 1];
  // Tilløpet starter ved rullestarten fra sikkerhetssonen hvis den finnes, ellers ved første runde i tilløpet
  const rollStart = seg.lapFrom === 0 && view.moveStart !== null && view.moveStart < -2 ? view.moveStart : null;
  const a0 = rollStart ?? p[seg.lapFrom];
  const pw = view.power[0];
  const sp0 = view.speed.find((s) => s.key === 'raw') ?? view.speed[0];
  const sp = sp0 && sp0.key !== 'lap' ? sp0 : null;
  const lapTime = view.block.lapTimes[j];

  const fly = max(pw, s200, e200);
  const entry = sp ? valueAt(sp, s200) : null;
  const exit = sp ? valueAt(sp, e200 - 0.5) : null;

  // Glattet fart (±1 s), for å finne toppen, bunnen før den og der økningen starter
  const sm = (t: number) => {
    if (!sp) return null;
    const xs = [valueAt(sp, t - 1), valueAt(sp, t), valueAt(sp, t + 1)].filter((x): x is number => x !== null);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  let top: { t: number; v: number } | null = null;
  for (let t = a0; t <= e200; t += 0.25) { const v = sm(t); if (v !== null && (!top || v > top.v)) top = { t, v }; }

  /** Meter før startstreken (langs svart strek, normalisert per runde) og sted i banen ved tid t. */
  const where = (t: number) => {
    const pos = view.positionAt(t);
    const lapsBefore = pos.lap !== null ? j - (pos.lap - 1) : j;
    return { meters: lapsBefore * L - pos.meters, place: placeName(track, pos.meters) };
  };
  const peak = max(pw, a0, e200);
  const topW = top ? where(top.t) : null, peakWh = peak ? where(peak.t) : null;

  // Fartsøkninger: stigninger i glattet fart (sikk-sakk med 1 km/t hysterese) fra tilløpet til toppfarten
  const rises: Rise[] = [];
  if (top) {
    const xs: { t: number; v: number }[] = [];
    for (let t = a0; t <= top.t + 1e-6; t += 0.5) { const v = sm(t); if (v !== null) xs.push({ t, v }); }
    const piv: { t: number; v: number; min: boolean }[] = [];
    if (xs.length) {
      let up = true, ext = xs[0];
      piv.push({ ...xs[0], min: true });
      for (const x of xs) {
        if (up) {
          if (x.v > ext.v) ext = x;
          else if (ext.v - x.v >= 1) { piv.push({ ...ext, min: false }); up = false; ext = x; }
        } else {
          if (x.v < ext.v) ext = x;
          else if (x.v - ext.v >= 1) { piv.push({ ...ext, min: true }); up = true; ext = x; }
        }
      }
      if (up) piv.push({ ...ext, min: false });
    }
    for (let k = 0; k + 1 < piv.length; k++) {
      const a = piv[k], b = piv[k + 1];
      if (!a.min || b.min || b.v - a.v < F200_RULES.accelMinKmh) continue;
      // Ikke ta med igangsettingen fra stillestående i rullestarten
      if (a.v < 20) continue;
      // Start der farten har steget 10 % av økningen (bunnen kan være flat)
      let t = a.t;
      const lim = a.v + F200_RULES.accelFrac * (b.v - a.v);
      while (t < b.t && (sm(t) ?? 0) < lim) t += 0.25;
      const w = where(t);
      rises.push({ at: t - s200, meters: w.meters, place: w.place, fromKmh: a.v, toKmh: b.v, duration: b.t - t, avgW: mean(pw, t, b.t), wkj: over(t, b.t) });
    }
  }
  const last = rises.length ? rises[rises.length - 1] : null;

  // Estimert maks: samme fart ved streken, minst mulig W′
  const wkjApproach = over(a0, s200);
  const kmhAt = (t: number) => { const k = sp ? valueAt(sp, t) : null; return k === null ? null : k / 3.6; };
  const cdA = o.massKg && sp && pw ? estimateCdA(o.massKg, s200, e200, kmhAt, (t) => valueAt(pw, t), L) : null;
  let ideal: IdealResult | null = null;
  if (cdA && ftp && o.wbalSize && o.massKg && entry && wkjApproach !== null && o.profile) {
    // Sprintmodell fra dine beste wattsnitt i økta (1–15 s). Uten dem: målt topp og standard fall.
    const fit = o.mmp ? fitSprint(ftp, o.mmp) : null;
    const pmax = fit?.pmax ?? Math.max(o.pmax ?? 0, peak?.v ?? 0);
    const tauF = fit?.tauF ?? PHYS.tauF;
    // Faktisk tid i full innsats ved streken: siste sammenhengende periode over CP + halve veien til toppwatt
    const lim = ftp + 0.5 * (pmax - ftp);
    // Tåler korte dupp (opptil 2 s) under grensen
    const hi = (t: number) => (mean(pw, t - 1, t) ?? 0) >= lim;
    let t = s200;
    while (t > a0 && !hi(t)) t -= 0.5; // siste periode over grensen før streken
    let tj = t, gap = 0;
    while (t > a0) {
      t -= 0.5;
      if (hi(t)) { tj = t; gap = 0; } else if ((gap += 0.5) > 2) break;
    }
    tj -= 1; // mean over [t − 1, t]
    // Din faktiske watt i tilløpet (snitt siste sekund), etter meter før streken. Modellen kjører med den fram til opptrappingen.
    const bx: number[] = [], bp: number[] = [];
    for (let tt = a0; tt <= s200; tt += 0.25) { bx.push(where(tt).meters); bp.push(mean(pw, tt - 1, tt) ?? valueAt(pw, tt) ?? ftp); }
    const baseAt = (x: number) => {
      if (!bx.length || x >= bx[0]) return bp[0] ?? ftp;
      let lo = 0, hi = bx.length - 1;
      if (x <= bx[hi]) return bp[hi];
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (bx[m] > x) lo = m; else hi = m; }
      return bp[lo];
    };
    ideal = idealF200(
      { massKg: o.massKg, cp: ftp, w0: o.wbalSize * 1000, pmax, cdA, tauF, mpr: o.mpr ?? undefined, cadOpt: o.cadOpt ?? undefined, baseAt }, L, o.profile,
      where(a0).meters, kmhAt(a0) ?? 5, (sm(s200) ?? entry) / 3.6, (t) => valueAt(pw, s200 + t) ?? 0, s200 - tj,
      // Faktisk kadens på 200m, så modellens watt skaleres med forskjellen i kadens
      (t) => (o.cadOpt && view.cadence[0] ? cadFactorAt(valueAt(view.cadence[0], s200 + t) ?? o.cadOpt, o.cadOpt) : 1),
    );
  }

  const missing: string[] = [];
  if (!ideal) {
    if (!pw) missing.push('Ingen watt i filen fra sykkelcomputeren. Uten watt kan jeg ikke vurdere utførelsen.');
    if (!sp) missing.push('Ingen fart å regne med. Fart kommer fra hjulsensor, eller fra kadens og utveksling (fastnav). Sjekk kadens og utveksling under «Justering og utstyr».');
    if (pw && sp && !cdA) missing.push('Klarte ikke å anslå luftmotstand (CdA) fra 200m. Sjekk at fart og watt er synkronisert og at vekten er riktig.');
    if (!ftp) missing.push('Fant ikke terskelwatt (FTP). Legg inn FTP eller last inn en økt med hardere drag.');
    if (!o.massKg) missing.push('Mangler vekt på rytter og sykkel.');
    if (!entry) missing.push('Fant ikke fart ved start av 200m.');
    if (pw && sp && ftp && cdA && !missing.length) missing.push('Modellen fikk ikke nok data til å regne ut estimert maks for denne 200m.');
  } else if (!view.cadence[0]) missing.push('Ingen kadens i filen, så modellen kan ikke justere watt for kadens.');

  // Kapasitet på 200m: snittet av Pmaks(τ) over 200m, τ regnet fra når du faktisk gikk i full innsats
  const avg200 = mean(pw, s200, e200);
  let capW: number | null = null;
  if (ideal) {
    let sum = 0, n = 0;
    for (let t = s200; t < e200; t += 0.25) { sum += pCap(ideal.rider, t - (s200 - ideal.actualJumpS)); n++; }
    capW = n ? sum / n : null;
  }

  /** Beste snitt over d sekunder i tilløp og 200. */
  function bestWin(d: number): BestWindow | null {
    if (!pw) return null;
    let best: { t: number; w: number } | null = null;
    for (let t = a0; t + d <= e200 + 1; t += 0.25) { const w = mean(pw, t, t + d); if (w !== null && (!best || w > best.w)) best = { t, w }; }
    if (!best) return null;
    const a = where(best.t), b = where(best.t + d);
    return { t0: best.t, t1: best.t + d, w: best.w, mFrom: a.meters, mTo: b.meters, place: a.place === b.place ? a.place : `${a.place} til ${b.place}` };
  }

  /** Deler tilløpet og 200m i strekninger på step meter, regnet fra startstreken. */
  function splitsBy(step: number): Split[] {
    const D = (t: number) => where(t).meters;
    const cross: { t: number; m: number }[] = [{ t: a0, m: D(a0) }];
    let prev = D(a0);
    for (let t = a0 + 0.1; t < e200; t += 0.1) {
      const d = D(t);
      // Grense krysset når d går under et multiplum av step
      const k = Math.floor(prev / step);
      if (d < k * step && prev >= k * step && prev - d < step) cross.push({ t, m: k * step });
      prev = d;
    }
    cross.push({ t: e200, m: -L });
    const out: Split[] = [];
    for (let i = 0; i + 1 < cross.length; i++) {
      const a = cross[i], b = cross[i + 1];
      if (b.t - a.t < 1) continue;
      out.push({
        fromM: a.m, toM: b.m, t0: a.t, t1: b.t,
        kj: energyKJ(pw, a.t, b.t), avgW: mean(pw, a.t, b.t),
        kmhIn: sp ? valueAt(sp, a.t) : null, kmhOut: sp ? valueAt(sp, b.t - 0.05) : null,
        where: bendsBetween(track, -a.m, -b.m),
        flying: a.m <= 0 && b.m < 0,
        wkj: over(a.t, b.t), balIn: balAt(a.t), balOut: balAt(b.t),
        idealWkj: ideal ? idealWkj(ideal, a.m, b.m) : null,
        idealKmhIn: ideal ? idealKmhAt(ideal, a.m) : null, idealKmhOut: ideal ? idealKmhAt(ideal, b.m + 0.5) : null,
      });
    }
    return out;
  }

  // Verdi av en kJ langs banen, og W′ brukt underveis (deg mot estimert maks)
  const placeAt = (x: number) => placeName(track, (((L - x) % L) + L) % L);
  let valueMap: ValueSeg[] | null = null;
  let usedCurve: F200Report['usedCurve'] = null;
  let wattCurve: { x: number; you: number; ideal: number | null }[] | null = null;
  let fade: F200Report['fade'] = null;
  let hill: F200Report['hill'] = null;
  let dive: F200Report['dive'] = null;
  if (ideal && ftp && o.profile) {
    const x0 = where(a0).meters;
    const bins = Math.ceil((x0 + L) / 0.5) + 2;
    const sum: number[] = new Array(bins).fill(0), cnt: number[] = new Array(bins).fill(0);
    for (let t = a0; t <= e200; t += 0.1) {
      const k = Math.round((x0 - where(t).meters) / 0.5);
      if (k >= 0 && k < bins) { sum[k] += valueAt(pw, t) ?? 0; cnt[k]++; }
    }
    let prevW = ftp;
    const pX = sum.map((sv, k) => { if (cnt[k]) prevW = sv / cnt[k]; return prevW; });
    valueMap = kjValueMap(ideal.rider, L, o.profile, x0, kmhAt(a0) ?? 5, (x) => pX[Math.min(bins - 1, Math.max(0, Math.round((x0 - x) / 0.5)))]);
    const pAt = (x: number) => pX[Math.min(bins - 1, Math.max(0, Math.round((x0 - x) / 0.5)))];
    const sm = (x: number) => { let s = 0; for (let d = -5; d <= 5; d++) s += pAt(x + d * 0.5); return s / 11; };
    wattCurve = [];
    for (let x = x0; x >= -L; x -= 2) wattCurve.push({ x, you: sm(x), ideal: idealWattAt(ideal, x) });
    const b10 = bestWin(10);
    if (b10) {
      const fx = where(b10.t1).meters;
      if (fx > -L + 20) {
        const hr = holdPowerGain(ideal.rider, L, o.profile, x0, kmhAt(a0) ?? 5, pAt, fx, b10.w);
        fade = { fromX: fx, holdW: b10.w, gainS: hr.gainS, extraKJ: hr.extraKJ };
      }
    }
    hill = hillCompare(ideal.rider, L, o.profile, x0, kmhAt(a0) ?? 5, (ideal.targetCapped ? ideal.maxEntryKmh * 0.998 : ideal.targetKmh) / 3.6);
    {
      const tv = (ideal.targetCapped ? ideal.maxEntryKmh * 0.998 : ideal.targetKmh);
      let aKmh: number | null = null;
      for (let t = a0; t < s200; t += 0.1) if (where(t).meters <= o.profile.diveFrom) { const k = kmhAt(t); aKmh = k === null ? null : k * 3.6; break; }
      const base = aKmh ?? 45;
      const speeds = [-8, -6, -4, -2, 0, 2].map((d) => Math.round(base + d));
      // Modellens dykk er litt svakere enn ditt: målet settes til det modellen når fra din fart, så tabellen sammenligner like ting
      const mine = diveTable(ideal.rider, o.profile, 99, [base])[0];
      const tgt = Math.min(tv, mine.maxKmh * 0.998);
      dive = { rows: diveTable(ideal.rider, o.profile, tgt / 3.6, speeds), targetKmh: tgt, actualKmh: aKmh };
    }
    usedCurve = [];
    for (let t = a0; t <= e200 + 1e-6; t += 0.25) {
      const x = where(t).meters;
      usedCurve.push({ x, you: over(a0, t) ?? 0, ideal: idealUsedAt(ideal, x), youTot: energyKJ(pw, a0, t) ?? 0, idealTot: idealTotalAt(ideal, x) });
    }
  }

  const r: F200Report = {
    segment: seg, lapTime, kmh: (L / lapTime) * 3.6,
    maxW: fly?.v ?? null, avgW: mean(pw, s200, e200),
    kjFlying: energyKJ(pw, s200, e200), kjApproach: energyKJ(pw, a0, s200),
    topKmh: top?.v ?? null, topAt: top ? top.t - s200 : null, topMeters: topW?.meters ?? null, topPlace: topW?.place ?? null,
    peakW: peak?.v ?? null, peakAt: peak ? peak.t - s200 : null, peakMeters: peakWh?.meters ?? null, peakPlace: peakWh?.place ?? null,
    entryKmh: entry, exitKmh: exit,
    dropPct: entry && exit ? ((entry - exit) / entry) * 100 : null,
    accelAt: last?.at ?? null, accelMeters: last?.meters ?? null, accelPlace: last?.place ?? null, accelFromKmh: last?.fromKmh ?? null,
    accelW: last?.avgW ?? null, rises,
    splitsHalf: splitsBy(L / 2), splitsLap: splitsBy(L),
    balApproach: balAt(a0), balStart: balAt(s200), balFinish: balAt(e200), balSize: o.wbalSize ?? null,
    wkjApproach, wkjFlying: over(s200, e200),
    keStart: o.massKg && entry ? kineticKJ(o.massKg, entry) : null,
    topCadActual: ideal && view.cadence[0] ? (() => { let t = a0; while (t < s200 && where(t).meters > ideal!.profile.upTo) t += 0.1; return valueAt(view.cadence[0], t); })() : null,
    best5: bestWin(5), best10: bestWin(10), peakT: peak?.t ?? null, capacityPct: capW && avg200 ? (100 * avg200) / capW : null, capacityW: capW,
    mpr: o.mpr ?? null, gearInches: o.mpr ? gearInches(o.mpr) : null,
    cdA, ideal, idealJumpPlace: ideal ? placeName(track, L - ideal.jumpX) : null, metersAt: (t) => where(t).meters, t0: a0, t1: e200,
    scores: [], scoreTotal: null, summary: [],
    rollStart, rollKJ: rollStart !== null ? energyKJ(pw, rollStart, 0) : null,
    rollPeakW: rollStart !== null ? max(pw, rollStart, 0)?.v ?? null : null,
    approachExtra: lapExtra ? lapExtra.slice(seg.lapFrom, j) : null,
    checks: [],
    valueMap, usedCurve, wattCurve, fade, hill, dive, missing, placeAt, headline: [],
  };

  const R = F200_RULES, c = r.checks;
  if (r.balStart !== null && r.balSize) {
    const pct = (x: number) => Math.round((x / r.balSize!) * 100);
    c.push({
      label: 'W′ (anaerob kapasitet)',
      value: `${pct(r.balStart)} % ved startstreken (${r.balStart.toFixed(1)} kJ), ${r.balFinish !== null ? `${pct(r.balFinish)} % ved mål` : ''}. Tappet ${r.wkjApproach?.toFixed(1) ?? '–'} kJ i tilløpet, ${r.wkjFlying?.toFixed(1) ?? '–'} kJ på 200`,
      verdict: 'info',
      note: 'W′ er arbeidet du kan gjøre over terskelwatt før du er tom. Alt over terskel bruker av det. Under terskel hentes det sakte inn igjen (modellen er et anslag, og innhentingen er usikker). Mest mulig bør være igjen til 200m.',
    });
  }
  if (r.keStart !== null && r.wkjApproach !== null) {
    c.push({
      label: 'Fart lagret ved startstreken',
      value: `${r.keStart.toFixed(1)} kJ bevegelsesenergi, for ${r.wkjApproach.toFixed(1)} kJ W′ brukt i tilløpet`,
      verdict: 'info',
      note: 'Farten du har med over streken er gratis på 200m. Mer lagret fart for mindre W′ betyr et bedre tilløp.',
    });
  }
  if (r.accelAt !== null && r.accelMeters !== null) {
    const m = r.accelMeters;
    c.push({
      label: 'Fartsøkning',
      value: `${dist(m)} (${signed(r.accelAt)}), i ${r.accelPlace}. ${r.accelFromKmh!.toFixed(1)} → ${last!.toKmh.toFixed(1)} km/t på ${last!.duration.toFixed(1)} s${r.accelW !== null ? `, snitt ${Math.round(r.accelW)} W` : ''}`,
      verdict: 'info',
      note: 'Den siste økningen opp til toppfarten. Meter er målt langs svart strek. Sammenlign mellom forsøk.',
    });
  }
  if (rises.length > 1) {
    c.push({
      label: 'Tidligere fartsøkninger i tilløpet',
      value: rises.slice(0, -1).map((x) => `${dist(x.meters)}, ${x.fromKmh.toFixed(0)} → ${x.toKmh.toFixed(0)} km/t${x.avgW !== null ? `, ${Math.round(x.avgW)} W` : ''}`).join(' · '),
      verdict: 'info',
      note: 'Fart som bygges og så tapes igjen (for eksempel når du går opp i banen) koster energi uten å gi fart ved startstreken.',
    });
  }
  if (r.topAt !== null) {
    const ok = r.topAt >= R.topSpeedWindow[0] && r.topAt <= R.topSpeedWindow[1];
    c.push({
      label: 'Toppfart', value: `${r.topKmh!.toFixed(1)} km/t, ${dist(r.topMeters)} (${signed(r.topAt)}), i ${r.topPlace}`,
      verdict: ok ? 'good' : 'info',
      note: ok ? 'Toppfarten traff starten av 200.' : r.topAt > 0 ? 'Toppfarten kom inne i 200m: du akselererte etter streken (typisk for sent hopp). Se målet mot estimert maks.' : 'Toppfarten kom før streken, og farten falt før 200m startet.',
    });
  }
  if (r.peakAt !== null) {
    c.push({
      label: 'Toppwatt', value: `${Math.round(r.peakW!)} W, ${dist(r.peakMeters)} (${signed(r.peakAt)}), i ${r.peakPlace}`,
      verdict: 'info', note: 'Hvor den høyeste watten faktisk kom, i tilløpet eller på 200.',
    });
  }
  for (const [lab, bw] of [['Beste 5 s', r.best5], ['Beste 10 s', r.best10]] as const) {
    if (!bw) continue;
    c.push({
      label: lab, value: `${Math.round(bw.w)} W, fra ${dist(bw.mFrom)} til ${dist(bw.mTo)} (${bw.place})`,
      verdict: 'info', note: 'Høyeste snitt over vinduet i tilløpet og 200m. Vises som strek på hver side av svart strek i banen.',
    });
  }
  if (r.dropPct !== null) {
    c.push({
      label: r.dropPct >= 0 ? 'Fartsfall gjennom 200' : 'Fart gjennom 200', value: `${r.entryKmh!.toFixed(1)} → ${r.exitKmh!.toFixed(1)} km/t (${r.dropPct >= 0 ? '−' : '+'}${Math.abs(r.dropPct).toFixed(1)} %${r.dropPct < 0 ? ', økte' : ''})`,
      verdict: r.dropPct <= R.dropGood ? 'good' : r.dropPct <= R.dropBad ? 'info' : 'warn',
      note: 'Noe fall er normalt. Stort fall kan bety at kreftene ble brukt i tilløpet.',
    });
  }
  if (r.rollStart !== null && r.rollKJ !== null) {
    const avg = (r.rollKJ * 1000) / -r.rollStart;
    c.push({
      label: 'Rullestart til startstreken', value: `${(-r.rollStart).toFixed(0)} s, ${r.rollKJ.toFixed(1)} kJ, snitt ${Math.round(avg)} W${ftp ? ` (${Math.round((avg / ftp) * 100)} % av FTP)` : ''}`,
      verdict: 'info',
      note: 'Fra sikkerhetssonen, opp på banen fra langsiden bak. Telles med i tilløpet. Tidtakingen ser ikke denne delen.',
    });
  }
  if (r.kjApproach !== null && r.kjFlying !== null) {
    c.push({
      label: 'Energifordeling', value: `${r.kjApproach.toFixed(1)} kJ tilløp, ${r.kjFlying.toFixed(1)} kJ på 200`,
      verdict: 'info', note: 'Sammenlign mellom forsøk: mindre i tilløpet med samme inngangsfart er bedre.',
    });
  }
  if (ideal && o.wbalSize) scoreF200(r, ideal, o.wbalSize, last, rises, (x) => {
    // Faktisk W′ brukt fram til x m før streken
    let t = a0;
    while (t < s200 && where(t).meters > x) t += 0.25;
    return over(a0, t) ?? 0;
  });
  r.headline = headlineF200(r);
  return r;
}

const atX = (x: number) => (x >= 0 ? `${Math.round(x)} m før streken` : `${Math.round(-x)} m inn i 200m`);

/** Korte setninger i vanlig norsk: hva som kan spares, hvor du brukte for mye, og hvor en kJ er verdt mest. */
function headlineF200(r: F200Report): string[] {
  const out: string[] = [];
  const id = r.ideal;
  if (id && id.gainS > 0.02) out.push(`Estimert maks for 200m er ca ${(r.lapTime - id.gainS).toFixed(2)} s, mot dine ${r.lapTime.toFixed(2)} s. Det er et modellanslag.`);
  else if (id) out.push(`Modellen finner nesten ingenting å spare på denne (${r.lapTime.toFixed(2)} s).`);
  const uc = r.usedCurve;
  if (uc && uc.length > 3) {
    // Størst bortkastet W′ på 25 m, sammenlignet med estimert maks
    let best: { d: number; a: number; b: number } | null = null;
    for (let i = 0; i < uc.length; i++) {
      if (uc[i].x > 260) continue;
      let j = i;
      while (j < uc.length && uc[j].x > uc[i].x - 25) j++;
      if (j >= uc.length) break;
      const d = uc[j].you - uc[j].ideal - (uc[i].you - uc[i].ideal);
      if (!best || d > best.d) best = { d, a: uc[i].x, b: uc[j].x };
    }
    if (best && best.d > 0.3 && id && id.gainS > 0.02) out.push(`Her brukte du energien tidligere enn estimert maks: ca ${best.d.toFixed(1)} kJ for tidlig mellom ${atX(best.a)} og ${atX(best.b)} (${r.placeAt((best.a + best.b) / 2)}).`);
  }
  if (r.fade && r.fade.gainS > 0.005) out.push(`Watt-fallet etter beste 10 s koster ca ${(r.fade.gainS * 100).toFixed(0)} hundredeler. Å holde ${Math.round(r.fade.holdW)} W fra ${atX(r.fade.fromX)} til mål tilsvarer ca ${r.fade.extraKJ.toFixed(1)} kJ ekstra (modellregning, ikke et mål på hva du orker).`);
  if (r.hill) {
    const d = r.hill.hold.wkj - r.hill.fall.wkj;
    out.push(d > 0.05 ? `Bakken: å vente med full gass til toppen er billigere. Å gå på allerede opp bakken koster ca ${d.toFixed(1)} kJ mer W′ for samme fart ved start.` : d < -0.05 ? `Bakken: å gå på med full gass allerede opp bakken sparer ca ${(-d).toFixed(1)} kJ W′ mot å vente til toppen, for samme fart ved start.` : `Bakken: å gå på med full gass tidligere enn ${Math.round(r.hill.fall.jumpX)} m før start gir ingenting. Modellen velger å vente til etter bakken.`);
  }
  const vm = r.valueMap?.filter((v) => v.hsPerKJ !== null && v.fromX <= 150) ?? [];
  if (vm.length > 3) {
    const hi = vm.reduce((m, v) => (v.hsPerKJ! > m.hsPerKJ! ? v : m));
    const lo = vm.reduce((m, v) => (v.hsPerKJ! < m.hsPerKJ! ? v : m));
    out.push(`Energi er mest verdt ${atX(hi.fromX)} til ${atX(hi.toX)} (${r.placeAt((hi.fromX + hi.toX) / 2)}): 1 kJ ekstra der gir ca ${hi.hsPerKJ!.toFixed(0)} hundredeler raskere 200. Minst verdt på slutten (${atX(lo.fromX)} til ${atX(lo.toX)}): ca ${lo.hsPerKJ!.toFixed(0)}.`);
  }
  return out;
}

const clamp100 = (x: number) => Math.round(Math.max(0, Math.min(100, x)));

/** Seks mål mot estimert maks, og en kort tekst. */
function scoreF200(r: F200Report, ideal: IdealResult, w0: number, last: Rise | null, rises: Rise[], usedUntil: (x: number) => number) {
  const fmt = (x: number) => x.toFixed(1);
  const sc: Score[] = [];
  // 0. Fart ved streken: resultatet av tilløpet, mot det høyeste modellen kan nå med dine beste wattsnitt. Dobbel vekt.
  const vLine = ideal.targetKmh, vMax = Math.max(ideal.maxEntryKmh, vLine);
  sc.push({ key: 'line', label: 'Fart ved start', weight: 2, value: clamp100(100 - (100 * (vMax - vLine)) / (0.08 * vMax)),
    actual: `${fmt(vLine)} km/t`, perfect: `${fmt(vMax)} km/t`,
    note: 'Farten over startstreken er det tilløpet skal gi. Mot den høyeste farten modellen kan nå med dine beste wattsnitt i økta (8 % under gir 0). Teller dobbelt.' });
  // 1. Billig tilløp: W′ brukt før hoppunktet i estimert maks, mot estimert maks (terskel og opptrapping)
  const early = usedUntil(ideal.jumpX), idealEarly = idealUsedAt(ideal, ideal.jumpX);
  sc.push({ key: 'cheap', label: 'Effektivt tilløp', value: clamp100(100 - (100 * Math.max(0, early - idealEarly)) / (0.4 * w0)),
    actual: `${fmt(early)} kJ W′ før ${Math.round(ideal.jumpX)} m`, perfect: `${fmt(idealEarly)} kJ (${ideal.windW > ideal.rider.cp + 5 ? `terskel og ${ideal.windRamp ? 'stigende ' : ''}opptrapping til ${Math.round(ideal.windW)} W` : 'terskelwatt'})`,
    note: `W′ brukt før hoppunktet i estimert maks, ${Math.round(ideal.jumpX)} m før streken (toppen). Høyden tas billig, med opptrapping før bakken.` });
  // Hopplengde: tid i full innsats før streken mot estimert maks
  const jl = Math.max(0, ideal.actualJumpS - ideal.jumpS);
  sc.push({ key: 'jump', label: 'Full gass før start', value: clamp100(100 - (100 * jl) / 8),
    actual: `${fmt(ideal.actualJumpS)} s i full innsats før streken`, perfect: `${fmt(ideal.jumpS)} s`,
    note: 'Sprintwatt faller med tiden i full innsats. Hvert sekund før streken koster watt på 200m.' });
  // 2. W′ før streken mot estimert maks med samme fart
  const before = r.wkjApproach ?? 0;
  const excess = Math.max(0, before - ideal.wkjBefore);
  sc.push({ key: 'before', label: 'W′ igjen ved start', value: clamp100(100 - (100 * excess) / (0.4 * w0)),
    actual: `${fmt(before)} kJ`, perfect: `${fmt(ideal.wkjBefore)} kJ`,
    note: 'Samme fart ved streken kan kjøpes billigere. Overskuddet mangler på 200m.' });
  // 3. Bortkastet fart: W′ i fartsøkninger som ble tapt igjen før det siste hoppet
  const wasted = rises.slice(0, -1).reduce((a, x) => a + (x.wkj ?? 0), 0);
  sc.push({ key: 'waste', label: 'Ingen tapt innsats', value: clamp100(100 - (100 * wasted) / (0.25 * w0)),
    actual: `${fmt(wasted)} kJ i ${Math.max(0, rises.length - 1)} tidligere økninger`, perfect: '0 kJ',
    note: 'Fart som bygges og tapes igjen før dykket koster W′ uten å gi fart ved streken.' });
  // 4. Fartstap etter toppen: hvor mye fart du mister fra toppfarten til mål, mot estimert maks (toppens sted er for flatt til å brukes)
  const iTopV = Math.max(...ideal.pts.map((q) => q.v)) * 3.6;
  const iEndV = ideal.pts[ideal.pts.length - 1].v * 3.6;
  const idealLossPct = iTopV > 0 ? (100 * (iTopV - iEndV)) / iTopV : 0;
  const lossPct = r.topKmh !== null && r.exitKmh !== null && r.topKmh > 0 ? (100 * (r.topKmh - r.exitKmh)) / r.topKmh : null;
  sc.push({ key: 'top', label: 'Fartstap etter toppen', value: lossPct === null ? 0 : clamp100(100 - (100 * Math.max(0, lossPct - idealLossPct)) / 4),
    actual: lossPct === null ? '–' : `${lossPct.toFixed(1)} % ned fra toppfart til mål`, perfect: `${idealLossPct.toFixed(1)} %`,
    note: 'Hvor mye fart du mister mellom toppfarten og mål, mot estimert maks. Lavere er bedre.' });
  // 5. Holde farten gjennom 200 (fall fra streken til mål; økning teller som estimert maks)
  const drop = r.dropPct ?? 0;
  sc.push({ key: 'hold', label: 'Tempo gjennom 200m', value: clamp100(100 - ((drop - 3) / 12) * 100),
    actual: drop >= 0 ? `−${fmt(drop)} %` : `+${fmt(-drop)} % (økte)`, perfect: 'under 3 % fall',
    note: 'Fart fra startstreken til mål. Lite fall betyr at det var krefter igjen.' });
  // 7. Tømt på 200m: snittwatt mot kapasiteten etter like lang tid i full innsats
  if (r.capacityPct !== null) sc.push({ key: 'empty', label: 'Anaerob kapasitet brukt', value: clamp100(r.capacityPct),
    actual: `${Math.round(r.avgW ?? 0)} W (${Math.round(r.capacityPct)} %)`, perfect: `${Math.round(r.capacityW ?? 0)} W`,
    note: 'Snittwatt på 200m mot det du har vist du klarer (beste snitt 1–15 s i økta) etter like lang tid i full innsats. Under 100 % betyr krefter igjen.' });
  // 6. Andel av W′ brukt på 200m mot estimert maks
  const fly = r.wkjFlying ?? 0;
  const share = before + fly > 0 ? fly / (before + fly) : 0;
  const ishare = ideal.wkjBefore + ideal.wkjFlying > 0 ? ideal.wkjFlying / (ideal.wkjBefore + ideal.wkjFlying) : 0.5;
  sc.push({ key: 'share', label: 'W′ brukt på 200m', value: clamp100((100 * share) / Math.max(0.01, ishare)),
    actual: `${Math.round(share * 100)} % av W′ brukt`, perfect: `${Math.round(ishare * 100)} %`,
    note: 'Hvor stor del av W′ som går til den tidtatte 200m.' });
  r.scores = sc;
  const wsum = sc.reduce((a, x) => a + (x.weight ?? 1), 0);
  r.scoreTotal = Math.round(sc.reduce((a, x) => a + x.value * (x.weight ?? 1), 0) / wsum);

  // Tekst
  const t: string[] = [];
  t.push(`Du brukte ${fmt(before)} kJ av W′ før streken og hadde ${fmt(ideal.targetKmh)} km/t ved streken. Samme fart kan ifølge modellen kjøpes for ca ${fmt(ideal.wkjBefore)} kJ: tilløp på terskelwatt (${Math.round(ideal.rider.cp)} W)${ideal.windW > ideal.rider.cp + 5 ? `, ${ideal.windRamp ? `stigende opptrapping fra terskel ${Math.round(ideal.windX)} m før streken til ca ${Math.round(ideal.windW)} W ved hoppet` : `opptrapping til ca ${Math.round(ideal.windW)} W fra ${Math.round(ideal.windX)} m før streken`}` : ''}, opp til vantet på langsiden bak, dykk ut av sving 4 (${ideal.profile.H.toFixed(1)} m), og hopp fra toppen ca ${Math.round(ideal.jumpX)} m før streken, i ${r.idealJumpPlace} (${fmt(ideal.jumpS)} s, snitt ca ${Math.round(ideal.jumpW)} W).`);
  if (ideal.topCad && r.topCadActual) t.push(`Kadens på toppen inn i sving 3: ${Math.round(r.topCadActual)} rpm, estimert maks ${Math.round(ideal.topCad)} rpm (beste kadens for sprintwatt antatt ${Math.round(ideal.rider.cadOpt!)} rpm). ${r.topCadActual < ideal.topCad - 3 ? 'For lav kadens på toppen gjør hoppet tungt: bygg mer fart før bakken.' : 'Bra, kadensen var oppe før hoppet.'}`);
  if (before < ideal.wkjBefore - 0.2) t.push(`Du kjøpte farten billigere enn modellen (${fmt(before)} mot ${fmt(ideal.wkjBefore)} kJ). Tilløpet ditt var bedre enn modellens beste her.`);
  if (r.capacityPct !== null) t.push(r.capacityPct < 97
    ? `På 200m holdt du ${Math.round(r.avgW ?? 0)} W, ${Math.round(r.capacityPct)} % av det du har vist du klarer etter like lang tid i full innsats (${Math.round(r.capacityW ?? 0)} W). Det var krefter igjen.`
    : `På 200m holdt du ${Math.round(r.avgW ?? 0)} W, ${Math.round(r.capacityPct)} % av kapasiteten etter like lang tid i full innsats: du tømte deg.`);
  if (ideal.targetCapped) t.push(`Modellen når ikke helt din fart ved streken (${fmt(ideal.entryKmh)} mot ${fmt(ideal.targetKmh)} km/t), så du er sterkere enn modellen antar. Tallene er usikre.`);
  const worst = [...r.splitsHalf].filter((x) => !x.flying && x.wkj !== null && x.idealWkj !== null).sort((a, b) => (b.wkj! - b.idealWkj!) - (a.wkj! - a.idealWkj!))[0];
  if (worst && worst.wkj! - worst.idealWkj! > 0.3)
    t.push(`Størst forskjell: ${Math.round(worst.fromM)}–${Math.round(Math.max(0, worst.toM))} m før streken (${worst.where}), ${fmt(worst.wkj!)} kJ mot ${fmt(worst.idealWkj!)} kJ estimert maks.`);
  if (wasted > 0.5) t.push(`${fmt(wasted)} kJ gikk til fart som ble tapt igjen før dykket.`);
  if (last) t.push(`Den siste fartsøkningen startet ${Math.round(last.meters)} m før streken (${last.place}), mot ${Math.round(ideal.jumpX)} m (${r.idealJumpPlace}) i estimert maks.`);
  t.push(`Du var i full innsats ${fmt(ideal.actualJumpS)} s før streken, mot ${fmt(ideal.jumpS)} s i estimert maks. Sprintwatt faller med tiden i full innsats, så ${ideal.jumpS < ideal.actualJumpS - 0.5 ? `et kortere hopp gir mer watt på 200m: opptil ca ${ideal.gainS.toFixed(2)} s raskere (modellanslag)` : 'hopplengden er nær estimert maks'}.`);
  t.push(`Samlet: ${r.scoreTotal} % av estimert maks.`);
  r.summary = t;
}

export interface IntervalRow {
  segment: Segment;
  duration: number;
  laps: number;
  avgW: number | null;
  kmh: number;
  lapCv: number; // % variasjon i rundetid
  /** Endring fra første til siste tredjedel (%), fart og watt. */
  fadeKmh: number;
  fadeW: number | null;
  avgHr: number | null;
  /** Pausen før dette intervallet. */
  restBefore: number | null;
}

export interface IntervalReport {
  rows: IntervalRow[];
  /** Siste intervall i forhold til første (%). */
  dropW: number | null;
  dropKmh: number;
  checks: Check[];
}

export function intervalReport(views: BlockView[], segs: Segment[], all: Segment[], trackLength: number, hrSimulated: boolean): IntervalReport {
  const rows: IntervalRow[] = segs.map((s) => {
    const v = views[s.block];
    const lt = v.block.lapTimes.slice(s.lapFrom, s.lapTo + 1);
    const dur = s.t1 - s.t0;
    const third = Math.max(1, Math.floor(lt.length / 3));
    const spd = (xs: number[]) => (trackLength * xs.length) / xs.reduce((a, b) => a + b, 0) * 3.6;
    const p = v.block.passings;
    const firstW = mean(v.power[0], p[s.lapFrom], p[s.lapFrom + third]);
    const lastW = mean(v.power[0], p[s.lapTo + 1 - third], p[s.lapTo + 1]);
    const idx = all.indexOf(s);
    const prev = idx > 0 ? all[idx - 1] : null;
    return {
      segment: s, duration: dur, laps: lt.length,
      avgW: mean(v.power[0], s.t0, s.t1),
      kmh: spd(lt),
      lapCv: cv(lt) * 100,
      fadeKmh: ((spd(lt.slice(-third)) - spd(lt.slice(0, third))) / spd(lt.slice(0, third))) * 100,
      fadeW: firstW && lastW ? ((lastW - firstW) / firstW) * 100 : null,
      avgHr: hrSimulated ? null : mean(v.hr[0], s.t0, s.t1),
      restBefore: prev && prev.type === 'rest' && prev.block === s.block ? prev.t1 - prev.t0 : null,
    };
  });
  const f = rows[0], l = rows[rows.length - 1];
  const dropW = f?.avgW && l?.avgW ? ((l.avgW - f.avgW) / f.avgW) * 100 : null;
  const dropKmh = f && l ? ((l.kmh - f.kmh) / f.kmh) * 100 : 0;

  const checks: Check[] = [];
  const maxCv = Math.max(...rows.map((r) => r.lapCv));
  checks.push({
    label: 'Jevnhet i hvert drag', value: `variasjon i rundetid ${Math.min(...rows.map((r) => r.lapCv)).toFixed(1)}–${maxCv.toFixed(1)} %`,
    verdict: maxCv <= 2.5 ? 'good' : 'warn',
    note: maxCv <= 2.5 ? 'Jevnt kjørt.' : 'Ujevne runder. Jevn fordeling gir som regel mer ut av senere drag.',
  });
  const worstFade = Math.min(...rows.map((r) => r.fadeKmh));
  checks.push({
    label: 'Fall innen draget', value: `verste ${worstFade.toFixed(1)} % fart fra første til siste tredjedel`,
    verdict: worstFade >= -3 ? 'good' : 'warn',
    note: worstFade >= -3 ? 'Holdt farten gjennom dragene.' : 'Farten falt mot slutten. Kan tyde på for hard start.',
  });
  if (rows.length >= 2) {
    const d = dropW ?? dropKmh;
    checks.push({
      label: 'Fall fra første til siste', value: `${dropW !== null ? `watt ${dropW.toFixed(1)} %, ` : ''}fart ${dropKmh.toFixed(1)} %`,
      verdict: d >= -5 ? 'good' : 'warn',
      note: d >= -5 ? 'Like sterk i siste som i første.' : 'Merkbart svakere mot slutten. Vurder lavere start eller lengre pauser.',
    });
  }
  return { rows, dropW, dropKmh, checks };
}
