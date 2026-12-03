import { RHO, ETA, G, ROT, CRR_DEFAULT, CAD_OPT_DEFAULT, TAU_F_DEFAULT } from './constants';
/**
 * Fysikkmodell av ideell innsats på F200 for denne rytteren: samme fart ved startstreken, så fersk som mulig på 200m.
 *
 * Bevegelseslikning langs svart strek, i steg på 0,5 m:
 *   m·v·dv/ds = η·P/v − ½·ρ·CdA·v² − Crr·m·g − m·g·dh/ds
 * - CdA (luftmotstand) anslås fra den tidtatte 200m, med snitt over hele 200m (watt henger 0,5–1 s etter farten,
 *   så sekund-for-sekund brukes ikke).
 * - Sprintwatt faller med tiden i full innsats, ikke med energien (sprint under 60 s er begrenset av mekanisk belastning,
 *   jf. kommentaren til PMC7966696, og eksponentielt fall etter under 3 s, Applied Sciences 2021):
 *     Pmaks(τ) = CP + (Pmax − CP) · e^(−τ/τf), τ = tid siden hoppet startet.
 * - Ideell innsats tilløp: terskelwatt, opp i banen mellom 0,65 og 0,45 runde før streken, dykk mellom 0,2 og 0,05 runde
 *   før (høyde H gir gratis fart). Hopp med full innsats (en andel k av Pmaks(τ)). Hoppunkt og k velges slik at farten
 *   ved streken blir den samme som i virkeligheten, og slik at 200m-tiden blir best.
 * - På 200m: faktisk watt, skalert med hvor fersk rytteren er: Pmaks(τ ideell innsats) / Pmaks(τ faktisk).
 *   Gevinsten i tid er forskjellen mellom to simuleringer av 200m (skalert og ikke), så feil i modellen slår mindre ut.
 * Tallene er modellanslag. De er best til å sammenligne forsøk og se hvor innsatsen bør komme.
 */

export interface Rider {
  massKg: number;
  cp: number;
  /** W′ (J). */
  w0: number;
  /** Målt toppwatt (W). */
  pmax: number;
  cdA: number;
  /** Tidskonstant for fall i sprintwatt (s). */
  tauF: number;
  /** Platå (s tretthet) før sprintwatten begynner å falle. 0 = faller fra første sekund. */
  /** Grensen for full innsats (W), felles for hele treningen. Standard: terskel + halve veien til toppwatt. */
  fullW?: number;
  tau0?: number;
  /** Meter per pedalomdreining (fastnav) og beste kadens for sprintwatt. Uten dem brukes ingen kadensgrense. */
  mpr?: number;
  cadOpt?: number;
  /**
   * Rytterens faktiske watt i tilløpet (x = meter før streken). Modellen kjører med den fram til opptrappingen,
   * så den ikke får fart «gratis» med terskelwatt rytteren ikke kjørte. Uten den: terskelwatt (CP).
   */
  baseAt?: (x: number) => number;
  /**
   * Hvor mye lengre vei rytteren kjørte per meter langs svart (rundelengde / 200 m) i tilløpet. Høyt i banen er veien lengre.
   * Uten den: 1 (svart strek hele veien).
   */
  stretchAt?: (x: number) => number;
  /** CdA før hoppet (oppvarming og opptrapping, sittende mer oppreist), tilpasset rytterens egen fart. Uten den: cdA. */
  cdaBase?: number;
  /** Rullemotstand tilpasset rytterens egne runder. Uten den: PHYS.crr. */
  crr?: number;
  /**
   * Der rytterens egen opptrapping startet (m før streken), og snittwatten rytteren holdt før det.
   * Modellen prøver både rytterens opptrapping og sin egne derfra (holdW, så egen opptrapping), og velger det som koster minst.
   */
  windFromX?: number;
  holdW?: number;
}

/**
 * Andel av sprintwatten du kan gi ved en kadens, når kraften faller lineært med kadensen
 * (Dorel mfl. 2005, Douglas mfl. 2021): P(c)/Pmaks = x·(2 − x), x = c / beste kadens.
 */
export function cadFactorAt(cad: number, cadOpt: number): number {
  const x = cad / cadOpt;
  return Math.max(0.15, Math.min(1, x * (2 - x)));
}
const cadFactor = (r: Rider, v: number) => (r.mpr && r.cadOpt ? cadFactorAt((v * 60) / r.mpr, r.cadOpt) : 1);

/**
 * Tilpasser watt mot kadens til det rytteren har vist: høyeste 1 s-watt per kadens (5 rpm-bøtter, over terskel),
 * mot P(c) = Ptopp · x·(2 − x), som en kurve over alle punktene. Beste kadens er foreløpig en typisk verdi (125 rpm).
 * Gir beste kadens, toppwatt der, og punktene som ble brukt.
 */
export function fitCadence(samples: { cadence: number | null; power: number | null }[], cp: number, cadOptSet?: number | null) {
  const bins = new Map<number, number>();
  for (const s of samples) {
    const c = s.cadence ?? 0, p = s.power ?? 0;
    if (c < 60 || p <= cp) continue;
    const k = Math.floor(c / 5) * 5 + 2.5;
    bins.set(k, Math.max(bins.get(k) ?? 0, p));
  }
  const pts = [...bins.entries()].map(([c, p]) => ({ c, p })).sort((a, b) => a.c - b.c);
  if (pts.length < 4) return null;
  // Beste kadens kan ikke bestemmes uten maksinnsatser både godt under og godt over toppen. Inntil da brukes
  // standardverdien (CAD_OPT_DEFAULT, se constants.ts). Høyden på kurven settes slik at
  // den ligger over alt rytteren har vist (punkter ved høy kadens kommer ofte sent i spurten, når rytteren er sliten).
  const cadOpt = cadOptSet ?? CAD_OPT_DEFAULT;
  const peak = Math.max(...pts.map((q) => q.p / cadFactorAt(q.c, cadOpt)));
  return { cadOpt, peak, points: pts, assumed: cadOptSet == null };
}

