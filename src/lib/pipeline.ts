/**
 * Hele analysen av én trening som en ren funksjon, uten skjerm og uten Svelte-tilstand, så den kan kjøres i en Web
 * Worker (opplastingskøen) uten at siden hakker. Gir sammendraget som lagres med treningen (profil og feed).
 *
 * Følger kjeden i App.svelte steg for steg: synk → utveksling → blokkvisninger → gjenkjenning → W′bal → F200 og
 * intervaller → drag uten bane → serier → funnradene i feeden → stillinger og CdA/Crr-test → sammendrag.
 * Endres analysen i App, må den endres her også (testskriptet sammenligner de to).
 */
import type { Ride, TimingSession, RideSample } from './types';
import { radius } from './track';
import { trackFor } from './trackprofile';
import { buildBlockView, fmtTime, type BlockView } from './model';
import { fineAlign, offsetFromLapPresses, type AlignResult } from './align';
import { calibrateGears, withBlockCadenceSpeed } from './gear';
import { lapLaterals, halfLaterals, lateralToOffset, FENCE } from './line';
import { TrackGeometry, defaultParams, extraToLateral } from './track3d';
import { detect, segmentLabel, type Segment } from './detect';
import { f200Report, intervalReport, type Cause, type IntervalRow, type F200Report } from './analysis';
import { ttNotes } from './tt';
import { CAD_OPT_DEFAULT, MODEL_VERSION } from './constants';
import { cdaLaps, stances, summarize, speedAt, steadyLaps, dragTest, cdaFrom, CRR_DEFAULT, type SessionSummary } from './profile';
import { wbal, minW0, wbalSeries } from './wbal';
import { f200Profile, meanMax, fitCadence } from './ideal';
import { keyFindings } from './findings';
import { sensorGapsOf } from './feedview';
import { overviewRows } from './overview';
import { analyseSession } from './session';
import { refineInterval } from './refine';
import { powerEfforts, type PowerEffort } from './powerEfforts';

export interface PipeSettings {
  riderKg: number; bikeKg: number; wSizeSet: number | null; ftpSet: number | null; cadOptSet: number; maxHrSet: number | null;
  chainring: number; circMm: number; gearSet: boolean; roundSeries: boolean;
}
/** Det som kommer fra profilen og andre treninger (regnes på hovedtråden og sendes med). */
export interface PipeProfile {
  cpFit: { cp: number; wPrime: number } | null;
  trackFtp: number | null;
  /** Rullemotstand fra siste bekreftede test i andre treninger. */
  profDragCrr: number | null;
  /** Laveste CdA i profilens stillinger. */
  profBestCda: number | null;
  profMaxHr: number | null;
}
export interface PipeInput {
  sid: string;
  timing: TimingSession;
  ride: Ride | null;
  settings: PipeSettings;
  profile: PipeProfile;
  /** Brukerens valg for treningen: tempoløp bekreftet/avvist, og start/slutt rettet på drag. */
  ttMarks: Record<string, 'yes' | 'no'>;
  segFix: Record<string, { t0: number; t1: number }>;
  /** Drag du har tatt ut av serien sin. */
  notInSeries?: string[];
}

const nb2 = (x: number, d = 2) => x.toFixed(d).replace('.', ',');

/**
 * Analysen av én trening, med alle mellomresultatene: den eneste. Køen bruker sammendraget (analyseTraining),
 * appen bruker alt (grafer, dragsider, avspilling). sync: synken appen har funnet eller du har justert (ellers finnes
 * den her). causeAltKnown: synk-sjekken av F200 fra det lagrede sammendraget, så den ikke regnes på nytt.
 */
export interface FullInput extends PipeInput {
  sync?: { align: AlignResult | null; offsetMs: number } | null;
  causeAltKnown?: Record<string, Cause[]> | null;
}
export type Analysis = ReturnType<typeof analyseFull>;

export function analyseTraining(inp: PipeInput): SessionSummary {
  return analyseFull(inp).summary;
}

