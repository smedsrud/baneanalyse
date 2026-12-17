/**
 * Testene vi anbefaler: hver har regler for utførelse og en levetid. Etter levetiden er målingen for gammel til å
 * være sikker (formen kan ha endret seg, eller utstyret), og appen ber om en ny. Levetidene er antakelser som må
 * evalueres (se todo.md).
 */
import type { SessionSummary } from './profile';

export type TestId = 'sprint' | 'cp' | 'step' | 'cdacrr' | 'stance';
export type SessionKind = 'trening' | 'test' | 'ritt';
/** Type og tester per trening (lagres med treningen). */
export interface SessionMeta { kind?: SessionKind; tests?: TestId[] }

export interface TestDef { id: TestId; name: string; /** I en setning: «godkjent som sprinttest». */ noun: string; gives: string; rules: string; lifeDays: number }
export const TESTS: TestDef[] = [
  {
    id: 'sprint', name: 'Sprint', noun: 'sprinttest', gives: 'Toppwatt (beste 5 s), som bærer F200 og sprintmodellen', lifeDays: 42,
    rules: '3 sprinter på 10–15 s fra rullende start (ca 30 km/t), full innsats, 5 min rolig mellom. Høy kadens, samme gir som i F200.',
  },
  {
    id: 'cp', name: 'CP-test (3 + 12 min)', noun: 'CP-test', gives: 'CP og W′, som bærer W′bal og vurderingen av intervaller', lifeDays: 56,
    rules: '15 min oppvarming. 3 min så hardt du klarer, 30 min rolig, så 12 min så hardt du klarer, jevnt fordelt. På banen er best.',
  },
  {
    id: 'step', name: 'Progressiv belastningstest', noun: 'progressiv belastningstest', gives: 'LT1 og LT2 i watt og puls fra DFA-α1 (RR-opptak fra pulsbeltet)', lifeDays: 56,
    rules: 'Rolig start, så like lange trinn (3–5 min) med fast økning (for eksempel +30 W) til α1 er under 0,5. Minst 4 hele trinn. Sitt, jevn kadens, pulsbeltet koblet til appen.',
  },
  {
    id: 'cdacrr', name: 'CdA/Crr-test', noun: 'CdA/Crr-test', gives: 'Rullemotstand og CdA skilt fra hverandre', lifeDays: 182,
    rules: 'Tre jevne drag på 8 runder i ulik fart (for eksempel 35, 45 og 55 km/t), samme stilling i alle, 3–5 min pause mellom. Alene på banen.',
  },
  {
    id: 'stance', name: 'Posisjonstest', noun: 'posisjonstest', gives: 'CdA i hver stilling du bruker', lifeDays: 182,
    rules: '10 runder i hver stilling (for eksempel oppreist, bøyle og lav bøyle), jevn fart rundt 35–40 km/t. Alene på banen.',
  },
];
export const testDef = (id: TestId) => TESTS.find((t) => t.id === id)!;
export const KIND_LABEL: Record<SessionKind, string> = { trening: 'Trening', test: 'Test', ritt: 'Ritt' };

/**
 * Består treningen kravene til testen? Brukes når treningen er merket som test (og til forslag). Uten godkjent sjekk
 * har merkelappen ingen effekt på modellen og fornyer ikke testen. best5: din beste 5 s fra før (til sprinttesten).
 */
export function checkTest(id: TestId, s: SessionSummary | undefined, best5: number | null = null): { ok: boolean; why: string } {
  if (!s) return { ok: false, why: 'Treningen er ikke analysert ennå.' };
  if (id === 'sprint') {
    if (!s.sprints) return { ok: false, why: 'Treningen må analyseres på nytt.' };
    const top = Math.max(best5 ?? 0, s.curve[5] ?? 0);
    const full = s.sprints.filter((x) => x.dur >= 8 && x.peak5 >= 0.9 * top).sort((a, b) => a.ms - b.ms);
    const apart = full.filter((x, i) => i === 0 || x.ms - full[i - 1].ms >= 120e3);
    if (apart.length >= 2) return { ok: true, why: `${apart.length} spurter på minst 8 s nær toppwatten din.` };
    return { ok: false, why: `Fant ${apart.length === 0 ? 'ingen spurter' : 'én spurt'} på minst 8 s nær toppwatten din (trenger to, med pause mellom).` };
  }
  if (id === 'cp') {
    const a = s.curve[180], b = s.curve[720];
    if (!a || !b) return { ok: false, why: 'Treningen har ikke både 3 og 12 min med watt.' };
    if (a < 1.15 * b) return { ok: false, why: '3 min er ikke klart høyere enn 12 min, så det ser ikke ut som to maksdrag.' };
    if (s.ftpFile && b < 0.9 * s.ftpFile) return { ok: false, why: `12 min (${b} W) er langt under FTP (${s.ftpFile} W), så det var trolig ikke fullt.` };
    return { ok: true, why: `3 min ${a} W og 12 min ${b} W.` };
  }
  if (id === 'step') {
    const t = s.steps;
    if (t === undefined) return { ok: false, why: 'Treningen må analyseres på nytt.' };
    if (!t) return { ok: false, why: 'Fant ingen trapp med minst 4 like lange trinn og fast økning.' };
    return { ok: true, why: `${t.n} trinn på ${String(t.stepS / 60).replace('.', ',')} min, +${t.stepW} W, ${t.fromW}–${t.toW} W.` };
  }
  if (id === 'stance') {
    const long = [...s.stances].filter((x) => x.laps >= 8).sort((x, y) => x.cda - y.cda);
    const distinct = long.filter((x, i) => i === 0 || x.cda - long[i - 1].cda > 0.02);
    if (distinct.length >= 3) return { ok: true, why: `${distinct.length} tydelige stillinger med minst 8 runder hver.` };
    return { ok: false, why: `Fant ${distinct.length} tydelige stillinger med minst 8 jevne runder (trenger 3).` };
  }
  const d = s.dragFound ?? s.dragTest;
  if (d) return { ok: true, why: `${d.blocks.length} jevne drag i ulik fart, som passer innen ${Math.max(1, Math.round(d.maxErrW))} W.` };
  return { ok: false, why: s.dragFound === undefined ? 'Treningen må analyseres på nytt.' : 'Fant ikke tre jevne drag i ulik fart som passer sammen.' };
}
