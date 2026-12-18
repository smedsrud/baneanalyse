// Feeden: varslene (bolker uten sensordata, synk uten lap-trykk, CdA/Crr-test) er like for alle dager,
// enten dagen er åpen (fra analysen) eller ikke (fra sammendraget som ble lagret).
import { describe, it, expect } from 'vitest';
import { feedOf } from '../src/lib/feedview';
import type { SessionInfo } from '../src/lib/store';
import { analyse, demoRide, demoTiming } from './helpers';

const timing = demoTiming();
const A = analyse(timing, demoRide());
const stored = { id: 's1', startMs: A.summary.startMs, nLaps: 50, timing: { name: 'bane.csv' }, ride: { name: 'ride.fit' }, summary: A.summary } as unknown as SessionInfo;
const base = { timing, detection: A.detection, singleRows: [], stancesNow: [], dayStartMs: A.summary.startMs, rawRide: null, dayName: () => 'dag' };

describe('varslene i feeden', () => {
  it('sammendraget har varslene: bolk 6–10 utenfor sykkelfila, lap-trykk finnes', () => {
    expect(A.summary.notes?.gaps).toEqual([expect.objectContaining({ kind: 'utenfor', from: 6, to: 10 })]);
    expect(A.summary.notes?.noLapPress).toBe(false);
    expect(A.summary.notes?.lapSync?.offsetMs).toBeTypeOf('number');
  });
  it('dagen som ikke er åpen viser varslene fra sammendraget', () => {
    const [d] = feedOf({ ...base, sessions: [stored], curSid: 'annen', timing: null, liveSummary: null });
    expect(d.live).toBe(false);
    expect(d.notes).toEqual(A.summary.notes);
    expect(d.drag).toEqual(A.summary.dragFound ?? null);
  });
  it('den åpne dagen viser det samme, fra analysen', () => {
    const [d] = feedOf({ ...base, sessions: [stored], curSid: 's1', liveSummary: A.summary });
    expect(d.live).toBe(true);
    expect(d.notes).toEqual(A.summary.notes);
  });
  it('sammendrag fra før 18.12 (uten varsler) gir ingen varsler, ikke feil', () => {
    const old = { ...stored, summary: { ...A.summary, notes: undefined } } as SessionInfo;
    const [d] = feedOf({ ...base, sessions: [old], curSid: null, timing: null, liveSummary: null });
    expect(d.notes).toBeNull();
  });
});
