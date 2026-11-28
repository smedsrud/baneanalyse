/**
 * Fysikkmodell av en perfekt utført F200 for denne rytteren: samme fart ved startstreken, så fersk som mulig på 200-en.
 *
 * Bevegelseslikning langs svart strek, i steg på 0,5 m:
 *   m·v·dv/ds = η·P/v − ½·ρ·CdA·v² − Crr·m·g − m·g·dh/ds
 * - CdA (luftmotstand) anslås fra den tidtatte 200-en, med snitt over hele 200-en (watt henger 0,5–1 s etter farten,
 *   så sekund-for-sekund brukes ikke).
 * - Sprintwatt faller med tiden i full innsats, ikke med energien (sprint under 60 s er begrenset av mekanisk belastning,
 *   jf. kommentaren til PMC7966696, og eksponentielt fall etter under 3 s, Applied Sciences 2021):
 *     Pmaks(τ) = CP + (Pmax − CP) · e^(−τ/τf), τ = tid siden hoppet startet.
 * - Perfekt tilløp: terskelwatt, opp i banen mellom 0,65 og 0,45 runde før streken, dykk mellom 0,2 og 0,05 runde
 *   før (høyde H gir gratis fart). Hopp med full innsats (en andel k av Pmaks(τ)). Hoppunkt og k velges slik at farten
 *   ved streken blir den samme som i virkeligheten, og slik at 200-tiden blir best.
 * - På 200-en: faktisk watt, skalert med hvor fersk rytteren er: Pmaks(τ perfekt) / Pmaks(τ faktisk).
 *   Gevinsten i tid er forskjellen mellom to simuleringer av 200-en (skalert og ikke), så feil i modellen slår mindre ut.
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
}

export const PHYS = { rho: 1.18, crr: 0.004, eta: 0.98, g: 9.81, rot: 1.03, H: 3, tauF: 20 };

/** Høyeste watt etter τ s i full innsats. */
export function pCap(r: Rider, tau: number): number {
  return r.cp + (r.pmax - r.cp) * Math.exp(-Math.max(0, tau) / r.tauF);
}

export interface SimPoint {
  /** Meter før startstreken (negativ = inne i 200). */
  x: number;
  /** m/s */
  v: number;
  p: number;
  /** W′ brukt så langt (J). */
  used: number;
}

export interface IdealResult {
  rider: Rider;
  /** Hoppunkt (m før streken), tid fra hopp til streken (s), snittwatt i hoppet og andel av full innsats. */
  jumpX: number;
  jumpS: number;
  jumpW: number;
  jumpK: number;
  /** Faktisk tid i full innsats før streken (s). */
  actualJumpS: number;
  /** Fart ved streken (km/t), samme som i virkeligheten (eller det modellen klarer, se targetCapped). */
  entryKmh: number;
  /** Faktisk fart ved streken (km/t), og om modellen ikke klarte den. */
  targetKmh: number;
  targetCapped: boolean;
  /** W′ (kJ) brukt før streken og på 200 i perfekt utførelse. */
  wkjBefore: number;
  wkjFlying: number;
  /** Anslått tidsgevinst på 200 (s) og 200-tid. */
  gainS: number;
  time200: number;
  pts: SimPoint[];
}

/** Høydeprofil i modellen: opp, hold, dykk ned til svart før streken. */
export function heightAt(x: number, L: number, H = PHYS.H): number {
  const up0 = 0.65 * L, up1 = 0.45 * L, dn0 = 0.2 * L, dn1 = 0.05 * L;
  if (x > up0 || x < dn1) return 0;
  if (x > up1) return (H * (up0 - x)) / (up0 - up1);
  if (x > dn0) return H;
  return (H * (x - dn1)) / (dn0 - dn1);
}

/** Ett steg i bevegelseslikningen. */
function step(r: Rider, v: number, p: number, dh: number, ds: number): number {
  const { rho, crr, eta, g, rot } = PHYS;
  const m = r.massKg;
  const f = (eta * p) / v - 0.5 * rho * r.cdA * v * v - crr * m * g - (m * g * dh) / ds;
  return Math.max(1, v + (f / (m * rot * v)) * ds);
}

/** Tilløpet fra x0 til streken: terskelwatt, så k · Pmaks(τ) fra jumpX. */
function approach(r: Rider, L: number, x0: number, v0: number, jumpX: number, k: number, keep: boolean) {
  const ds = 0.5;
  let x = x0, v = Math.max(1, v0), used = 0, tau = 0, work = 0;
  const pts: SimPoint[] = [];
  while (x > 0) {
    const jump = x <= jumpX;
    const p = jump ? Math.max(r.cp, k * pCap(r, tau)) : r.cp;
    const dt = ds / v;
    if (jump) { tau += dt; work += p * dt; }
    if (p > r.cp) used += (p - r.cp) * dt;
    v = step(r, v, p, heightAt(x - ds, L) - heightAt(x, L), ds);
    x -= ds;
    if (keep) pts.push({ x, v, p, used });
  }
  return { v, used, tau, avgW: tau > 0 ? work / tau : r.cp, pts };
}

