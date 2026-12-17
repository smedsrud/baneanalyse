/**
 * Grafene for én trening: linjene og dragene i dagsgrafen og grafen og vurderingen på tempoløpssiden. Rene
 * funksjoner; App kaller dem i $derived med det den har lastet.
 */
import type { Analysis } from './pipeline';
import type { IntervalRow } from './analysis';
import type { Segment } from './detect';
import type { TT } from './tt';
import type { TrackConfig } from './track';
import type { RideSample as RawSample, Ride, TimingSession } from './types';
import type { DayLine, DayMark, DaySeg } from './components/DayChart.svelte';
import { COLORS, valueAt, type BlockView } from './model';
import { segmentLabel } from './detect';

const nb2 = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
type Part = { blocks: unknown[]; lines: DayLine[]; posAt: (i: number, t: number) => number | null };
type RideOnly = NonNullable<Analysis['rideOnly']>[number];
const rideOnlySeries = (r: RideOnly, f: (x: RawSample) => number | null) => ({ t: r.samples.map((x) => (x.ms - r.startMs) / 1000), v: r.samples.map(f) });

/** Grafen på tempoløpssiden: bare løpet, med snittwatt (stiplet), beste 5 og 10 s (tykke streker) og delene under. */
export function ttChartOf<P extends Part>(t: TT, pc: P, views: BlockView[]) {
  const bar = (a: number, len: number, v: number) => [{ t: [a, a + len], v: [v, null] as (number | null)[] }];
  // Tempoløp: kraft (Nm) til venstre der farten ellers står, W′bal og puls til høyre. Farten er av (slås på under grafen,
  // og tar da plassen til kraften: én enhet per akse).
  const lines: DayLine[] = pc.lines.map((l) => (l.key === 'wb' ? { ...l, startOff: false } : l.axis === 'right' ? { ...l, startOff: true } : l));
  // Kraft på pedalen: watt / vinkelfart, snitt per omdreining (pedalene sender ett tall per omdreining). Under 20 rpm er kadensen for usikker.
  const v = views[t.block], pwS = v?.power[0], cadS = v?.cadence[0];
  if (pwS && cadS) {
    const tt: number[] = [], vv: (number | null)[] = [];
    for (let i = 0; i < pwS.t.length; i++) {
      const x = pwS.t[i];
      if (x < t.ts - 1 || x > t.tf + 1) continue;
      const w = pwS.v[i], c = valueAt(cadS, x);
      tt.push(x); vv.push(w != null && c != null && c >= 20 ? w / ((2 * Math.PI * c) / 60) : null);
    }
    lines.push({ key: 'nm', label: 'Kraft (Nm, snitt per omdreining)', axis: 'right', unit: 'Nm', color: 'var(--c-nm)', data: [{ t: tt, v: vv }] });
  }
  if (t.avgW !== null) lines.push({ key: 'tavg', label: 'Snittwatt', axis: 'left', unit: 'W', color: COLORS.power, step: true, dashed: true, data: bar(t.ts, t.time, t.avgW) });
  const marks: DayMark[] = [];
  if (t.w.best10 !== null && t.w.best10At !== null) marks.push({ block: 0, t0: t.w.best10At, t1: t.w.best10At + 10, label: `Beste 10 s · ${t.w.best10} W`, color: COLORS.power, strength: 0.12 });
  if (t.w.best5 !== null && t.w.best5At !== null) marks.push({ block: 0, t0: t.w.best5At, t1: t.w.best5At + 5, label: `Beste 5 s · ${t.w.best5} W`, color: COLORS.power, strength: 0.3 });
  const segs: DaySeg[] = t.parts.map((x, k) => ({ id: `tp${k}`, block: 0, t0: x.a, t1: x.b, label: x.label, kind: 'part', go: () => {}, note: x.w === null ? undefined : `${Math.round(x.w)} W` }));
  return { ...pc, lines, segs, marks };
}

