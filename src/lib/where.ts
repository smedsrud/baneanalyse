/**
 * Hvor en trening var: på banen, ute (by og land fra GPS-startpunktet) eller inne (rulle, Zwift). Lagres per trening i
 * nettleseren, så feeden kan vise det uten å lese filene.
 *
 * By og land slås opp hos OpenStreetMap (Nominatim) fra startpunktet. Svarene mellomlagres per ca 1 km, og oppslag
 * gjøres høyst ett om gangen. Uten nett blir det bare «Ute».
 */
export type WhereKind = 'track' | 'outdoor' | 'indoor';
export interface Where { kind: WhereKind; label: string }

const KEY = 'tp.where', GEO = 'tp.geo';
const read = <T,>(k: string): Record<string, T> => { try { return JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { return {}; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ingen lagring */ } };

export function loadWhere(): Record<string, Where> { return read<Where>(KEY); }
export function saveWhere(sid: string, w: Where) { const all = loadWhere(); all[sid] = w; write(KEY, all); }

let queue: Promise<unknown> = Promise.resolve();
/** By og land for et punkt, eller null (uten nett, eller ingenting funnet). */
export function placeName(lat: number, lon: number): Promise<string | null> {
  const k = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cache = read<string>(GEO);
  if (cache[k]) return Promise.resolve(cache[k]);
  // Ett oppslag om gangen, med litt luft mellom (Nominatim tillater ett per sekund)
  const job = queue.then(async () => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=nb&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      const j = await res.json();
      const a = j.address ?? {};
      const town = a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? null;
      const name = [town, a.country].filter(Boolean).join(', ') || null;
      if (name) { const c = read<string>(GEO); c[k] = name; write(GEO, c); }
      return name;
    } catch { return null; } finally { await new Promise((r) => setTimeout(r, 1100)); }
  });
  queue = job;
  return job as Promise<string | null>;
}
