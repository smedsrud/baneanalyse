/**
 * Varianter av eksempel-FIT-en der en sensor er fjernet (uten watt, kadens, puls, fart), laget i minnet.
 * Brukes både av Vitest-testene og sidetestene (Playwright), så den importerer ingenting fra appen.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Decoder, Encoder, Stream, Profile } from '@garmin/fitsdk';

const DEMO_FIT = path.resolve('public/demo/2026-11-29_ride.fit') // fra prosjektmappa (npm test og npm run test:sider kjøres der);
const readAb = (file: string): ArrayBuffer => { const b = fs.readFileSync(file); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const toAb = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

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
  const { messages } = new Decoder(Stream.fromArrayBuffer(readAb(DEMO_FIT))).read({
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
