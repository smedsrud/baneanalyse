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

/** Favoritt-intervallserie: et øyeblikksbilde av serien og hvert drag, til sammenligning på tvers av dager. */
export interface FavSeries {
  sid: string;
  seriesId: string;
  dayMs: number;
  label: string;
  /** Uten bane (rulle, ute): bare watt og puls er sammenlignbare. */
  noTrack: boolean;
  avgW: number | null;
  /** Watt, siste mot første drag (%). */
  dropW: number | null;
  rows: { dur: number; avgW: number | null; wIn: number | null; wOut: number | null; hrIn: number | null; hrOut: number | null }[];
}
const KEY_S = 'tp.favSeries';
export function loadFavSeries(): FavSeries[] {
  try { const v = JSON.parse(localStorage.getItem(KEY_S) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveFavSeries(list: FavSeries[]) {
  try { localStorage.setItem(KEY_S, JSON.stringify(list)); } catch { /* ingen lagring */ }
}
export const favSeriesKey = (f: { sid: string; seriesId: string }) => `${f.sid}|${f.seriesId}`;

/**
 * Favoritt for alle andre typer (tempoløp, drag, egne drag, ritt): bare det som trengs for å vise og åpne den.
 * F200 og intervallserier har egne lister med tall til sammenligning.
 */
export interface FavAny { sid: string; id: string; kind: 'tt' | 'drag' | 'own' | 'ritt'; dayMs: number; label: string; now: string; href: string }
const KEY_A = 'tp.favAny';
export function loadFavAny(): FavAny[] {
  try { const v = JSON.parse(localStorage.getItem(KEY_A) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveFavAny(list: FavAny[]) {
  try { localStorage.setItem(KEY_A, JSON.stringify(list)); } catch { /* ingen lagring */ }
}
