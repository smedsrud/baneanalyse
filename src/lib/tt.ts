/**
 * Tempoløp mot klokka: 500 m, 1 km (kilo) og forfølgelse (2, 3 og 4 km).
 * Kjennetegn, alle fra dataene:
 * 1. Stående start: farten er nær 0, så eksplosiv watt.
 * 2. Startsted: kilo og 500 m starter på start/mål (første passering straks). Forfølgelse starter på
 *    forfølgelsesstreken, så første passering kommer etter resten av runden (110 m fra 90 m-streken, 10 m fra 190).
 * 3. Distanse: draget går opp i konkurransedistansen, og det slutter der: watten faller når distansen er nådd.
 * 4. Intensitet: snittwatt over FTP (forfølgelse) eller langt over (kilo, 500 m).
 * Et intervall på 3000 m har verken stående start eller slutt nøyaktig på distansen.
 */
import type { BlockView } from './model';
import { mean } from './stats';

export type TTKind = '500' | 'kilo' | 'pursuit';
export interface TTSplit { label: string; fromM: number; toM: number; time: number; kmh: number; w: number | null }
export interface TT {
  id: string;
  block: number;
  kind: TTKind;
  /** Konkurransedistansen (m). */
  dist: number;
  event: string;
  /** Hvor starten var: start/mål eller forfølgelsesstreken (m etter start/mål). */
  startAt: 0 | 90 | 190;
  /** Start og mål i bolkens tid, og tiden (s). */
  ts: number;
  tf: number;
  time: number;
  /** Runder (0-basert) som hører til løpet. */
  lapFrom: number;
  lapTo: number;
  avgW: number | null;
  peakW: number | null;
  /** Kadens ved toppwatt i starten. */
  peakCad: number | null;
  /** Tid til første passering på start/mål. */
  firstPassS: number;
  /** Del av distansen fra start til første passering (m). */
  firstPassM: number;
  /** Mellomtider: første del, hver runde, siste del. Og per kilometer. */
  splits: TTSplit[];
  km: TTSplit[];
  /** Hvor sikker gjenkjenningen er (0–1), og grunnene. */
  confidence: number;
  reasons: string[];
}

const EVENTS: { kind: TTKind; dist: number; name: string; from: 'line' | 'pursuit' }[] = [
  { kind: '500', dist: 500, name: '500 m tempo', from: 'line' },
  { kind: 'kilo', dist: 1000, name: '1 km tempo', from: 'line' },
  { kind: 'pursuit', dist: 2000, name: '2000 m forfølgelse', from: 'pursuit' },
  { kind: 'pursuit', dist: 3000, name: '3000 m forfølgelse', from: 'pursuit' },
  { kind: 'pursuit', dist: 4000, name: '4000 m forfølgelse', from: 'pursuit' },
];

/** Verdi i en serie (trapp) ved tid t. */
function at(s: { t: number[]; v: (number | null)[] }, t: number): number | null {
  let lo = 0, hi = s.t.length - 1;
  if (hi < 0 || t < s.t[0] || t > s.t[hi]) return null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s.t[m] <= t) lo = m; else hi = m; }
  return s.v[lo];
}

