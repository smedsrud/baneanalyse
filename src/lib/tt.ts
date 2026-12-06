/**
 * Tempoløp mot klokka: 500 m, 1 km (kilo) og forfølgelse (2, 3 og 4 km).
 * Kjennetegn, alle fra dataene:
 * 1. Start fra lav fart: stående eller nesten stående (under 15 km/t), så eksplosiv watt. Sensorene viser ofte 0 eller
 *    en fast lav fart de første metrene, så vi krever ikke 0.
 * 2. Startsted: der distansen går opp i hele og halve runder mot mål. På 200 m: kilo på start/mål, 500 m på 100 m-merket.
 *    Starten må ligge på en sløyfe (passering få sekunder fra watt-starten); da regnes tiden fra sløyfa, som i et løp.
 *    Forfølgelse starter på forfølgelsesstreken, uten sløyfe, så første passering kommer etter resten av runden
 *    (110 m fra 90 m-streken, 10 m fra 190). Brukeren kan lage egne segmenter, så heller streng enn raus.
 * 3. Distanse: draget går opp i konkurransedistansen, og det slutter der: watten faller når distansen er nådd.
 * 4. Intensitet: snittwatt over FTP (forfølgelse) eller langt over (kilo, 500 m).
 * Et intervall på 3000 m har verken stående start eller slutt nøyaktig på distansen.
 */
import type { BlockView } from './model';
import { mean, bestRolling } from './stats';

export type TTKind = '500' | 'kilo' | 'pursuit';
export interface TTSplit { label: string; fromM: number; toM: number; time: number; kmh: number; w: number | null }
/**
 * Delene av løpet, hver for seg: starten (første 5 s), resten fram til første sløyfe, så hver 100 m (eller hver runde
 * uten 100 m-sløyfe). a og b er tid i bolken. Fart bare der begge ender ligger på en sløyfe (ikke etter 5 s).
 */
