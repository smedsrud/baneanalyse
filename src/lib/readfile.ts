/**
 * Les én opplastet fil: banedata (CSV, VinkSite-FIT) eller sykkeldata (FIT), med tidsrom og om det er innetrening.
 * Kjøres i workeren. Feil blir til en melding som sier hva som er galt med fila og hva du kan gjøre.
 */
import { parseTimingCsv } from './parse/timing';
import { parseVinkFit, isVinkFit } from './parse/vinksite';
import { parseRideFit } from './parse/fit';
import { summarize, type SessionSummary } from './profile';
import type { TimingSession } from './types';

export type ReadResult =
  | { id: number; ok: true; kind: 'timing'; t: TimingSession; t0: number; t1: number }
  | { id: number; ok: true; kind: 'ride'; t0: number; t1: number; indoor: boolean; indoorSummary: SessionSummary | null }
  | { id: number; ok: false; error: string };

const FROM = 'Appen leser rundetider fra MyLaps/Sporthive og VinkSite (.csv eller VinkSite-.fit) og sykkeldata som .fit fra sykkelcomputeren.';

/** Formater appen ikke leser, med hva du kan gjøre i stedet. */
function wrongType(name: string): string {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  if (ext === 'gpx' || ext === 'tcx') return `${name}: ${ext.toUpperCase()} leses ikke. Last ned originalfila (FIT) fra sykkelcomputeren eller appen dens; i Garmin Connect og Strava heter det «Eksporter original».`;
  if (ext === 'zip' || ext === 'gz') return `${name}: pakk ut fila først, og last opp .fit- eller .csv-fila som ligger inni.`;
  if (ext === 'xlsx' || ext === 'xls' || ext === 'numbers') return `${name}: regneark leses ikke. Last ned rundetidene som CSV fra tidtakingen, eller lagre arket som CSV.`;
  return `${name}: ukjent filtype${ext ? ` (.${ext})` : ''}. ${FROM}`;
}

/** Ser innholdet ut som tekst (CSV med feil endelse)? */
function looksLikeText(buf: ArrayBuffer): boolean {
  const b = new Uint8Array(buf, 0, Math.min(buf.byteLength, 400));
  if (!b.length) return false;
  let ok = 0;
  for (const x of b) if (x === 9 || x === 10 || x === 13 || (x >= 32 && x < 127) || x >= 0xc0) ok++;
  return ok / b.length > 0.95;
}

/** Feilen fra lesingen, skrevet om til noe brukeren kan gjøre noe med. */
export function readError(name: string, msg: string): string {
  if (/Fant ikke dato/.test(msg)) return `${name}: fant ikke datoen. VinkSite-filer må ha datoen først i filnavnet, for eksempel 2026-11-29_runder.csv. Gi fila nytt navn og last opp på nytt.`;
  if (/Fant ikke kolonnene/.test(msg)) return `${name}: kjente ikke igjen kolonnene. ${FROM} Last ned fila på nytt derfra, uten å åpne og lagre den i et regneark først.`;
  if (/Ingen runder/.test(msg)) return `${name}: fila har ingen runder. Sjekk at du har lastet ned riktig økt fra tidtakingen.`;
  if (/Ikke en FIT-fil/.test(msg)) return `${name}: er ikke en gyldig FIT-fil, eller fila er skadet. Last ned originalfila på nytt fra sykkelcomputeren eller appen dens.`;
  return `${name}: kunne ikke leses (${msg}). Prøv å laste ned fila på nytt.`;
}

export function readFile(id: number, name: string, data: string | ArrayBuffer): ReadResult {
  const fail = (error: string): ReadResult => ({ id, ok: false, error });
  const n = name.toLowerCase();
  const size = typeof data === 'string' ? data.trim().length : data.byteLength;
  if (!n.endsWith('.csv') && !n.endsWith('.fit')) return fail(wrongType(name));
  if (!size) return fail(`${name}: fila er tom. Last den ned på nytt fra ${n.endsWith('.csv') ? 'tidtakingen' : 'sykkelcomputeren'}.`);
  try {
    if (n.endsWith('.csv') && typeof data === 'string') return range(id, name, parseTimingCsv(data, name));
    if (n.endsWith('.fit') && data instanceof ArrayBuffer) {
      if (isVinkFit(data)) return range(id, name, parseVinkFit(data, name));
      let r;
      try { r = parseRideFit(data, name); } catch (e) {
        if (looksLikeText(data)) return fail(`${name}: inneholder tekst, ikke FIT. Er det en CSV med feil endelse? Gi den endelsen .csv og last opp på nytt.`);
        throw e;
      }
      if (!r.samples.length) return fail(`${name}: FIT-fila har ingen målinger (bare oppsett eller en tom økt). Sjekk at du har valgt riktig økt.`);
      const t0 = r.samples[0].ms, t1 = r.samples[r.samples.length - 1].ms;
      return { id, ok: true, kind: 'ride', t0, t1, indoor: !!r.indoor, indoorSummary: r.indoor ? summarize('indoor', r, t0) : null };
    }
    return fail(wrongType(name));
  } catch (e) { return fail(readError(name, e instanceof Error ? e.message : String(e))); }
}

function range(id: number, name: string, t: TimingSession): ReadResult {
  // Uten bolker er det ingen tid å plassere fila på (Math.min av ingenting er uendelig)
  if (!t.blocks.length) return { id, ok: false, error: readError(name, 'Ingen runder') };
  const starts = t.blocks.map((b) => b.startMs), ends = t.blocks.map((b) => b.startMs + (b.passings[b.passings.length - 1] ?? 0) * 1000);
  return { id, ok: true, kind: 'timing', t, t0: Math.min(...starts), t1: Math.max(...ends) };
}
