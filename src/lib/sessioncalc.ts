/**
 * Tall for én trening som sidene viser: CdA i en runde og i et intervall, og tallene for et eget drag. Rene funksjoner.
 */
import type { Analysis } from './pipeline';
import type { Segment } from './detect';
import type { CdaLap, Stance } from './profile';
import type { TimingSession } from './types';
import type { BlockView } from './model';
import { RHO, ETA, G } from './constants';
import { mean, max as maxOf, energyKJ, aboveKJ } from './stats';

/** Det CdA regnes fra: rundene med CdA, de jevne rundene, vekt og rullemotstand for dagen. */
interface Aero { lapsCda: CdaLap[]; steadyNow: NonNullable<Analysis['steadyNow']>; riderKg: number; bikeKg: number; crrDay: number }

/** Regnestykket for én runde: medianrunden i stillingen, med alle leddene i watt. */
export function cdaCalcOf(st: Stance, inp: Aero) {
  const { lapsCda, steadyNow, riderKg, bikeKg, crrDay } = inp;
  const ls = lapsCda.filter((l) => l.block === st.block && l.lap >= st.from && l.lap <= st.to).sort((a, b) => a.cda - b.cda);
  const l = ls[Math.floor((ls.length - 1) / 2)];
  const sl = l && steadyNow.find((x) => x.block === l.block && x.lap === l.lap);
  if (!l || !sl) return null;
  const m = riderKg + bikeKg, v = sl.kmh / 3.6;
  const P = sl.w, wheel = ETA * P, loss = P - wheel, roll = crrDay * m * G * v, acc = sl.acc, air = wheel - acc - roll;
  return { lap: l.lap, block: l.block, P, wheel, loss, roll, acc, air, v, m, cda: air / (0.5 * RHO * v ** 3) };
}

/**
 * CdA i et intervall: median av de jevne rundene etter akselerasjonen (første runde regnes ikke med), med farten du
 * faktisk kjørte (distanse fra sykkelen, ikke svart strek) og watt til fartsendring trukket fra. Minst to runder.
 */
export function intervalCdaOf(sg: Segment, inp: Omit<Aero, 'lapsCda'>): { cda: number; n: number } | null {
  const { steadyNow, riderKg, bikeKg, crrDay } = inp;
  const m = riderKg + bikeKg;
  const xs = steadyNow.filter((l) => l.block === sg.block && l.lap - 1 >= sg.lapFrom + 1 && l.lap - 1 <= sg.lapTo)
    .map((l) => { const v = l.kmh / 3.6; return (ETA * l.w - l.acc - crrDay * m * G * v) / (0.5 * RHO * v ** 3); })
    .filter((c) => c > 0.12 && c < 0.6).sort((a, b) => a - b);
  return xs.length >= 2 ? { cda: xs[Math.floor(xs.length / 2)], n: xs.length } : null;
}

/** Tallene for et felt i en bolk (eget drag): varighet, runder, watt, energi, fart, distanse og puls. */
export function markStatsOf(bi: number, a: number, b: number, inp: { views: BlockView[]; timing: TimingSession | null; ftp: number | null }) {
  const { views, timing } = inp;
  const v = views[bi], blk = timing?.blocks[bi];
  if (!v || !blk) return null;
  const pw = v.power[0], sp = v.speed.find((x) => x.key === 'raw') ?? v.speed[0], hr = v.hr[0];
  const kmh = sp && sp.key !== 'lap' ? mean(sp, a, b) : null;
  return {
    dur: b - a, laps: blk.passings.filter((p) => p >= a && p <= b).length,
    avgW: pw ? mean(pw, a, b) : null, maxW: pw ? maxOf(pw, a, b)?.v ?? null : null,
    kj: pw ? energyKJ(pw, a, b) : null, wkj: pw && inp.ftp ? aboveKJ(pw, a, b, inp.ftp) : null,
    kmh, km: kmh !== null ? (kmh / 3.6) * (b - a) / 1000 : null, hr: hr ? mean(hr, a, b) : null,
  };
}
