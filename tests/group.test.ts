// Paring av tidtaking og sykkelfiler, og meldingene når de ikke passer sammen i tid eller dato.
import { describe, it, expect } from 'vitest';
import { pair, type TimingItem, type RideItem } from '../src/lib/group';
import type { TimingSession } from '../src/lib/types';

const H = 3600e3, DAY = 24 * H;
const t0 = Date.UTC(2026, 10, 29, 17, 0); // 18:00 norsk tid
const timing = (name: string, start: number, end: number): TimingItem => ({
  file: { name } as File, stored: { name, kind: 'csv', data: '', size: 0 },
  t: { name, blocks: [{ startMs: start }] } as unknown as TimingSession, t0: start, t1: end,
});
const ride = (name: string, start: number, end: number): RideItem => ({ file: { name } as File, stored: { name, kind: 'fit', data: new ArrayBuffer(0), size: 0 }, t0: start, t1: end });

describe('pair', () => {
  it('kobler filene som overlapper i tid, uten melding', () => {
    const g = pair([timing('bane.csv', t0, t0 + H)], [ride('ride.fit', t0 - 600e3, t0 + 2 * H)]);
    expect(g.groups[0].ride?.file.name).toBe('ride.fit');
    expect(g.notes).toEqual([]);
  });
  it('velger sykkelfila som overlapper mest', () => {
    const g = pair([timing('bane.csv', t0, t0 + H)], [ride('kort.fit', t0 + 50 * 60e3, t0 + 2 * H), ride('lang.fit', t0, t0 + H)]);
    expect(g.groups[0].ride?.file.name).toBe('lang.fit');
    expect(g.looseRides.map((r) => r.file.name)).toEqual(['kort.fit']);
    expect(g.notes[0]).toMatch(/kort\.fit: rundetidene fra 29\.11\.2026 er allerede koblet/);
  });
  it('samme dag uten overlapp: koblet, med råd om klokka', () => {
    const g = pair([timing('bane.csv', t0, t0 + H)], [ride('ride.fit', t0 - 5 * H, t0 - 4 * H)]);
    expect(g.groups[0].ride?.file.name).toBe('ride.fit');
    expect(g.notes[0]).toMatch(/samme dag, men overlapper ikke i tid.*klokka/);
  });
  it('sykkelfil fra en annen dag behandles for seg', () => {
    const g = pair([timing('bane.csv', t0, t0 + H)], [ride('ride.fit', t0 + 7 * DAY, t0 + 7 * DAY + H)]);
    expect(g.groups[0].ride).toBeNull();
    expect(g.notes).toEqual([
      expect.stringMatching(/bane\.csv: ingen sykkeldata fra samme tid.*kobles de sammen/),
      expect.stringMatching(/ride\.fit: fra 06\.12\.2026, ikke samme dag/),
    ]);
  });
});
