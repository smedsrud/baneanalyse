import { Encoder, Profile } from '@garmin/fitsdk';
import type { Ride } from './types';
import type { BlockView } from './model';
import type { TrackConfig } from './track';
import { TrackGeometry, defaultParams } from './track3d';
import { ASKER_GPS_LAT, ASKER_GPS_LON } from './asker-gps';

/**
 * FIT-fil for opplasting (Strava): sykkelcomputerens watt, kadens, puls og fart, pluss GPS-punkter regnet ut fra banen.
 * Posisjonen kommer fra tidtakingen (passeringer og 100 m) og fordeles etter distanse, på svart linje fra GPX-fila,
 * eventuelt forskjøvet sideveis til linja rytteren lå på. Filene klippes slik at de begynner på start/mål og
 * slutter på siste mål (eller siste 100 m).
 */

/** Ett sammenhengende stykke av fila. Klokketid i epoch ms. block = null: ingen GPS (pause mellom bolker). */
export interface GpsWindow {
  block: number | null;
  startMs: number;
  endMs: number;
  /** Lap-grenser (epoch ms) inne i stykket, inkludert start og slutt. */
  lapEdges?: number[];
}

export interface GpsFitInput {
  ride: Ride;
  views: BlockView[];
  /** Bolkens første passering i epoch ms, inkludert synkforskyvningen mot sykkelcomputeren. */
  blockStartMs: (block: number) => number;
  track: TrackConfig;
  /** Sideforskyvning (m langs dekket fra svart linje) for en runde (1-basert), eller null. */
  lapOffset: (block: number, lap: number) => number | null;
  followLine: boolean;
  /** Antatt høyde over havet for gulvet i velodromen (m). Høyden i punktene = gulv + høyden på dekket fra 3D-modellen. */
  floorAltitude?: number;
  /** Marker som innendørs sykling, så Strava ikke matcher segmenter (sløyfesegmenter gir falske tider). */
  indoor?: boolean;
  /** Ta med GPS-punkter regnet ut fra banen (standard). Uten: bare watt, kadens, puls, fart, distanse og runder. */
  gps?: boolean;
  windows: GpsWindow[];
}

export interface GpsFitResult { bytes: Uint8Array; records: number; distance: number; seconds: number }

/** Høyde for gulvet i Asker-velodromen (m o.h.), 68 m slik Strava har den for Vinksite-sporet. */
export const FLOOR_ALTITUDE = 68;
const SEMI = 2 ** 31 / 180;
const POINT_M = 0.5;
const N = ASKER_GPS_LAT.length;
// meter per grad ved banens breddegrad (WGS84)
const PH = (ASKER_GPS_LAT[0] * Math.PI) / 180;
const M_LAT = 111132.92 - 559.82 * Math.cos(2 * PH) + 1.175 * Math.cos(4 * PH);
const M_LON = 111412.84 * Math.cos(PH) - 93.5 * Math.cos(3 * PH);

/** Punkt på svart linje ved u meter fra starten av oppløpssiden, pluss sideforskyvning utover (horisontalt, m). */
export function gpsAt(u: number, outward = 0): { lat: number; lon: number } {
  const L = N * POINT_M;
  const x = ((((u % L) + L) % L) / POINT_M);
  const i = Math.floor(x), f = x - i, a = i % N, b = (i + 1) % N;
  const lat = ASKER_GPS_LAT[a] + f * (ASKER_GPS_LAT[b] - ASKER_GPS_LAT[a]);
  const lon = ASKER_GPS_LON[a] + f * (ASKER_GPS_LON[b] - ASKER_GPS_LON[a]);
  if (!outward) return { lat, lon };
  // Retning (øst, nord) og utover = til høyre for fartsretningen (mot klokka)
  const tx = (ASKER_GPS_LON[b] - ASKER_GPS_LON[a]) * M_LON, ty = (ASKER_GPS_LAT[b] - ASKER_GPS_LAT[a]) * M_LAT;
  const n = Math.hypot(tx, ty) || 1;
  return { lat: lat + (-tx / n) * outward / M_LAT, lon: lon + (ty / n) * outward / M_LON };
}