export { CAD_OPT_DEFAULT };

export const PHYS = { rho: RHO, crr: CRR_DEFAULT, eta: ETA, g: G, rot: ROT, tauF: TAU_F_DEFAULT };

/**
 * Tilpasser sprintmodellen til rytterens beste wattsnitt i treningen (1–15 s):
 * snitt over d s med full innsats = CP + A · τf/d · (1 − e^(−d/τf)), A = Pmax − CP.
 * mmp[d] = beste snitt over d sekunder. Gir Pmax og τf som aldri lover mer enn rytteren har vist.
 */
export function fitSprint(cp: number, mmp: number[]): { pmax: number; tauF: number } | null {
  const ds = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15].filter((d) => mmp[d] > cp);
  if (ds.length < 4) return null;
  let best: { pmax: number; tauF: number; err: number } | null = null;
  for (let tau = 3; tau <= 120; tau += 0.5) {
    // Gitt τf er A lineær: minste kvadrater
    const g = ds.map((d) => (tau / d) * (1 - Math.exp(-d / tau)));
    const y = ds.map((d) => mmp[d] - cp);
    const A = g.reduce((a, gi, i) => a + gi * y[i], 0) / g.reduce((a, gi) => a + gi * gi, 0);
    const err = g.reduce((a, gi, i) => a + (A * gi - y[i]) ** 2, 0);
    if (!best || err < best.err) best = { pmax: cp + A, tauF: tau, err };
  }
  return best ? { pmax: best.pmax, tauF: best.tauF } : null;
}

/**
 * Sprintkurven fra én F200: Pmaks(τ) = CP + (Ptopp − CP)·e^(−max(0, τ − τ0)/τf).
 * pts = (tretthet τ, watt justert for kadens) fra hoppet til mål. Ptopp og τ0 er den høyeste watten og trettheten der
 * (før den stiger watten fordi rytteren trår seg opp, ikke fordi kapasiteten er lavere). τf tilpasses fallet etter toppen
 * med minste kvadrater, så kurven viser det rytteren typisk holder, og virker med bare én F200.
 */
export function fitSprintEnvelope(cp: number, pts: { tau: number; p: number }[]): { pmax: number; tauF: number; tau0: number } | null {
  if (pts.length < 6) return null;
  const top = pts.reduce((a, b) => (b.p > a.p ? b : a));
  if (top.p < cp + 100) return null;
  // Fallet etter toppen: minste kvadrater (det rytteren typisk holder i full innsats, ikke enkeltsekundene på topp)
  const after = pts.filter((x) => x.tau > top.tau + 0.25);
  if (after.length < 3) return null;
  let tf = 5, err = Infinity;
  for (let f = 5; f <= 60; f += 0.25) {
    let e = 0;
    for (const x of after) e += (cp + (top.p - cp) * Math.exp(-(x.tau - top.tau) / f) - x.p) ** 2;
    if (e < err) { err = e; tf = f; }
  }
  return { pmax: top.p, tauF: tf, tau0: top.tau };
}

/** Beste snitt (W) over d = 0..maxD sekunder fra 1 Hz-watt. */
export function meanMax(power: number[], maxD = 30): number[] {
  const out = new Array(maxD + 1).fill(0);
  for (let d = 1; d <= maxD; d++) {
    let sum = 0, best = 0;
    for (let i = 0; i < power.length; i++) { sum += power[i]; if (i >= d) sum -= power[i - d]; if (i >= d - 1 && sum / d > best) best = sum / d; }
    out[d] = best;
  }
  return out;
}

/** Høyeste watt etter τ s i full innsats. */
/**
 * Hvor mye ett sekund ved watt p sliter på sprinten, mot ett sekund i full innsats (0–1).
 * 0 ved terskel, 1 ved grensen for full innsats (terskel + halve veien til toppwatt), og kvadratisk imellom:
 * 500 W teller lite, 770 W nesten fullt.
 */
export function fatigueWeight(r: Pick<Rider, 'cp' | 'pmax' | 'fullW'>, p: number): number {
  const fullW = r.fullW ?? r.cp + 0.5 * (r.pmax - r.cp);
  if (p >= fullW) return 1;
  if (p <= r.cp) return 0;
  const f = (p - r.cp) / (fullW - r.cp);
  return f * f;
}

export function pCap(r: Rider, tau: number): number {
  return r.cp + (r.pmax - r.cp) * Math.exp(-Math.max(0, tau - (r.tau0 ?? 0)) / r.tauF);
}

export interface SimPoint {
  /** Meter før startstreken (negativ = inne i 200). */
  x: number;
  /** m/s */
  v: number;
  p: number;
  /** W′ brukt så langt (J). */
  used: number;
  /** All energi så langt (J), også under terskel. */
  tot: number;
}