/** 200-en fra streken med fart v0 og watt powerAt(tid etter streken) · scale(tid). Gir tid og W′ brukt. */
function flying(r: Rider, L: number, v0: number, powerAt: (t: number) => number, scale: (t: number) => number, usedStart: number, keep: boolean) {
  const ds = 0.5;
  let x = 0, v = v0, t = 0, used = usedStart;
  const pts: SimPoint[] = [];
  while (x > -L) {
    const p = Math.min(r.pmax, powerAt(t) * scale(t));
    const dt = ds / v;
    if (p > r.cp) used += (p - r.cp) * dt;
    v = step(r, v, p, 0, ds);
    t += dt;
    x -= ds;
    if (keep) pts.push({ x, v, p, used });
  }
  return { t, used, pts };
}

/**
 * Perfekt utførelse med samme fart ved streken.
 * x0, v0: start av tilløpet (m før streken, m/s). targetV: faktisk fart ved streken (m/s).
 * powerAt: faktisk watt på 200-en, som funksjon av tid etter streken.
 * actualJumpS: hvor lenge rytteren faktisk hadde vært i full innsats ved streken (s).
 */
export function idealF200(r: Rider, L: number, x0: number, v0: number, targetV: number, powerAt: (t: number) => number, actualJumpS: number): IdealResult | null {
  const base = flying(r, L, targetV, powerAt, () => 1, 0, false);
  const scaleFor = (tauLine: number) => (t: number) => pCap(r, tauLine + t) / pCap(r, actualJumpS + t);
  let best: { jumpX: number; k: number; time: number } | null = null;
  const tryRange = (lo: number, hi: number) => {
    for (let jx = lo; jx <= Math.min(x0, hi); jx += 2.5) {
      if (approach(r, L, x0, v0, jx, 1, false).v < targetV) continue;
      // Andel av full innsats som gir riktig fart ved streken (halvering)
      let a = 0, b = 1;
      for (let i = 0; i < 22; i++) {
        const mid = (a + b) / 2;
        if (approach(r, L, x0, v0, jx, mid, false).v < targetV) a = mid; else b = mid;
      }
      const ap = approach(r, L, x0, v0, jx, b, false);
      const fl = flying(r, L, ap.v, powerAt, scaleFor(ap.tau), 0, false);
      if (!best || fl.t < best.time) best = { jumpX: jx, k: b, time: fl.t };
    }
  };
  // Hopp fra toppen av banen (etter at høyden er tatt). Går ikke det, tillat lengre hopp.
  tryRange(0.05 * L, 0.45 * L);
  if (!best) tryRange(0.45 * L, 0.95 * L);
  // Når modellen ikke helt når den faktiske farten: bruk det høyeste den klarer
  const want = targetV;
  let capped = false;
  if (!best) {
    let vmax = 0;
    for (let jx = 0.05 * L; jx <= Math.min(x0, 0.95 * L); jx += 2.5) vmax = Math.max(vmax, approach(r, L, x0, v0, jx, 1, false).v);
    targetV = vmax * 0.998;
    capped = true;
    tryRange(0.05 * L, 0.45 * L);
    if (!best) tryRange(0.45 * L, 0.95 * L);
  }
  if (!best) return null;
  const bb: { jumpX: number; k: number; time: number } = best;
  const ap = approach(r, L, x0, v0, bb.jumpX, bb.k, true);
  const fl = flying(r, L, ap.v, powerAt, scaleFor(ap.tau), ap.used, true);
  return {
    rider: r, jumpX: bb.jumpX, jumpS: ap.tau, jumpW: ap.avgW, jumpK: bb.k, actualJumpS,
    entryKmh: ap.v * 3.6, targetKmh: want * 3.6, targetCapped: capped, wkjBefore: ap.used / 1000, wkjFlying: (fl.used - ap.used) / 1000,
    gainS: Math.max(0, base.t - fl.t), time200: fl.t,
    pts: [...ap.pts, ...fl.pts],
  };
}

/** W′ brukt (kJ) i perfekt utførelse fram til x m før streken. */
export function idealUsedAt(ideal: IdealResult, x: number): number {
  const p = ideal.pts;
  if (!p.length || x >= p[0].x) return 0;
  for (let i = 1; i < p.length; i++) if (p[i].x <= x) return p[i].used / 1000;
  return p[p.length - 1].used / 1000;
}

/** Fart (km/t) i perfekt utførelse ved x m før streken. */
export function idealKmhAt(ideal: IdealResult, x: number): number | null {
  for (const q of ideal.pts) if (q.x <= x) return q.v * 3.6;
  return null;
}

/** W′ brukt (kJ) i perfekt utførelse mellom x = a og x = b (a > b). */
export function idealWkj(ideal: IdealResult, a: number, b: number): number {
  return Math.max(0, idealUsedAt(ideal, b) - idealUsedAt(ideal, a));
}

/**
 * CdA fra den tidtatte 200-en: η·∫P dt + (KE inn − KE ut) − rulling = ½·ρ·CdA·∫v³ dt.
 * speedAt i m/s, powerAt i W. Begrenset til et rimelig område.
 */
export function estimateCdA(massKg: number, t0: number, t1: number, speedAt: (t: number) => number | null, powerAt: (t: number) => number | null, dist: number): number | null {
  const { rho, crr, eta, g, rot } = PHYS;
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
