/**
 * Analysen i egen tråd: tar imot filene for én trening og det som trengs fra profilen, kjører hele analysen
 * (pipeline.ts) og sender sammendraget tilbake. Siden tegnes videre på hovedtråden imens, uten hakking.
 */
import { parseTimingCsv } from './parse/timing';
import { parseVinkFit } from './parse/vinksite';
import { parseRideFit } from './parse/fit';
import { readFile, type ReadResult } from './readfile';
import { analyseTraining, type PipeProfile, type PipeSettings } from './pipeline';
import type { TimingSession } from './types';

/** Les én fil (readfile.ts): banedata eller sykkeldata, med tidsrom og om det er innetrening. */
export interface ReadJob { type: 'read'; id: number; name: string; data: string | ArrayBuffer }
export type { ReadResult };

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

self.onmessage = (e: MessageEvent<WorkJob | ReadJob>) => {
  if (e.data.type === 'read') { (self as unknown as Worker).postMessage(readFile(e.data.id, e.data.name, e.data.data)); return; }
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