export interface IdealResult {
  rider: Rider;
  profile: Profile;
  /** Opptrapping: watt og fra hvor (m før streken). Stigende = fra terskel til windW ved hoppet. */
  windW: number;
  windX: number;
  windRamp: boolean;
  /** true = modellens egen opptrapping fra der din startet, false = din opptrapping beholdt. */
  windOwn: boolean;
  /** Hoppunkt (m før streken), tid fra hopp til streken (s), snittwatt i hoppet og andel av full innsats. */
  jumpX: number;
  jumpS: number;
  jumpW: number;
  jumpK: number;
  /** Faktisk tid i full innsats før streken (s). */
  actualJumpS: number;
  /** Tretthet ved streken (s regnet som full innsats), din og med ideell innsats. */
  actualDoseS: number;
  doseS: number;
  /** Fart ved streken (km/t), samme som i virkeligheten (eller det modellen klarer, se targetCapped). */
  entryKmh: number;
  /** Kadens (rpm) på toppen med ideell innsats, når meter per tråkk er kjent. */
  topCad: number | null;
  /** Høyeste fart ved streken modellen kan nå med dine beste wattsnitt (km/t). */
  maxEntryKmh: number;
  /** Faktisk fart ved streken (km/t), og om modellen ikke klarte den. */
  targetKmh: number;
  targetCapped: boolean;
  /** W′ (kJ) brukt før streken og på 200 med ideell innsats. */
  wkjBefore: number;
  wkjFlying: number;
  /** Anslått tidsgevinst på 200 (s) og 200-tid. */
  gainS: number;
  /** Modellens tid for 200m slik du kjørte (samme innsats og fart inn), grunnlaget for gainS. */
  baseTime200: number;
  /** Rytterens innsats på 200m (andel av det rytteren kunne gitt). */
  effort: number;
  time200: number;
  pts: SimPoint[];
}

/**
 * Høydeprofil for tilløpet, i meter før startstreken (x). Følger svingene, ikke andeler av runden:
 * opp fra midt på langsiden bak (upFrom) til toppen et stykke inn i sving 3 (upTo), ved vantet gjennom sving 3–4,
 * og dykk ut av sving 4 (diveFrom) ned til svart før streken (diveTo). H = høyde (m) ved vantet der dykket starter.
 */
export interface Profile {
  upFrom: number; upTo: number; diveFrom: number; diveTo: number; H: number;
  /** Ut av sving 4 (m før streken): senest full gass her. */
  bendOut?: number;
  /** Rytterens egen høyde (m, loddrett) før bakken i siste runde, etter meter før streken. Uten den: svart (0). */
  pre?: (x: number) => number;
}

/**
 * Lager profilen fra banegeometrien. Gjelder baner der den tidtatte 200m starter på start/mål (som Asker).
 * På en 250 m-bane starter 200m ved 200 m-streken, 50 m etter start/mål, og profilen må forskyves.
 */
export function f200Profile(c: { length: number; straight: number; finishAt: number }, R: number, H: number): Profile {
  const L = c.length, S = c.straight, bend = Math.PI * R;
  const mod = (m: number) => ((m % L) + L) % L;
  // Meter etter start/mål der sving 3 starter (langsiden bak slutter)
  const b3 = mod(2 * S + bend - c.finishAt);
  const xOf = (m: number) => L - mod(m);
  return {
    upFrom: xOf(b3 - S / 2),        // midt på langsiden bak
    upTo: xOf(b3 + 0.25 * bend),    // oppe ved vantet inn i sving 3
    diveFrom: xOf(b3 + 0.7 * bend), // ut av sving 4
    diveTo: 5,                      // på svart like før streken
    bendOut: xOf(b3 + bend),        // ut av sving 4
    H,
  };
}

export function heightAt(x: number, pr: Profile): number {
  const { upFrom, upTo, diveFrom, diveTo, H } = pr;
  if (x < diveTo) return 0;
  if (x > upFrom) return pr.pre ? pr.pre(x) : 0;
  // Bakken: fra der rytteren lå ved upFrom, opp til vantet
  const h0 = pr.pre ? Math.min(H, pr.pre(upFrom)) : 0;
  if (x > upTo) return h0 + ((H - h0) * (upFrom - x)) / (upFrom - upTo);
  if (x > diveFrom) return H;
  return (H * (x - diveTo)) / (diveFrom - diveTo);
}

/** Ett steg i bevegelseslikningen. */
function step(r: Rider, v: number, p: number, dh: number, ds: number, cda = r.cdA): number {
  const { rho, eta, g, rot } = PHYS;
  const crr = r.crr ?? PHYS.crr;
  const m = r.massKg;
  const f = (eta * p) / v - 0.5 * rho * cda * v * v - crr * m * g - (m * g * dh) / ds;
  return Math.max(1, v + (f / (m * rot * v)) * ds);
}

/**
 * Tilløpet fra x0 til streken: terskelwatt, opptrapping med pW fra en halv runde før bakken til hoppet,
 * så k · Pmaks(τ) fra jumpX (τ telles bare i hoppet, opptrappingen er under full innsats).
 */
/** Hvor raskt rytteren kan endre watt (s): ingen går fra terskel til full sprint på et øyeblikk. */
const P_LAG = 0.7;

/** Tilstand i tilløpet, for å starte en simulering midt i (felles start er lik for alle valg). */
interface ApState { x: number; v: number; used: number; tau: number; work: number; tot: number; pa: number; full: number }