/** Vurdering av delene: hvor toppfarten kom, om den holdt, og hvor watten falt. Bare målte tall. */
export function ttReadOf(t: TT, views: BlockView[], curveTrack: Record<number, { w: number } | undefined>): string[] {
  const out: string[] = [];
  const sp = t.parts.filter((x) => x.kmh !== null);
  if (sp.length >= 2) {
    const top = sp.reduce((m, x) => (x.kmh! > m.kmh! ? x : m)), last = sp[sp.length - 1];
    out.push(top === last ? `Toppfarten kom på siste del, ${last.label} (${nb2(last.kmh!, 1)} km/t).`
      : `Toppfart ${nb2(top.kmh!, 1)} km/t på ${top.label}. ${last.kmh! >= top.kmh! - 0.5 ? 'Holdt den til mål.' : `Siste del ${nb2(top.kmh! - last.kmh!, 1)} km/t lavere.`}`);
  }
  const lastW = t.parts[t.parts.length - 1]?.w;
  if (lastW != null && t.avgW && lastW < 0.85 * t.avgW) out.push(`Watten på siste del var ${Math.round((100 * lastW) / t.avgW)} % av snittet.`);
  const st = t.parts[0], f = t.start;
  if (st?.label === 'Første 5 s' && t.w.peak !== null) out.push(`Starten: ${st.w === null ? '–' : Math.round(st.w)} W de første 5 s, toppwatt ${t.w.peak} W${t.peakCad ? ` ved ${Math.round(t.peakCad)} rpm` : ''}.`);
  if (f.torque !== null && f.torqueAt !== null) out.push(`Største kraft ${f.torque} Nm (snitt over en omdreining) ved ${f.torqueRpm} rpm, ${nb2(f.torqueAt, 1)} s etter start.`);
  // Lav kadens i starten: watt = kraft × tråkkfart, så watten er lav selv med full kraft
  if (f.cad5 !== null && f.cad5 < 60 && st?.label === 'Første 5 s') out.push(`Første 5 s er begrenset av kadensen (snitt ${f.cad5} rpm), ikke av kraften.`);
  // Platå: beste 5 og 10 s nesten like
  if (t.w.best5 !== null && t.w.best10 !== null && t.w.best10At !== null && t.w.best10 >= 0.97 * t.w.best5) {
    const cad = views[t.block]?.cadence[0];
    const c0 = cad ? valueAt(cad, t.w.best10At) : null, c1 = cad ? valueAt(cad, t.w.best10At + 10) : null;
    const top5 = curveTrack[5]?.w;
    out.push(`Beste 5 s og 10 s er nesten like: et platå på ca ${t.w.best10} W${c0 !== null && c1 !== null ? ` mens kadensen gikk fra ${Math.round(c0)} til ${Math.round(c1)} rpm` : ''}.${top5 && t.w.best5 < 0.9 * top5 ? ` Din beste 5 s er ${Math.round(top5)} W.` : ''}`);
  }
  return out;
}

