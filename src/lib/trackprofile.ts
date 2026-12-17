/**
 * Baneprofil: alt appen vet om en bane, samlet ett sted, på samme måte som rytterprofilen. Økter og analyse leser
 * banen herfra i stedet for faste tall. Foreløpig finnes bare Asker, og alle økter bruker den (`trackFor`).
 * Hvert mål har en kilde (målt, tegning eller antakelse) med dato, så det er tydelig hva som er sikkert.
 */
import { ASKER, type TrackConfig } from './track';
import type { Track3DParams } from './track3d';

export type Source = { kind: 'målt' | 'tegning' | 'antatt'; date?: string; note?: string };

export interface TrackProfile {
  id: string;
  name: string;
  place: string;
  indoor: boolean;
  surface: 'tre' | 'betong' | 'annet';
  /** Tidtakingen banen bruker (kjennes igjen på filene). */
  timing: ('vinksite' | 'mylaps')[];
  /** 2D: svart strek, langside, start/mål, pursuit-linjer, dosering i sving. */
  config: TrackConfig;
  /** 3D: dosering på langside og i sving, bredde til vantet, côte d'azur og blå strek (m fra svart, langs dekket). */
  geo: Track3DParams;
  /** Kilde per mål (nøklene er feltnavnene i config og geo). */
  sources: Record<string, Source>;
}

export const ASKER_PROFILE: TrackProfile = {
  id: 'asker',
  name: 'Asker',
  place: 'Velodromen i Asker, Langenga',
  indoor: true,
  surface: 'tre',
  timing: ['vinksite', 'mylaps'],
  config: ASKER,
  geo: {
    bankStraight: 16.5,
    bankBend: ASKER.bankingBend,
    widthStraight: 6.342,
    widthBend: 6.431,
    inner: 1.6,
    blueStraight: 2.35,
    blueBend: 2.35,
  },
  sources: {
    length: { kind: 'tegning', note: '200 m svart strek' },
    straight: { kind: 'målt', date: '2026-12', note: 'pursuit-linjene på 190 og 90 m, sving 1 starter ca 9 m etter start/mål' },
    finishAt: { kind: 'målt', date: '2026-12' },
    pursuit: { kind: 'målt', date: '2026-12' },
    bankingBend: { kind: 'antatt', note: 'dosering midt i svingen' },
    bankBend: { kind: 'antatt', note: 'samme som bankingBend (dosering midt i svingen)' },
    bankStraight: { kind: 'målt', date: '2026-11-29', note: '16–17° ved pursuit-linjen (mobilvater uten desimaler)' },
    widthStraight: { kind: 'målt', date: '2026-11-29', note: 'laser langs dekket fra midt på svart til vantet ved 190 m' },
    widthBend: { kind: 'målt', date: '2026-11-29', note: 'laser midt i sving 3–4 (140 m)' },
    inner: { kind: 'antatt', note: "côte d'azur" },
    blueStraight: { kind: 'målt', date: '2026-11-29', note: 'svart til blå midt til midt, lik hele veien rundt' },
    blueBend: { kind: 'målt', date: '2026-11-29' },
  },
};

export const TRACKS: TrackProfile[] = [ASKER_PROFILE];

export function trackById(id: string | null | undefined): TrackProfile {
  return TRACKS.find((t) => t.id === id) ?? ASKER_PROFILE;
}

/**
 * Banen for en økt. I dag Asker for alle; senere fra tidtakingsfila eller valgt av deg, og lagret med økta.
 */
export function trackFor(_session?: { trackId?: string | null } | null): TrackProfile {
  return trackById(_session?.trackId);
}

/** Profilen som hører til en 2D-konfig (komponentene får bare konfigen). */
export function profileOfConfig(c: TrackConfig): TrackProfile {
  return TRACKS.find((t) => t.config === c) ?? ASKER_PROFILE;
}