export function findTT(views: BlockView[], ftp: number | null, trackLength = 200, reject: Set<string> = new Set()): TT[] {
  const out: TT[] = [];
  if (!ftp) return out;
  for (const v of views) {
    const pw = v.power[0], sp = v.speed.find((x) => x.key === 'raw') ?? v.speed[0], cad = v.cadence[0];
    if (!pw || !sp || !v.hasRide) continue;
    const p = v.block.passings;
    const kmh = (t: number) => at(sp, t) ?? 0;
    let t = Math.max(v.t0, p[0] - 120) + 3;
    while (t < v.t1 - 20) {
      // 1. Stående: nesten stille i 3 s, så opp i fart og eksplosiv watt
      const still = kmh(t - 3) < 4 && kmh(t - 1.5) < 4 && kmh(t) < 4;
      if (!still) { t += 0.5; continue; }
      let ts = t;
      while (ts < t + 15 && kmh(ts) < 3) ts += 0.2;
      let peak = 0, peakT = ts, vmax = 0;
      for (let k = ts; k <= ts + 8; k += 0.25) { const w = at(pw, k) ?? 0; if (w > peak) { peak = w; peakT = k; } vmax = Math.max(vmax, kmh(k)); }
      if (peak < 1.8 * ftp || vmax < 25) { t = ts + 1; continue; }
      // Slutt: watten faller under halve FTP i 3 s (etter minst 20 s)
      let te = ts + 20;
      while (te < v.t1 && (mean(pw, te, te + 3) ?? 0) >= 0.5 * ftp) te += 0.25;
      // Distanse fra sykkelens fart, skalert så en runde på svart er 200 m (runder i løpet)
      const inside = p.map((x, i) => i).filter((i) => p[i] > ts && p[i] < te);
      if (!inside.length) { t = te; continue; }
      const laps = inside.slice(0, -1).map((i) => v.lapDist?.[i]).filter((x): x is number => !!x && x > 150);
      const scale = laps.length ? trackLength / laps.sort((a, b) => a - b)[Math.floor(laps.length / 2)] : 1;
      const dist = (a: number, b: number) => { let d = 0; for (let k = a; k < b; k += 0.1) d += (kmh(k) / 3.6) * Math.min(0.1, b - k); return d * scale; };
      const first = p[inside[0]];
      const d1 = dist(ts, first);
      // 2. Startsted
      const startAt: 0 | 90 | 190 | null = d1 < 5 ? 0 : Math.abs(d1 - 10) < 8 ? 190 : Math.abs(d1 - 110) < 18 ? 90 : null;
      const dTot = d1 + (inside.length - 1) * trackLength + dist(p[inside[inside.length - 1]], te);
      // 3. Distanse og slutt på distansen
      let best: (typeof EVENTS)[number] | null = null, err = Infinity;
      for (const e of EVENTS) {
        const okStart = e.from === 'line' ? startAt === 0 : startAt === 90 || startAt === 190;
        const de = Math.abs(dTot - e.dist);
        if (okStart && de < Math.max(30, 0.03 * e.dist) && de < err) { err = de; best = e; }
      }
      const id = `tt-${v.block.index}-${inside[0]}`;
      if (!best || reject.has(id)) { t = te; continue; }
      // Distansene regnes fra strekene, ikke fra sykkelens fart: første del er resten av runden fra startstreken
      const d0 = startAt === 0 ? 0 : trackLength - startAt!;
      // Målgang: fra siste passering før mål, resten av distansen med farten i siste runde
      const before = inside.filter((i) => d0 + inside.indexOf(i) * trackLength <= best!.dist + 1);
      const lastI = before[before.length - 1];
      const coveredAtLast = d0 + inside.indexOf(lastI) * trackLength;
      const rem = best.dist - coveredAtLast;
      const lastLap = v.block.lapTimes[lastI - 1] ?? v.block.lapTimes[lastI] ?? 15;
      const tf = p[lastI] + (rem / trackLength) * lastLap;
      const avgW = mean(pw, ts, tf);
      // 4. Intensitet
      const intense = avgW !== null && avgW >= (best.kind === 'pursuit' ? 0.95 : 1.3) * ftp;
      const reasons = [`stående start (toppwatt ${Math.round(peak)} W)`,
        startAt === 0 ? 'start på start/mål' : `start på forfølgelsesstreken (første passering etter ${trackLength - startAt!} m)`,
        `${Math.round(dTot)} m, slutter på ${best.dist} m`];
      if (intense) reasons.push(`snitt ${Math.round(avgW!)} W (${Math.round((100 * avgW!) / ftp)} % av FTP)`);
      const confidence = Math.min(1, 0.55 + (intense ? 0.25 : 0) + (err < 15 ? 0.2 : 0.1));
      if (confidence < 0.7) { t = te; continue; }

      // Mellomtider: første del, hele runder, siste del
      const splits: TTSplit[] = [];
      const seg = (label: string, a: number, b: number, fromM: number, toM: number) => splits.push({ label, fromM, toM, time: b - a, kmh: ((toM - fromM) / (b - a)) * 3.6, w: mean(pw, a, b) });
      if (d0 > 0) seg(`Start (${d0} m)`, ts, first, 0, d0);
      for (let k = 0; k < before.length - 1; k++) seg(`Runde ${k + 1}`, p[before[k]], p[before[k + 1]], d0 + k * trackLength, d0 + (k + 1) * trackLength);
      seg(`Siste ${Math.round(rem)} m`, p[lastI], tf, coveredAtLast, best.dist);
      // Per kilometer (interpolert i mellomtidene)
      const tAt = (m: number) => { let acc = ts; for (const x of splits) { if (m <= x.toM) return acc + ((m - x.fromM) / (x.toM - x.fromM)) * x.time; acc += x.time; } return tf; };
      const km: TTSplit[] = [];
      const step = best.dist <= 1000 ? 250 : 1000;
      for (let m = 0; m < best.dist; m += step) { const a = tAt(m), b = tAt(Math.min(best.dist, m + step)); km.push({ label: `${m}–${Math.min(best.dist, m + step)} m`, fromM: m, toM: Math.min(best.dist, m + step), time: b - a, kmh: ((Math.min(best.dist, m + step) - m) / (b - a)) * 3.6, w: mean(pw, a, b) }); }

      out.push({
        id, block: v.block.index, kind: best.kind, dist: best.dist, event: best.name, startAt: startAt!, ts, tf, time: tf - ts,
        lapFrom: Math.max(0, inside[0] - 1), lapTo: lastI, avgW, peakW: Math.round(peak), peakCad: cad ? at(cad, peakT) : null,
        firstPassS: first - ts, firstPassM: d0, splits, km, confidence, reasons,
      });
      t = te + 5;
    }
  }
  return out;
}

