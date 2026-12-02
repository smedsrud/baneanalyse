import type { F200Report, IntervalReport } from './analysis';
import { segmentLabel } from './detect';
import type { Finding } from './findings';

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
  href: string;
}

const s2 = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

export function overviewRows(f200s: F200Report[], intervals: IntervalReport | null, findings: Finding[]): OvRow[] {
  const rows: OvRow[] = [];
  for (const r of f200s) {
    const tot = r.losses ? Math.max(0, r.lapTime - r.losses.fromP2) : r.ideal?.gainS ?? null;
    const top = [...r.phases].filter((p) => (p.lossS ?? 0) > 0.04 && (p.note ?? p.short)).sort((a, b) => (b.lossS ?? 0) - (a.lossS ?? 0))[0];
    const focus = findings.find((f) => f.report.segment.id === r.segment.id && f.kind === 'loss') ?? findings.find((f) => f.report.segment.id === r.segment.id) ?? null;
    const has = tot !== null && tot >= 0.02;
    rows.push({
      id: r.segment.id, kind: 'f200', type: 'F200', label: segmentLabel(r.segment),
      now: `${s2(r.lapTime)} s`,
      potential: has ? `${s2(r.lapTime - tot!)} s` : null,
      gain: tot, gainText: has ? `${s2(tot!)} s` : null,
      finding: top ? (top.note ?? `${top.short}.`) : tot === null ? 'Ingen vurdering (mangler data).' : tot <= 0.04 ? 'Som planen. Riktig utført.' : 'Nær planen.',
      focus, href: `#/f200/${encodeURIComponent(r.segment.id)}`,
    });
  }
  for (const x of intervals?.rows ?? []) {
    const n = x.lapRows.length;
    const ws = x.lapRows.map((l) => l.avgW).filter((w): w is number => w !== null);
    let pot: number | null = null;
    if (x.avgW !== null && ws.length >= 3) {
      const first = mean(ws.slice(0, Math.max(1, Math.floor(ws.length / 3))));
      if (first - x.avgW >= 0.015 * x.avgW) pot = first;
    }
    let text = '';
    if (x.fadeW !== null && x.fadeW <= -3) text = `Watten falt ${s2(Math.abs(x.fadeW), 0)} % fra første til siste tredjedel.`;
    else if (x.lapCv >= 1.5) text = `Ujevn rundetid (${s2(x.lapCv, 1)} % variasjon).`;
    if (!text && pot === null) continue; // bare øvelser med noe å si
    void n;
    rows.push({
      id: x.segment.id, kind: 'interval', type: x.segment.type === 'tempo' ? 'Tempo' : 'Intervall', label: segmentLabel(x.segment),
      now: x.avgW !== null ? `${Math.round(x.avgW)} W` : '–',
      potential: pot !== null ? `${Math.round(pot)} W` : null,
      gain: pot !== null && x.avgW !== null ? pot - x.avgW : null,
      gainText: pot !== null && x.avgW !== null ? `${Math.round(pot - x.avgW)} W` : null,
      finding: text || 'Jevnere watt ville gitt høyere snitt.',
      focus: null, href: `#/intervall/${encodeURIComponent(x.segment.id)}`,
    });
  }
  return rows;
}
