/**
 * Navn på segmenter (egne drag): en fast liste over vanlige øvelser og treningsformer på bane, pluss navnene du selv
 * har brukt (lagres i nettleseren, nyeste først), så du kan holde din egen navnestandard.
 */
const BUILTIN = [
  'Sprint', 'Keirin', 'Lagsprint (Team Sprint)', 'Individuell forfølgelse (Individual Pursuit)', 'Lagforfølgelse (Team Pursuit)',
  'Poengritt (Points Race)', 'Scratch', 'Madison (Parritt)', 'Omnium', 'Eliminasjonsritt (Elimination Race)', 'Temporitt (Time Trial)',
  '500 meter', '1 kilometer', 'Flying 200 meter', 'Standing Start', 'Flying Start',
  'Sprinttrening', 'Maksimal sprint', 'Akselerasjonstrening', 'Starttrening', 'Fartstrening', 'Hurtighetstrening',
  'Maksimal styrketrening', 'Eksplosiv styrketrening', 'Spensttrening (Plyometric Training)', 'Anaerob trening',
  'Aerob utholdenhetstrening', 'Intervalltrening', 'VO2-maks-trening', 'Terskeltrening', 'Tempotrening', 'Kapasitetsintervaller',
  'Restitusjonstrening', 'Teknikktrening', 'Posisjonstrening', 'Taktisk trening', 'Fartslek', 'Sprintintervaller',
  'Speed Endurance', 'Sprint Endurance', 'Anaerobic Capacity Intervals', 'VO2-maks-intervaller', 'Terskelintervaller',
  'Over-Under Intervals', 'Micro Intervals', 'Tabata Intervals', 'Lactate Tolerance Training', 'Motor Pacing', 'Derny Training',
  'High Cadence Training', 'Low Cadence Training', 'Race Simulation', 'Lead-out Training', 'Maksimal krafttrening',
  'Eksplosivitetstrening', 'Maksimal hastighetstrening', 'Sprintutholdenhet', 'Anaerob kapasitetstrening',
  'Aerob kapasitetstrening', 'Arbeidsøkonomi', 'Tråkkfrekvenstrening', 'Sykkelhåndtering', 'Linjevalgtrening',
];
const KEY = 'baneanalyse.segnames';

/** Navnene du har brukt, nyeste først. */
export function usedNames(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
/** Husk et navn (flyttes først i lista). */
export function rememberName(name: string) {
  const n = name.trim();
  if (!n) return;
  const next = [n, ...usedNames().filter((x) => x.toLowerCase() !== n.toLowerCase())].slice(0, 100);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ingen lagring */ }
}
/** Forslag til et påbegynt navn: dine egne først, så den faste lista. Ord som begynner med teksten kommer foran treff midt i ord. */
export function suggestNames(q: string, limit = 8): { name: string; own: boolean }[] {
  const s = q.trim().toLowerCase();
  const own = usedNames();
  const seen = new Set<string>();
  const all = [...own.map((name) => ({ name, own: true })), ...BUILTIN.map((name) => ({ name, own: false }))]
    .filter((x) => { const k = x.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  if (!s) return all.slice(0, limit);
  const score = (name: string) => {
    const n = name.toLowerCase();
    if (n.startsWith(s)) return 0;
    if (n.split(/[\s(\-–]+/).some((w) => w.startsWith(s))) return 1;
    return n.includes(s) ? 2 : 9;
  };
  return all.map((x) => ({ x, sc: score(x.name) })).filter((y) => y.sc < 9)
    .sort((a, b) => a.sc - b.sc || Number(b.x.own) - Number(a.x.own)).slice(0, limit).map((y) => y.x);
}
