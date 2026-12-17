import type { BlockView } from './model';
import { valueAt } from './model';
import type { Segment } from './detect';
import { mean, energyKJ, max, cv, aboveKJ } from './stats';
import type { Series } from './types';
import { kineticKJ } from './wbal';
import { type TrackConfig, placeName, radius } from './track';
import { gearInches } from './gear';
/** Blå strek, meter fra svart langs dekket (målt i Asker, lik hele veien rundt). */
const BLUE_M = 2.35;
import { estimateCdA, flyingActual, idealF200, fitSprint, fitSprintEnvelope, fatigueWeight, pCap, cadFactorAt, PHYS, type Profile, idealWkj, idealKmhAt, idealUsedAt, kjValueMap, hillCompare, type DiveRow, type HillCase, holdPowerGain, idealWattAt, idealTotalAt, fitDrag, bestFromLine, type ValueSeg, type IdealResult } from './ideal';

export type Verdict = 'good' | 'warn' | 'info';
export interface Check { label: string; value: string; verdict: Verdict; note: string }

/**
 * Tommelfingerregler for F200 (ikke validerte terskler, juster etter erfaring):
 * - Fokus er fartsøkningen: hvor farten begynner å stige markant mot toppfarten, og hvor langt før start/mål.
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
  /** Meter før start/mål langs svart strek (negativ = etter). */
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

/** Beste snitt over et vindu: tid (bolkens tid), watt, meter før start/mål (fra, til) og sted. */
export interface BestWindow { t0: number; t1: number; w: number; mFrom: number; mTo: number; place: string }

/** Ett mål for utførelsen, 0–100 (100 = ideell innsats). */
export interface Score {
  key: string;
  label: string;
  value: number;
  actual: string;
  perfect: string;
  note: string;
  /** Vekt i samlet poeng (standard 1). */
  weight?: number;
  /** Aksen vises, men uten gyldig tall ennå (f.eks. ikke maksdrag). */
  missing?: boolean;
}

/** Energi på en strekning, målt i meter før start/mål langs svart strek (negativ = inne i 200). */
/** En fase i F200, med dine tall, tallene for ideell innsats og en vurdering som fanger alvorlige feil. */
export interface Phase {
  key: 'height' | 'speed' | 'sprint' | 'hold';
  label: string;
  /** Meter før start/mål (negativ = inne i 200m) og tid i bolken. */
  x0: number; x1: number; t0: number; t1: number;
  kj: number | null; wkj: number | null; avgW: number | null; maxW: number | null;
  /** Når toppwatten i fasen kom (tid i bolken). */
  maxT?: number | null;
  kmhIn: number | null; kmhOut: number | null;
  idealWkj: number | null; idealKmhOut: number | null;
  /** ok = som det skal, warn = verdt å se på, bad = alvorlig feil. */
  status: 'ok' | 'warn' | 'bad';
  text: string;
  /** Tid tapt i fasen (s): beste mulige sluttid gitt der du var ved starten, mot ved slutten. */
  lossS?: number | null;
  /** Kort setning om hva som skjedde (uten tidstapet), til rapporten. */
  short?: string;
  /** Coachens stikkord til nøkkelfunn: målte tall og en mulig årsak med spørsmålstegn. */
  note?: string;
  /**
   * Hva tapet skyldes: taktikk (krefter brukt feil sted, eller feil plassering i banen) eller krefter
   * (ikke brukt nok mot det du antas å ha tilgjengelig). Settes når fasen har noe å rette.
   */
  cause?: Cause;
}