export function analyseFull(inp: FullInput) {
  const { sid, timing, settings: S, profile: P, ttMarks, segFix } = inp;
  const inSeries = (x: { segment: { id: string } }) => !inp.notInSeries?.includes(x.segment.id);
  const rawRide = inp.ride;
  const track = trackFor().config;
  const tg3 = new TrackGeometry(track, defaultParams(track));
  const toHeight = extraToLateral(tg3, lateralToOffset, FENCE);
  const profile = (() => {
    const pr = f200Profile(track, radius(track), 0);
    const d = tg3.dFromMeters(track.length - pr.diveFrom);
    return { ...pr, H: tg3.point(d, lateralToOffset(FENCE, tg3.blue(d), tg3.width(d))).y };
  })();
  const mass = S.riderKg + S.bikeKg;

  // Synk mot tidtakingen
  let align: AlignResult | null = null, offsetMs = 0;
  if (inp.sync) { align = inp.sync.align; offsetMs = inp.sync.offsetMs; }
  else if (rawRide && timing.blocks.length) {
    const presses = offsetFromLapPresses(timing.blocks, rawRide);
    const center = presses ?? 0;
    const a = fineAlign(timing.blocks, rawRide, center, presses !== null ? 5000 : 30000);
    if (a) { align = a; offsetMs = a.offsetMs; } else offsetMs = center;
  }
  // Utveksling og fart fra kadens
  const gears = rawRide && align?.useCadence ? calibrateGears(timing.blocks, rawRide, offsetMs, track.length, S.gearSet ? { chainring: S.chainring, circMm: S.circMm } : null) : null;
  const ride = rawRide && gears ? withBlockCadenceSpeed(rawRide, timing.blocks, offsetMs, gears) : rawRide;
  const views: BlockView[] = timing.blocks.map((b) => buildBlockView(b, track.length, ride, offsetMs));
  const noTrack = !timing.blocks.length;

  // Gjenkjenning
  const ftpIn = S.ftpSet ?? (noTrack ? P.cpFit?.cp ?? P.trackFtp ?? ride?.ftp : ride?.ftp ?? P.cpFit?.cp);
  const reject = new Set(Object.entries(ttMarks).filter(([, v]) => v === 'no').map(([k]) => k));
  const detection = views.length || noTrack ? detect(views, track.length, ftpIn ?? undefined, reject) : null;
  if (!detection) return { align, offsetMs, gears, ride, views, noTrack, detection: null, summary: summarize('track', rawRide, timing.blocks[0]?.startMs ?? rawRide?.samples[0]?.ms ?? 0) } as const;

  // W′bal
  const cp = detection.ftp ?? null;
  const wMinKj = rawRide && cp ? minW0(rawRide.samples, cp) / 1000 : null;
  const wSizeKj = S.wSizeSet ?? (P.cpFit ? Math.max(P.cpFit.wPrime / 1000, wMinKj ?? 0) : wMinKj ? Math.max(20, Math.ceil(wMinKj)) : 20);
  // Uten et eneste wattall i opptaket blir W′bal bare en flat linje på full tank, så den vises ikke
  const hasPow = !!rawRide?.samples.some((x) => x.power !== null);
  const balAll = rawRide && cp && hasPow ? wbal(rawRide.samples, cp, wSizeKj * 1000) : null;
  const wbalViews = views.map((v, i) => (balAll && rawRide && v.hasRide ? wbalSeries(rawRide.samples, balAll, timing.blocks[i].startMs + offsetMs, v.t0, v.t1, 'var(--status-good)') : null));
  const cadFit = rawRide && detection.ftp ? fitCadence(rawRide.samples, detection.ftp, S.cadOptSet ?? CAD_OPT_DEFAULT) : null;
  const rideMmp = rawRide ? meanMax(rawRide.samples.map((s) => s.power ?? 0)) : null;
  const ridePmax = rawRide ? Math.max(0, ...rawRide.samples.map((s) => s.power ?? 0)) : null;

  // Dragene, med start/slutt fra watten eller rettet av brukeren
  const segsAll: Segment[] = detection.segments.map((s) => {
    const f = segFix[s.id] ?? ((s.type === 'interval' || s.type === 'tempo') && views[s.block] ? refineInterval(views[s.block], s) : null);
    if (!f) return s;
    const p = timing.blocks[s.block].passings;
    let lapFrom = p.findIndex((x) => x >= f.t0 - 0.5);
    let lapTo = -1;
    for (let k = 0; k + 1 < p.length; k++) if (p[k + 1] <= f.t1 + 0.5) lapTo = k;
    if (lapFrom < 0) lapFrom = s.lapFrom;
    if (lapTo < lapFrom) lapTo = lapFrom;
    return { ...s, t0: f.t0, t1: f.t1, lapFrom, lapTo };
  });

  // Høyde i banen og ekstra meter per runde
  const refDist = align ? (align.useCadence ? track.length : align.perLap) : null;
  const lapExtraAll = views.map((v) => (v.lapDist && refDist ? v.lapDist.map((d) => track.length * (d / refDist - 1)) : null));
  const laneRef = (() => { let blue = 0, fence = 0; for (let k = 0; k < 40; k++) { const d = (k / 40) * track.length; blue += tg3.blue(d) / 40; fence += tg3.width(d) / 40; } return { blue, fence }; })();
  const deckAll = views.map((v) => (v.lapDist && refDist ? lapLaterals(v.lapDist, refDist, track.length, toHeight).map((lat) => Math.max(0, lateralToOffset(lat, laneRef.blue, laneRef.fence))) : null));
  const deckHalfAll = views.map((v) => (v.halfDist && refDist ? halfLaterals(v.halfDist, refDist, track.length, toHeight).map((x) => (x ? x.map((lat) => Math.max(0, lateralToOffset(lat, laneRef.blue, laneRef.fence))) as [number, number] : null)) : null));
  const heightOf = (m: number, deck: number) => tg3.point(tg3.dFromMeters(m), deck).y;

  // Stillinger og CdA/Crr-test (trengs for rullemotstanden i F200-analysen)
  const steadyNow = detection.ftp && rawRide ? (() => {
    const hard = detection.segments.filter((x) => x.type === 'f200' || x.type === 'sprint');
    return steadyLaps(views, mass, (b, l) => hard.some((x) => x.block === b && l >= x.lapFrom && l <= x.lapTo), track.length);
  })() : [];
  const dragNow = steadyNow.length ? dragTest(steadyNow, mass) : null;
  const dragHere = dragNow && ttMarks[dragNow.id] === 'yes' ? dragNow : null;
  const crrUse = dragHere?.crr ?? P.profDragCrr ?? CRR_DEFAULT;

  // F200
  const f200Opts = (s: Segment) => ({ ftp: detection.ftp, lapExtra: lapExtraAll[s.block], wbal: wbalViews[s.block], wbalSize: wSizeKj, massKg: mass, crr: crrUse, hrSimulated: !!ride?.hrSimulated, pmax: ridePmax, profile, mmp: rideMmp, mpr: gears?.[s.block]?.mpr ?? null, cadOpt: cadFit?.cadOpt ?? null, laneDeck: deckAll[s.block], laneDeckHalf: deckHalfAll[s.block], heightOf });
  const f200s: F200Report[] = detection.segments.filter((s) => s.type === 'f200').map((s) => f200Report(views[s.block], s, track, f200Opts(s)));
  const causeAlt: Record<string, Cause[]> = {};
  if (inp.causeAltKnown && f200s.every((r) => inp.causeAltKnown![r.segment.id])) Object.assign(causeAlt, inp.causeAltKnown);
  else if (ride && f200s.length) {
    const topCause = (r: F200Report) => [...r.phases].filter((p) => (p.lossS ?? 0) > 0.04 && p.cause).sort((a, b) => (b.lossS ?? 0) - (a.lossS ?? 0))[0]?.cause ?? null;
    for (const r of f200s) { const c = topCause(r); causeAlt[r.segment.id] = c ? [c] : []; }
    for (const d of [-500, 500]) {
      const segs = detection.segments.filter((s) => s.type === 'f200');
      const vs = new Map(segs.map((s) => [s.block, buildBlockView(timing.blocks[s.block], track.length, ride, offsetMs + d)]));
      for (const s of segs) {
        const c = topCause(f200Report(vs.get(s.block)!, s, track, f200Opts(s)));
        if (c && causeAlt[s.id] && !causeAlt[s.id].includes(c)) causeAlt[s.id].push(c);
      }
    }
  }
  const bestF200 = (() => {
    const scored = f200s.filter((r) => r.scoreTotal !== null);
    if (f200s.length < 2 || !scored.length) return null;
    return scored.reduce((a, b) => (b.scoreTotal! > a.scoreTotal! || (b.scoreTotal === a.scoreTotal && b.lapTime < a.lapTime) ? b : a)).segment.id;
  })();
  const findings = keyFindings(f200s, bestF200);

  // Intervaller på banen
  const intervalSegs = segsAll.filter((s) => s.type === 'interval' || s.type === 'tempo');
  const intervals = intervalSegs.length ? intervalReport(views, intervalSegs, segsAll, track.length, !!ride?.hrSimulated) : null;

  // Sykkeldata uten bane: perioder utenfor bolkene, og drag funnet i watten der
  type RawSample = RideSample;
  const rideOnly: { startMs: number; endMs: number; samples: RawSample[] }[] = [];
  if (ride?.samples?.length) {
    const cov = timing.blocks.map((b, i) => { const st = b.startMs + offsetMs, v = views[i]; return [st + (v?.moveStart ?? b.passings[0]) * 1000 - 5000, st + b.passings[b.passings.length - 1] * 1000 + 30000]; });
    let cur: RawSample[] = [];
    const flush = () => { if (cur.length && cur[cur.length - 1].ms - cur[0].ms >= 60000) rideOnly.push({ startMs: cur[0].ms, endMs: cur[cur.length - 1].ms, samples: cur }); cur = []; };
    for (const smp of ride.samples) {
      const moving = (smp.power ?? 0) > 30 || (smp.speed ?? 0) * 3.6 > 8;
      const covered = cov.some(([a, b]) => smp.ms >= a && smp.ms <= b);
      if (!moving || covered) { if (cur.length && smp.ms - cur[cur.length - 1].ms > 15000) flush(); if (covered) flush(); continue; }
      if (cur.length && smp.ms - cur[cur.length - 1].ms > 15000) flush();
      cur.push(smp);
    }
    flush();
  }
  const nb = timing.blocks.length;
  const dayBlockStart = (b: number) => (b < nb ? timing.blocks[b].startMs : (rideOnly[b - nb]?.startMs ?? 0) - offsetMs);
  const roSeries = (r: (typeof rideOnly)[number], f: (x: RawSample) => number | null) => ({ t: r.samples.map((x) => (x.ms - r.startMs) / 1000), v: r.samples.map(f) });
  const meanSr = (sr: { t: number[]; v: (number | null)[] }, a: number, b: number) => { let s = 0, n = 0; for (let i = 0; i < sr.t.length; i++) if (sr.t[i] >= a && sr.t[i] < b && sr.v[i] !== null) { s += sr.v[i]!; n++; } return n ? s / n : null; };
  const isTrackless = (sg: { block: number }) => sg.block >= nb;
  const tracklessEfforts: { seg: Segment; e: PowerEffort }[] = [];
  rideOnly.forEach((r, k) => {
    const sr = roSeries(r, (x) => x.power);
    powerEfforts(sr.t, sr.v, detection.ftp ?? null).forEach((e, i) => tracklessEfforts.push({ e, seg: { id: `p${k}-${i}`, type: e.kind, block: nb + k, lapFrom: 0, lapTo: -1, t0: e.t0, t1: e.t1, n: 0 } as Segment }));
  });
  { let ni = 0, ns = 0; for (const x of tracklessEfforts) x.seg.n = x.seg.type === 'sprint' ? ++ns : ++ni; }
  const tracklessRows: IntervalRow[] = (() => {
    const ints = tracklessEfforts.filter((x) => x.e.kind === 'interval');
    return ints.map((x, i) => {
      const run = rideOnly[x.seg.block - nb], a = x.seg.t0, b = x.seg.t1, d = b - a;
      const pw = roSeries(run, (q) => q.power), hr = roSeries(run, (q) => (ride?.hrSimulated ? null : q.hr)), sp = roSeries(run, (q) => (q.speed === null ? null : q.speed * 3.6));
      const tens: number[] = [];
      for (let t = a + 15; t + 10 <= b; t += 10) { const m = meanSr(pw, t, t + 10); if (m !== null) tens.push(m); }
      const avgT = tens.length ? tens.reduce((s, v) => s + v, 0) / tens.length : 0;
      const cvW = tens.length > 1 && avgT ? Math.sqrt(tens.reduce((s, v) => s + (v - avgT) ** 2, 0) / tens.length) / avgT * 100 : 0;
      const third = d / 3, w1 = meanSr(pw, a + Math.min(15, third / 2), a + third), w3 = meanSr(pw, b - third, b);
      const v1 = meanSr(sp, a + Math.min(15, third / 2), a + third), v3 = meanSr(sp, b - third, b);
      const prev = ints[i - 1];
      return {
        segment: x.seg, duration: d, laps: 0, avgW: meanSr(pw, a, b), kmh: meanSr(sp, a, b) ?? 0, lapCv: cvW,
        fadeKmh: v1 && v3 ? ((v3 - v1) / v1) * 100 : 0, fadeW: w1 && w3 ? ((w3 - w1) / w1) * 100 : null,
        avgHr: meanSr(hr, a, b), hrStart: meanSr(hr, a - 10, a), hrEnd: meanSr(hr, b - 10, b),
        wIn: meanSr(pw, a + 30, a + 60), wOut: meanSr(pw, b - 30, b),
        restBefore: prev && prev.seg.block === x.seg.block ? a - prev.seg.t1 : null,
        split100: null, measured100: false, best100: null, lapRows: [],
      };
    });
  })();
  const allIntervalRows = [...(intervals?.rows ?? []), ...tracklessRows];

  // Serier
  const series: { id: string; label: string; rows: IntervalRow[] }[] = [];
  {
    const abs = (b: number, t: number) => dayBlockStart(b) / 1000 + t;
    const rows = allIntervalRows.filter(inSeries).sort((a, b) => abs(a.segment.block, a.segment.t0) - abs(b.segment.block, b.segment.t0));
    let cur: IntervalRow[] = [];
    const flush = () => {
      if (cur.length >= 2) {
        const d = [...cur.map((x) => x.duration)].sort((a, b) => a - b)[Math.floor(cur.length / 2)];
        const r = S.roundSeries ? (d >= 60 ? Math.round(d / 60) * 60 : Math.round(d / 5) * 5) : Math.round(d);
        const mmss = r >= 60 ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` : `${r} s`;
        series.push({ id: cur[0].segment.id, label: `${cur.length} × ${mmss}`, rows: cur });
      }
      cur = [];
    };
    for (const x of rows) {
      const prev = cur[cur.length - 1];
      if (prev && (prev.segment.type !== x.segment.type || abs(x.segment.block, x.segment.t0) - abs(prev.segment.block, prev.segment.t1) > 600)) flush();
      cur.push(x);
    }
    flush();
  }
  const seriesOf = (id: string) => series.find((sr) => sr.rows.some((x) => x.segment.id === id)) ?? null;

  // Stillinger
  const lapsCda = detection.ftp ? cdaLaps(steadyNow, mass, detection.ftp, crrUse) : [];
  const stancesNow = stances(lapsCda);
  const bestStance = (() => {
    const here = [...stancesNow].sort((a, b) => a.cda - b.cda)[0];
    if (P.profBestCda !== null && (!here || P.profBestCda <= here.cda)) return { cda: P.profBestCda };
    return here ? { cda: here.cda } : null;
  })();
  const intervalAero = new Map<string, { cda: number; savedS: number }>();
  if (intervals && bestStance) {
    for (const x of intervals.rows) {
      const cs: number[] = [];
      let saved = 0;
      for (const l of x.lapRows) {
        if (l.avgW === null) continue;
        const v = l.kmh / 3.6;
        const cda = cdaFrom(l.avgW, l.kmh, mass, crrUse);
        if (cda > 0.12 && cda < 0.6) cs.push(cda);
        const vNew = speedAt(l.avgW, bestStance.cda, mass, crrUse);
        if (vNew > v) saved += l.time - (track.length / vNew);
      }
      if (!cs.length) continue;
      const med = [...cs].sort((a, b) => a - b)[Math.floor(cs.length / 2)];
      if (med - bestStance.cda > 0.012 && saved > 0.3) intervalAero.set(x.segment.id, { cda: med, savedS: saved });
    }
  }

  // Pulsvarsel
  const hrMaxUse = S.maxHrSet ?? P.profMaxHr ?? (rawRide && !ride?.hrSimulated ? Math.max(0, ...rawRide.samples.map((s) => s.hr ?? 0)) || null : null);
  const hrBase = (() => {
    const xs = [...f200s.map((r) => r.hrStart), ...(intervals?.rows ?? []).map((r) => r.hrStart)].filter((x): x is number => x !== null);
    return xs.length >= 2 ? Math.min(...xs) : null;
  })();
  function hrWarn(hr: number | null, cause?: Cause, base: number | null = hrBase, lim = { pct: 72, over: 15 }): string | null {
    if (hr === null) return null;
    const pct = hrMaxUse ? (100 * hr) / hrMaxUse : null, over = base !== null ? hr - base : null;
    if (!((pct !== null && pct >= lim.pct) || (over !== null && over >= lim.over))) return null;
    const why = [pct !== null ? `${Math.round(pct)} % av makspuls` : null, over !== null && over >= 5 ? `${Math.round(over)} over best restituert` : null].filter(Boolean).join(', ');
    return `Puls ${Math.round(hr)} før start${why ? ` (${why})` : ''}. Kort pause?${cause === 'krefter' ? ' Kan forklare krefter som ikke ble tatt ut.' : ''}`;
  }

  // Funnradene i feeden
  const ovRows = overviewRows(f200s, intervals, findings);
  const fmtTT = (x: number) => { const m = Math.floor(x / 60), r = x - 60 * m; return (m ? `${m}:${r.toFixed(3).padStart(6, '0')}` : r.toFixed(3)).replace('.', ','); };
  const ttRows = detection.tts.map((t) => ({
    id: t.id, kind: 'tt' as const, type: t.event, label: t.event, now: `${fmtTT(t.time)} s`, potential: null, gainText: null,
    finding: ttNotes(t, detection.ftp ?? null).slice(1, 3).join(' '), href: `#/tempo/${encodeURIComponent(t.id)}`, focusId: null, best: false, sid,
  }));
  const sessionA = analyseSession(f200s, intervals && { ...intervals, rows: intervals.rows.filter(inSeries) });
  const seriesRows = sessionA.series.filter((x) => x.rows.length >= 2).map((x) => {
    const ws = x.rows.map((r) => r.avgW).filter((w): w is number => w !== null);
    const t = x.trendPct;
    const restAvg = ws.length >= 3 ? ws.slice(1).reduce((a, b) => a + b, 0) / (ws.length - 1) : null;
    const hardStart = restAvg !== null && ws[0] > restAvg * 1.03;
    const verdict = t === null ? '' : Math.abs(t) < 2 ? 'Likt gjennomført.' : t < 0 ? `Siste ${nb2(-t, 0)} % lavere enn første${hardStart ? ': startet for hardt?' : '.'}` : `Sterkere mot slutten (+${nb2(t, 0)} %).`;
    const minW = Math.min(...ws);
    const sub = x.rows.map((r, i) => {
      const L = r.lapRows;
      let lost = 0;
      if (L.length >= 5) { const th = Math.max(1, Math.floor((L.length - 1) / 3)); const ref = L.slice(1, 1 + th).reduce((a, l) => a + l.time, 0) / th; lost = L.slice(-th).reduce((a, l) => a + Math.max(0, l.time - ref), 0); }
      const note0 = r.fadeKmh <= -2 && lost >= 0.3 ? `farten falt mot slutten, ca ${nb2(lost, 1)} s` : r.fadeKmh >= 1 ? 'raskere mot slutten' : 'jevnt';
      const sMin = Math.min(...x.rows.map((q) => q.hrStart ?? Infinity));
      const note = hrWarn(r.hrStart, undefined, Number.isFinite(sMin) ? sMin : null, { pct: 80, over: 10 }) ? `${note0} · puls ${Math.round(r.hrStart!)} før start` : note0;
      return { id: r.segment.id, n: i + 1, w: r.avgW, kmh: r.kmh, hr: r.avgHr, note, href: `#/intervall/${encodeURIComponent(r.segment.id)}`, low: r.avgW !== null && r.avgW === minW && ws.length >= 2 && Math.abs(t ?? 0) >= 2 };
    });
    return {
      id: x.id, kind: 'interval' as const, type: 'Intervaller', label: `Intervaller ${x.title}`,
      now: x.avgW !== null ? `snitt ${Math.round(x.avgW)} W` : '', potential: null, gainText: null,
      finding: verdict, href: (() => { const sr = seriesOf(x.rows[0].segment.id); return sr ? `#/serie/${encodeURIComponent(sr.id)}` : '#/funnet'; })(), focusId: null, best: false, sid, reps: x.rows.map((r) => r.segment.id), sub,
    };
  });
  const f200SumRow = sessionA.f200 && sessionA.f200.n >= 2 ? [{ id: 'f200-samlet', kind: 'f200sum' as const, type: 'F200', label: 'F200 samlet', now: `${sessionA.f200.n} løp`, potential: null, gainText: null, finding: '', href: '#/f200', focusId: null, best: false, sid, group: sessionA.f200 }] : [];
  const tracklessFeed = (() => {
    const out: Record<string, unknown>[] = [];
    const base = { potential: null, gainText: null, focusId: null, best: false, sid };
    const pct = (x: number) => `${x >= 0 ? '+' : '−'}${nb2(Math.abs(x), 0)} %`;
    const tr = series.filter((sr) => sr.rows.some((x) => isTrackless(x.segment)));
    const indoor = !!rawRide?.indoor;
    for (const sr of tr) {
      const ws = sr.rows.map((x) => x.avgW).filter((w): w is number => w !== null);
      const avg = ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : null;
      const f = sr.rows[0], l = sr.rows[sr.rows.length - 1];
      const drop = f.avgW && l.avgW ? ((l.avgW - f.avgW) / f.avgW) * 100 : null;
      out.push({ ...base, id: sr.id, kind: 'interval', type: 'Intervaller', label: `Intervaller ${sr.label}`, now: avg !== null ? `snitt ${Math.round(avg)} W` : '',
        finding: drop === null ? '' : Math.abs(drop) < 2 ? 'Likt gjennomført.' : `Siste mot første: ${pct(drop)} watt.`, href: `#/serie/${encodeURIComponent(sr.id)}`,
        sub: sr.rows.map((x, i) => ({ id: x.segment.id, n: i + 1, w: x.avgW, href: `#/intervall/${encodeURIComponent(x.segment.id)}`, low: false,
          // Inne er farten bare regnet (Zwift): pulsen inn → ut sier mer
          ...(indoor ? { kmh: null, hr: null, note: x.hrStart !== null && x.hrEnd !== null ? `puls ${Math.round(x.hrStart)} → ${Math.round(x.hrEnd)}` : '' }
            : { kmh: x.kmh, hr: x.avgHr, note: x.wIn !== null && x.wOut !== null ? `inn ${Math.round(x.wIn)} → ut ${Math.round(x.wOut)} W` : '' }) })) });
    }
    for (const x of tracklessRows) if (!tr.some((sr) => sr.rows.includes(x)))
      out.push({ ...base, id: x.segment.id, kind: 'interval', type: 'Intervall', label: segmentLabel(x.segment), now: x.avgW !== null ? `${Math.round(x.avgW)} W` : '', finding: fmtTime(x.duration), href: `#/intervall/${encodeURIComponent(x.segment.id)}` });
    for (const x of tracklessEfforts.filter((y) => y.e.kind === 'sprint'))
      out.push({ ...base, id: x.seg.id, kind: 'interval', type: 'Sprint', label: segmentLabel(x.seg), now: x.e.best.s5 ? `5 s ${x.e.best.s5} W` : `${x.e.avgW} W`,
        finding: [x.e.best.s10 ? `10 s ${x.e.best.s10} W` : '', x.e.best.s20 ? `20 s ${x.e.best.s20} W` : '', `${Math.round(x.seg.t1 - x.seg.t0)} s over terskel`].filter(Boolean).join(' · '), href: '#/funnet' });
    return out;
  })();
  const toRow = (r: (typeof ovRows)[number]) => {
    const aero = r.kind === 'interval' ? intervalAero.get(r.id) : undefined;
    const finding = aero && bestStance ? `${r.finding} Kjørt med CdA ${nb2(aero.cda)}; i din raskeste stilling (${nb2(bestStance.cda)}) ca ${nb2(aero.savedS, 1)} s raskere på samme watt.` : r.finding;
    return { id: r.id, kind: r.kind, type: r.type, label: r.label, now: r.now, potential: r.potential, gainText: r.gainText, finding, href: r.href, focusId: r.focus?.kind === 'loss' ? r.focus.id : null, best: r.id === bestF200, sid, cause: r.cause, causeAlt: r.kind === 'f200' && (causeAlt[r.id]?.length ?? 0) > 1 ? causeAlt[r.id] : undefined, hrNote: r.kind === 'f200' ? hrWarn(f200s.find((x) => x.segment.id === r.id)?.hrStart ?? null, r.cause) : hrWarn(intervals?.rows.find((x) => x.segment.id === r.id)?.hrStart ?? null, undefined, hrBase, { pct: 80, over: 15 }) };
  };
  // Harde drag (enkeltdrag utenfor serier) står på dagen, ikke i feeden
  const singleRows = [...ttRows, ...ovRows.filter((r) => r.kind === 'f200').map(toRow), ...f200SumRow, ...seriesRows, ...ovRows.filter((r) => r.kind === 'interval' && r.type !== 'Tempo' && !seriesRows.some((x) => x.reps.includes(r.id))).map(toRow), ...tracklessFeed];

  // Sammendraget
  const feed = { kicker: detection.summary ?? '', ftp: detection.ftp ?? null, nF200: f200s.length, rows: JSON.parse(JSON.stringify(singleRows)) };
  const startMs = timing.blocks.length ? Math.min(...timing.blocks.map((b) => b.startMs)) : rawRide?.samples[0]?.ms ?? 0;
  const summary = summarize('track', rawRide, startMs, stancesNow,
    f200s.map((r) => ({ id: r.segment.id, label: segmentLabel(r.segment), time: r.lapTime, cdA: r.ideal?.rider.cdA ?? null, peak: r.peakW })),
    { crr: crrUse, massKg: mass, dragTest: dragHere, feed, cdaOk: ttMarks.cda === 'yes', dragFound: dragNow, mv: MODEL_VERSION,
      notes: {
        gaps: rawRide ? sensorGapsOf(timing, views) : [],
        noLapPress: !!rawRide && !rawRide.lapPresses.length && timing.blocks.length > 0,
        lapSync: align ? { offsetMs: align.offsetMs, rangeMs: [align.rangeMs[0], align.rangeMs[1]] } : null,
        dragOk: !!dragNow && ttMarks[dragNow.id] === 'yes',
      } });
  return {
    align, offsetMs, gears, ride, views, noTrack, detection, summary,
    cp, wMinKj, wSizeKj, balAll, wbalViews, cadFit, rideMmp, ridePmax, segsAll,
    refDist, lapExtraAll, deckAll, deckHalfAll, steadyNow, dragNow, dragHere, crrUse,
    f200s, causeAlt, bestF200, findings, intervals, rideOnly, tracklessEfforts, tracklessRows, allIntervalRows,
    series, lapsCda, stancesNow, bestStance, intervalAero, hrMaxUse, hrBase,
    ovRows, ttRows, seriesRows, f200SumRow, tracklessFeed, singleRows, sessionA,
  };
}
