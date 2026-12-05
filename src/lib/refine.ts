import type { BlockView } from './model';
import type { Segment } from './detect';
import { mean } from './stats';

/**
 * Finn den faktiske starten og slutten på et intervall i watten fra sykkelcomputeren.
 *
 * Gjenkjenningen finner intervallene i rundetidene, så de starter og slutter på start/mål. Her ser vi i watten rundt
 * første og siste passering: terskelen er midt mellom watten før (for starten) eller etter (for slutten) og watten
 * midt i draget, og starten er der watten går over terskelen og holder seg der i 5 s (slutten tilsvarende baklengs). Starten kan ligge
 * i runden før første passering (du startet midt på banen) eller inne i første runde (du rullet over start/mål).
 * Gir null når det ikke er watt, eller når draget ikke skiller seg tydelig fra pausen.
 */
export function refineInterval(v: BlockView, s: Segment): { t0: number; t1: number } | null {
  const pw = v.power[0];
  if (!pw || !pw.v.some((x) => x !== null)) return null;
  const p = v.block.passings;
  const L0 = p[s.lapFrom], L1 = p[s.lapTo + 1];
  if (L0 === undefined || L1 === undefined || L1 - L0 < 20) return null;
  // Watt midt i draget: uten første og siste runde når det er nok runder
  const mid0 = s.lapTo - s.lapFrom >= 2 ? p[s.lapFrom + 1] : L0;
  const mid1 = s.lapTo - s.lapFrom >= 2 ? p[s.lapTo] : L1;
  const wInt = mean(pw, mid0, mid1);
  if (wInt === null) return null;
  const before = mean(pw, L0 - 45, L0 - 15), after = mean(pw, L1 + 15, L1 + 45);
  // Hver kant får sin egen terskel: starten mot watten før draget, slutten mot watten etter. Er forskjellen liten
  // (du kjørte nesten like hardt før eller etter), beholdes passeringen for den kanten.
  const thrOf = (rest: number | null) => (rest !== null && wInt - rest >= 60 ? rest + 0.5 * (wInt - rest) : null);
  const thrA = thrOf(before), thrB = thrOf(after);
  if (thrA === null && thrB === null) return null;
  const w = (a: number, b: number) => mean(pw, a, b);
  const lapBefore = s.lapFrom > 0 ? L0 - p[s.lapFrom - 1] : 25;
  const lapAfter = p[s.lapTo + 2] !== undefined ? p[s.lapTo + 2] - L1 : 25;

  // Start: første tidspunkt (fra en runde før første passering) der watten er over terskelen og holder seg der i 5 s
  let t0: number | null = thrA === null ? L0 : null;
  if (thrA !== null) {
    const s0 = L0 - Math.min(lapBefore, 40), s1 = p[s.lapFrom + 1] ?? L1;
    for (let t = s0; t <= s1; t += 0.5) {
      const now = w(t - 1, t + 1), hold = w(t, t + 5);
      if (now !== null && hold !== null && now >= thrA && hold >= thrA) { t0 = t; break; }
    }
  }
  // Slutt: siste tidspunkt (til en runde etter siste passering) der watten har vært over terskelen de siste 5 s
  let t1: number | null = thrB === null ? L1 : null;
  if (thrB !== null) {
    const e0 = p[s.lapTo] ?? L0, e1 = L1 + Math.min(lapAfter, 40);
    for (let t = e1; t >= e0; t -= 0.5) {
      const now = w(t - 1, t + 1), hold = w(t - 5, t);
      if (now !== null && hold !== null && now >= thrB && hold >= thrB) { t1 = t; break; }
    }
  }
  if (t0 === null || t1 === null || t1 - t0 < 10) return null;
  return { t0, t1 };
}