export interface TTPart { label: string; a: number; b: number; time: number; /** Tid fra start ved slutten av delen. */ at: number; kmh: number | null; w: number | null }
export interface TT {
  id: string;
  block: number;
  kind: TTKind;
  /** Konkurransedistansen (m). */
  dist: number;
  event: string;
  /** Hvor starten var: start/mål eller forfølgelsesstreken (m etter start/mål). */
  startAt: 0 | 90 | 100 | 190;
  /** Farten (km/t) idet watten tok av: 0 = stående. */
  startKmh: number;
  /** Watt i løpet: høyeste verdi, snitt første 5 og 10 s fra start, beste 5 og 10 s. */
  w: { peak: number | null; first5: number | null; first10: number | null; best5: number | null; best10: number | null; best5At: number | null; best10At: number | null };
  parts: TTPart[];
  /** Starten: største kraft på pedalen (dreiemoment, Nm = watt / vinkelfart) de første 10 s, kadensen da, og snittkadens første 5 s. */
  start: { torque: number | null; torqueRpm: number | null; torqueAt: number | null; cad5: number | null };
  /** Brukeren har sagt at dette ikke var et tempoløp (kan angres). */
  rejected?: boolean;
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
      // 1. Lav fart (under 15 km/t i 2 s) og ennå ikke tråkket i gang
      const low = kmh(t - 2) < 15 && kmh(t - 1) < 15 && kmh(t) < 15 && (at(pw, t) ?? 0) < 0.6 * ftp;
      if (!low) { t += 0.5; continue; }
      // Watt-starten: første gang over FTP innen 6 s
      let ts = t;
      while (ts < t + 6 && (at(pw, ts) ?? 0) < ftp) ts += 0.2;
      if ((at(pw, ts) ?? 0) < ftp) { t += 1; continue; }
      const startKmh = kmh(ts - 0.5);
      if (startKmh >= 15) { t = ts + 1; continue; }
      let peak = 0, peakT = ts, vmax = 0;
      for (let k = ts; k <= ts + 8; k += 0.25) { const w = at(pw, k) ?? 0; if (w > peak) { peak = w; peakT = k; } vmax = Math.max(vmax, kmh(k)); }
      if (peak < 1.8 * ftp || vmax < 25) { t = ts + 1; continue; }
      // Slutt: watten faller under halve FTP i 3 s (etter minst 20 s)
      let te = ts + 20;
      while (te < v.t1 && (mean(pw, te, te + 3) ?? 0) >= 0.5 * ftp) te += 0.25;
      // 2. Startsted: en sløyfe (start/mål eller 100 m) passert fra 3 s før til 2 s etter watt-starten.
      // Lav fart der gir under ca 12 m, og sensorene skjuler uansett de første metrene. Ikke lenger etter: en stående
      // start på 90 m-streken når 100 m-sløyfa etter 3–4 s, og skal ikke tas for en start på 100 m.
      const near = (x: number) => x >= ts - 3 && x <= ts + 2;
      const finI = p.findIndex(near);
      const midI = trackLength === 200 && v.block.mids ? v.block.mids.findIndex((m) => m != null && near(m)) : -1;
      let startAt: 0 | 90 | 100 | 190 | null = null;
      if (finI >= 0) { startAt = 0; ts = p[finI]; }
      else if (midI >= 0) { startAt = 100; ts = v.block.mids![midI]!; }
      // Til litt etter at watten slipper: man slutter ofte å tråkke rett før streken
      const inside = p.map((x, i) => i).filter((i) => p[i] >= ts - 0.01 && p[i] < te + 3);
      if (!inside.length) { t = te; continue; }
      const laps = inside.slice(0, -1).map((i) => v.lapDist?.[i]).filter((x): x is number => !!x && x > 150);
      const scale = laps.length ? trackLength / laps.sort((a, b) => a - b)[Math.floor(laps.length / 2)] : 1;
      const dist = (a: number, b: number) => { let d = 0; for (let k = a; k < b; k += 0.1) d += (kmh(k) / 3.6) * Math.min(0.1, b - k); return d * scale; };
      const first = p[inside[0]];
      if (startAt === null) {
        // Uten sløyfe: forfølgelsesstreken, ut fra distansen til første passering
        const dp = dist(ts, first);
        startAt = Math.abs(dp - 10) < 8 ? 190 : Math.abs(dp - 110) < 18 ? 90 : null;
        if (startAt === null) { t = te; continue; }
      }
      const d1 = startAt === 0 ? 0 : startAt === 100 ? trackLength - 100 : dist(ts, first);
      const dTot = d1 + (inside.length - 1) * trackLength + dist(p[inside[inside.length - 1]], te);
      // 3. Distanse og slutt på distansen
      let best: (typeof EVENTS)[number] | null = null, err = Infinity;
      for (const e of EVENTS) {
        // Fra streken: start der distansen ender på start/mål (500 m på 200 m-bane: 100 m-merket)
        const okStart = e.from === 'line' ? startAt === (trackLength - (e.dist % trackLength)) % trackLength : startAt === 90 || startAt === 190;
        const de = Math.abs(dTot - e.dist);
        if (okStart && de < Math.max(30, 0.03 * e.dist) && de < err) { err = de; best = e; }
      }
      const id = `tt-${v.block.index}-${inside[0]}`;
      if (!best) { t = te; continue; }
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
      const reasons = [`${startKmh < 4 ? 'stående start' : `start fra ${Math.round(startKmh)} km/t`} (toppwatt ${Math.round(peak)} W)`,
        startAt === 0 ? 'start på start/mål' : startAt === 100 ? 'start på 100 m-merket' : `start på pursuit ${startAt! > trackLength / 2 ? 'front' : 'back'} (første passering etter ${trackLength - startAt!} m)`,
        `${Math.round(dTot)} m, slutter på ${best.dist} m`];
      if (intense) reasons.push(`snitt ${Math.round(avgW!)} W (${Math.round((100 * avgW!) / ftp)} % av FTP)`);
      const confidence = Math.min(1, 0.55 + (intense ? 0.25 : 0) + (err < 15 ? 0.2 : 0.1));
      if (confidence < 0.7) { t = te; continue; }

      // Mellomtider: første del, hele runder, siste del
      const splits: TTSplit[] = [];
      const seg = (label: string, a: number, b: number, fromM: number, toM: number) => splits.push({ label, fromM, toM, time: b - a, kmh: ((toM - fromM) / (b - a)) * 3.6, w: mean(pw, a, b) });
      if (d0 > 0) seg(`Start (${d0} m)`, ts, first, 0, d0);
      for (let k = 0; k < before.length - 1; k++) seg(`Runde ${k + 1}`, p[before[k]], p[before[k + 1]], d0 + k * trackLength, d0 + (k + 1) * trackLength);
      if (rem > 0.5) seg(`Siste ${Math.round(rem)} m`, p[lastI], tf, coveredAtLast, best.dist);
      // Per 100 m, bare der det ligger en sløyfe (start/mål og 100 m). Ingen utregnede mellomtider mellom sløyfene.
      // Forfølgelse starter og slutter på streken uten sløyfe, så der vises bare rundene.
      const km: TTSplit[] = [];
      if ((startAt === 0 || startAt === 100) && v.block.mids) {
        const iFirst = inside[0];
        const ev: { t: number; m: number }[] = [];
        for (let i = 0; i < p.length; i++) ev.push({ t: p[i], m: d0 + (i - iFirst) * trackLength });
        v.block.mids.forEach((x, k) => { if (x != null) ev.push({ t: x, m: d0 + (k - iFirst) * trackLength + trackLength / 2 }); });
        const loops = ev.filter((e) => e.m >= 0 && e.m <= best!.dist && e.t >= ts - 0.01 && e.t <= tf + 0.01).sort((a, b) => a.t - b.t);
        for (let k = 1; k < loops.length; k++) {
          const a = loops[k - 1], b2 = loops[k];
          km.push({ label: `${a.m}–${b2.m} m`, fromM: a.m, toM: b2.m, time: b2.t - a.t, kmh: ((b2.m - a.m) / (b2.t - a.t)) * 3.6, w: mean(pw, a.t, b2.t) });
        }
      }

