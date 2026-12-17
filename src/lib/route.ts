/**
 * Adressene i appen: hvilken skjerm en adresse er, nøkkelen for rulleposisjon, ett nivå opp og tittelen øverst.
 */
import { fmtClock } from './model';

/**
 * Skjermer, speilet i adressefeltet så tilbakeknappen og lenker virker:
 * #/ innsikt (hovedsiden, alle dager) · #/last-opp (skjema og lagrede treninger) · #/funnet (dagen) · #/f200, #/intervaller, #/annet (lister) · #/f200/<id> · #/intervall/<id> · #/spill/<bolk> · #/innstillinger
 */
export type Cat = 'f200' | 'annet' | 'egne';
export type Route =
  | { name: 'home' } | { name: 'insight' } | { name: 'favs' } | { name: 'cal' } | { name: 'report' } | { name: 'profile' } | { name: 'found' } | { name: 'cda' } | { name: 'model' } | { name: 'settings' } | { name: 'cat'; cat: Cat }
  | { name: 'f200'; id: string } | { name: 'interval'; id: string } | { name: 'series'; id: string } | { name: 'tt'; id: string } | { name: 'play'; block: number }
  | { name: 'mark'; id: string };
export function parseHash(h: string): Route {
  const p = h.replace(/^#\/?/, '').split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  if (p[0] === 'funnet') return { name: 'found' };
  if (p[0] === 'cda') return { name: 'cda' };
  if (p[0] === 'modell') return { name: 'model' };
  if (p[0] === 'innsikt' || p[0] === '') return { name: 'insight' };
  if (p[0] === 'favoritter') return { name: 'favs' };
  if (p[0] === 'kalender') return { name: 'cal' };
  if (p[0] === 'last-opp') return { name: 'home' };
  if (p[0] === 'rapport') return { name: 'report' };
  if (p[0] === 'profil') return { name: 'profile' };
  if (p[0] === 'innstillinger') return { name: 'settings' };
  if (p[0] === 'f200' && p[1]) return { name: 'f200', id: p[1] };
  if (p[0] === 'intervaller') return { name: 'found' };
  if (p[0] === 'f200' || p[0] === 'annet' || p[0] === 'egne') return { name: 'cat', cat: p[0] };
  if (p[0] === 'merket' && p[1]) return { name: 'mark', id: p[1] };
  if (p[0] === 'merk') return p[1] ? { name: 'mark', id: p[1] } : { name: 'found' };
  if (p[0] === 'intervall' && p[1]) return { name: 'interval', id: p[1] };
  if (p[0] === 'serie' && p[1]) return { name: 'series', id: p[1] };
  if (p[0] === 'tempo' && p[1]) return { name: 'tt', id: p[1] };
  if (p[0] === 'spill') return { name: 'play', block: Number(p[1]) || 0 };
  return { name: 'home' };
}

export const CAT_TITLE: Record<Cat, string> = { f200: 'F200', annet: 'Annet', egne: 'Egne drag' };

/** Nøkkel for skjermen (navn og id/bolk/kategori), til rulleposisjon og lukking av menyen. */
export function screenKeyOf(screen: Route): string {
  return screen.name + ('id' in screen ? screen.id ?? '' : 'block' in screen ? screen.block : 'cat' in screen ? screen.cat : '');
}

/** Ett nivå opp i treet: treningen → type → drag → avspilling. */
export function parentOf(screen: Route, o: { playFrom: string; hasTiming: boolean; seriesId: string | null }): string {
  const { playFrom, hasTiming, seriesId } = o;
  return (
    screen.name === 'play' ? playFrom
    : screen.name === 'insight' ? '#/'
    : screen.name === 'home' ? '#/'
    : screen.name === 'favs' ? '#/'
    : screen.name === 'model' ? '#/profil'
    : screen.name === 'cal' ? '#/'
    : screen.name === 'settings' && !hasTiming ? '#/'
    : screen.name === 'report' ? '#/funnet'
    : screen.name === 'profile' ? (hasTiming ? '#/innsikt' : '#/')
    : screen.name === 'found' ? '#/'
    : screen.name === 'cda' ? '#/funnet'
    : screen.name === 'f200' ? '#/f200'
    : screen.name === 'interval' ? (seriesId ? `#/serie/${encodeURIComponent(seriesId)}` : '#/funnet')
    : screen.name === 'series' ? '#/funnet'
    : screen.name === 'tt' ? '#/funnet'
    : screen.name === 'mark' ? '#/funnet'
    : '#/funnet'
  );
}

/** Tittelen øverst for skjermen. */
export function barTitleOf(screen: Route, o: { day: string | null; ttEvent: string | null; blockStartMs: number | null }): string {
  const { day, ttEvent, blockStartMs } = o;
  return (
    screen.name === 'found' || screen.name === 'cda' ? (day ?? '')
    : screen.name === 'cat' && screen.cat === 'f200' ? (day ?? 'F200')
    : screen.name === 'cat' ? CAT_TITLE[screen.cat]
    : screen.name === 'mark' ? (day ?? 'Drag')
    : screen.name === 'f200' ? (day ?? 'F200')
    : screen.name === 'interval' || screen.name === 'series' ? (day ?? 'Intervall')
    : screen.name === 'tt' ? (ttEvent ?? 'Tempoløp')
    : screen.name === 'play' ? `Avspilling · ${blockStartMs !== null ? fmtClock(blockStartMs) : ''}`
    : screen.name === 'settings' ? 'Innstillinger'
    : screen.name === 'favs' ? 'Favoritter'
    : screen.name === 'cal' ? 'Kalender'
    : screen.name === 'report' ? 'Rapport'
    : screen.name === 'profile' ? 'Din profil'
    : screen.name === 'model' ? 'Modellen' : ''
  );
}