type Num = number | null;
function lerp(ts: number[], vs: Num[], x: number): Num {
  const n = ts.length;
  if (!n || x < ts[0] - 1500 || x > ts[n - 1] + 1500) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= x) lo = m; else hi = m; }
  const a = vs[lo], b = vs[hi];
  if (x <= ts[lo]) return a;
  if (x >= ts[hi]) return b;
  if (a === null || b === null) return a ?? b;
  return a + ((x - ts[lo]) / (ts[hi] - ts[lo])) * (b - a);
}


/** Posisjon (grader) og høyde (m) for en bolk på et klokkeslett (epoch ms). */
export function pointAt(inp: Pick<GpsFitInput, 'views' | 'blockStartMs' | 'track' | 'lapOffset' | 'followLine' | 'floorAltitude'>, tg: TrackGeometry, block: number, x: number) {
  const t = (x - inp.blockStartMs(block)) / 1000;
  const pos = inp.views[block].positionAt(t);
  const L = inp.track.length;
  const u = (((inp.track.finishAt + pos.meters) % L) + L) % L;
  const off = inp.followLine && pos.lap !== null ? inp.lapOffset(block, pos.lap) : null;
  const out = off ? off * Math.cos(tg.bank(u)) : 0;
  const g = gpsAt(u, out);
  return { lat: g.lat, lon: g.lon, alt: inp.floorAltitude ?? FLOOR_ALTITUDE };  // flat høyde: sideforskyvning opp i banken ga falske høydemeter
}

const dateOf = (ms: number) => new Date(Math.round(ms / 1000) * 1000);

