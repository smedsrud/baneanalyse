/**
 * Favoritt-F200 på tvers av dager: et øyeblikksbilde av tallene lagres når du markerer en F200 som favoritt, så de
 * kan sammenlignes uten å åpne treningene.
 */
export interface FavF200 {
  /** Treningen (id i lagringen) og F200-en (segment-id). */
  sid: string;
  segId: string;
  /** Start på treningen (epoch ms), til datoen. */
  dayMs: number;
  label: string;
  lapTime: number;
  kmh: number;
  score: number | null;
  gearInches: number | null;
  teeth: string | null;
  peakW: number | null;
  topKmh: number | null;
  /** Watt og fart langs banen: [meter før start/mål (minus inne i 200m), verdi], hver 4. meter. */
  wattAlong?: [number, number][];
  kmhAlong?: [number, number][];
}
const KEY = 'tp.favF200';

export function loadFavs(): FavF200[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveFavs(list: FavF200[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ingen lagring */ }
}
export const favKey = (f: { sid: string; segId: string }) => `${f.sid}|${f.segId}`;

/** Kurvene fra en F200-analyse, tynnet til hver 4. meter så lagringen holder seg liten. */
export function curvesOf(r: { wattCurve: { x: number; you: number }[] | null; kmhCurve: { x: number; kmh: number }[] | null }) {
  // Kurvene har et punkt hver 2. meter: ta annethvert
  return {
    wattAlong: r.wattCurve?.filter((_, i) => i % 2 === 0).map((q): [number, number] => [Math.round(q.x * 10) / 10, Math.round(q.you)]),
    kmhAlong: r.kmhCurve?.filter((_, i) => i % 2 === 0).map((q): [number, number] => [Math.round(q.x * 10) / 10, Math.round(q.kmh * 10) / 10]),
  };
}