function approach(r: Rider, pr: Profile, x0: number, v0: number, jumpX: number, k: number, keep: boolean, pW = r.cp, windX = Infinity, ramp = false, own = false, from?: ApState, trace?: ApState[]) {
  const ds = 0.5;
  // own: modellens egen opptrapping fra der rytteren startet sin (rytterens watt før det, holdW etter)
  const base = (xx: number) => (own && r.windFromX !== undefined && xx <= r.windFromX ? r.holdW ?? r.cp : r.baseAt ? r.baseAt(xx) : r.cp);
  let x = x0, v = Math.max(1, v0), used = 0, tau = 0, work = 0, tot = 0, pa = base(x0), full = 0;
  if (from) ({ x, v, used, tau, work, tot, pa, full } = from);
  /** Grensen for full innsats: terskel + halve veien til toppwatt (samme som for rytterens faktiske hopp). */
  const fullW = r.fullW ?? r.cp + 0.5 * (r.pmax - r.cp);
  const pts: SimPoint[] = [];
  while (x > 0) {
    const jump = x <= jumpX;
    // Opptrapping: jevn watt, eller stigende fra terskel ved windX til pW ved hoppet
    const pWind = ramp && windX > jumpX ? r.cp + ((pW - r.cp) * (windX - x)) / (windX - jumpX) : pW;
    const f = cadFactor(r, v);
    const target = jump ? Math.max(r.cp, k * pCap(r, tau) * f) : x <= windX ? Math.max(base(x), Math.min(pWind, r.pmax * f)) : base(x);
    // Faktisk vei for denne meteren langs svart (lengre høyt i banen)
    const dsr = ds * (r.stretchAt ? r.stretchAt(x) : 1);
    const dt = dsr / v;
    // Watten følger målet med litt forsinkelse (P_LAG), som når en rytter trår seg opp
    pa += (target - pa) * Math.min(1, dt / P_LAG);
    const p = pa;
    // Tretthet i sprinten: full innsats teller fullt, watt mellom terskel og full innsats teller delvis (se fatigueWeight).
    // Ellers kan modellen ligge like under grensen lenge uten at det koster noe.
    if (jump || p >= fullW) { tau += dt; work += p * dt; full += dt; }
    else tau += dt * fatigueWeight(r, p);
    if (p > r.cp) used += (p - r.cp) * dt;
    tot += p * dt;
    v = step(r, v, p, heightAt(x - ds, pr) - heightAt(x, pr), dsr, jump ? r.cdA : r.cdaBase ?? r.cdA);
    x -= ds;
    if (keep) pts.push({ x, v, p, used, tot });
    if (trace) trace.push({ x, v, used, tau, work, tot, pa, full });
  }
  return { v, used, tau, full, avgW: full > 0 ? work / full : r.cp, pts, pLast: pa, tot };
}

/** 200m med faktisk watt (som rytteren kjørte). Brukes for å finne hvor lenge 200m varte. */
export function flyingActual(r: Rider, L: number, v0: number, powerAt: (t: number) => number) {
  const ds = 0.5;
  let x = 0, v = v0, t = 0;
  while (x > -L) { const dt = ds / v; v = step(r, v, Math.max(0, powerAt(t)), 0, ds); t += dt; x -= ds; }
  return t;
}

/**
 * 200m fra streken med fart v0. Watt = innsats · Pmaks(τ) · kadensfaktor, der τ er tid i full innsats
 * (tauLine ved streken). Innsatsen er rytterens snittinnsats på 200m, så kurven er jevn og faller med trettheten.
 */
function flying(r: Rider, L: number, v0: number, effort: number, tauLine: number, usedStart: number, keep: boolean, p0: number, totStart = 0) {
  const ds = 0.5;
  let x = 0, v = v0, t = 0, used = usedStart, pa = p0, tot = totStart;
  const pts: SimPoint[] = [];
  while (x > -L) {
    const target = Math.min(r.pmax * cadFactor(r, v), effort * pCap(r, tauLine + t) * cadFactor(r, v));
    const dt = ds / v;
    pa += (target - pa) * Math.min(1, dt / P_LAG);
    const p = pa;
    if (p > r.cp) used += (p - r.cp) * dt;
    tot += p * dt;
    v = step(r, v, p, 0, ds);
    t += dt;
    x -= ds;
    if (keep) pts.push({ x, v, p, used, tot });
  }
  return { t, used, pts };
}

/**
 * Spiller av faktisk watt (som funksjon av tid fra start av tilløpet) gjennom modellens tilløp. Gir fart ved streken (m/s).
 * Brukes til å kalibrere modellen mot det rytteren faktisk fikk ut av watten sin.
 */
export function replayApproach(r: Rider, pr: Profile, x0: number, v0: number, powerAt: (t: number) => number, cdaFactor = 1): number {
  const rr = { ...r, cdA: r.cdA * cdaFactor };
  const ds = 0.5;
  let x = x0, v = Math.max(1, v0), t = 0;
  while (x > 0) {
    const p = Math.max(0, powerAt(t));
    const dt = ds / v;
    v = step(rr, v, p, heightAt(x - ds, pr) - heightAt(x, pr), ds);
    t += dt;
    x -= ds;
  }
  return v;
}

/**
 * Ideell innsats med samme fart ved streken.
 * x0, v0: start av tilløpet (m før streken, m/s). targetV: faktisk fart ved streken (m/s).
 * powerAt: faktisk watt på 200m, som funksjon av tid etter streken.
 * actualJumpS: hvor lenge rytteren faktisk hadde vært i full innsats ved streken (s).
 */
