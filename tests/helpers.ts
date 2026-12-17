/**
 * Felles for testene: eksempeldataene fra public/demo, analysen med faste innstillinger, og varianter av
 * eksempel-FIT-en der en sensor er fjernet (uten watt, kadens, puls, fart).
 */
import fs from 'node:fs';
import path from 'node:path';
import { Decoder, Encoder, Stream, Profile } from '@garmin/fitsdk';
import { parseRideFit } from '../src/lib/parse/fit';
import { parseTimingCsv } from '../src/lib/parse/timing';
import { analyseFull, type PipeSettings, type PipeProfile } from '../src/lib/pipeline';
import type { Ride, TimingSession } from '../src/lib/types';

const DEMO = path.resolve(__dirname, '../public/demo');
export const DEMO_CSV = path.join(DEMO, '2026-11-29_sporthive.csv');
export const DEMO_FIT = path.join(DEMO, '2026-11-29_ride.fit');

export function buf(file: string): ArrayBuffer {
  const b = fs.readFileSync(file);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer;
}
export const toAb = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

export function demoTiming(): TimingSession {
  return parseTimingCsv(fs.readFileSync(DEMO_CSV, 'utf8'), path.basename(DEMO_CSV));
}
export function demoRide(): Ride {
  return parseRideFit(buf(DEMO_FIT), path.basename(DEMO_FIT));
}

export const SETTINGS: PipeSettings = { riderKg: 75, bikeKg: 8, wSizeSet: null, ftpSet: null, cadOptSet: 110, maxHrSet: null, chainring: 50, circMm: 2100, gearSet: false, roundSeries: true };
export const PROFILE: PipeProfile = { cpFit: null, trackFtp: null, profDragCrr: null, profBestCda: null, profMaxHr: null };

export function analyse(timing: TimingSession, ride: Ride | null, settings: Partial<PipeSettings> = {}) {
  return analyseFull({ sid: 'test', timing, ride, settings: { ...SETTINGS, ...settings }, profile: PROFILE, ttMarks: {}, segFix: {} });
}

/** Felt i record-meldingene som fjernes per variant. */
export const VARIANTS = {
  'uten-watt': ['power', 'leftRightBalance'],
  'uten-kadens': ['cadence'],
  'uten-puls': ['heartRate'],
  'uten-fart-kadens': ['cadence', 'speed', 'enhancedSpeed', 'distance'],
} as const;
export type Variant = keyof typeof VARIANTS;

const ORDER: [string, string][] = [['fileIdMesgs', 'FILE_ID'], ['deviceInfoMesgs', 'DEVICE_INFO'], ['eventMesgs', 'EVENT'], ['recordMesgs', 'RECORD'], ['lapMesgs', 'LAP'], ['sessionMesgs', 'SESSION'], ['activityMesgs', 'ACTIVITY']];
const cache = new Map<Variant, ArrayBuffer>();

/** Eksempel-FIT-en skrevet på nytt uten feltene i varianten (bygges én gang per testkjøring). */
export function demoFitWithout(v: Variant): ArrayBuffer {
  const hit = cache.get(v);
  if (hit) return hit;
  const { messages } = new Decoder(Stream.fromArrayBuffer(buf(DEMO_FIT))).read({
    mergeHeartRates: false, includeUnknownData: false, convertDateTimesToDates: true, expandSubFields: false, expandComponents: false, applyScaleAndOffset: true,
  }) as unknown as { messages: Record<string, Record<string, unknown>[]> };
  const enc = new Encoder();
  for (const [k, num] of ORDER) for (const m of messages[k] ?? []) {
    const x: Record<string, unknown> = { ...m };
    if (k === 'recordMesgs') for (const f of VARIANTS[v]) delete x[f];
    for (const key of Object.keys(x)) { const val = x[key]; if (typeof val === 'object' && val !== null && !(val instanceof Date) && !Array.isArray(val)) delete x[key]; }
    try { enc.onMesg((Profile.MesgNum as Record<string, number>)[num], x); } catch { /* felt FIT-SDK-en ikke kan skrive tilbake */ }
  }
  const out = toAb(enc.close());
  cache.set(v, out);
  return out;
}
export function demoRideWithout(v: Variant): Ride {
  return parseRideFit(demoFitWithout(v), `2026-11-29_ride-${v}.fit`);
}
