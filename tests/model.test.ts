// Visningen per bolk og hva som mangler i dataene, med eksempel-FIT-en og varianter der en sensor er fjernet.
import { describe, it, expect } from 'vitest';
import { analyse, demoRide, demoRideWithout, demoTiming } from './helpers';
import { dataGaps } from '../src/lib/gaps';

const timing = demoTiming();
// Hver variant analyseres én gang (analysen tar noen sekunder)
const memo = new Map<string, ReturnType<typeof analyse>>();
type R = ReturnType<typeof demoRide>;
const rides: Record<string, () => R | null> = { full: demoRide, none: () => null, ...Object.fromEntries((['uten-watt', 'uten-kadens', 'uten-puls', 'uten-fart-kadens'] as const).map((v) => [v, () => demoRideWithout(v)])) };
const rideMemo = new Map<string, R | null>();
const rideOf = (k: string) => { if (!rideMemo.has(k)) rideMemo.set(k, rides[k]()); return rideMemo.get(k)!; };
const run = (k: string) => { if (!memo.has(k)) memo.set(k, analyse(timing, rideOf(k))); return memo.get(k)!; };
const gapsOf = (k: string) => {
  const ride = rideOf(k), A = run(k);
  return { A, keys: dataGaps({ rawRide: ride, views: A.views, ftp: A.detection?.ftp ?? null, hasBlocks: timing.blocks.length > 0 }).map((g) => g.key) };
};

describe('strømmer uten et eneste tall regnes som manglende', () => {
  it('fullstendige data har watt, kadens og puls i bolkene med sykkeldata', () => {
    const v = run('full').views.find((x) => x.hasRide)!;
    expect(v.power.length).toBe(1);
    expect(v.cadence.length).toBe(1);
    expect(v.hr.length).toBe(1);
  });
  it('uten watt: ingen wattserie i noen bolk', () => {
    expect(run('uten-watt').views.every((v) => v.power.length === 0)).toBe(true);
  });
  it('uten kadens: ingen kadensserie', () => {
    expect(run('uten-kadens').views.every((v) => v.cadence.length === 0)).toBe(true);
  });
});

describe('Mangler i dataene', () => {
  it('ingenting mangler med fullstendige data', () => {
    expect(gapsOf('full').keys).toEqual([]);
  });
  it('bare rundetider', () => {
    expect(gapsOf('none').keys).toEqual(['ride']);
  });
  it('uten watt', () => {
    expect(gapsOf('uten-watt').keys).toEqual(['power']);
  });
  it('uten kadens (hjulsensor finnes)', () => {
    expect(gapsOf('uten-kadens').keys).toEqual(['cadence']);
  });
  it('uten puls', () => {
    expect(gapsOf('uten-puls').keys).toEqual(['hr']);
  });
  it('uten fart og kadens: fart mangler (kadens nevnes ikke i tillegg)', () => {
    expect(gapsOf('uten-fart-kadens').keys).toEqual(['speed']);
  });
});

describe('W′bal', () => {
  it('finnes med watt', () => {
    expect(run('full').wbalViews!.some((w) => w !== null)).toBe(true);
  });
  it('vises ikke uten watt', () => {
    const w = run('uten-watt').wbalViews!;
    expect(w.length).toBeGreaterThan(0);
    expect(w.every((x) => x === null)).toBe(true);
  });
});
