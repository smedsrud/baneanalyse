// Baneprofilen: Asker-målene skal være de samme som før de ble flyttet ut av koden.
import { describe, it, expect } from 'vitest';
import { ASKER, radius } from '../src/lib/track';
import { defaultParams } from '../src/lib/track3d';
import { ASKER_PROFILE, trackFor, trackById } from '../src/lib/trackprofile';

describe('baneprofil', () => {
  it('alle økter bruker Asker i dag', () => {
    expect(trackFor().id).toBe('asker');
    expect(trackFor({ trackId: 'finnes-ikke' }).id).toBe('asker');
    expect(trackById('asker').config).toBe(ASKER);
  });
  it('Asker-målene', () => {
    expect(ASKER).toEqual({ length: 200, straight: 38, finishAt: 29, pursuit: [190, 90], bankingBend: 46.7 });
    expect(radius(ASKER)).toBeCloseTo(19.735, 3);
    expect(defaultParams(ASKER)).toEqual({ bankStraight: 16.5, bankBend: 46.7, widthStraight: 6.342, widthBend: 6.431, inner: 1.6, blueStraight: 2.35, blueBend: 2.35 });
  });
  it('defaultParams gir en kopi, så profilen ikke endres ved et uhell', () => {
    const p = defaultParams(ASKER);
    p.blueStraight = 9;
    expect(ASKER_PROFILE.geo.blueStraight).toBe(2.35);
  });
  it('hvert mål har en kilde', () => {
    for (const k of [...Object.keys(ASKER_PROFILE.config), ...Object.keys(ASKER_PROFILE.geo)]) expect(ASKER_PROFILE.sources[k], k).toBeDefined();
  });
});