export type Cause = 'sted' | 'plassering' | 'krefter';
/** Merkelapp for årsaken. */
export const CAUSE_LABEL: Record<Cause, { kind: 'Taktikk' | 'Krefter'; what: string }> = {
  sted: { kind: 'Taktikk', what: 'krefter feil sted' },
  plassering: { kind: 'Taktikk', what: 'plassering i banen' },
  krefter: { kind: 'Krefter', what: 'for lite brukt' },
};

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
  /** Ideell innsats: W′ brukt (kJ) og fart inn/ut. */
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
  /** Tid for toppfart relativt til 200-start (s), meter før start/mål og sted. */
  topAt: number | null;
  topMeters: number | null;
  topPlace: string | null;
  /** Toppwatt i tilløp og 200, med tid, meter før start/mål og sted. */
  peakW: number | null;
  peakAt: number | null;
  peakMeters: number | null;
  peakPlace: string | null;
  entryKmh: number | null;
  exitKmh: number | null;
  dropPct: number | null;
  /** Fartsøkningen: start relativt til 200-start (s, negativ = før), meter før start/mål (langs svart strek) og sted i banen. */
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
  /** Batteri (kJ) ved start/mål av tilløpet, ved start/mål og ved mål, og størrelsen. */
  balApproach: number | null;
  balStart: number | null;
  balFinish: number | null;
  balSize: number | null;
  /** Tappet over terskel i tilløpet og på 200 (kJ). */
  wkjApproach: number | null;
  wkjFlying: number | null;
  /** Bevegelsesenergi ved start/mål (kJ), fra fart og vekt. */
  keStart: number | null;
  /** Luftmotstand (m²) anslått fra 200m. */
  cdA: number | null;
  /** Ideell innsats med samme fart ved start/mål (fysikkmodell). */
  ideal: IdealResult | null;
  /** Hvor tiden gikk tapt: beste mulige sluttid fra starten av fase 2, fase 3 og fra streken, gitt det du faktisk hadde der. */
  losses: { fromP2: number; fromP3: number | null; fromLine: number | null; p2: number | null; p3: number | null; p4: number | null } | null;
  /** Beste mulige fra start av fase 3, gitt utførelsen (for tekst om opptrapping og full gass). */
  cond3: IdealResult | null;
  /** Din ideelle F200 med ord: opptrapping og full gass. */
  idealPlan: string | null;
  /** Hvor i banen hoppet med ideell innsats starter. */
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
  /** Snittwatt i full innsats før start/mål mot det sprintkurven sier du har tilgjengelig (%). */
  sprintCapPct?: number | null;
  /** Snittpuls de siste 10 s før tilløpet starter (bpm), null uten ekte puls. */
  hrStart: number | null;
  /** De to 100 m-tidene i den tidtatte 200 m, målt av tidtakingen (MyLaps). null uten 100 m-passering. */
  split100: [number, number] | null;
  capacityW: number | null;
  /** Utveksling i bolken: meter per pedalomdreining og gear inches. */
  mpr: number | null;
  gearInches: number | null;
  /** Meter før start/mål ved tid t (for å sammenligne med ideell innsats underveis). */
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
  /** W′ brukt (kJ) fram til hvert punkt, deg mot ideell innsats. x = meter før start/mål. */
  /** W′ (you, ideal) og all energi (youTot, idealTot) i kJ fram til hvert punkt. */
  usedCurve: { x: number; you: number; ideal: number; youTot: number; idealTot: number }[] | null;
  /** Watt langs banen, deg mot ideell innsats. */
  wattCurve: { x: number; you: number; ideal: number | null }[] | null;
  /** Fart langs banen (km/t), samme x som wattCurve (meter før start/mål, minus inne i 200m). */
  kmhCurve: { x: number; kmh: number }[] | null;
  /** Hva watt-fallet etter beste 10 s koster, mot å holde snittwatten fra beste 10 s inn til mål. */
  /** Hva som mangler når vurderingen mot ideell innsats ikke kan lages (vises til brukeren). */
  missing: string[];
  fade: { fromX: number; holdW: number; gainS: number; extraKJ: number; durS: number } | null;
  /** To måter å ta bakken på for samme fart ved start/mål. */
  hill: { fall: HillCase; hold: HillCase; w140: HillCase | null } | null;
  /** Din W′ og toppwatt i stigningen inn mot sving 3 (fra upFrom til upTo), og den ideelle F200-ens W′ der. */
  hillUse: { wkj: number; maxW: number | null; idealWkj: number | null; from: number; to: number } | null;
  /** Hvor lav fart ut av sving 4 som går, for samme fart ved start/mål. */
  dive: { rows: DiveRow[]; targetKmh: number; actualKmh: number | null } | null;
  /** Sted i banen (f.eks. "sving 3") for meter før start/mål. */
  placeAt: (x: number) => string;
  /** Korte setninger øverst: hva som kan spares og hvor kreftene lønner seg. */
  headline: string[];
  /** De fire fasene: bygge høyde, bygge fart, sprint mot start, holde farten. */
  phases: Phase[];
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
const dist = (m: number | null) => (m === null ? '–' : m >= 0 ? `${Math.round(m)} m før start/mål` : `${Math.round(-m)} m etter start/mål`);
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
  /** Rullemotstand fra CdA/Crr-test (ellers standard for tre). */
  crr?: number | null;
  /** Målt toppwatt i treningen (W). */
  pmax?: number | null;
  /** Høydeprofil for tilløpet med ideell innsats. */
  profile?: Profile | null;
  /** Beste wattsnitt i treningen, indeks = sekunder (se meanMax). */
  mmp?: number[] | null;
  /** Meter per pedalomdreining i bolken (fastnav). */
  mpr?: number | null;
  /** Pulsen i fila er simulert (eksempeldata): ikke bruk den. */
  hrSimulated?: boolean;
  /** Beste kadens for sprintwatt (fra fitCadence). */
  cadOpt?: number | null;
  /** Snitthøyde per runde i bolken, meter fra svart langs dekket (fra rundelengden). */
  laneDeck?: number[] | null;
  /** Snitthøyde per halvrunde (start/mål → 100 m, 100 m → mål), når tidtakingen har 100 m-passering. */
  laneDeckHalf?: ([number, number] | null)[] | null;
  /** Loddrett høyde (m) i banen ved meter etter start/mål og meter fra svart langs dekket. */
  heightOf?: ((metersAfterStart: number, deck: number) => number) | null;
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
  /** Modellen starter ved første passering, med din fart der. Rullestarten fra sikkerhetssonen kan den ikke beskrive (ukjent høyde og vei). */
  const tM = Math.max(a0, p[seg.lapFrom]);
  // Høydeprofilen: din høyde i banen (snitt per runde, med doseringen) fram til bakken i siste runde, så modellens egen linje
  const prof: Profile | null = (() => {
    if (!o.profile) return null;
    const lane = o.laneDeck, hOf = o.heightOf;
    if (!lane || !hOf || seg.flyingLap == null) return o.profile;
    const jj = seg.flyingLap, LL = track.length;
    // x = meter før start på 200-en. Runde jj − ceil(x/L), og i den halvrunden (0–100 m eller 100–200 m) når den finnes.
    const halves = o.laneDeckHalf ?? null;
    const deckOfLap = (x: number) => {
      const k = Math.max(seg.lapFrom, Math.min(jj - 1, jj - Math.ceil(x / LL)));
      const hv = halves?.[k];
      if (!hv) return lane[k] ?? 0;
      const m = (((-x) % LL) + LL) % LL; // meter etter start/mål i runden
      return m < LL / 2 ? hv[0] : hv[1];
    };
    // Jevn overgang (±15 m) ved hvert skifte: start/mål mellom rundene, og 100 m mellom halvrundene
    const step = halves ? LL / 2 : LL;
    const deckAt = (x: number) => {
      const r = ((x % step) + step) % step, near = Math.min(r, step - r);
      if (near >= 15) return deckOfLap(x);
      const k = Math.round(x / step) * step, a = deckOfLap(k + 1), b = deckOfLap(k - 1), f = (x - (k - 15)) / 30;
      return b + (a - b) * Math.min(1, Math.max(0, f));
    };
    // Tabell per halve meter (modellen slår opp høyden svært mange ganger)
    const xMax = Math.ceil(Math.max(0, view.positionAt(a0).meters < 0 ? -view.positionAt(a0).meters : 0) + (jj - seg.lapFrom + 1) * LL + 20);
    const tab = new Float32Array(Math.ceil(xMax / 0.5) + 2);
    for (let i = 0; i < tab.length; i++) { const x = i * 0.5; tab[i] = hOf((((LL - x) % LL) + LL) % LL, deckAt(x)); }
    return { ...o.profile, pre: (x: number) => tab[Math.min(tab.length - 1, Math.max(0, Math.round(x / 0.5)))] };
  })();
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

  /** Meter før start/mål (langs svart strek, normalisert per runde) og sted i banen ved tid t. */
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

  // Fasegrenser fra dine data: slutt på fase 1 (inn i banen) og start på fase 3 (opptrappingen før start/mål)
  const tP1 = rollStart !== null ? p[seg.lapFrom] : Math.min(s200, p[seg.lapFrom] + (p[seg.lapFrom + 1] - p[seg.lapFrom]) / 2);
  let tW = s200;
  if (ftp && pw) {
    // Gå bakover fra streken så lenge 2 s-snittet er over terskel (tåler dupp på opptil 1 s)
    const hi = (t: number) => (mean(pw, t - 2, t) ?? 0) >= ftp;
    let gap = 0;
    for (let t = s200; t > tP1; t -= 0.25) {
      if (hi(t)) { tW = t - 2; gap = 0; } else if ((gap += 0.25) > 1) break;
    }
    tW = Math.max(tP1, tW);
  }

  // Ideell innsats: samme fart ved start/mål, minst mulig W′
  const wkjApproach = over(a0, s200);
  const kmhAt = (t: number) => { const k = sp ? valueAt(sp, t) : null; return k === null ? null : k / 3.6; };
  const cdA = o.massKg && sp && pw ? estimateCdA(o.massKg, s200, e200, kmhAt, (t) => valueAt(pw, t), L, o.crr ?? undefined) : null;
  let ideal: IdealResult | null = null;
  let cond3: IdealResult | null = null;
  let lineBest: number | null = null;
  let modelFailed = false;
  if (cdA && ftp && o.wbalSize && o.massKg && entry && wkjApproach !== null && prof) {
    // Sprintmodell fra dine beste wattsnitt i treningen (1–15 s). Uten dem: målt topp og standard fall.
    const fit = o.mmp ? fitSprint(ftp, o.mmp) : null;
    let pmax = fit?.pmax ?? Math.max(o.pmax ?? 0, peak?.v ?? 0);
    // Grensen for full innsats er felles for hele treningen (fra beste wattsnitt), ikke fra hver F200
    const fullW = ftp + 0.5 * (pmax - ftp);
    let tauF = fit?.tauF ?? PHYS.tauF;
    // Kalibrer sprintkurven på denne F200-en: en øvre grense over watten i full innsats (justert for kadens),
    // mot trettheten fram til hvert punkt. Watt mellom terskel og full innsats sliter også (fatigueWeight).
    // To runder, fordi grensen for full innsats avhenger av Pmaks.
    let tau0 = 0;
    for (let it = 0; it < 1; it++) {
      const full = fullW, pts: { tau: number; p: number }[] = [];
      // Hoppet: siste sammenhengende periode over grensen for full innsats før start/mål (tåler 2 s dupp)
      let tj = s200;
      while (tj > a0 && (mean(pw, tj - 1, tj) ?? 0) < full) tj -= 0.5;
      for (let gap = 0, tt = tj; tt > a0; tt -= 0.5) { if ((mean(pw, tt - 1, tt) ?? 0) >= full) { tj = tt; gap = 0; } else if ((gap += 0.5) > 2) break; }
      let dose = 0;
      for (let tt = a0; tt < e200; tt += 0.5) {
        const pm = mean(pw, tt - 1, tt) ?? 0;
        // Fra hoppet til mål er alt full innsats, også når watten faller under grensen mot slutten (ikke siste sekund: der slipper man)
        if (tt >= tj && tt <= e200 - 1) {
          const cad = view.cadence[0] ? valueAt(view.cadence[0], tt) : null;
          const cf = o.cadOpt && cad ? cadFactorAt(cad, o.cadOpt) : 1;
          pts.push({ tau: dose, p: pm / Math.max(0.5, cf) });
        }
        dose += 0.5 * fatigueWeight({ cp: ftp, pmax, fullW }, pm);
      }
      const env = fitSprintEnvelope(ftp, pts);
      if (!env) break;
      pmax = env.pmax; tauF = env.tauF; tau0 = env.tau0;
    }
    // Faktisk tid i full innsats ved start/mål: siste sammenhengende periode over CP + halve veien til toppwatt
    const lim = fullW;
    // Tåler korte dupp (opptil 2 s) under grensen
    const hi = (t: number) => (mean(pw, t - 1, t) ?? 0) >= lim;
    let t = s200;
    while (t > a0 && !hi(t)) t -= 0.5; // siste periode over grensen før start/mål
    let tj = t, gap = 0;
    while (t > a0) {
      t -= 0.5;
      if (hi(t)) { tj = t; gap = 0; } else if ((gap += 0.5) > 2) break;
    }
    tj -= 1; // mean over [t − 1, t]
    // Din faktiske watt i tilløpet (snitt siste sekund), etter meter før start/mål. Modellen kjører med den fram til opptrappingen.
    const bx: number[] = [], bp: number[] = [];
    for (let tt = a0; tt <= s200; tt += 0.25) { bx.push(where(tt).meters); bp.push(mean(pw, tt - 1, tt) ?? valueAt(pw, tt) ?? ftp); }
    const baseAt = (x: number) => {
      if (!bx.length || x >= bx[0]) return bp[0] ?? ftp;
      let lo = 0, hi = bx.length - 1;
      if (x <= bx[hi]) return bp[hi];
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (bx[m] > x) lo = m; else hi = m; }
      return bp[lo];
    };
    // Veien du faktisk kjørte per meter langs svart, runde for runde (rundelengde fra kadens × utveksling)
    const stretchAt = lapExtra ? (x: number) => {
      const k = Math.max(seg.lapFrom, j - Math.ceil(x / L));
      const e = lapExtra[Math.min(j - 1, k)];
      return 1 + Math.max(0, e ?? 0) / L;
    } : undefined;
    // Luft- og rullemotstand fra dine egne runder (halve runder fra første passering til mål på 200m)
    const legs: { work: number; dKE: number; dPE: number; a: number; b: number }[] = [];
    if (sp) {
      const m = o.massKg, g = PHYS.g, hAt = (t: number) => { const x = where(t).meters; return x > 1 && prof!.pre ? prof!.pre(x) : 0; };
      const vAt = (t: number) => (valueAt(sp, t) ?? 0) / 3.6;
      const stops: number[] = [];
      for (let k = seg.lapFrom; k <= j; k++) { stops.push(p[k]); if (k < j) stops.push((p[k] + p[k + 1]) / 2); }
      stops.push(e200);
      for (let i = 0; i + 1 < stops.length; i++) {
        const ta = stops[i], tb = stops[i + 1];
        let work = 0, A = 0, B = 0;
        for (let t = ta; t < tb; t += 0.1) { const v = vAt(t), dt = Math.min(0.1, tb - t); work += PHYS.eta * (valueAt(pw, t) ?? 0) * dt; A += 0.5 * PHYS.rho * v * v * v * dt; B += m * g * v * dt; }
        const va = vAt(ta), vb = vAt(tb);
        if (va < 3 || vb < 3) continue;
        legs.push({ work, dKE: 0.5 * m * PHYS.rot * (vb * vb - va * va), dPE: m * g * (hAt(tb) - hAt(ta)), a: A, b: B });
      }
    }
    const drag = fitDrag(o.massKg, legs);
    // Der din opptrapping startet, og watten du holdt før den (modellen prøver både din og egen opptrapping derfra)
    const windFromX = tW < s200 - 1 ? where(tW).meters : undefined;
    const holdW = Math.min(ftp, mean(pw, tP1, tW) ?? ftp);
    const rider0 = { massKg: o.massKg, cp: ftp, w0: o.wbalSize * 1000, pmax, cdA: drag?.cdA ?? cdA, crr: drag?.crr ?? o.crr ?? undefined, tauF, tau0, fullW, mpr: o.mpr ?? undefined, cadOpt: o.cadOpt ?? undefined, baseAt, stretchAt, windFromX, holdW };
    const targetV = (sm(s200) ?? entry) / 3.6, powerAt = (t: number) => valueAt(pw, s200 + t) ?? 0, jumpS = s200 - tj;
    // Trettheten ved start/mål: full innsats teller fullt, watt mellom terskel og full innsats delvis (samme regel som modellen)
    let doseS = 0;
    for (let tt = a0; tt < s200; tt += 0.5) doseS += 0.5 * fatigueWeight({ cp: ftp, pmax, fullW }, mean(pw, tt - 1, tt) ?? 0);
    // Luftmotstand i sprintstilling, kalibrert på denne 200m: dine faktiske watt fra farten ved start/mål skal gi din faktiske tid.
    // Da sammenlignes modellens plan og din kjøring med samme fysikk. Tilløpet beholder luftmotstanden fra tilløpet.
    {
      let lo = 0.1, hi = 0.5;
      const T = (c: number) => flyingActual({ ...rider0, cdA: c }, L, targetV, powerAt);
      if (T(lo) < lapTime && T(hi) > lapTime) {
        for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (T(mid) > lapTime) hi = mid; else lo = mid; }
        Object.assign(rider0, { cdaBase: rider0.cdA, cdA: (lo + hi) / 2 });
      }
    }
    // Faktisk kadens på 200m, så modellens watt skaleres med forskjellen i kadens
    const cadF = (t: number) => (o.cadOpt && view.cadence[0] ? cadFactorAt(valueAt(view.cadence[0], s200 + t) ?? o.cadOpt, o.cadOpt) : 1);
    // Samme W′ før start/mål som du brukte: modellen fordeler den samme energien best mulig og velger selv farten inn
    const budget = (over(tM, s200) ?? 0) * 1000;
    // A. Din ideelle F200: modellen planlegger alt selv fra første passering (holder igjen under terskel, egen opptrapping,
    //    full gass senest ut av sving 4). Sprintkurven og watt mot kadens gjør den personlig.
    const riderA = { ...rider0, baseAt: () => holdW, windFromX: undefined, holdW: undefined };
    // Modellsøket kan i sjeldne tilfeller feile på rare data. Da vises målingene uten vurdering, med en melding, ikke en tom side.
    try {
      ideal = idealF200(riderA, L, prof!, where(tM).meters, kmhAt(tM) ?? 5, targetV, powerAt, doseS, cadF, budget, jumpS);
      // B. Gitt utførelsen: beste mulige fra der du var da opptrappingen startet, med energien du hadde igjen
      const usedW = (over(tM, tW) ?? 0) * 1000;
      cond3 = ideal && tW > tM + 2 && tW < s200 - 1 && budget - usedW > 0
        ? idealF200(riderA, L, prof!, where(tW).meters, kmhAt(tW) ?? 5, targetV, powerAt, doseS, cadF, budget - usedW, jumpS)
        : null;
      // Og fra streken: full innsats på 200m med farten og friskheten du hadde
      lineBest = ideal ? bestFromLine(ideal.rider, L, (entry ?? 0) / 3.6, doseS, valueAt(pw, s200) ?? ftp) : null;
    } catch (e) {
      console.warn('Modellsøket feilet', seg.id, e);
      ideal = null; cond3 = null; lineBest = null; modelFailed = true;
    }
  }

  const missing: string[] = [];
  if (!ideal) {
    if (!pw) missing.push('Ingen watt i filen fra sykkelcomputeren. Uten watt kan jeg ikke vurdere utførelsen.');
    // Fartsserien kan finnes, men ha et hull akkurat her (hjulsensoren falt ut), og da hjelper det ikke å sjekke synk eller vekt
    const spIn = sp ? sp.t.some((t, i) => t >= s200 && t <= e200 && sp.v[i] !== null) : false;
    if (!sp) missing.push('Ingen fart å regne med. Fart kommer fra hjulsensor, eller fra kadens og utveksling (fastnav). Sjekk kadens og utveksling under «Justering og utstyr».');
    else if (!spIn) missing.push(view.cadence.length
      ? 'Fartssensoren ga ingen fart under denne 200m (hull i dataene). Sjekk batteriet og festet på hjulsensoren.'
      : 'Fartssensoren ga ingen fart under denne 200m (hull i dataene), og uten kadens kan farten ikke regnes fra utvekslingen. Sjekk hjulsensoren, og at kadenssensoren er koblet til sykkelcomputeren.');
    if (pw && spIn && !cdA) missing.push('Klarte ikke å anslå luftmotstand (CdA) fra 200m. Sjekk at fart og watt er synkronisert og at vekten er riktig.');
    if (!ftp) missing.push('Fant ikke terskelwatt (FTP). Legg inn FTP eller last inn en trening med hardere drag.');
    if (!o.massKg) missing.push('Mangler vekt på rytter og sykkel.');
    if (spIn && !entry) missing.push('Fant ikke fart ved start/mål av 200m.');
    if (modelFailed) missing.push('Modellsøket feilet for denne 200m, så det er ingen vurdering mot ideell innsats. Tallene under er fra målingene. Skjer det ofte, ta vare på fila og meld fra.');
    else if (pw && spIn && ftp && cdA && !missing.length) missing.push('Modellen fikk ikke nok data til å regne ut ideell innsats for denne 200m.');
  } else if (!view.cadence[0]) missing.push('Ingen kadens i filen, så modellen kan ikke justere watt for kadens.');

  // Kapasitet på 200m: snittet av Pmaks(τ) over 200m, τ regnet fra når du faktisk gikk i full innsats
  const avg200 = mean(pw, s200, e200);
  let capW: number | null = null;
  if (ideal) {
    let sum = 0, n = 0;
    for (let t = s200; t < e200; t += 0.25) { sum += pCap(ideal.rider, t - s200 + ideal.actualDoseS); n++; }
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

  /**
   * Deler tilløpet og 200m i strekninger, fra rullestarten (samme start som fase 1, Bygge høyde).
   * bounds = grenser i meter før start/mål, synkende. Navnet er delen av banen midt i strekningen.
   */
  function splitsAt(bounds: number[]): Split[] {
    const D = (t: number) => where(t).meters;
    const tA = a0;
    const cross: { t: number; m: number }[] = [{ t: tA, m: D(tA) }];
    let bi = bounds.findIndex((b) => b < D(tA) - 0.5);
    for (let t = tA + 0.1; t < e200 && bi >= 0 && bi < bounds.length; t += 0.1) {
      if (D(t) <= bounds[bi]) { if (bounds[bi] > -L) cross.push({ t, m: bounds[bi] }); bi++; }
    }
    cross.push({ t: e200, m: -L });
    const out: Split[] = [];
    for (let i = 0; i + 1 < cross.length; i++) {
      const a = cross[i], b = cross[i + 1];
      if (b.t - a.t < 0.5) continue;
      const mid = (a.m + b.m) / 2;
      const name = placeAt(mid).replace(/^sving (1|2)$/, 'sving 1–2').replace(/^sving (3|4)$/, 'sving 3–4');
      out.push({
        fromM: a.m, toM: b.m, t0: a.t, t1: b.t,
        kj: energyKJ(pw, a.t, b.t), avgW: mean(pw, a.t, b.t),
        kmhIn: sp ? valueAt(sp, a.t) : null, kmhOut: sp ? valueAt(sp, b.t - 0.05) : null,
        where: name === 'oppløpssiden' ? (mid > 0 && mid % L > L / 2 ? 'oppløp ut' : mid > 0 ? 'oppløp inn' : mid > -L / 2 ? 'oppløp ut' : 'oppløp inn') : name,
        flying: a.m <= 0 && b.m < 0,
        wkj: over(a.t, b.t), balIn: balAt(a.t), balOut: balAt(b.t),
        idealWkj: ideal ? idealWkj(ideal, a.m, b.m) : null,
        idealKmhIn: ideal ? idealKmhAt(ideal, a.m) : null, idealKmhOut: ideal ? idealKmhAt(ideal, b.m + 0.5) : null,
      });
    }
    return out;
  }
  /** Grenser for hele runder (start/mål). */
  const lapBounds = (): number[] => { const out: number[] = []; for (let x = Math.ceil(where(a0).meters / L) * L; x >= -L; x -= L) out.push(x); return out; };
  /** Grenser for delene av banen: start/mål, inn og ut av svingene. */
  const partBounds = (): number[] => {
    const S = track.straight, bend = Math.PI * radius(track);
    const mod = (m: number) => ((m % L) + L) % L;
    // Meter etter start/mål der sving 1, langsiden bak, sving 3 og oppløpssiden begynner
    const after = [S, S + bend, 2 * S + bend, 2 * S + 2 * bend].map((d) => mod(d - track.finishAt));
    const inLap = [0, ...after.map((m) => (m === 0 ? 0 : L - m))].filter((v, i, a) => a.indexOf(v) === i); // meter før start/mål innen én runde
    const out: number[] = [];
    for (let k = Math.ceil(where(a0).meters / L); k >= -1; k--) for (const v of inLap) out.push(k * L + v - (v ? L : 0));
    return [...new Set(out.map((v) => Math.round(v * 10) / 10))].filter((v) => v >= -L).sort((a, b) => b - a);
  };

  // Verdi av en kJ langs banen, og W′ brukt underveis (deg mot ideell innsats)
  const placeAt = (x: number) => placeName(track, (((L - x) % L) + L) % L);
  let valueMap: ValueSeg[] | null = null;
  let usedCurve: F200Report['usedCurve'] = null;
  let wattCurve: { x: number; you: number; ideal: number | null }[] | null = null;
  let kmhCurve: F200Report['kmhCurve'] = null;
  let fade: F200Report['fade'] = null;
  let hill: F200Report['hill'] = null;
  let hillUse: F200Report['hillUse'] = null;
  let dive: F200Report['dive'] = null;
  if (ideal && ftp && prof) {
    const x0 = where(a0).meters;
    const bins = Math.ceil((x0 + L) / 0.5) + 2;
    const sum: number[] = new Array(bins).fill(0), cnt: number[] = new Array(bins).fill(0);
    const sumV: number[] = new Array(bins).fill(0), cntV: number[] = new Array(bins).fill(0);
    for (let t = a0; t <= e200; t += 0.1) {
      const k = Math.round((x0 - where(t).meters) / 0.5);
      if (k >= 0 && k < bins) {
        sum[k] += valueAt(pw, t) ?? 0; cnt[k]++;
        const v = kmhAt(t); if (v !== null) { sumV[k] += v * 3.6; cntV[k]++; } // kmhAt gir m/s
      }
    }
    let prevW = ftp;
    const pX = sum.map((sv, k) => { if (cnt[k]) prevW = sv / cnt[k]; return prevW; });
    const xm0 = where(tM).meters, vm0 = kmhAt(tM) ?? 5;
    valueMap = kjValueMap(ideal.rider, L, prof, xm0, vm0, (x) => pX[Math.min(bins - 1, Math.max(0, Math.round((x0 - x) / 0.5)))]);
    const pAt = (x: number) => pX[Math.min(bins - 1, Math.max(0, Math.round((x0 - x) / 0.5)))];
    const sm = (x: number) => { let s = 0; for (let d = -5; d <= 5; d++) s += pAt(x + d * 0.5); return s / 11; };
    wattCurve = [];
    for (let x = x0; x >= -L; x -= 2) wattCurve.push({ x, you: sm(x), ideal: x > xm0 ? null : idealWattAt(ideal, x) });
    kmhCurve = [];
    for (let x = x0; x >= -L; x -= 2) {
      let sv = 0, n = 0;
      for (let d = -4; d <= 4; d++) { const k = Math.round((x0 - (x + d * 0.5)) / 0.5); if (k >= 0 && k < bins && cntV[k]) { sv += sumV[k] / cntV[k]; n++; } }
      if (n) kmhCurve.push({ x, kmh: sv / n });
    }
    const b10 = bestWin(10);
    if (b10) {
      const fx = where(b10.t1).meters;
      if (fx > -L + 20) {
        const hr = holdPowerGain(ideal.rider, L, prof, xm0, vm0, pAt, fx, b10.w);
        fade = { fromX: fx, holdW: b10.w, gainS: hr.gainS, extraKJ: hr.extraKJ, durS: e200 - b10.t1 };
      }
    }
    hill = hillCompare(ideal.rider, L, prof, xm0, vm0, (ideal.targetCapped ? ideal.maxEntryKmh * 0.998 : ideal.targetKmh) / 3.6);
    {
      // Hva du brukte i stigningen inn mot sving 3 i siste runde
      let ta = tM; while (ta < s200 && where(ta).meters > prof.upFrom) ta += 0.1;
      let tb = ta; while (tb < s200 && where(tb).meters > prof.upTo) tb += 0.1;
      if (tb > ta + 0.5) hillUse = { wkj: over(ta, tb) ?? 0, maxW: max(pw, ta, tb)?.v ?? null, idealWkj: idealWkj(ideal, prof.upFrom, prof.upTo), from: prof.upFrom, to: prof.upTo };
    }
    usedCurve = [];
    const you0 = over(a0, tM) ?? 0, tot0 = energyKJ(pw, a0, tM) ?? 0;
    for (let t = a0; t <= e200 + 1e-6; t += 0.25) {
      const x = where(t).meters;
      // Før modellen starter (rullestarten) følger den deg, så kurvene starter likt
      const you = over(a0, t) ?? 0, youTot = energyKJ(pw, a0, t) ?? 0;
      usedCurve.push(t < tM ? { x, you, ideal: you, youTot, idealTot: youTot } : { x, you, ideal: you0 + idealUsedAt(ideal, x), youTot, idealTot: tot0 + idealTotalAt(ideal, x) });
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
    splitsHalf: splitsAt(partBounds()), splitsLap: splitsAt(lapBounds()),
    balApproach: balAt(a0), balStart: balAt(s200), balFinish: balAt(e200), balSize: o.wbalSize ?? null,
    wkjApproach, wkjFlying: over(s200, e200),
    keStart: o.massKg && entry ? kineticKJ(o.massKg, entry) : null,
    topCadActual: ideal && view.cadence[0] ? (() => { let t = a0; while (t < s200 && where(t).meters > ideal!.profile.upTo) t += 0.1; return valueAt(view.cadence[0], t); })() : null,
    best5: bestWin(5), best10: bestWin(10), peakT: peak?.t ?? null, capacityPct: capW && avg200 ? (100 * avg200) / capW : null, capacityW: capW, hrStart: o.hrSimulated || !view.hr[0] ? null : mean(view.hr[0], a0 - 10, a0),
    split100: view.block.mids?.[j] != null && track.length === 200 ? [view.block.mids[j]! - s200, e200 - view.block.mids[j]!] : null,
    mpr: o.mpr ?? null, gearInches: o.mpr ? gearInches(o.mpr) : null,
    cdA, ideal, idealJumpPlace: ideal ? placeName(track, L - ideal.jumpX) : null, metersAt: (t) => where(t).meters, t0: a0, t1: e200,
    scores: [], scoreTotal: null, summary: [],
    rollStart, rollKJ: rollStart !== null ? energyKJ(pw, rollStart, 0) : null,
    rollPeakW: rollStart !== null ? max(pw, rollStart, 0)?.v ?? null : null,
    approachExtra: lapExtra ? lapExtra.slice(seg.lapFrom, j) : null,
    checks: [],
    valueMap, usedCurve, wattCurve, kmhCurve, fade, hill, hillUse, dive, missing, placeAt, headline: [], phases: [],
    cond3, idealPlan: null,
    losses: ideal ? (() => {
      // Alle tider relativt til modellens tid for din utførelse, så modellfeil i selve 200m-tiden går ut
      const rel = (t: number) => lapTime - (ideal!.baseTime200 - t);
      const fromP2 = rel(ideal!.time200);
      const fromP3 = cond3 ? rel(cond3.time200) : null;
      const fromLine = lineBest !== null ? rel(lineBest) : null;
      const pos = (x: number | null) => (x === null ? null : Math.max(0, x));
      let p2 = fromP3 !== null ? pos(fromP3 - fromP2) : null, p3 = fromP3 !== null && fromLine !== null ? pos(fromLine - fromP3) : null, p4 = fromLine !== null ? pos(lapTime - fromLine) : null;
      // Tapene per fase kan ikke til sammen være mer enn hele avstanden til din ideelle F200
      const gap = Math.max(0, lapTime - fromP2), sum = (p2 ?? 0) + (p3 ?? 0) + (p4 ?? 0);
      if (sum > gap && sum > 0) { const k = gap / sum; p2 = p2 === null ? null : p2 * k; p3 = p3 === null ? null : p3 * k; p4 = p4 === null ? null : p4 * k; }
      return { fromP2, fromP3, fromLine, p2, p3, p4 };
    })() : null,
  };

  const R = F200_RULES, c = r.checks;
  if (r.balStart !== null && r.balSize) {
    const pct = (x: number) => Math.round((x / r.balSize!) * 100);
    c.push({
      label: 'W′bal',
      value: `${pct(r.balStart)} % ved start/mål (${r.balStart.toFixed(1)} kJ), ${r.balFinish !== null ? `${pct(r.balFinish)} % ved mål` : ''}. Tappet ${r.wkjApproach?.toFixed(1) ?? '–'} kJ i tilløpet, ${r.wkjFlying?.toFixed(1) ?? '–'} kJ på 200`,
      verdict: 'info',
      note: 'W′bal er hvor mye av W′ du har igjen underveis. W′ er arbeidet du kan gjøre over terskelwatt før du er tom; alt over terskel trekker fra, og under terskel hentes det sakte inn igjen (et anslag, innhentingen er usikker). Mest mulig bør være igjen til 200m.',
    });
  }
  if (r.keStart !== null && r.wkjApproach !== null) {
    c.push({
      label: 'Fart lagret ved start/mål',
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
      note: 'Fart som bygges og så tapes igjen (for eksempel når du går opp i banen) koster energi uten å gi fart ved start/mål.',
    });
  }
  if (r.topAt !== null) {
    const ok = r.topAt >= R.topSpeedWindow[0] && r.topAt <= R.topSpeedWindow[1];
    c.push({
      label: 'Toppfart', value: `${r.topKmh!.toFixed(1)} km/t, ${dist(r.topMeters)} (${signed(r.topAt)}), i ${r.topPlace}`,
      verdict: ok ? 'good' : 'info',
      note: ok ? 'Toppfarten traff starten av 200.' : r.topAt > 0 ? 'Toppfarten kom inne i 200m: du akselererte etter start/mål (typisk for sent hopp). Se målet mot ideell innsats.' : 'Toppfarten kom før start/mål, og farten falt før 200m startet.',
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
      label: 'Rullestart til start/mål', value: `${(-r.rollStart).toFixed(0)} s, ${r.rollKJ.toFixed(1)} kJ, snitt ${Math.round(avg)} W${ftp ? ` (${Math.round((avg / ftp) * 100)} % av FTP)` : ''}`,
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
    // Faktisk W′ brukt fram til x m før start/mål
    let t = a0;
    while (t < s200 && where(t).meters > x) t += 0.25;
    return over(a0, t) ?? 0;
  });
  r.headline = headlineF200(r);

  // Fasene. Grensene kommer fra dine data:
  // 1 bygge høyde: inn på banen til første passering (uten rullestart: første halve runde)
  // 3 sprint mot start: fra den siste sammenhengende økningen i watt over terskel (opptrappingen) til start/mål
  // 2 bygge fart: mellom 1 og 3, 4 holde farten: 200m
  if (ftp && pw) {
    const mk = (key: Phase['key'], label: string, ta: number, tb: number): Phase => {
      const xa = where(ta).meters, xb = tb >= e200 ? -L : where(tb).meters, top = max(pw, ta, tb);
      return {
        key, label, x0: xa, x1: xb, t0: ta, t1: tb,
        kj: energyKJ(pw, ta, tb), wkj: over(ta, tb), avgW: mean(pw, ta, tb), maxW: top?.v ?? null, maxT: top?.t ?? null,
        kmhIn: sm(ta), kmhOut: sm(tb - 0.1),
        idealWkj: ideal && tb > tM ? idealWkj(ideal, Math.min(xa, where(tM).meters), xb) : null,
        idealKmhOut: ideal && tb > tM ? idealKmhAt(ideal, xb + 0.5) : null,
        status: 'ok', text: '',
      };
    };
    const ph1 = mk('height', 'Bygge høyde', a0, tP1);
    const ph2 = mk('speed', 'Bygge fart', tP1, tW);
    const ph3 = mk('sprint', 'Sprint mot start', tW, s200);
    const ph4 = mk('hold', 'Holde farten', s200, e200);
    const f1 = (x: number | null) => (x === null ? '–' : x.toFixed(1));
    /** «160 m før start/mål, i sving 2» / «på langsiden bak». */
    const at = (x: number) => { if (x <= 0) return 'ved start/mål'; const pl = placeAt(x); return `${Math.round(x)} m før start/mål, ${pl.startsWith('sving') ? 'i' : 'på'} ${pl}`; };
    /** kJ over terskel som watt og sekunder: «tilsvarer ca 3 s på 476 W». */
    const eq = (kj: number, w: number | null) => (w !== null && w > ftp + 20 && kj > 0.05 ? `, tilsvarer ca ${((kj * 1000) / (w - ftp)).toFixed(1)} s på ${Math.round(w)} W` : '');

    // 1: skal være nesten gratis. Fang mye watt for å komme opp på banen.
    {
      const w = ph1.wkj ?? 0, avg = ph1.avgW ?? 0;
      ph1.status = w > 1 || avg > 1.2 * ftp ? 'bad' : w > 0.3 || (ph1.maxW ?? 0) > 2 * ftp ? 'warn' : 'ok';
      ph1.text = ph1.status === 'ok'
        ? `Rolig inn og opp i banen med snitt ${Math.round(avg)} W${w < 0.05 ? ', godt under terskel' : ''}. Riktig utført.`
        : `Du brukte mer kraft enn nødvendig på å komme opp i banen: topp ${Math.round(ph1.maxW ?? 0)} W${(ph1.maxW ?? 0) > ftp + 20 && w > 0.05 ? `, rundt ${((w * 1000) / ((ph1.maxW ?? 0) - ftp)).toFixed(0)} s over terskel` : ''}. Dette skal være nesten gratis: rull inn og la banen gjøre jobben.`;
    }
    if (ph1.status !== 'ok') {
      ph1.short = `Du brukte mer kraft enn nødvendig på å komme opp i banen (topp ${Math.round(ph1.maxW ?? 0)} W)`;
      ph1.note = `Topp ${Math.round(ph1.maxW ?? 0)} W opp i banen. Unødvendig hardt?`;
      ph1.cause = 'sted';
    }
    // 2: sporvalg og holde igjen. Feil her er å gå over terskel; tidstapet kommer fra tapsregnskapet under.
    {
      const w = ph2.wkj ?? 0;
      ph2.status = w > 1 ? 'bad' : w > 0.4 ? 'warn' : 'ok';
      if (w > 0.4) ph2.cause = 'sted';
      // Rundene som for det meste ligger i fasen (minst halve runden); ellers den runden som overlapper mest
      const lane = o.laneDeck ? (() => {
        const ks: { m: number; f: number }[] = [];
        for (let k = seg.lapFrom; k < j; k++) {
          const f = (Math.min(p[k + 1], tW) - Math.max(p[k], tP1)) / (p[k + 1] - p[k]);
          if (f > 0) ks.push({ m: o.laneDeck![k], f });
        }
        if (!ks.length) return null;
        const most = ks.filter((x) => x.f >= 0.5);
        return most.length ? Math.max(...most.map((x) => x.m)) : ks.reduce((a, b) => (b.f > a.f ? b : a)).m;
      })() : null;
      // Høyden som meter over blå strek (snittet for runden der du lå høyest)
      const overBlue = lane !== null ? lane - BLUE_M : null;
      const height = overBlue === null ? '' : Math.abs(overBlue) < 0.3 ? ', lå på blå' : overBlue > 0 ? `, runden du lå høyest var i snitt ${overBlue.toFixed(1)} m over blå` : `, runden du lå høyest var i snitt ${(-overBlue).toFixed(1)} m under blå`;
      ph2.text = `Snitt ${Math.round(ph2.avgW ?? 0)} W${w < 0.05 ? ', under terskel' : `, ${f1(w)} kJ over terskel`}${height}. `
        + (w > 0.4 ? `Du var over terskel her${eq(w, ph2.maxW)}. Hold igjen på watt og la sporvalget gi farten.` : 'Riktig utført.');
    }
    // 3: når sprinten starter er avgjørende. Vurderes gitt det du hadde da opptrappingen startet (følgefeil fra fase 2 trekkes ikke inn her).
    {
      const c = r.cond3, id = ideal, ref = c ?? id;
      // Toppfarten inne i 200 teller bare når farten faktisk økte noe (mer enn 1,5 %)
      const accel200 = r.topAt !== null && r.topAt > 2 && r.topKmh !== null && r.entryKmh !== null && r.topKmh > r.entryKmh * 1.015;
      // Havner modellens hopp på siste lovlige punkt (ut av sving 4), er planen ikke god nok til å si «for tidlig»
      const atLimit = !!ref && ref.jumpX <= (prof?.bendOut ?? 29) + 5;
      const long = ref && !atLimit ? ref.actualJumpS - ref.jumpS : 0;
      const early = ref && !atLimit ? ref.actualJumpS >= ref.jumpS - 0.5 : true;
      const late = accel200 && !early, heavy = accel200 && early;
      // Hoppet merkbart senere enn planen, uten at toppfarten havnet inne i 200
      const lateJump = !accel200 && !!ref && !atLimit && ref.actualJumpS < ref.jumpS - 1;
      const jumpAt = (x: IdealResult) => (prof && Math.abs(x.jumpX - prof.upTo) <= 6 ? `fra toppen inn i sving 3 (rundt ${Math.round(x.jumpX)} m før start/mål)` : at(x.jumpX));
      const plan = (x: IdealResult) => `${x.windW > ftp + 20 ? `${x.windRamp ? `øke jevnt mot ${Math.round(x.windW)} W` : `holde ${Math.round(x.windW)} W`} fra ${at(x.windX)}, ` : ''}og gi full gass ${jumpAt(x)}`;
      // Målt: kom du over toppen med mye lavere kadens enn planen, blir hoppet tungt
      const lowTop = r.topCadActual !== null && ref?.topCad != null && r.topCadActual < ref.topCad - 8;
      const accelTxt = accel200 ? `Toppfarten kom først ${f1(r.topAt)} s inne i 200m (${f1(r.entryKmh)} → ${f1(r.topKmh)} km/t), så farten ved start/mål var lavere enn den kunne vært.` : '';
      const topTxt = lowTop ? ` Du kom over toppen med ${Math.round(r.topCadActual!)} rpm mot ${Math.round(ref!.topCad!)} rpm i planen: med for lite fart over toppen blir hoppet tungt.` : '';
      ph3.text = `Du startet økningen ${at(ph3.x0)} og var i full innsats ${f1(ref?.actualJumpS ?? null)} s før start/mål. `
        + (c ? `Med farten og energien du hadde der, var det beste å ${plan(c)}. ` : '')
        + (late ? `${accelTxt} Sprinten startet for sent: planen hadde ${f1(ref!.jumpS)} s i full innsats før start/mål.${topTxt}`
          : heavy ? `${long > 1.5 ? `Du gikk full gass ${f1(long)} s tidligere enn planen. ` : ''}${accelTxt}${topTxt}`
          : long > 1.5 ? `Du gikk full gass ${f1(long)} s tidligere enn planen, og det koster watt på 200m.${topTxt}`
          : lateJump ? `Du gikk full gass ${f1(ref!.jumpS - ref!.actualJumpS)} s senere enn planen (${f1(ref!.actualJumpS)} mot ${f1(ref!.jumpS)} s før start/mål). Et hopp fra toppen gir mer fart ved start/mål for samme energi.${topTxt}`
          : `Timingen er god.${topTxt}`);
      ph3.status = late || long > 3 ? 'bad' : heavy || long > 1.5 || lowTop || lateJump ? 'warn' : 'ok';
      ph3.short = late ? 'Sprinten mot start/mål startet for sent, og toppfarten kom først inne i 200 m'
        : lowTop ? `Du kom over toppen med for lite fart (${Math.round(r.topCadActual!)} rpm), så hoppet ble tungt`
        : heavy ? 'Toppfarten kom først inne i 200 m, så farten ved start/mål var for lav'
        : long > 1.5 ? `Du gikk full gass ${f1(long)} s tidligere enn planen, og manglet krefter på 200 m`
        : lateJump ? `Du gikk full gass ${f1(ref!.jumpS - ref!.actualJumpS)} s senere enn planen; et hopp fra toppen gir mer fart ved start/mål`
        : 'Sprinten mot start/mål kunne vært fordelt bedre';
      // Stikkord: kadens over toppen først når den er kjent, så det som skjedde, med mulig årsak som spørsmål
      const cadTop = r.topCadActual !== null ? `${Math.round(r.topCadActual)} rpm over toppen` : null;
      const topIn = r.topAt !== null ? `Toppfart først ${f1(r.topAt)} s inn i 200` : null;
      ph3.note = late ? [cadTop, `${topIn}. For sent hopp?`].filter(Boolean).join('. ')
        : lowTop || heavy ? [cadTop ? `${cadTop}. Tungt gir? For sen økning?` : null, topIn ? `${topIn}.` : null].filter(Boolean).join(' ')
        : long > 1.5 ? `Full gass ${f1(ref!.actualJumpS)} s før start/mål, planen ${f1(ref!.jumpS)} s. For tidlig?`
        : lateJump ? `Full gass ${f1(ref!.actualJumpS)} s før start/mål, planen ${f1(ref!.jumpS)} s. Hopp fra toppen?`
        : [cadTop, 'Sprinten kunne vært fordelt bedre?'].filter(Boolean).join('. ');
      r.idealPlan = id ? plan(id) : null;
      // Krefter i sprinten: snittwatt i full innsats før start/mål mot det sprintkurven sier du har (uten kadensfaktor,
      // så et tungt gir også viser seg som krefter som ikke ble tatt ut)
      if (ref && ref.actualJumpS >= 1.5) {
        const tf = s200 - ref.actualJumpS;
        let cap = 0, n = 0;
        for (let t = tf; t < s200; t += 0.25) { cap += pCap(ref.rider, t - tf); n++; }
        const got = mean(pw, tf, s200);
        r.sprintCapPct = n && got !== null ? (100 * got) / (cap / n) : null;
      }
      const under = (r.sprintCapPct ?? 100) < 92;
      ph3.cause = late || lateJump || long > 1.5 ? 'sted' : under ? 'krefter' : 'sted';
      if (ph3.cause === 'krefter' && r.sprintCapPct != null) ph3.note = `${ph3.note} ${Math.round(r.sprintCapPct)} % av sprintkreftene.`;
    }
    // 4: holde farten. Sammenlign med full innsats fra start med farten og friskheten du hadde.
    {
      const d = r.dropPct ?? 0;
      // Hvor mye du ga på 200m: snittwatt mot det sprintkurven sier du klarer etter så lang tid i full innsats.
      // (W′ igjen ved mål sier lite om en 200: den begrenses av sprintkapasiteten, ikke av W′.)
      const cap = r.capacityPct, spare = cap !== null && cap < 94;
      const capTxt = cap === null ? '' : `, ${Math.round(cap)} % av det du klarer etter så lang tid i full innsats${cap >= 99 ? ': du tømte deg' : spare ? ': det var krefter igjen' : ': nesten alt'}`;
      ph4.status = d > 8 ? 'bad' : d > 5 || spare ? 'warn' : 'ok';
      ph4.note = d > 5 ? `Farten falt ${f1(d)} % gjennom 200. Stivnet? Satt deg opp?`
        : cap !== null ? `${Math.round(cap)} % av kapasiteten på 200.${spare ? ' Mer å gi?' : cap < 99 ? ' Nesten alt.' : ' Tømt.'}`
        : undefined;
      ph4.short = d > 5 ? `Farten falt ${f1(d)} % gjennom 200 m`
        : spare ? `Du ga ${Math.round(cap!)} % av det du klarer på 200 m; det var krefter igjen`
        : cap !== null && cap < 99 ? `Du ga ${Math.round(cap)} % av det du klarer på 200 m, nesten alt`
        : 'Du kunne holdt farten bedre gjennom 200 m';
      // Krefter igjen = for lite brukt; tømt og stort fall = kreftene gikk for tidlig
      ph4.cause = spare ? 'krefter' : 'sted';
      ph4.text = `${f1(r.entryKmh)} → ${f1(r.exitKmh)} km/t gjennom 200m, snitt ${Math.round(r.avgW ?? 0)} W${capTxt}. `
        + (r.losses?.fromLine != null ? `Med full innsats hele veien fra farten du hadde ved start/mål, var ca ${r.losses.fromLine.toFixed(2)} s mulig. ` : '')
        + (d > 5 ? 'Stort fartsfall: hold deg aero og press helt til mål.' : '')
        + (r.split100 ? ` Målt av tidtakingen: første 100 m ${r.split100[0].toFixed(3)} s, andre ${r.split100[1].toFixed(3)} s (${r.split100[1] >= r.split100[0] ? `${f1((100 * (r.split100[1] - r.split100[0])) / r.split100[0])} % tregere` : `${f1((100 * (r.split100[0] - r.split100[1])) / r.split100[0])} % raskere`}).` : '');
    }
    // Tap per fase (s): beste mulige sluttid gitt der du var ved start/mål av fasen, mot ved start/mål av neste
    const L4 = r.losses;
    if (L4) {
      ph2.lossS = L4.p2; ph3.lossS = L4.p3; ph4.lossS = L4.p4;
      // Status fra tiden som gikk tapt i fasen (fase 2 også ved mye watt over terskel)
      const byLoss = (l: number | null | undefined): Phase['status'] => ((l ?? 0) > 0.1 ? 'bad' : (l ?? 0) > 0.04 ? 'warn' : 'ok');
      const worst = (a: Phase['status'], b: Phase['status']): Phase['status'] => (a === 'bad' || b === 'bad' ? 'bad' : a === 'warn' || b === 'warn' ? 'warn' : 'ok');
      ph2.status = worst(ph2.status, byLoss(ph2.lossS));
      ph3.status = byLoss(ph3.lossS);
      ph4.status = byLoss(ph4.lossS);
      // Fase 3 uten tap: ikke kall timingen feil selv om full innsats var lengre enn modellens
      if ((ph3.lossS ?? 0) <= 0.02) ph3.text = ph3.text.replace(/Du gikk full gass [^.]* tidligere enn planen, og det koster watt på 200m\./, 'Ingen tid tapt på timingen.').replace('Timingen er god.', 'Ingen tid tapt på timingen.');
      // Fase 2 med tap: forklar at utgangspunktet inn mot opptrappingen kostet tid
      if ((ph2.lossS ?? 0) > 0.04) {
        const lateStart = ideal && ideal.windW > ftp + 20 && ideal.windX > ph3.x0 + 15;
        ph2.short = lateStart ? `Opptrappingen kom sent og brått (${Math.round(ph3.x0)} m før start/mål); en lengre og jevnere opptrapping gir mer fart for samme energi`
          : (ph2.wkj ?? 0) > 0.4 ? `Du brukte mer watt enn nødvendig før spurten (${f1(ph2.wkj)} kJ over terskel mens du bygget fart)`
          : 'Du hadde for lite fart eller høyde inn mot spurten';
        const kmh = ph2.kmhOut !== null && ph2.idealKmhOut !== null ? ` ${f1(ph2.kmhOut)} km/t der, ideell ${f1(ph2.idealKmhOut)}.` : '';
        ph2.cause = lateStart || (ph2.wkj ?? 0) > 0.4 ? 'sted' : 'plassering';
        ph2.note = lateStart ? `Opptrapping fra ${Math.round(ph3.x0)} m.${kmh} For sent og brått?`
          : (ph2.wkj ?? 0) > 0.4 ? `${f1(ph2.wkj)} kJ over terskel mens du bygget fart. For mye for tidlig?`
          : `Lite fart inn mot spurten.${kmh} For lavt i banen?`;
        ph2.text = ph2.text.replace(' Riktig utført.', '') + (lateStart
          ? ` Du startet opptrappingen ${at(ph3.x0)}${ph2.kmhOut !== null && ph2.idealKmhOut !== null && ph2.idealKmhOut > ph2.kmhOut + 1 ? `, med ${f1(ph2.kmhOut)} km/t, mot ${f1(ph2.idealKmhOut)} km/t på samme sted i din ideelle F200` : ''}. Den bruker samme energi på en lengre og jevnere opptrapping, fra ${at(ideal!.windX)}, og får mer fart ut av den. Det kostet ca ${ph2.lossS!.toFixed(2)} s.`
          : ` Utgangspunktet inn mot opptrappingen kostet ca ${ph2.lossS!.toFixed(2)} s: for lav fart eller for lite høyde å dykke fra, sammenlignet med din ideelle F200.`);
      }
    }
    r.phases = [ph1, ph2, ph3, ph4];
  }
  // Norsk desimalkomma i all tekst
  const nb = (x: string) => x.replace(/(\d)\.(\d)/g, '$1,$2');
  for (const ph of r.phases) { ph.text = nb(ph.text); if (ph.short) ph.short = nb(ph.short); if (ph.note) ph.note = nb(ph.note); }
  r.headline = r.headline.map(nb);
  r.summary = r.summary.map(nb);
  for (const c of r.checks) { c.value = nb(c.value); c.note = nb(c.note); }
  if (r.idealPlan) r.idealPlan = nb(r.idealPlan);
  return r;
}

const atX = (x: number) => (x >= 0 ? `${Math.round(x)} m før start/mål` : `${Math.round(-x)} m inn i 200m`);

/** Korte setninger i vanlig norsk: hva som kan spares, hvor du brukte for mye, og hvor en kJ er verdt mest. */
function headlineF200(r: F200Report): string[] {
  const out: string[] = [];
  const id = r.ideal;
  if (id && id.gainS > 0.02) out.push(`Med ideell innsats blir 200m ca ${(r.lapTime - id.gainS).toFixed(2)} s, mot dine ${r.lapTime.toFixed(2)} s.`);
  else if (id) out.push(`Modellen finner nesten ingenting å spare på denne (${r.lapTime.toFixed(2)} s).`);
  const uc = r.usedCurve;
  if (uc && uc.length > 3) {
    // Størst bortkastet W′ på 25 m, sammenlignet med ideell innsats
    let best: { d: number; a: number; b: number } | null = null;
    for (let i = 0; i < uc.length; i++) {
      if (uc[i].x > 260) continue;
      let j = i;
      while (j < uc.length && uc[j].x > uc[i].x - 25) j++;
      if (j >= uc.length) break;
      const d = uc[j].you - uc[j].ideal - (uc[i].you - uc[i].ideal);
      if (!best || d > best.d) best = { d, a: uc[i].x, b: uc[j].x };
    }
    if (best && best.d > 0.3 && id && id.gainS > 0.02) out.push(`Her brukte du energien tidligere enn ideell innsats: ca ${best.d.toFixed(1)} kJ for tidlig mellom ${atX(best.a)} og ${atX(best.b)} (${r.placeAt((best.a + best.b) / 2)}).`);
  }
  // Stigningen: bare når du brukte mye unødvendig der, og modellen sier det lønner seg å vente til toppen
  if (r.hill && r.hillUse) {
    const h = r.hillUse, waitBetter = r.hill.hold.wkj - r.hill.fall.wkj > 0.05, waste = h.wkj - (h.idealWkj ?? 0);
    if (waitBetter && h.wkj > 0.5 && waste > 0.3) {
      const cp = r.ideal?.rider.cp ?? null;
      const eqs = cp !== null && h.maxW !== null && h.maxW > cp + 20 ? `, tilsvarer ca ${((waste * 1000) / (h.maxW - cp)).toFixed(1)} s på ${Math.round(h.maxW)} W` : '';
      out.push(`Du brukte ${waste.toFixed(1)} kJ mer over terskel i stigningen inn mot sving 3 (${Math.round(h.from)}–${Math.round(h.to)} m før start/mål) enn nødvendig${eqs}, uten at det ga noe igjen. Det lønner seg å holde jevn innsats opp bakken og øke etter toppen.`);
    }
  }
  const vm = r.valueMap?.filter((v) => v.hsPerKJ !== null && v.fromX <= 150) ?? [];
  if (vm.length > 3) {
    const hi = vm.reduce((m, v) => (v.hsPerKJ! > m.hsPerKJ! ? v : m));
    const lo = vm.reduce((m, v) => (v.hsPerKJ! < m.hsPerKJ! ? v : m));
    // «40–30 m før start/mål», «0–10 m inn i 200m», «5 m før til 5 m etter start/mål»
    const rng = (a: number, b: number) => (b >= 0 ? `${Math.round(a)}–${Math.round(b)} m før start/mål` : a <= 0.5 ? `${Math.round(-a)}–${Math.round(-b)} m inn i 200m` : `${Math.round(a)} m før til ${Math.round(-b)} m etter start/mål`);
    out.push(`Energi gir mest igjen ${rng(hi.fromX, hi.toX)} (${r.placeAt((hi.fromX + hi.toX) / 2)}): 1 kJ ekstra der gir ca ${hi.hsPerKJ!.toFixed(0)} hundredeler raskere 200. Minst ${rng(lo.fromX, lo.toX)} (${r.placeAt((lo.fromX + lo.toX) / 2)}): ca ${lo.hsPerKJ!.toFixed(0)} hundredel${Math.round(lo.hsPerKJ!) === 1 ? '' : 'er'}.`);
  }
  return out;
}

const clamp100 = (x: number) => Math.round(Math.max(0, Math.min(100, x)));

/** Seks mål mot ideell innsats, og en kort tekst. */
function scoreF200(r: F200Report, ideal: IdealResult, w0: number, last: Rise | null, rises: Rise[], usedUntil: (x: number) => number) {
  const fmt = (x: number) => x.toFixed(1);
  const sc: Score[] = [];
  // 0. Fart ved start/mål: resultatet av tilløpet, mot det høyeste modellen kan nå med dine beste wattsnitt. Dobbel vekt.
  const vLine = ideal.targetKmh, vMax = Math.max(ideal.maxEntryKmh, vLine);
  sc.push({ key: 'line', label: 'Fart ved start/mål', weight: 2, value: clamp100(100 - (100 * (vMax - vLine)) / (0.08 * vMax)),
    actual: `${fmt(vLine)} km/t`, perfect: `${fmt(vMax)} km/t`,
    note: 'Farten over start/mål er det tilløpet skal gi. Mot den høyeste farten modellen kan nå med dine beste wattsnitt i treningen (8 % under gir 0). Teller dobbelt.' });
  // 1. Billig tilløp: W′ brukt før hoppunktet med ideell innsats, mot ideell innsats (terskel og opptrapping)
  const early = usedUntil(ideal.jumpX), idealEarly = idealUsedAt(ideal, ideal.jumpX);
  sc.push({ key: 'cheap', label: 'Effektivt tilløp', value: clamp100(100 - (100 * Math.max(0, early - idealEarly)) / (0.4 * w0)),
    actual: `${fmt(early)} kJ W′ før ${Math.round(ideal.jumpX)} m`, perfect: `${fmt(idealEarly)} kJ (${ideal.windW > ideal.rider.cp + 5 ? `terskel og ${ideal.windRamp ? 'stigende ' : ''}opptrapping til ${Math.round(ideal.windW)} W` : 'terskelwatt'})`,
    note: `W′ brukt før hoppunktet med ideell innsats, ${Math.round(ideal.jumpX)} m før start/mål (toppen). Høyden tas billig, med opptrapping før bakken.` });
  // Hopplengde: tid i full innsats før start/mål mot ideell innsats
  const jl = Math.max(0, ideal.actualJumpS - ideal.jumpS);
  sc.push({ key: 'jump', label: 'Full gass før start/mål', value: clamp100(100 - (100 * jl) / 8),
    actual: `${fmt(ideal.actualJumpS)} s i full innsats før start/mål`, perfect: `${fmt(ideal.jumpS)} s`,
    note: 'Sprintwatt faller med tiden i full innsats. Hvert sekund før start/mål koster watt på 200m.' });
  // 2. W′ før start/mål mot ideell innsats med samme fart
  const before = r.wkjApproach ?? 0;
  const excess = Math.max(0, before - ideal.wkjBefore);
  sc.push({ key: 'before', label: 'W′bal ved start/mål', value: clamp100(100 - (100 * excess) / (0.4 * w0)),
    actual: `${fmt(before)} kJ`, perfect: `${fmt(ideal.wkjBefore)} kJ`,
    note: 'Samme fart ved start/mål kan kjøpes billigere. Overskuddet mangler på 200m.' });
  // 3. Bortkastet fart: W′ i fartsøkninger som ble tapt igjen før det siste hoppet
  const wasted = rises.slice(0, -1).reduce((a, x) => a + (x.wkj ?? 0), 0);
  sc.push({ key: 'waste', label: 'Ingen tapt innsats', value: clamp100(100 - (100 * wasted) / (0.25 * w0)),
    actual: `${fmt(wasted)} kJ i ${Math.max(0, rises.length - 1)} tidligere økninger`, perfect: '0 kJ',
    note: 'Fart som bygges og tapes igjen før dykket koster W′ uten å gi fart ved start/mål.' });
  // 4. Fartstap etter toppen: hvor mye fart du mister fra toppfarten til mål, mot ideell innsats (toppens sted er for flatt til å brukes)
  const iTopV = Math.max(...ideal.pts.map((q) => q.v)) * 3.6;
  const iEndV = ideal.pts[ideal.pts.length - 1].v * 3.6;
  const idealLossPct = iTopV > 0 ? (100 * (iTopV - iEndV)) / iTopV : 0;
  const lossPct = r.topKmh !== null && r.exitKmh !== null && r.topKmh > 0 ? (100 * (r.topKmh - r.exitKmh)) / r.topKmh : null;
  sc.push({ key: 'top', label: 'Fall fra toppfart', value: lossPct === null ? 0 : clamp100(100 - (100 * Math.max(0, lossPct - idealLossPct)) / 4),
    actual: lossPct === null ? '–' : `${lossPct.toFixed(1)} % ned fra toppfart til mål`, perfect: `${idealLossPct.toFixed(1)} %`,
    note: 'Hvor mye farten faller fra toppfarten til mål, mot din ideelle F200. Lavere er bedre.' });
  // 5. Holde farten gjennom 200 (fall fra streken til mål; økning teller som ideell innsats)
  const drop = r.dropPct ?? 0;
  sc.push({ key: 'hold', label: 'Tempo gjennom 200m', value: clamp100(100 - ((drop - 3) / 12) * 100),
    actual: drop >= 0 ? `−${fmt(drop)} %` : `+${fmt(-drop)} % (økte)`, perfect: 'under 3 % fall',
    note: 'Fart fra start/mål til mål. Lite fall betyr at det var krefter igjen.' });
  // 7. Tømt på 200m: snittwatt mot kapasiteten etter like lang tid i full innsats
  if (r.capacityPct !== null) sc.push({ key: 'empty', label: 'Anaerob kapasitet brukt', value: clamp100(r.capacityPct),
    actual: `${Math.round(r.avgW ?? 0)} W (${Math.round(r.capacityPct)} %)`, perfect: `${Math.round(r.capacityW ?? 0)} W`,
    note: 'Snittwatt på 200m mot det du har vist du klarer (beste snitt 1–15 s i treningen) etter like lang tid i full innsats. Under 100 % betyr krefter igjen.' });
  // 6. Andel av W′ brukt på 200m mot ideell innsats
  const fly = r.wkjFlying ?? 0;
  const share = before + fly > 0 ? fly / (before + fly) : 0;
  const ishare = ideal.wkjBefore + ideal.wkjFlying > 0 ? ideal.wkjFlying / (ideal.wkjBefore + ideal.wkjFlying) : 0.5;
  sc.push({ key: 'share', label: 'W′ brukt på 200m', value: clamp100((100 * share) / Math.max(0.01, ishare)),
    actual: `${Math.round(share * 100)} % av W′ brukt`, perfect: `${Math.round(ishare * 100)} %`,
    note: 'Hvor stor del av W′ som går til den tidtatte 200m.' });
  r.scores = sc;
  const wsum = sc.reduce((a, x) => a + (x.weight ?? 1), 0);
  // Utførelse: hvor nær din ideelle F200 du kom, målt i tid. Da er hvert punkt i spideren vektet etter hva det faktisk
  // kostet i tid (via modellen), ikke likt. 0,6 s fra planen gir 0 %. Uten modellens tidsregnskap: snittet av punktene.
  const gap = r.losses ? Math.max(0, r.lapTime - r.losses.fromP2) : null;
  r.scoreTotal = gap !== null ? Math.round(clamp100(100 - (100 * gap) / 0.6)) : Math.round(sc.reduce((a, x) => a + x.value * (x.weight ?? 1), 0) / wsum);

  // Tekst
  const t: string[] = [];
  t.push(`Du brukte ${fmt(before)} kJ av W′ før start/mål og hadde ${fmt(ideal.targetKmh)} km/t ved start/mål. Samme fart kan ifølge modellen kjøpes for ca ${fmt(ideal.wkjBefore)} kJ: tilløp på terskelwatt (${Math.round(ideal.rider.cp)} W)${ideal.windW > ideal.rider.cp + 5 ? `, ${ideal.windRamp ? `stigende opptrapping fra terskel ${Math.round(ideal.windX)} m før start/mål til ca ${Math.round(ideal.windW)} W ved hoppet` : `opptrapping til ca ${Math.round(ideal.windW)} W fra ${Math.round(ideal.windX)} m før start/mål`}` : ''}, opp til vantet på langsiden bak, dykk ut av sving 4 (${ideal.profile.H.toFixed(1)} m), og hopp fra toppen ca ${Math.round(ideal.jumpX)} m før start/mål, i ${r.idealJumpPlace} (${fmt(ideal.jumpS)} s, snitt ca ${Math.round(ideal.jumpW)} W).`);
  if (ideal.topCad && r.topCadActual) t.push(`Kadens på toppen inn i sving 3: ${Math.round(r.topCadActual)} rpm, ideell innsats ${Math.round(ideal.topCad)} rpm (beste kadens for sprintwatt antatt ${Math.round(ideal.rider.cadOpt!)} rpm). ${r.topCadActual < ideal.topCad - 3 ? 'For lav kadens på toppen gjør hoppet tungt: bygg mer fart før bakken.' : 'Bra, kadensen var oppe før hoppet.'}`);
  if (before < ideal.wkjBefore - 0.2) t.push(`Du kjøpte farten billigere enn modellen (${fmt(before)} mot ${fmt(ideal.wkjBefore)} kJ). Tilløpet ditt var bedre enn modellens beste her.`);
  if (r.capacityPct !== null) t.push(`På 200m holdt du ${Math.round(r.avgW ?? 0)} W, ${Math.round(r.capacityPct)} % av det du klarer etter like lang tid i full innsats${r.capacityPct >= 99 ? ': du tømte deg' : r.capacityPct < 94 ? '. Det var krefter igjen' : ': nesten alt'}.`);
  if (ideal.targetCapped) t.push(`Modellen når ikke helt din fart ved start/mål (${fmt(ideal.entryKmh)} mot ${fmt(ideal.targetKmh)} km/t), så du er sterkere enn modellen antar. Tallene er usikre.`);
  const worst = [...r.splitsHalf].filter((x) => !x.flying && x.wkj !== null && x.idealWkj !== null).sort((a, b) => (b.wkj! - b.idealWkj!) - (a.wkj! - a.idealWkj!))[0];
  if (worst && worst.wkj! - worst.idealWkj! > 0.3)
    t.push(`Størst forskjell: ${Math.round(worst.fromM)}–${Math.round(Math.max(0, worst.toM))} m før start/mål (${worst.where}), ${fmt(worst.wkj!)} kJ mot ${fmt(worst.idealWkj!)} kJ ideell innsats.`);
  if (wasted > 0.5) t.push(`${fmt(wasted)} kJ gikk til fart som ble tapt igjen før dykket.`);
  t.push(`Du var i full innsats ${fmt(ideal.actualJumpS)} s før start/mål, mot ${fmt(ideal.jumpS)} s med ideell innsats.`);
  t.push(`Samlet: ${r.scoreTotal} % av ideell innsats.`);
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
  /** Snittpuls de siste 10 s før draget (bpm): pulsen inn. */
  hrStart: number | null;
  /** Snittpuls de siste 10 s av draget (bpm): pulsen ut. */
  hrEnd: number | null;
  /** Watt inn og ut: første hele runde etter akselerasjonen og siste runde. */
  wIn: number | null;
  wOut: number | null;
  /** Pausen før dette intervallet. */
  restBefore: number | null;
  /** Tider for hver halve runde (start/mål → 100 m-streken → start/mål), i rekkefølge, og den beste. Fra sykkeldata. */
  split100: number[] | null;
  /** 100 m-tidene er målt av tidtakingen (MyLaps), ikke anslått fra sykkeldata. */
  measured100: boolean;
  best100: number | null;
  /** Hver runde i draget. h1/h2 = start/mål → 100 m-streken og videre til start/mål (fra sykkeldata). */
  lapRows: { n: number; time: number; kmh: number; h1: number | null; h2: number | null; avgW: number | null; cad: number | null; hr: number | null }[];
}

/** Halve runder: tiden fra start/mål til 100 m-streken og videre til start/mål, regnet fra distansen i sykkeldataene. */
function halfLaps(v: BlockView, lapFrom: number, lapTo: number, trackLength: number): number[] | null {
  const p = v.block.passings, half = trackLength / 2, out: number[] = [];
  // Målt: 100 m-passeringen fra tidtakingen (MyLaps). Ellers anslått fra distansen på sykkelen.
  const mids = v.block.mids;
  if (mids && trackLength === 200) {
    for (let k = lapFrom; k <= lapTo && k + 1 < p.length; k++) {
      const m = mids[k];
      if (m == null) return null;
      out.push(m - p[k], p[k + 1] - m);
    }
    return out.length ? out : null;
  }
  if (!v.hasRide || !v.lapDist) return null;
  for (let k = lapFrom; k <= lapTo && k + 1 < p.length; k++) {
    let lo = p[k], hi = p[k + 1];
    if (!(v.lapDist[k] > 0)) return null;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const q = v.positionAt(mid);
      if (q.lap === k + 1 && q.meters < half) lo = mid; else hi = mid;
    }
    const tm = (lo + hi) / 2;
    out.push(tm - p[k], p[k + 1] - tm);
  }
  return out.length ? out : null;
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
    // Første runde er akselerasjonen opp i fart (høy watt, tregere tid): holdes utenfor sammenligningen av første og siste del
    const skip = lt.length >= 5 ? 1 : 0;
    const third = Math.max(1, Math.floor((lt.length - skip) / 3));
    const spd = (xs: number[]) => (trackLength * xs.length) / xs.reduce((a, b) => a + b, 0) * 3.6;
    const p = v.block.passings;
    const firstW = mean(v.power[0], p[s.lapFrom + skip], p[s.lapFrom + skip + third]);
    const lastW = mean(v.power[0], p[s.lapTo + 1 - third], p[s.lapTo + 1]);
    const idx = all.indexOf(s);
    const prev = idx > 0 ? all[idx - 1] : null;
    return {
      segment: s, duration: dur, laps: lt.length,
      avgW: mean(v.power[0], s.t0, s.t1),
      kmh: spd(lt),
      lapCv: cv(lt.slice(skip)) * 100,
      fadeKmh: ((spd(lt.slice(-third)) - spd(lt.slice(skip, skip + third))) / spd(lt.slice(skip, skip + third))) * 100,
      fadeW: firstW && lastW ? ((lastW - firstW) / firstW) * 100 : null,
      avgHr: hrSimulated ? null : mean(v.hr[0], s.t0, s.t1),
      hrStart: hrSimulated || !v.hr[0] ? null : mean(v.hr[0], s.t0 - 10, s.t0),
      hrEnd: hrSimulated || !v.hr[0] ? null : mean(v.hr[0], s.t1 - 10, s.t1),
      wIn: v.power[0] && p[s.lapFrom + skip + 1] !== undefined ? mean(v.power[0], p[s.lapFrom + skip], p[s.lapFrom + skip + 1]) : null,
      wOut: v.power[0] ? mean(v.power[0], p[s.lapTo], p[s.lapTo + 1]) : null,
      restBefore: prev && prev.type === 'rest' && prev.block === s.block ? prev.t1 - prev.t0 : null,
      split100: halfLaps(v, s.lapFrom, s.lapTo, trackLength),
      measured100: !!v.block.mids && trackLength === 200,
      best100: null,
      lapRows: [],
    };
  });
  for (const r of rows) {
    r.best100 = r.split100 ? Math.min(...r.split100) : null;
    const v = views[r.segment.block], p = v.block.passings;
    for (let k = r.segment.lapFrom; k <= r.segment.lapTo && k + 1 < p.length; k++) {
      const i = k - r.segment.lapFrom, time = p[k + 1] - p[k];
      r.lapRows.push({
        n: i + 1, time, kmh: (trackLength / time) * 3.6,
        h1: r.split100?.[2 * i] ?? null, h2: r.split100?.[2 * i + 1] ?? null,
        avgW: v.power[0] ? mean(v.power[0], p[k], p[k + 1]) : null,
        cad: v.cadence[0] ? mean(v.cadence[0], p[k], p[k + 1]) : null,
        hr: hrSimulated || !v.hr[0] ? null : mean(v.hr[0], p[k], p[k + 1]),
      });
    }
  }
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