      out.push({
        id, block: v.block.index, kind: best.kind, dist: best.dist, event: best.name, startAt: startAt!, startKmh, ts, tf, time: tf - ts,
        lapFrom: Math.max(0, inside[0] - 1), lapTo: rem > 0.5 ? lastI : lastI - 1, avgW, peakW: Math.round(peak), peakCad: cad ? at(cad, peakT) : null,
        firstPassS: first - ts, firstPassM: d0, splits, km, confidence, reasons, w: wStats(pw, ts, tf), start: startForce(pw, cad ?? null, ts), parts: partsOf(km.length ? km : splits, ts, pw), rejected: reject.has(id) || undefined,
      });
      t = te + 5;
    }
  }
  return out;
}

function wStats(pw: BlockView['power'][number], a: number, b: number): TT['w'] {
  let peak: number | null = null;
  for (let k = a; k <= b; k += 0.25) { const w = at(pw, k); if (w !== null && (peak === null || w > peak)) peak = w; }
  const r = (x: number | null | undefined) => (x == null ? null : Math.round(x));
  const b5 = bestRolling(pw, 5, a, b), b10 = bestRolling(pw, 10, a, b);
  return { peak: r(peak), first5: r(mean(pw, a, a + 5)), first10: r(mean(pw, a, a + 10)), best5: r(b5?.v), best10: r(b10?.v), best5At: b5 ? b5.t - 2.5 : null, best10At: b10 ? b10.t - 5 : null };
}

/** Dreiemoment fra watt og kadens (under 20 rpm er kadensen for usikker). */
function startForce(pw: BlockView['power'][number], cad: BlockView['cadence'][number] | null, ts: number): TT['start'] {
  let best: { n: number; rpm: number; t: number } | null = null;
  if (cad) for (let k = ts; k <= ts + 10; k += 0.25) {
    const w = at(pw, k), c = at(cad, k);
    if (w == null || c == null || c < 20) continue;
    const n = w / ((2 * Math.PI * c) / 60);
    if (!best || n > best.n) best = { n, rpm: c, t: k - ts };
  }
  const c5 = cad ? mean(cad, ts, ts + 5) : null;
  return { torque: best ? Math.round(best.n) : null, torqueRpm: best ? Math.round(best.rpm) : null, torqueAt: best ? best.t : null, cad5: c5 === null ? null : Math.round(c5) };
}

/** Delene: start (5 s), resten av første del, så radene (100 m eller runder) etter hverandre fra start. */
function partsOf(rows: TTSplit[], ts: number, pw: BlockView['power'][number]): TTPart[] {
  const out: TTPart[] = [];
  let t = ts;
  rows.forEach((x, k) => {
    const a = t, b = t + x.time;
    if (k === 0 && x.time > 6) {
      out.push({ label: 'Første 5 s', a, b: a + 5, time: 5, at: 5, kmh: null, w: mean(pw, a, a + 5) });
      out.push({ label: `5 s – ${x.toM} m`, a: a + 5, b, time: x.time - 5, at: b - ts, kmh: null, w: mean(pw, a + 5, b) });
    } else out.push({ label: x.label.startsWith('Runde') ? x.label : `${x.fromM} m – ${x.toM} m`, a, b, time: x.time, at: b - ts, kmh: x.kmh, w: x.w });
    t = b;
  });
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
    // Første 100 m har starten i seg; sammenlign raskeste og siste
    const fast = tt.km.slice(1).reduce((a, b) => (b.time < a.time ? b : a)), last = tt.km[tt.km.length - 1];
    if (last !== fast) out.push(`Raskeste 100 m ${fast.label} (${n2(fast.time)} s), siste ${n2(last.time)} s${last.time > fast.time * 1.03 ? '. Fall mot slutten' : ''}.`);
  }
  if (tt.avgW !== null && ftp) out.push(`Snitt ${Math.round(tt.avgW)} W (${Math.round((100 * tt.avgW) / ftp)} % av FTP).`);
  return out;
}