/** Hele dagen til grafen på dagsiden: watt (når det finnes), fart fra sensor og fart per runde fra banen, W′bal og puls, per bolk og for periodene uten bane. */
export function dayLinesOf(p: { timing: TimingSession; views: BlockView[]; rideOnly: RideOnly[]; track: TrackConfig; balAll: number[] | null; rawRide: Ride | null; wbalViews: NonNullable<Analysis['wbalViews']>; ride: Ride | null }): DayLine[] {
  const { timing, views, rideOnly, track, balAll, rawRide, wbalViews, ride } = p;
  const has = (sr: { v: (number | null)[] } | undefined) => !!sr && sr.v.some((x) => x !== null);
  const none = { t: [] as number[], v: [] as (number | null)[] };
  const out: DayLine[] = [];
  const ro = rideOnly;
  if (views.some((v) => has(v.power[0])) || ro.some((r) => r.samples.some((x) => x.power !== null))) out.push({ key: 'w', label: 'Watt', axis: 'left', unit: 'W', color: COLORS.power, data: [...views.map((v) => v.power[0] ?? none), ...ro.map((r) => rideOnlySeries(r, (x) => x.power))] });
  // Fart fra sykkelcomputeren (hjul eller kadens), når den finnes; siste fartsserie er alltid rundesnittet fra tidtakingen.
  // Inne (rulle, Zwift) er farten virtuell og sier ingenting: da kadens på fartsaksen i stedet.
  const indoor = !!rawRide?.indoor;
  if (!indoor && (views.some((v) => v.speed.length > 1 && has(v.speed[0])) || ro.some((r) => r.samples.some((x) => x.speed !== null && x.speed > 0)))) out.push({ key: 'vs', label: 'Fart, sensor', axis: 'right', unit: 'km/t', color: COLORS.speed, data: [...views.map((v) => (v.speed.length > 1 ? v.speed[0] : none)), ...ro.map((r) => rideOnlySeries(r, (x) => (x.speed === null ? null : x.speed * 3.6)))] });
  // Fart fra banen: snitt per 100 m når tidtakingen har 100 m-passeringer (Sporthive/MyLaps), ellers per runde
  const any100 = timing.blocks.some((bl) => bl.mids?.some((m) => m !== null));
  if (timing.blocks.length) out.push({ key: 'vb', label: `Fart, bane (snitt per ${any100 ? '100 m' : 'runde'})`, axis: 'right', unit: 'km/t', color: COLORS.speed, step: true, dashed: true,
    data: timing.blocks.map((bl) => {
      const p = bl.passings, t: number[] = [], vv: (number | null)[] = [];
      const half = track.length / 2;
      for (let k = 0; k + 1 < p.length; k++) {
        const m = bl.mids?.[k] ?? null;
        if (m !== null && m > p[k] && m < p[k + 1]) {
          t.push(p[k], m); vv.push((half / (m - p[k])) * 3.6, (half / (p[k + 1] - m)) * 3.6);
        } else { t.push(p[k]); vv.push((track.length / (p[k + 1] - p[k])) * 3.6); }
      }
      t.push(p[p.length - 1]); vv.push(null);
      return { t, v: vv };
    }).concat(ro.map(() => none)) });
  // Kadens: på inne, av ellers (samme akse som farten, så den ene slår av den andre)
  if (views.some((v) => has(v.cadence[0])) || ro.some((r) => r.samples.some((x) => x.cadence !== null && x.cadence > 0))) out.push({ key: 'cad', label: 'Kadens', axis: 'right', unit: 'rpm', color: COLORS.cadence, startOff: !indoor,
    data: [...views.map((v) => v.cadence[0] ?? none), ...ro.map((r) => rideOnlySeries(r, (x) => x.cadence))] });
  // W′bal (kJ), av når grafen åpnes: bolkene på banen fra W′bal-seriene, periodene uten bane fra samme beregning
  if (balAll && rawRide) {
    const idx = new Map(rawRide.samples.map((x, i) => [x, i] as const));
    const bal = balAll;
    out.push({ key: 'wb', label: 'W′bal', axis: 'kj', unit: 'kJ', color: 'var(--c-wbal)', startOff: true,
      data: [...views.map((_, i) => wbalViews[i] ?? none), ...ro.map((r) => ({ t: r.samples.map((x) => (x.ms - r.startMs) / 1000), v: r.samples.map((x) => { const k = idx.get(x); return k === undefined ? null : bal[k] / 1000; }) }))] });
  }
  // Puls (ikke simulert) som egen linje med egen akse ytterst til høyre
  if (!ride?.hrSimulated && (views.some((v) => has(v.hr[0])) || ro.some((r) => r.samples.some((x) => x.hr !== null && x.hr > 0)))) out.push({ key: 'hr', label: 'Puls', axis: 'hr', unit: 'bpm', color: COLORS.hr, data: [...views.map((v) => v.hr[0] ?? none), ...ro.map((r) => rideOnlySeries(r, (x) => x.hr))] });
  return out;
}

