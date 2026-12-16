/**
 * Analysen i egen tråd: tar imot filene for én trening og det som trengs fra profilen, kjører hele analysen
 * (pipeline.ts) og sender sammendraget tilbake. Siden tegnes videre på hovedtråden imens, uten hakking.
 */
import { parseTimingCsv } from './parse/timing';
import { parseVinkFit, isVinkFit } from './parse/vinksite';
import { parseRideFit } from './parse/fit';
import { summarize, type SessionSummary } from './profile';
import { analyseTraining, type PipeProfile, type PipeSettings } from './pipeline';
import type { TimingSession } from './types';

/** Les én fil: banedata (CSV, VinkSite-FIT) eller sykkeldata (FIT), med tidsrom og om det er innetrening. */
export interface ReadJob { type: 'read'; id: number; name: string; data: string | ArrayBuffer }
export type ReadResult =
  | { id: number; ok: true; kind: 'timing'; t: TimingSession; t0: number; t1: number }
  | { id: number; ok: true; kind: 'ride'; t0: number; t1: number; indoor: boolean; indoorSummary: SessionSummary | null }
  | { id: number; ok: false; error: string };

export interface WorkJob {
  type: 'analyse';
  id: number;
  sid: string;
  timing: { name: string; data: string | ArrayBuffer };
  ride: { name: string; data: ArrayBuffer } | null;
  settings: PipeSettings;
  profile: PipeProfile;
  ttMarks: Record<string, 'yes' | 'no'>;
  segFix: Record<string, { t0: number; t1: number }>;
  /** Drag du har tatt ut av serien sin. */
  notInSeries: string[];
}
export type WorkResult =
  | { id: number; ok: true; summary: unknown; ride: { indoor: boolean; maker?: string; start: { lat: number; lon: number } | null } | null; ms: number }
  | { id: number; ok: false; error: string };

const NO_TRACK = 'Ingen bane';

function read(j: ReadJob): ReadResult {
  try {
    const n = j.name.toLowerCase();
    if (n.endsWith('.csv') && typeof j.data === 'string') {
      const t = parseTimingCsv(j.data, j.name);
      return range(j.id, t);
    }
    if (n.endsWith('.fit') && j.data instanceof ArrayBuffer) {
      if (isVinkFit(j.data)) return range(j.id, parseVinkFit(j.data, j.name));
      const r = parseRideFit(j.data, j.name);
      if (!r.samples.length) return { id: j.id, ok: false, error: `${j.name}: ingen data fra sykkelcomputeren.` };
      const t0 = r.samples[0].ms, t1 = r.samples[r.samples.length - 1].ms;
      return { id: j.id, ok: true, kind: 'ride', t0, t1, indoor: !!r.indoor, indoorSummary: r.indoor ? summarize('indoor', r, t0) : null };
    }
    return { id: j.id, ok: false, error: `${j.name}: bruk .csv eller .fit` };
  } catch (e) { return { id: j.id, ok: false, error: `${j.name}: kunne ikke leses (${e instanceof Error ? e.message : 'ukjent feil'}).` }; }
}
function range(id: number, t: TimingSession): ReadResult {
  const starts = t.blocks.map((b) => b.startMs), ends = t.blocks.map((b) => b.startMs + (b.passings[b.passings.length - 1] ?? 0) * 1000);
  return { id, ok: true, kind: 'timing', t, t0: Math.min(...starts), t1: Math.max(...ends) };
}

self.onmessage = (e: MessageEvent<WorkJob | ReadJob>) => {
  if (e.data.type === 'read') { (self as unknown as Worker).postMessage(read(e.data)); return; }
  const j = e.data;
  const t0 = performance.now();
  try {
    const timing: TimingSession = j.timing.name === NO_TRACK && j.timing.data === '' ? { name: NO_TRACK, blocks: [], source: 'none' }
      : typeof j.timing.data === 'string' ? parseTimingCsv(j.timing.data, j.timing.name) : parseVinkFit(j.timing.data, j.timing.name);
    const ride = j.ride ? parseRideFit(j.ride.data, j.ride.name) : null;
    const summary = analyseTraining({ sid: j.sid, timing, ride, settings: j.settings, profile: j.profile, ttMarks: j.ttMarks, segFix: j.segFix, notInSeries: j.notInSeries });
    const res: WorkResult = { id: j.id, ok: true, summary, ride: ride ? { indoor: !!ride.indoor, maker: ride.maker, start: ride.start ?? null } : null, ms: Math.round(performance.now() - t0) };
    (self as unknown as Worker).postMessage(res);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: j.id, ok: false, error: String(err instanceof Error ? err.message : err) } satisfies WorkResult);
  }
};