export function idealF200(r: Rider, L: number, pr: Profile, x0: number, v0: number, targetV: number, powerAt: (t: number) => number, actualJumpS: number, actualCadF: (t: number) => number = () => 1, budget?: number, actualFullS?: number): IdealResult | null {
  // actualJumpS er trettheten ved streken (s som full innsats); actualFullS er sekundene i full gass (til teksten)
  // Rytterens snittinnsats på 200m: faktisk watt delt på det rytteren kunne gitt (tretthet og kadens)
  const T = flyingActual(r, L, targetV, powerAt);
  let es = 0, en = 0;
  for (let t = 0; t <= T; t += 0.1) { es += powerAt(t) / (pCap(r, actualJumpS + t) * Math.max(0.15, actualCadF(t))); en++; }
  const effort = Math.max(0.3, Math.min(1, en ? es / en : 1));
  // Samme innsats, men med tiden i full innsats rytteren faktisk hadde ved streken
  const base = flying(r, L, targetV, effort, actualJumpS, 0, false, powerAt(0));
  // Hoppet starter fra toppen: tidligst når høyden er tatt (upTo), aldri i bakken opp.
  // Opptrapping fra en halv runde før bakken, med watt under full innsats (CP til halvveis mot Pmax).
  // Full gass tidligst på toppen og senest ut av sving 4 (alle sylindre ut av svingen)
  const hiX = Math.min(x0, pr.upTo), loX = Math.min(hiX, Math.max(0, pr.bendOut ?? pr.diveTo));
  // Opptrappingen kan starte fra en halv runde før bakken til toppen
  // Opptrappingen kan starte fra en hel runde før bakken (lang og jevn) til toppen
  const windStarts = [...new Set([pr.upFrom + L, pr.upFrom + (3 * L) / 4, pr.upFrom + L / 2, pr.upFrom + L / 4, pr.upFrom, (pr.upFrom + pr.upTo) / 2, pr.upTo, ...(r.windFromX !== undefined ? [r.windFromX] : [])].map((x) => Math.min(x0, x)))].sort((a, b) => b - a);
  const windX0 = windStarts[0];
  const wMax = r.fullW ?? r.cp + 0.5 * (r.pmax - r.cp);
  // Rytterens egen opptrapping, og modellens egen fra samme sted (når den er kjent)
  const owns = r.windFromX !== undefined ? [false, true] : [false];
  type Best = { jumpX: number; k: number; pW: number; wX: number; ramp: boolean; own: boolean; used: number };
  let best: Best | null = null;
  // Opptrappingswatt fra terskel til wMax i steg på 25 W, med wMax selv (den høyeste farten bruker den)
  const pWs: number[] = [];
  for (let pw = r.cp; pw < wMax - 1e-6; pw += 25) pWs.push(pw);
  pWs.push(wMax);
  const search = (tv: number) => {
    for (const own of owns) for (const ramp of [false, true]) for (const windX of windStarts) for (const pW of pWs) {
      // Uten opptrapping (terskelwatt og ingen egen watt i tilløpet) spiller startpunktet ingen rolle
      if (!r.baseAt && pW === r.cp && (windX !== windX0 || ramp)) continue;
      // Egen opptrapping kan ikke starte før rytterens (før det følger modellen rytteren)
      if (own && windX > r.windFromX! + 1e-6) continue;
      for (let jx = loX; jx <= hiX; jx += 5) {
        if (approach(r, pr, x0, v0, jx, 1, false, pW, windX, ramp, own).v < tv) continue;
        // Andel av full innsats som gir riktig fart ved streken (halvering)
        let a = 0, b = 1;
        for (let i = 0; i < 18; i++) {
          const mid = (a + b) / 2;
          if (approach(r, pr, x0, v0, jx, mid, false, pW, windX, ramp, own).v < tv) a = mid; else b = mid;
        }
        const ap = approach(r, pr, x0, v0, jx, b, false, pW, windX, ramp, own);
        // Minst mulig W′ før streken. Ved likt: kortest hopp (ferskest på 200m).
        if (!best || ap.used < best.used - 50 || (Math.abs(ap.used - best.used) <= 50 && jx < best.jumpX)) best = { jumpX: jx, k: b, pW, wX: windX, ramp, own, used: ap.used };
      }
    }
  };
  // Høyeste fart modellen kan nå ved streken (full innsats fra toppen, sterkeste opptrapping)
  let vmax = 0;
  for (let jx = loX; jx <= hiX; jx += 5) vmax = Math.max(vmax, approach(r, pr, x0, v0, jx, 1, false, wMax, windX0).v);
  /**
   * Med budsjett: samme W′ før streken som rytteren brukte. For hver opptrapping og hvert hoppunkt: mest mulig innsats
   * innenfor budsjettet, så raskest 200m (fart inn mot hvor fersk man er). Modellen velger altså selv farten inn.
   */
  let bestT = Infinity;
  if (budget !== undefined && budget > 0) {
    // Felles start: til opptrappingen og hoppet er watten bare grunnwatten, så den delen regnes én gang per own
    const traces = new Map<boolean, ApState[]>();
    for (const own of owns) { const tr: ApState[] = []; approach(r, pr, x0, v0, -1, 1, false, r.cp, -Infinity, false, own, undefined, tr); traces.set(own, tr); }
    const startAt = (own: boolean, xs: number): ApState | undefined => {
      const tr = traces.get(own)!;
      let st: ApState | undefined;
      for (const q of tr) { if (q.x <= xs) break; st = q; }
      return st;
    };
    const sim = (jx: number, kk: number, pW: number, windX: number, ramp: boolean, own: boolean) =>
      approach(r, pr, x0, v0, jx, kk, false, pW, windX, ramp, own, startAt(own, Math.max(windX, jx) + 1));
    const pWb: number[] = [];
    for (let pw = r.cp; pw < wMax - 1e-6; pw += 50) pWb.push(pw);
    pWb.push(wMax);
    for (const own of owns) for (const ramp of [false, true]) for (const windX of windStarts) for (const pW of pWb) {
      if (!r.baseAt && pW === r.cp && (windX !== windX0 || ramp)) continue;
      if (own && windX > r.windFromX! + 1e-6) continue;
      for (let jx = loX; jx <= hiX; jx += 10) {
        if (sim(jx, 0, pW, windX, ramp, own).used > budget) continue;
        let a = 0, b = 1;
        if (sim(jx, 1, pW, windX, ramp, own).used > budget)
          for (let i = 0; i < 11; i++) { const mid = (a + b) / 2; if (sim(jx, mid, pW, windX, ramp, own).used > budget) b = mid; else a = mid; }
        else a = 1;
        const ap = sim(jx, a, pW, windX, ramp, own);
        const fl = flying(r, L, ap.v, effort, ap.tau, ap.used, false, ap.pLast, ap.tot);
        if (fl.t < bestT - 1e-4) { bestT = fl.t; best = { jumpX: jx, k: a, pW, wX: windX, ramp, own, used: ap.used }; }
      }
    }
  }
  if (!best) search(targetV);
  // Når modellen ikke når den faktiske farten: bruk det høyeste den klarer, og si fra
  const want = targetV;
  let capped = false;
  if (!best) {
    targetV = vmax * 0.998;
    capped = true;
    search(targetV);
  }
  if (!best) return null;
  const bb: Best = best;
  const ap = approach(r, pr, x0, v0, bb.jumpX, bb.k, true, bb.pW, bb.wX, bb.ramp, bb.own);
  const fl = flying(r, L, ap.v, effort, ap.tau, ap.used, true, ap.pLast, ap.tot);
  return {
    rider: r, profile: pr, windW: bb.pW, windX: bb.wX, windRamp: bb.ramp, windOwn: bb.own, jumpX: bb.jumpX, jumpS: ap.full, jumpW: ap.avgW, jumpK: bb.k, actualJumpS: actualFullS ?? actualJumpS, actualDoseS: actualJumpS, doseS: ap.tau,
    topCad: r.mpr ? ((ap.pts.find((q) => q.x <= pr.upTo)?.v ?? 0) * 60) / r.mpr : null,
    entryKmh: ap.v * 3.6, maxEntryKmh: vmax * 3.6, targetKmh: want * 3.6, targetCapped: capped, wkjBefore: ap.used / 1000, wkjFlying: (fl.used - ap.used) / 1000,
    gainS: Math.max(0, base.t - fl.t), time200: fl.t, baseTime200: base.t, effort,
    pts: [...ap.pts, ...fl.pts],
  };
}

