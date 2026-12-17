// Synk mot tidtakingen: forskyvningen og hvor sikker den er.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { parseRideFit } from '../src/lib/parse/fit';
import { parseTimingCsv } from '../src/lib/parse/timing';
import { analyse, buf, demoRide, demoTiming } from './helpers';

describe('synk', () => {
  it('eksempeldataene: endelig spenn rundt forskyvningen', () => {
    const a = analyse(demoTiming(), demoRide()).align!;
    expect(Number.isFinite(a.rangeMs[0]) && Number.isFinite(a.rangeMs[1])).toBe(true);
    expect(a.rangeMs[0]).toBeLessThanOrEqual(a.offsetMs);
    expect(a.rangeMs[1]).toBeGreaterThanOrEqual(a.offsetMs);
  });
  it('helt rene data (tempoløpsfila): spennet er ikke ±uendelig', () => {
    // Beste forskyvning fra finjusteringen ligger mellom punktene i kurven; før ga det «+Infinity til −Infinity s»
    const t = parseTimingCsv(fs.readFileSync('tests/data/2026-12-06_tt-sporthive.csv', 'utf8'), '2026-12-06_tt-sporthive.csv');
    const r = parseRideFit(buf('tests/data/2026-12-06_tt-ride.fit'), 'tt-ride.fit');
    const a = analyse(t, r).align!;
    expect(a.rangeMs.every(Number.isFinite)).toBe(true);
    expect(a.rangeMs[0]).toBeLessThanOrEqual(a.offsetMs);
    expect(a.rangeMs[1]).toBeGreaterThanOrEqual(a.offsetMs);
  });
});