export function buildGpsFit(inp: GpsFitInput): GpsFitResult {
  const { ride, views, track, windows } = inp;
  const tg = new TrackGeometry(track, defaultParams(track));
  const ts = ride.samples.map((s) => s.ms);
  const spd = ride.samples.map((s) => s.speed);
  const pow = ride.samples.map((s) => s.power);
  const cad = ride.samples.map((s) => s.cadence);
  const hr = ride.samples.map((s) => s.hr);

  const enc = new Encoder();
  // SDK-typene er strengere enn feltene vi trenger; meldingene sjekkes ved innlesing (se test).
  const put = (n: number, m: Record<string, unknown>) => (enc as any).onMesg(n, m);
  const now = new Date();
  put(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'development', product: 0, productName: 'Track Performance', serialNumber: 1, timeCreated: now });

  let dist = 0, nRec = 0, timerMs = 0, firstTs = 0, lastTs = 0;
  let sumP = 0, nP = 0, maxP = 0, sumC = 0, nC = 0, sumH = 0, nH = 0;
  const laps: { start: number; end: number; d0: number; d1: number }[] = [];
  const wins = [...windows].sort((a, b) => a.startMs - b.startMs);

  wins.forEach((w, wi) => {
    const T0 = Math.round(w.startMs / 1000) * 1000;
    const total = w.endMs - w.startMs;
    const times: number[] = [];
    for (let k = 0; k * 1000 <= total + 1; k++) times.push(w.startMs + k * 1000);
    if (total - (times.length - 1) * 1000 >= 500) times.push(w.endMs);
    const stamps = times.map((x, k) => (k === times.length - 1 ? Math.round(x / 1000) * 1000 : Math.round(w.startMs / 1000) * 1000 + k * 1000));
    // sikre stigende sekunder
    for (let k = 1; k < stamps.length; k++) if (stamps[k] <= stamps[k - 1]) stamps[k] = stamps[k - 1] + 1000;

    put(Profile.MesgNum.EVENT, { timestamp: new Date(stamps[0]), event: 'timer', eventType: 'start' });
    const dAt: number[] = [];
    let prevV = 0, prevT = times[0];
    times.forEach((x, k) => {
      const v = lerp(ts, spd, x);
      const vv = v ?? 0;
      if (k > 0) dist += ((prevV + vv) / 2) * ((x - prevT) / 1000);
      prevV = vv; prevT = x; dAt.push(dist);
      const rec: Record<string, unknown> = { timestamp: new Date(stamps[k]), distance: dist };
      if (v !== null) rec.speed = v;
      const p = lerp(ts, pow, x), c = lerp(ts, cad, x), h = lerp(ts, hr, x);
      if (p !== null) { rec.power = Math.round(p); sumP += p; nP++; maxP = Math.max(maxP, p); }
      if (c !== null) { rec.cadence = Math.round(c); sumC += c; nC++; }
      if (h !== null && h > 0) { rec.heartRate = Math.round(h); sumH += h; nH++; }
      if (w.block !== null && inp.gps !== false) {
        const g = pointAt(inp, tg, w.block, x);
        rec.altitude = g.alt;
        rec.positionLat = Math.round(g.lat * SEMI);
        rec.positionLong = Math.round(g.lon * SEMI);
      }
      put(Profile.MesgNum.RECORD, rec);
      nRec++;
    });
    if (wi === 0) firstTs = stamps[0];
    lastTs = stamps[stamps.length - 1];
    timerMs += stamps[stamps.length - 1] - stamps[0];

    // Lap-meldinger fra passeringene
    const edges = w.lapEdges && w.lapEdges.length > 1 ? w.lapEdges : [w.startMs, w.endMs];
    const dAtMs = (x: number) => {
      if (x <= times[0]) return dAt[0];
      if (x >= times[times.length - 1]) return dAt[dAt.length - 1];
      let lo = 0, hi = times.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= x) lo = m; else hi = m; }
      return dAt[lo] + ((x - times[lo]) / (times[hi] - times[lo])) * (dAt[hi] - dAt[lo]);
    };
    for (let i = 0; i + 1 < edges.length; i++) {
      const a = edges[i], b = edges[i + 1];
      const d0 = dAtMs(a), d1 = dAtMs(b);
      laps.push({ start: a, end: b, d0, d1 });
      put(Profile.MesgNum.LAP, {
        timestamp: dateOf(b), startTime: dateOf(a), totalElapsedTime: (b - a) / 1000, totalTimerTime: (b - a) / 1000,
        totalDistance: d1 - d0, sport: 'cycling', subSport: inp.indoor ? 'indoorCycling' : 'track', messageIndex: laps.length - 1,
        event: 'lap', eventType: 'stop',
      });
    }
    put(Profile.MesgNum.EVENT, { timestamp: new Date(stamps[stamps.length - 1]), event: 'timer', eventType: 'stopAll' });
    void T0;
  });

  const elapsed = (lastTs - firstTs) / 1000, timer = timerMs / 1000;
  put(Profile.MesgNum.SESSION, {
    timestamp: new Date(lastTs), startTime: new Date(firstTs), totalElapsedTime: elapsed, totalTimerTime: timer,
    totalDistance: dist, sport: 'cycling', subSport: inp.indoor ? 'indoorCycling' : 'track', firstLapIndex: 0, numLaps: laps.length,
    ...(nP ? { avgPower: Math.round(sumP / nP), maxPower: Math.round(maxP) } : {}),
    ...(nC ? { avgCadence: Math.round(sumC / nC) } : {}),
    ...(nH ? { avgHeartRate: Math.round(sumH / nH) } : {}),
    avgSpeed: timer > 0 ? dist / timer : 0,
    event: 'session', eventType: 'stop',
  });
  put(Profile.MesgNum.ACTIVITY, { timestamp: new Date(lastTs), numSessions: 1, type: 'manual', totalTimerTime: timer, event: 'activity', eventType: 'stop' });
  return { bytes: enc.close(), records: nRec, distance: dist, seconds: timer };
}