/**
 * Sammenligner to måter å ta bakken opp på, for samme fart ved streken:
 * (fall) vente med full gass til toppen av bakken er tatt (den vanlige utførelsen med ideell innsats),
 * (hold) kunne starte full gass allerede ved foten av bakken og gjennom den. Holde farten opp bakken uten full gass
 * går ikke: det krever langt mer enn maksimal sprintwatt.
 * Begge velger best mulig opptrapping og hoppunkt. Gir W′ brukt før streken (kJ) og fartskurve.
 */
export interface HillCase { wkj: number; jumpX: number; pts: { x: number; kmh: number }[]; /** Fart ved start av dykket (km/t). */ diveKmh: number | null }
export function hillCompare(r: Rider, L: number, pr: Profile, x0: number, v0: number, targetV: number): { fall: HillCase; hold: HillCase; w140: HillCase | null } | null {
  // Full gass tidligst på toppen og senest ut av sving 4 (alle sylindre ut av svingen)
  const hiX = Math.min(x0, pr.upTo), loX = Math.min(hiX, Math.max(0, pr.bendOut ?? pr.diveTo));
  const windStarts = [pr.upFrom + L / 2, pr.upFrom + L / 4, pr.upFrom, (pr.upFrom + pr.upTo) / 2, pr.upTo].map((x) => Math.min(x0, x));
  const wMax = r.fullW ?? r.cp + 0.5 * (r.pmax - r.cp);
  // Felles start fram til opptrappingen og hoppet regnes én gang (grunnwatten er lik for alle valg)
  const trace: ApState[] = [];
  approach(r, pr, x0, v0, -1, 1, false, r.cp, -Infinity, false, false, undefined, trace);
  const startAt = (xs: number): ApState | undefined => { let st: ApState | undefined; for (const q of trace) { if (q.x <= xs) break; st = q; } return st; };
  const sim = (jx: number, kk: number, pW: number, windX: number, ramp: boolean) => approach(r, pr, x0, v0, jx, kk, false, pW, windX, ramp, false, startAt(Math.max(windX, jx) + 1));
  const pWs = [...Array.from({ length: Math.max(0, Math.ceil((wMax - r.cp) / 50 - 1e-9)) }, (_, i) => r.cp + i * 50), wMax];
  const solve = (hold: boolean, only140 = false): HillCase | null => {
    const ws = only140 ? [Math.min(x0, 140)] : windStarts;
    let best: { jx: number; k: number; pW: number; wX: number; ramp: boolean; used: number } | null = null;
    for (const ramp of [false, true]) for (const windX of ws) for (const pW of pWs) {
      if (pW === r.cp && (windX !== ws[0] || ramp)) continue;
      for (let jx = loX; jx <= (hold ? Math.min(x0, pr.upFrom + 30) : hiX); jx += 10) {
        if (sim(jx, 1, pW, windX, ramp).v < targetV) continue;
        let a = 0, b = 1;
        for (let i = 0; i < 12; i++) {
          const mid = (a + b) / 2;
          if (sim(jx, mid, pW, windX, ramp).v < targetV) a = mid; else b = mid;
        }
        const ap = sim(jx, b, pW, windX, ramp);
        if (!best || ap.used < best.used - 50) best = { jx, k: b, pW, wX: windX, ramp, used: ap.used };
      }
    }
    if (!best) return null;
    const ap = approach(r, pr, x0, v0, best.jx, best.k, true, best.pW, best.wX, best.ramp);
    const dq = ap.pts.find((q) => q.x <= pr.diveFrom);
    return { wkj: ap.used / 1000, jumpX: best.jx, pts: ap.pts.map((q) => ({ x: q.x, kmh: q.v * 3.6 })), diveKmh: dq ? dq.v * 3.6 : null };
  };
  const fall = solve(false), hold = solve(true), w140 = solve(false, true);
  return fall && hold ? { fall, hold, w140 } : null;
}

