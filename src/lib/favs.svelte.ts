/**
 * Favoritter: én liste for alle typer segmenter (F200, serie, tempoløp, drag, egne drag, ritt … og nye typer etter
 * hvert). Hver favoritt har type (kind), navn, resultat og lenke. Typer med tall til sammenligning har dem i et eget
 * felt: f200 (tider og kurver) og series (dragene). Lagres på enheten (localStorage «tp.favs»), med i backupen.
 */
import type { FavF200, FavSeries } from './favorites';

export interface Fav {
  sid: string;
  id: string;
  /** Segmenttypen: 'f200', 'serie', 'tt', 'drag', 'own', 'ritt' … */
  kind: string;
  dayMs: number;
  label: string;
  now: string;
  href: string;
  f200?: Omit<FavF200, 'sid' | 'segId' | 'dayMs' | 'label'>;
  series?: Omit<FavSeries, 'sid' | 'seriesId' | 'dayMs' | 'label'>;
}

const KEY = 'tp.favs';
function save(list: Fav[]) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ingen lagring */ } }
function load(): Fav[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (Array.isArray(v)) return v; } catch { /* les de gamle */ }
  // Første gang: slå sammen de tre gamle listene (F200, serier, andre). De gamle nøklene står igjen som reserve.
  const old = <T,>(k: string): T[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const list: Fav[] = [
    ...old<FavF200>('tp.favF200').map(({ sid, segId, dayMs, label, ...f200 }) => ({ sid, id: segId, kind: 'f200', dayMs, label, now: `${f200.lapTime.toFixed(2).replace('.', ',')} s`, href: `#/f200/${encodeURIComponent(segId)}`, f200 })),
    ...old<FavSeries>('tp.favSeries').map(({ sid, seriesId, dayMs, label, ...series }) => ({ sid, id: seriesId, kind: 'serie', dayMs, label, now: series.avgW != null ? `snitt ${Math.round(series.avgW)} W` : '', href: `#/serie/${encodeURIComponent(seriesId)}`, series })),
    ...old<Fav>('tp.favAny'),
  ];
  save(list);
  return list;
}
let all = $state<Fav[]>(load());
const same = (f: Fav, sid: string, id: string) => f.sid === sid && f.id === id;

export const favStore = {
  get list() { return all; },
  has(sid: string | null | undefined, id: string) { return !!sid && all.some((f) => same(f, sid, id)); },
  toggle(f: Fav) { all = this.has(f.sid, f.id) ? all.filter((x) => !same(x, f.sid, f.id)) : [...all, f]; save(all); },
  remove(sid: string, id: string) { all = all.filter((x) => !same(x, sid, id)); save(all); },
  /** Endre en favoritt (for eksempel fylle inn F200-kurver som manglet). */
  update(sid: string, id: string, patch: (f: Fav) => Fav) { all = all.map((x) => (same(x, sid, id) ? patch(x) : x)); save(all); },
};
