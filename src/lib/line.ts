import type { Block } from './types';

/**
 * Sideposisjon i banen ("linje"), som h ∈ [0, 1]:
 * 0 = svart strek, BLUE = blå strek, 1 = ved vantet. Hver visning (2D/3D) oversetter h til sin egen geometri.
 */
export const BLUE = 0.5;
export const FENCE = 0.95;
/** Negativ h = i sikkerhetssonen innenfor banen. */
export const SAFETY = -1;
/** Avstand fra svart strek inn til midt i sikkerhetssonen (m, sett ovenfra). */
export const SAFETY_DIST = 3.5;

/**
 * Rullestart før første passering: sikkerhetssonen fram til langsiden bak,
 * opp på banen der (ca 110 m før start/mål) og opp til målhøyden innen ca 75 m før.
 * m = meter i forhold til start/mål (negativ før passering).
 */
export const ENTRY_AT = -110;
export const ENTRY_DONE = -75;
export function preStartLateral(m: number, target: number): number {
  if (m <= ENTRY_AT) return SAFETY;
  if (m >= ENTRY_DONE) return target;
  return lerp(SAFETY, target, ss((m - ENTRY_AT) / (ENTRY_DONE - ENTRY_AT)));
}

/**
 * Utrulling etter siste passering: ned fra linjen på langsiden bak (ca 75 til 110 m etter start/mål)
 * og videre i sikkerhetssonen. m = meter etter siste passering.
 */
export const EXIT_AT = 75;
export const EXIT_DONE = 110;
export function postFinishLateral(m: number, from: number): number {
  if (m <= EXIT_AT) return from;
  if (m >= EXIT_DONE) return SAFETY;
  return lerp(from, SAFETY, ss((m - EXIT_AT) / (EXIT_DONE - EXIT_AT)));
}

/**
 * Linje fra data: hvor mye lengre hver runde var enn på svart strek.
 * refDist = målt distanse for en runde på svart strek (de raske rundene), samme enhet som lapDist.
 * toH gjør ekstra meter om til høyde, ut fra banemodellen (se extraToLateral i track3d.ts).
 */
export function lapLaterals(lapDist: number[], refDist: number, trackLength: number, toH: (extra: number) => number): number[] {
  return lapDist.map((d) => Math.min(FENCE, toH(trackLength * (d / refDist - 1))));
}

/**
 * Høyde per halvrunde (start/mål → 100 m og 100 m → mål), med 100 m-passeringen fra MyLaps. Hver halvdel har én sving,
 * så ekstra meter i halvdelen × 2 tilsvarer ekstra meter for en hel runde i samme høyde.
 */
export function halfLaterals(halfDist: ([number, number] | null)[], refDist: number, trackLength: number, toH: (extra: number) => number): ([number, number] | null)[] {
  const h = (d: number) => Math.min(FENCE, toH(trackLength * ((2 * d) / refDist - 1)));
  return halfDist.map((x) => (x ? [h(x[0]), h(x[1])] : null));
}

/** Jevn overgang: interpoler h mellom midtpunktene av rundene, eller av halvrundene når de finnes. */
export function dataLateralAt(block: Block, laterals: number[], t: number, halves: ([number, number] | null)[] | null = null): number {
  const p = block.passings;
  const pts: { t: number; h: number }[] = [];
  laterals.forEach((h, i) => {
    const hv = halves?.[i], m = block.mids?.[i];
    if (hv && m != null && m > p[i] && m < p[i + 1]) { pts.push({ t: (p[i] + m) / 2, h: hv[0] }, { t: (m + p[i + 1]) / 2, h: hv[1] }); }
    else pts.push({ t: (p[i] + p[i + 1]) / 2, h });
  });
  if (!pts.length) return 0;
  if (t <= pts[0].t) return pts[0].h;
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i].t) {
      const f = (t - pts[i - 1].t) / (pts[i].t - pts[i - 1].t);
      return lerp(pts[i - 1].h, pts[i].h, ss(f));
    }
  }
  return pts[pts.length - 1].h;
}

const ss = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Oversetter h til avstand fra svart strek, gitt blå strek og vantet på dette stedet. */
export function lateralToOffset(h: number, blue: number, fence: number): number {
  if (h < 0) return h * SAFETY_DIST;
  return h <= BLUE ? (h / BLUE) * blue : blue + ((h - BLUE) / (1 - BLUE)) * (fence - blue);
}