/** Fargen på et eget segment, ut fra navnet du har valgt (samme farger som analysen bruker). Ellers egen farge. */
export function ownKind(label: string): DaySeg['kind'] {
  const l = label.toLowerCase();
  if (/500 m|kilometer|\bkilo\b|forfølgelse|pursuit|temporitt|time trial/.test(l)) return 'tt';
  if (/flying 200|\bf200\b/.test(l)) return 'f200';
  if (/sprint|standing start|flying start|start/.test(l)) return 'sprint';
  if (/intervall|interval|terskel|vo2|tempo|kapasitet|over-under|tabata/.test(l)) return 'interval';
  return 'own';
}

/** Dragene i dagsgrafen: funnene, drag uten bane, tempoløp, rolige bolker og egne drag, med hva et klikk gjør. */
export function daySegsOf(p: {
  efforts: Segment[]; intervals: { rows: IntervalRow[] } | null; tracklessEfforts: NonNullable<Analysis['tracklessEfforts']>; tracklessRows: IntervalRow[];
  detection: { tts: TT[] } | null; otherBlocks: number[]; timing: TimingSession; ownMarks: { id: string; block: number; a: number; b: number; label: string }[];
  inOut: (x: IntervalRow) => string | undefined; hrInOut: (x: IntervalRow) => string | undefined;
  nav: (href: string) => void; play: (s: Segment) => void; playBlock: (i: number) => void;
}): DaySeg[] {
  const { efforts, intervals, tracklessEfforts, tracklessRows, detection, otherBlocks, timing, ownMarks, inOut, hrInOut, nav, play, playBlock } = p;
  const out: DaySeg[] = [];
  for (const s of efforts) {
    const kind = s.type === 'f200' ? 'f200' : s.type === 'sprint' ? 'sprint' : 'interval';
    const go = s.type === 'f200' ? () => nav(`#/f200/${encodeURIComponent(s.id)}`)
      : s.type === 'sprint' ? () => play(s)
      : () => nav(`#/intervall/${encodeURIComponent(s.id)}`);
    const lab = segmentLabel(s);
    const row = kind === 'interval' ? intervals?.rows.find((x) => x.segment.id === s.id) : undefined;
    out.push({ id: s.id, block: s.block, t0: s.t0, t1: s.t1, label: lab, kind, go, note: row ? inOut(row) : undefined, noteTop: row ? hrInOut(row) : undefined });
  }
  for (const x of tracklessEfforts) {
    const row = x.e.kind === 'interval' ? tracklessRows.find((y) => y.segment.id === x.seg.id) : undefined;
    if (row) out.push({ id: x.seg.id, block: x.seg.block, t0: x.seg.t0, t1: x.seg.t1, label: segmentLabel(x.seg), kind: 'interval', note: inOut(row), noteTop: hrInOut(row), go: () => nav(`#/intervall/${encodeURIComponent(x.seg.id)}`) });
    else if (x.e.kind === 'sprint') out.push({ id: x.seg.id, block: x.seg.block, t0: x.seg.t0, t1: x.seg.t1, label: segmentLabel(x.seg), kind: 'sprint', note: x.e.best.s5 ? `5 s ${x.e.best.s5} W` : undefined, noteTop: [x.e.best.s10 ? `10 s ${x.e.best.s10}` : '', x.e.best.s20 ? `20 s ${x.e.best.s20} W` : ''].filter(Boolean).join(' · ') || undefined, go: () => {} });
  }
  for (const t of detection?.tts ?? []) out.push({ id: t.id, block: t.block, t0: t.ts, t1: t.tf, label: t.event, kind: 'tt', go: () => nav(`#/tempo/${encodeURIComponent(t.id)}`) });
  for (const i of otherBlocks) {
    const p = timing.blocks[i].passings;
    out.push({ id: `rolig${i}`, block: i, t0: p[0], t1: p[p.length - 1], label: 'Rolig', kind: 'other', go: () => playBlock(i) });
  }
  for (const m of ownMarks) out.push({ id: m.id, block: m.block, t0: m.a, t1: m.b, label: m.label || 'Drag', kind: ownKind(m.label), own: true, go: () => nav(`#/merket/${encodeURIComponent(m.id)}`) });
  return out;
}
