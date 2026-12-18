/**
 * Feeden og kalenderen: alle lagrede treninger med funnene, og bolkene i den åpne treningen som mangler sensordata.
 * Rene funksjoner; App kaller dem i $derived.
 */
import type { Cause } from './analysis';
import type { SessionAnalysis } from './session';
import type { Stance, DayNotes, DragTest } from './profile';
import type { SessionInfo } from './store';
import type { Ride, TimingSession } from './types';
import type { Where } from './where';
import type { BlockView } from './model';
import type { CalDay } from './components/Calendar.svelte';

const NO_TRACK = 'Ingen bane';

/** Ett intervall inni en serie (rad i det samlede kortet). */
export interface SubRow { id: string; n: number; w: number | null; kmh: number | null; hr: number | null; note: string; href: string; low: boolean }
/** Ett kort i feeden: en F200, et intervall eller en serie, et tempoløp eller F200-ene samlet. */
export interface MultiRow { hrNote?: string | null; cause?: Cause; causeAlt?: Cause[]; sub?: SubRow[]; group?: SessionAnalysis['f200']; id: string; kind: 'f200' | 'interval' | 'tt' | 'f200sum'; type: string; label: string; now: string; potential: string | null; gainText: string | null; finding: string; href: string; focusId: string | null; best: boolean; sid: string }
/** En dag i feeden. Treningen som er åpen vises live (med stillinger, CdA/Crr-test og synk-varsel). */
export interface FeedDay {
  sid: string; startMs: number; day: string; kicker: string; ftp: number | null; rows: MultiRow[] | null; stances: Stance[]; live: boolean; nLaps: number; hasRide: boolean; noTrack: boolean;
  /** CdA/Crr-test gjenkjent i treningen (bekreftet eller ikke). */
  drag: DragTest | null;
  /** Varslene for dagen (fra den åpne analysen, ellers fra sammendraget; null i sammendrag fra før 18.12). */
  notes: DayNotes | null;
}
/** Bolker uten sensordata, slått sammen når de kommer etter hverandre. */
export interface SensorGap { kind: 'tom' | 'utenfor'; from: number; to: number; t0: number; t1: number }

/** Bolker uten sensordata: tomme (sykkelcomputeren logget, men uten watt, kadens og puls) eller utenfor sykkelfila. */
export function sensorGapsOf(timing: TimingSession, views: BlockView[]): SensorGap[] {
  const has = (s: { v: (number | null)[] } | undefined, a: number, b: number, t: number[]) => !!s && s.v.some((x, i) => x !== null && x > 0 && t[i] >= a && t[i] <= b);
  const kinds = views.map((v) => {
    const last = v.block.passings[v.block.passings.length - 1];
    if (!v.hasRide) return 'utenfor' as const;
    const t = v.power[0]?.t ?? [];
    return has(v.power[0], 0, last, t) || has(v.cadence[0], 0, last, t) || has(v.hr[0], 0, last, t) ? null : ('tom' as const);
  });
  const out: SensorGap[] = [];
  kinds.forEach((k, i) => {
    if (!k) return;
    const b = timing.blocks[i], end = b.startMs + b.passings[b.passings.length - 1] * 1000, prev = out[out.length - 1];
    if (prev && prev.kind === k && prev.to === i) { prev.to = i + 1; prev.t1 = end; } else out.push({ kind: k, from: i + 1, to: i + 1, t0: b.startMs, t1: end });
  });
  return out;
}

/** Alle lagrede treninger, nyeste først; den som er åpen med funnene live, de andre med det som ble lagret. */
export function feedOf(inp: {
  sessions: SessionInfo[]; curSid: string | null; timing: TimingSession | null; detection: { summary: string; ftp: number | null } | null;
  singleRows: MultiRow[]; stancesNow: Stance[]; dayStartMs: number | null; rawRide: Ride | null; dayName: (ms: number) => string;
  /** Sammendraget fra den åpne analysen (varslene og CdA/Crr-testen for dagen som er åpen). */
  liveSummary: { dragFound?: DragTest | null; notes?: DayNotes } | null;
}): FeedDay[] {
  const { sessions, curSid, timing, detection, singleRows, stancesNow, dayStartMs, rawRide, dayName, liveSummary } = inp;
  const liveDrag = liveSummary?.dragFound ?? null, liveNotes = liveSummary?.notes ?? null;

  const out: FeedDay[] = sessions.map((x) => {
    const live = x.id === curSid && !!timing;
    const f = x.summary?.feed;
    return {
      sid: x.id, startMs: x.startMs, day: dayName(x.startMs), live, nLaps: x.nLaps, hasRide: !!x.ride, noTrack: x.timing.name === NO_TRACK,
      kicker: live ? detection?.summary ?? '' : f?.kicker ?? '', ftp: live ? detection?.ftp ?? null : f?.ftp ?? null,
      rows: live ? singleRows : f ? (f.rows as MultiRow[]) : null, stances: live ? stancesNow : x.summary?.stances ?? [],
      drag: live ? liveDrag : x.summary?.dragFound ?? null, notes: live ? liveNotes : x.summary?.notes ?? null,
    };
  });
  // Åpen trening som ikke er lagret (eksempeldata, eller lagringen feilet)
  if (timing && !out.some((d) => d.live)) {
    const ms = dayStartMs ?? 0;
    out.push({ sid: curSid ?? '', startMs: ms, day: dayName(ms), kicker: detection?.summary ?? '', ftp: detection?.ftp ?? null, rows: singleRows, stances: stancesNow, drag: liveDrag, notes: liveNotes, live: true, nLaps: timing.blocks.reduce((a, b) => a + b.lapTimes.length, 0), hasRide: !!rawRide, noTrack: !timing.blocks.length });
  }
  return out.sort((a, b) => b.startMs - a.startMs);
}

/** Kalenderen: hver trening med sted og et kort sammendrag. */
export function calDaysOf(feed: FeedDay[], whereMap: Record<string, Where>): CalDay[] {
  return feed.map((d): CalDay => {
    const w = whereMap[d.sid] ?? (d.noTrack ? { kind: 'outdoor' as const, label: NO_TRACK } : { kind: 'track' as const, label: 'Asker' });
    const rows = d.rows ?? [];
    const lines: string[] = [];
    if (!d.rows) lines.push('ikke analysert');
    else if (!d.noTrack && d.kicker && !/^For få/.test(d.kicker)) lines.push(...d.kicker.split(' · '));
    else {
      const f2 = rows.filter((r) => r.kind === 'f200').length;
      if (f2) lines.push(`${f2} F200`);
      for (const r of rows.filter((x) => x.type === 'Intervaller')) lines.push(r.label.replace(/^Intervaller /, ''));
      const one = rows.filter((x) => x.type === 'Intervall').length, sp = rows.filter((x) => x.type === 'Sprint').length;
      if (one) lines.push(`${one} ${one === 1 ? 'intervall' : 'intervaller'}`);
      if (sp) lines.push(`${sp} ${sp === 1 ? 'spurt' : 'spurter'}`);
    }
    return { sid: d.sid, startMs: d.startMs, kind: w.kind, place: w.label, lines };
  });
}
