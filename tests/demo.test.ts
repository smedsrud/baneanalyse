/**
 * Fasit for hele analysen av eksempeldataene: gjenkjente drag, F200-tallene, funnene og sammendraget som lagres.
 * Endrer en endring tallene, feiler testen og viser forskjellen. Er endringen ment, oppdater fasiten med
 * `npm test -- -u` og se over diffen i tests/__snapshots__/ før commit.
 */
import { describe, it, expect } from 'vitest';
import { analyse, demoRide, demoTiming } from './helpers';

/** Runder av tall så små flyttallsforskjeller ikke gir støy, og dropper funksjoner og store serier. */
function plain(x: unknown, depth = 0): unknown {
  if (typeof x === 'number') return Number.isFinite(x) ? Math.round(x * 1000) / 1000 : String(x);
  if (x === null || typeof x !== 'object') return typeof x === 'function' ? undefined : x;
  if (depth > 6) return '…';
  if (Array.isArray(x)) return x.length > 400 ? `[${x.length} verdier]` : x.map((v) => plain(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) { const p = plain(v, depth + 1); if (p !== undefined) out[k] = p; }
  return out;
}

const timing = demoTiming();
const A = analyse(timing, demoRide());

describe('eksempeldataene (29.11.2026, Asker)', () => {
  it('synk og utveksling', () => {
    expect(plain({ offsetMs: A.offsetMs, align: A.align, gears: A.gears, ftp: A.detection?.ftp, wSizeKj: A.wSizeKj })).toMatchSnapshot();
  });
  it('gjenkjente drag', () => {
    expect(plain(A.detection?.segments.map((s) => ({ id: s.id, type: s.type, block: s.block, laps: [s.lapFrom, s.lapTo], t: [s.t0, s.t1] })))).toMatchSnapshot();
  });
  it('F200: tid, fart, watt, CdA, ideell innsats og hva som mangler', () => {
    expect(plain((A.f200s ?? []).map((r) => ({
      id: r.segment.id, lapTime: r.lapTime, kmh: r.kmh, maxW: r.maxW, avgW: r.avgW, cdA: r.cdA,
      ideal: r.ideal ? { gainS: r.ideal.gainS, baseTime200: r.ideal.baseTime200, entryKmh: r.ideal.entryKmh, wkjBefore: r.ideal.wkjBefore, effort: r.ideal.effort } : null,
      headline: r.headline, missing: r.missing, phases: r.phases?.map((p) => ({ key: p.key, status: p.status, text: p.text })),
    })))).toMatchSnapshot();
  });
  it('funnene', () => {
    // Uten hele F200-rapporten som hvert funn peker på (den er dekket over)
    expect(plain((A.findings ?? []).map(({ report: _r, ...f }) => f))).toMatchSnapshot();
  });
  it('sammendraget som lagres per trening', () => {
    expect(plain(A.summary)).toMatchSnapshot();
  });
});

describe('bare rundetider', () => {
  it('gjenkjenner drag uten sykkeldata', () => {
    const B = analyse(timing, null);
    expect(plain(B.detection?.segments.map((s) => ({ id: s.id, type: s.type })))).toMatchSnapshot();
  });
});