/** Hva en ekstra kJ er verdt i én strekning av tilløp og 200: hundredeler av 200m-tiden spart per kJ. */
export interface ValueSeg {
  /** Meter før startstreken (negativ = inne i 200). fromX > toX. */
  fromX: number;
  toX: number;
  hsPerKJ: number | null;
}

/**
 * Verdien av en ekstra kJ langs banen, rundt det rytteren faktisk gjorde.
 * Spiller av faktisk watt som funksjon av plass i banen (powerAtX, meter før streken), gjennom samme bevegelseslikning
 * som ideell innsats. Så legges 40 W til i én strekning om gangen, og tiden på 200m måles på nytt.
 * Svaret er hvor mange hundredeler en ekstra kJ gir akkurat der. Tallene er modellanslag og best til å sammenligne steder.
 * Det sier hvor en kJ er verdt mest, ikke hvor mye du orker å gi: sprintwatt faller med tiden i full innsats.
 */
export function kjValueMap(r: Rider, L: number, pr: Profile, x0: number, v0: number, powerAtX: (x: number) => number, segLen = 10): ValueSeg[] {
  const ds = 0.5, dW = 40;
  const run = (from: number, to: number) => {
    let x = x0, v = Math.max(1, v0), t200 = 0, tIn = 0;
    while (x > -L) {
      const inSeg = x <= from && x > to;
      const p = Math.max(0, powerAtX(x)) + (inSeg ? dW : 0);
      const dh = x > 0 ? heightAt(x - ds, pr) - heightAt(x, pr) : 0;
      const dt = ds / v;
      if (inSeg) tIn += dt;
      if (x <= 0) t200 += dt;
      v = step(r, v, p, dh, ds);
      x -= ds;
    }
    return { t200, tIn };
  };
  const base = run(Infinity, Infinity);
  const out: ValueSeg[] = [];
  for (let a = Math.floor(x0 / segLen) * segLen; a > -L; a -= segLen) {
    const b = a - segLen;
    const q = run(a, b);
    const kj = (dW * q.tIn) / 1000;
    out.push({ fromX: a, toX: b, hsPerKJ: kj > 1e-6 ? (100 * (base.t200 - q.t200)) / kj : null });
  }
  return out;
}

/**
 * Hva watt-fallet koster: spiller av faktisk watt, men fra fromX og ut 200m holdes minst holdW.
 * Gir tid spart (s) og ekstra energi som kreves (kJ). Fysikkmodell, ikke et mål på hva du orker.
 */
export function holdPowerGain(r: Rider, L: number, pr: Profile, x0: number, v0: number, powerAtX: (x: number) => number, fromX: number, holdW: number): { gainS: number; extraKJ: number } {
  const ds = 0.5;
  const run = (hold: boolean) => {
    let x = x0, v = Math.max(1, v0), t200 = 0, extra = 0;
    while (x > -L) {
      const p0 = Math.max(0, powerAtX(x));
      const p = hold && x <= fromX ? Math.max(p0, holdW) : p0;
      const dh = x > 0 ? heightAt(x - ds, pr) - heightAt(x, pr) : 0;
      const dt = ds / v;
      if (x <= 0) t200 += dt;
      extra += (p - p0) * dt;
      v = step(r, v, p, dh, ds);
      x -= ds;
    }
    return { t200, extra };
  };
  const a = run(false), b = run(true);
  return { gainS: a.t200 - b.t200, extraKJ: b.extra / 1000 };
}

/** Watt med ideell innsats ved x m før streken. */
export function idealWattAt(ideal: IdealResult, x: number): number | null {
  for (const q of ideal.pts) if (q.x <= x) return q.p;
  return null;
}

/** All energi (kJ) med ideell innsats fram til x m før streken, også under terskel. */
export function idealTotalAt(id: IdealResult, x: number): number {
  const q = id.pts.find((p) => p.x <= x);
  return (q ?? id.pts[id.pts.length - 1])?.tot / 1000 || 0;
}