const n1 = (x: number) => x.toFixed(1).replace('.', ',');
const n2 = (x: number) => x.toFixed(2).replace('.', ',');

/** Coachens stikkord om løpet: start, fordeling og fall. Målte tall, mulige årsaker som spørsmål. */
export function ttNotes(tt: TT, ftp: number | null): string[] {
  const out: string[] = [];
  const full = tt.splits.filter((s) => s.label.startsWith('Runde'));
  out.push(`Start: ${n2(tt.firstPassS)} s til første passering (${Math.round(tt.firstPassM)} m), toppwatt ${tt.peakW} W${tt.peakCad ? ` ved ${Math.round(tt.peakCad)} rpm` : ''}.`);
  if (full.length >= 4) {
    const mid = full.slice(1, -1);
    const avg = mid.reduce((a, b) => a + b.time, 0) / mid.length;
    const firstHalf = full.slice(0, Math.floor(full.length / 2)), secondHalf = full.slice(Math.floor(full.length / 2));
    const fh = firstHalf.reduce((a, b) => a + b.time, 0) / firstHalf.length, sh = secondHalf.reduce((a, b) => a + b.time, 0) / secondHalf.length;
    const fastest = full.reduce((a, b) => (b.time < a.time ? b : a)), slowest = full.reduce((a, b) => (b.time > a.time ? b : a));
    out.push(`Snitt ${n2(avg)} s per runde. Raskest ${fastest.label.toLowerCase()} (${n2(fastest.time)}), tregest ${slowest.label.toLowerCase()} (${n2(slowest.time)}).`);
    const fade = ((sh - fh) / fh) * 100;
    if (fade > 2.5) out.push(`Andre halvdel ${n1(fade)} % tregere enn første. Åpnet for hardt?`);
    else if (fade > 1) out.push(`Farten falt litt: andre halvdel ${n1(fade)} % tregere enn første.`);
    else if (fade < -1.5) out.push(`Andre halvdel ${n1(-fade)} % raskere enn første. Krefter igjen i starten?`);
    else out.push('Jevnt fordelt gjennom løpet.');
  }
  if (tt.km.length >= 3) {
    // Første km har startet i seg; sammenlign andre og siste
    const a = tt.km[1], b = tt.km[tt.km.length - 1];
    out.push(`${tt.dist <= 1000 ? 'Andre og siste del' : 'Andre og siste km'}: ${n2(a.time)} og ${n2(b.time)} s${b.time > a.time * 1.02 ? '. Fall mot slutten' : ''}.`);
  }
  if (tt.avgW !== null && ftp) out.push(`Snitt ${Math.round(tt.avgW)} W (${Math.round((100 * tt.avgW) / ftp)} % av FTP).`);
  return out;
}
