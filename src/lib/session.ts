import type { F200Report, IntervalReport, IntervalRow } from './analysis';
import { segmentLabel } from './detect';

/** Intervaller i serie ses som én enhet. Feil legges på intervallet der det skjer. */
export interface SeriesInfo {
  id: string;
  title: string;
  rows: IntervalRow[];
  avgW: number | null;
  ws: (number | null)[];
  /** Siste mot første intervall (%). */
  trendPct: number | null;
  /** Intervallene det gjelder (indeks i serien) og setninger. */
  notes: { text: string; at: number }[];
  verdict: 'even' | 'fade' | 'hard-start' | 'mixed';
}
export interface PhaseTally { key: string; label: string; count: number; meanLoss: number }
export interface F200Group {
  n: number;
  times: { id: string; label: string; s: number }[];
  tally: PhaseTally[];
  texts: string[];
}
export interface SessionAnalysis { series: SeriesInfo[]; f200: F200Group | null; across: string[] }

const nb = (x: number, d = 1) => x.toFixed(d).replace('.', ',');
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const fmtDur = (s: number) => (s >= 90 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);

function splitSeries(rows: IntervalRow[]): IntervalRow[][] {
  const sorted = [...rows].sort((a, b) => a.segment.block - b.segment.block || a.segment.t0 - b.segment.t0);
  const out: IntervalRow[][] = [];
  for (const r of sorted) {
    const cur = out[out.length - 1];
    const prev = cur?.[cur.length - 1];
    const same = prev && prev.segment.block === r.segment.block && r.restBefore !== null
      && r.restBefore <= Math.max(300, 3 * prev.duration)
      && r.duration / prev.duration > 0.6 && r.duration / prev.duration < 1.67
      && r.segment.type === prev.segment.type;
    if (same) cur.push(r); else out.push([r]);
  }
  return out;
}

function analyseSeries(rows: IntervalRow[], idx: number): SeriesInfo {
  const ws = rows.map((r) => r.avgW);
  const w = ws.filter((x): x is number => x !== null);
  const avg = w.length ? mean(w) : null;
  const notes: { text: string; at: number }[] = [];
  const first = ws[0], last = ws[ws.length - 1];
  const trend = first && last ? (100 * (last - first)) / first : null;
  let verdict: SeriesInfo['verdict'] = 'even';
  if (rows.length >= 2 && w.length >= 2) {
    // Størst fall fra ett intervall til neste
    let drop = 0, at = -1;
    for (let i = 1; i < ws.length; i++) {
      if (ws[i] !== null && ws[i - 1] !== null) { const d = (ws[i - 1]! - ws[i]!) / ws[i - 1]!; if (d > drop) { drop = d; at = i; } }
    }
    if (at > 0 && drop >= 0.03) {
      notes.push({ text: `Størst fall kom i intervall ${at + 1}: ${Math.round(ws[at - 1]! - ws[at]!)} W lavere enn intervall ${at}.`, at });
      verdict = 'fade';
    }
    // Startet for hardt: første over snittet av resten
    if (w.length >= 3 && ws[0] !== null) {
      const rest = mean(ws.slice(1).filter((x): x is number => x !== null));
      if (ws[0]! > rest * 1.04) { notes.push({ text: `Intervall 1 var høyest (${Math.round(ws[0]!)} W, ${nb((100 * (ws[0]! - rest)) / rest, 0)} % over resten). Startet kanskje for hardt?`, at: 0 }); if (verdict === 'even') verdict = 'hard-start'; else verdict = 'mixed'; }
    }
    // Fall innad i intervallene
    const fades = rows.map((r, i) => ({ i, f: r.fadeW })).filter((x) => x.f !== null && x.f! <= -3);
    if (fades.length) {
      const worst = fades.reduce((a, b) => (b.f! < a.f! ? b : a));
      notes.push({ text: `Watten falt innad i ${fades.length} av ${rows.length} intervaller, mest i intervall ${worst.i + 1} (−${nb(Math.abs(worst.f!), 0)} %).`, at: worst.i });
      if (verdict === 'even') verdict = 'fade';
    }
  }
  if (!notes.length && rows.length >= 2) notes.push({ text: 'Jevn serie.', at: -1 });
  return {
    id: `serie-${idx}`,
    title: `${rows.length} × ${fmtDur(mean(rows.map((r) => r.duration)))}`,
    rows, avgW: avg, ws, trendPct: trend, notes, verdict,
  };
}

export function analyseSession(f200s: F200Report[], intervals: IntervalReport | null): SessionAnalysis {
  const series = (intervals ? splitSeries(intervals.rows) : []).map((rows, i) => analyseSeries(rows, i));

  let f200: F200Group | null = null;
  if (f200s.length) {
    const times = f200s.map((r) => ({ id: r.segment.id, label: segmentLabel(r.segment), s: r.lapTime }));
    const map = new Map<string, { label: string; losses: number[] }>();
    for (const r of f200s) for (const p of r.phases) {
      if ((p.lossS ?? 0) > 0.04) { const e = map.get(p.key) ?? { label: p.label, losses: [] }; e.losses.push(p.lossS!); map.set(p.key, e); }
    }
    const tally = [...map.entries()].map(([key, e]) => ({ key, label: e.label, count: e.losses.length, meanLoss: mean(e.losses) })).sort((a, b) => b.count - a.count || b.meanLoss - a.meanLoss);
    const texts: string[] = [];
    if (f200s.length >= 2) {
      const top = tally[0];
      if (top && top.count >= 2) texts.push(`Felles for F200-ene: «${top.label}» tapte tid i ${top.count} av ${f200s.length} (snitt ${nb(top.meanLoss, 2)} s).`);
      else if (!tally.length) texts.push('Ingen fase tapte tid på tvers av F200-ene.');
      if (f200s.length >= 3) {
        const d = times[times.length - 1].s - times[0].s;
        if (Math.abs(d) >= 0.05) texts.push(d > 0 ? `Tidene ble langsommere utover treningen (${nb(d, 2)} s fra første til siste).` : `Tidene ble raskere utover treningen (${nb(-d, 2)} s fra første til siste).`);
      }
      const bestI = times.reduce((bi, t, i) => (t.s < times[bi].s ? i : bi), 0);
      texts.push(`Raskest var ${times[bestI].label}${bestI === 0 ? ', den første' : bestI === times.length - 1 ? ', den siste' : ''}.`);
    }
    f200 = { n: f200s.length, times, tally, texts };
  }

  const across: string[] = [];
  const multi = series.filter((s) => s.rows.length >= 3);
  if (multi.length >= 2) {
    const fadeN = multi.filter((s) => s.verdict === 'fade' || s.verdict === 'mixed').length;
    const hardN = multi.filter((s) => s.verdict === 'hard-start' || s.verdict === 'mixed').length;
    if (fadeN >= 2) across.push(`Felles for seriene: watten falt i ${fadeN} av ${multi.length}.`);
    if (hardN >= 2) across.push(`Felles for seriene: første intervall startet for hardt i ${hardN} av ${multi.length}.`);
    const lastWeak = multi.filter((s) => { const w = s.ws.filter((x): x is number => x !== null); return w.length && s.ws[s.ws.length - 1] === Math.min(...w); }).length;
    if (lastWeak >= 2) across.push(`Siste intervall var svakest i ${lastWeak} av ${multi.length} serier.`);
  }
  return { series, f200, across };
}