/** W′ brukt (kJ) med ideell innsats fram til x m før streken. */
export function idealUsedAt(ideal: IdealResult, x: number): number {
  const p = ideal.pts;
  if (!p.length || x >= p[0].x) return 0;
  for (let i = 1; i < p.length; i++) if (p[i].x <= x) return p[i].used / 1000;
  return p[p.length - 1].used / 1000;
}

/** Fart (km/t) med ideell innsats ved x m før streken. */
export function idealKmhAt(ideal: IdealResult, x: number): number | null {
  for (const q of ideal.pts) if (q.x <= x) return q.v * 3.6;
  return null;
}

/** W′ brukt (kJ) med ideell innsats mellom x = a og x = b (a > b). */
export function idealWkj(ideal: IdealResult, a: number, b: number): number {
  return Math.max(0, idealUsedAt(ideal, b) - idealUsedAt(ideal, a));
}

/**
 * CdA fra den tidtatte 200m: η·∫P dt + (KE inn − KE ut) − rulling = ½·ρ·CdA·∫v³ dt.
 * speedAt i m/s, powerAt i W. Begrenset til et rimelig område.
 */
export function estimateCdA(massKg: number, t0: number, t1: number, speedAt: (t: number) => number | null, powerAt: (t: number) => number | null, dist: number, crr: number = PHYS.crr): number | null {
  const { rho, eta, g, rot } = PHYS;
  const dt = 0.25;
  let work = 0, v3 = 0, n = 0;
  for (let t = t0; t < t1; t += dt) {
    const v = speedAt(t + dt / 2), p = powerAt(t + dt / 2);
    if (v === null || p === null) continue;
    work += eta * p * dt;
    v3 += v * v * v * dt;
    n++;
  }
  const vi = speedAt(t0), vo = speedAt(t1 - 0.05);
  if (!n || vi === null || vo === null || v3 <= 0) return null;
  const ke = 0.5 * massKg * rot * (vi * vi - vo * vo);
  const cdA = (work + ke - crr * massKg * g * dist) / (0.5 * rho * v3);
  return Math.min(0.45, Math.max(0.15, cdA));
}


/**
 * Hvor lavt kan farten ut av sving 4 (ved dykkstart) være, og likevel nå fart ved start? For hver fart ved dykkstart:
 * minste W′ i dykket (full gass fra et valgt punkt) som gir targetV ved streken, eller høyeste fart som nås.
 */
export interface DiveRow { startKmh: number; wkj: number | null; jumpX: number | null; avgW: number | null; maxKmh: number }
export function diveTable(r: Rider, pr: Profile, targetV: number, startsKmh: number[]): DiveRow[] {
  return startsKmh.map((kmh) => {
    const v0 = kmh / 3.6, x0 = pr.diveFrom;
    let maxV = 0, best: { jx: number; k: number; used: number; avgW: number } | null = null;
    for (let jx = Math.max(0, pr.diveTo); jx <= x0; jx += 2.5) {
      const full = approach(r, pr, x0, v0, jx, 1, false);
      maxV = Math.max(maxV, full.v);
      if (full.v < targetV) continue;
      let a = 0, b = 1;
      for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (approach(r, pr, x0, v0, jx, m, false).v < targetV) a = m; else b = m; }
      const ap = approach(r, pr, x0, v0, jx, b, false);
      if (!best || ap.used < best.used) best = { jx, k: b, used: ap.used, avgW: ap.avgW };
    }
    return { startKmh: kmh, wkj: best ? best.used / 1000 : null, jumpX: best ? best.jx : null, avgW: best ? best.avgW : null, maxKmh: maxV * 3.6 };
  });
}

/**
 * Tilpasser luftmotstand (CdA) og rullemotstand (Crr) til rytterens egne runder med energiregnskap per strekning:
 * η·∫P dt − ΔKE − ΔPE = CdA·∫½ρv³dt + Crr·m·g·∫v dt. Minste kvadrater over strekninger i ulik fart
 * (raske gir luften, langsomme gir rullingen). Gir null når dataene ikke gir et fornuftig svar.
 */
export function fitDrag(massKg: number, legs: { work: number; dKE: number; dPE: number; a: number; b: number }[]): { cdA: number; crr: number } | null {
  if (legs.length < 3) return null;
  let saa = 0, sab = 0, sbb = 0, sar = 0, sbr = 0;
  for (const l of legs) {
    const r = l.work - l.dKE - l.dPE;
    saa += l.a * l.a; sab += l.a * l.b; sbb += l.b * l.b; sar += l.a * r; sbr += l.b * r;
  }
  const det = saa * sbb - sab * sab;
  if (Math.abs(det) < 1e-9) return null;
  const cdA = (sar * sbb - sab * sbr) / det, crr = (saa * sbr - sab * sar) / det;
  if (!(cdA > 0.12 && cdA < 0.7 && crr > 0.001 && crr < 0.04)) return null;
  return { cdA, crr };
}

/**
 * Beste mulige 200m fra streken med gitt fart og tid i full innsats: full innsats hele veien (andel 1).
 * Brukes til å se hva som var mulig på 200m med farten og friskheten rytteren faktisk hadde ved streken.
 */
export function bestFromLine(r: Rider, L: number, v0: number, tauLine: number, p0: number): number {
  return flying(r, L, v0, 1, tauLine, 0, false, p0).t;
}
