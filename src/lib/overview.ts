import type { Cause, F200Report, IntervalReport } from './analysis';
import { segmentLabel } from './detect';
import { reportFindings, type Finding } from './findings';

/** En rad i funnoversikten: en gjenkjent øvelse, hva den ga, hva funnet mener den kunne gitt, og lenke. */
export interface OvRow {
  id: string;
  kind: 'f200' | 'interval';
  type: string;
  label: string;
  /** Tid (F200) eller snittwatt (intervall), ferdig formatert. */
  now: string;
  /** Det funnet mener var mulig: tid minus det som kunne vært spart, eller snittwatt hvis jevnere. null = ingenting å vise. */
  potential: string | null;
  /** Hvor mye (sekunder eller watt), til søyle og sortering. */
  gain: number | null;
  gainText: string | null;
  finding: string;
  /** Funnet som kan vises på banen (F200). */
  focus: Finding | null;
  /** Hva det viktigste funnet skyldes: taktikk eller krefter. */
  cause?: Cause;
  href: string;
}

const s2 = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

export function overviewRows(f200s: F200Report[], intervals: IntervalReport | null, findings: Finding[]): OvRow[] {
  const rows: OvRow[] = [];
  for (const r of f200s) {
    const tot = r.losses ? Math.max(0, r.lapTime - r.losses.fromP2) : r.ideal?.gainS ?? null;
    const top = [...r.phases].filter((p) => (p.lossS ?? 0) > 0.04 && (p.note ?? p.short)).sort((a, b) => (b.lossS ?? 0) - (a.lossS ?? 0))[0];
    // Det største tapet i denne F200-en (samme som teksten på kortet), ellers et funn fra nøkkelfunnene
    const focus = (top ? reportFindings(r).find((f) => f.phase === top.key) : null) ?? findings.find((f) => f.report.segment.id === r.segment.id) ?? null;
    const has = tot !== null && tot >= 0.02;
    rows.push({
      id: r.segment.id, kind: 'f200', type: 'F200', label: segmentLabel(r.segment),
      now: `${s2(r.lapTime)} s`,
      potential: has ? `${s2(r.lapTime - tot!)} s` : null,
      gain: tot, gainText: has ? `${s2(tot!)} s` : null,
      finding: top ? (top.note ?? `${top.short}.`) : tot === null ? 'Ingen vurdering (mangler data).' : tot <= 0.04 ? 'Som planen. Riktig utført.' : 'Nær planen.',
      focus, href: `#/f200/${encodeURIComponent(r.segment.id)}`, cause: top?.cause,
    });
  }
  for (const x of intervals?.rows ?? []) {
    // Fart, ikke watt: hvor mye tid som gikk tapt da farten falt mot slutten, mot farten i første del
    // (runde 2 og utover; første runde er akselerasjonen og regnes ikke med)
    const L = x.lapRows;
    if (L.length < 5) { rows.push({ id: x.segment.id, kind: 'interval', type: x.segment.type === 'tempo' ? 'Tempo' : 'Intervall', label: segmentLabel(x.segment), now: x.avgW !== null ? `${Math.round(x.avgW)} W` : '–', potential: null, gain: null, gainText: null, finding: 'For kort til å si noe om fordelingen.', focus: null, href: `#/intervall/${encodeURIComponent(x.segment.id)}` }); continue; }
    const third = Math.max(1, Math.floor((L.length - 1) / 3));
    const ref = mean(L.slice(1, 1 + third).map((l) => l.time));
    const lost = L.slice(-third).reduce((a, l) => a + Math.max(0, l.time - ref), 0);
    let text = '';
    if (x.fadeKmh <= -2 && lost >= 0.3) text = `Farten falt ${s2(Math.abs(x.fadeKmh), 1)} % de siste ${third} rundene: ca ${s2(lost, 1)} s tapt mot farten i første del.`;
    else if (x.lapCv >= 1.5) text = `Ujevn rundetid (${s2(x.lapCv, 1)} % variasjon).`;
    // Alle intervaller vises; uten noe å rette står det hva som var bra
    if (!text) text = x.fadeKmh >= 1 ? `Farten økte ${s2(x.fadeKmh, 1)} % mot slutten. Jevnt og sterkt.` : `Jevnt kjørt (${s2(x.lapCv, 1)} % variasjon i rundetid).`;
    rows.push({
      id: x.segment.id, kind: 'interval', type: x.segment.type === 'tempo' ? 'Tempo' : 'Intervall', label: segmentLabel(x.segment),
      now: x.avgW !== null ? `${Math.round(x.avgW)} W` : `${Math.floor(x.duration / 60)}:${s2(x.duration % 60, 1).padStart(4, '0')}`,
      potential: null, gain: lost, gainText: lost >= 0.3 ? `${s2(lost, 1)} s` : null,
      finding: text, focus: null, href: `#/intervall/${encodeURIComponent(x.segment.id)}`,
    });
  }
  return rows;
}
