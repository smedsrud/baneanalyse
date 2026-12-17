/**
 * Felles for testene: eksempeldataene fra public/demo, analysen med faste innstillinger, og varianter av
 * eksempel-FIT-en der en sensor er fjernet (uten watt, kadens, puls, fart).
 */
import fs from 'node:fs';
import path from 'node:path';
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

export { VARIANTS, type Variant, demoFitWithout } from './fitvariants';
import { demoFitWithout, type Variant } from './fitvariants';

export function demoRideWithout(v: Variant): Ride {
  return parseRideFit(demoFitWithout(v), `2026-11-29_ride-${v}.fit`);
}
