import type { RideSample, Series } from './types';
import { ROT } from './constants';

/**
 * Anaerob reserve (W′, "batteriet") gjennom treningen, Skibas differensialmodell (Skiba mfl. 2015):
 * - Over terskel (CP): tappes med (P − CP) per sekund.
 * - Under terskel: lades med (W′0 − W′bal) · (CP − P) / W′0 per sekund, altså raskere jo tommere og jo roligere.
 * CP settes lik terskelwatt (FTP). W′0 er batteriets størrelse (J).
 * Gir W′bal (J) per opptakspunkt.
 */
export function wbal(samples: RideSample[], cp: number, w0: number): number[] {
  const out: number[] = new Array(samples.length);
  let bal = w0;
  for (let i = 0; i < samples.length; i++) {
    if (i > 0) {
      const dt = Math.min(5, (samples[i].ms - samples[i - 1].ms) / 1000);
      const p = samples[i].power ?? 0;
      if (p > cp) bal -= (p - cp) * dt;
      else bal += ((w0 - bal) * (cp - p) * dt) / w0;
    }
    out[i] = bal;
  }
  return out;
}

/** Minste batteri (J) som ikke går tomt i treningen: et nedre anslag for W′. */
export function minW0(samples: RideSample[], cp: number): number {
  let lo = 1000, hi = 80000;
  if (Math.min(...wbal(samples, cp, hi)) < 0) return hi;
  for (let k = 0; k < 30; k++) {
    const mid = (lo + hi) / 2;
    if (Math.min(...wbal(samples, cp, mid)) < 0) lo = mid; else hi = mid;
  }
  return hi;
}

/** Batteriet som serie (kJ) i en bolks tid. */
export function wbalSeries(samples: RideSample[], bal: number[], rideStartMs: number, t0: number, t1: number, color: string): Series {
  const t: number[] = [], v: (number | null)[] = [];
  for (let i = 0; i < samples.length; i++) {
    const x = (samples[i].ms - rideStartMs) / 1000;
    if (x < t0 - 2 || x > t1 + 2) continue;
    t.push(x);
    v.push(bal[i] / 1000);
  }
  return { key: 'wbal', label: 'W′bal', color, t, v };
}

/** Bevegelsesenergi (kJ) ved fart v (km/t), med ca 3 % ekstra for hjul som roterer. */
export function kineticKJ(massKg: number, kmh: number): number {
  const v = kmh / 3.6;
  return (0.5 * massKg * v * v * ROT) / 1000;
}
