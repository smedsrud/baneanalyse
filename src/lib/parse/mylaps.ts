import type { TimingSession } from '../types';
import { makeBlock, osloOffsetMinutes, parseLapTime } from './vinksite';

/**
 * MyLaps / Sporthive CSV-eksport:
 *   Transponder,Date,"Start time",Lap,"Total time",Laptime,"Finish to 100m","100m to Finish",Speed,Diff
 * En tom rad (bare komma) skiller bolkene. Dato (DD-MM-YYYY) og starttid (lokal tid, hele sekunder) står per runde.
 * «Finish to 100m» er tiden fra start/mål til 100 m-sløyfa, så hver runde får en ekstra eksakt passering midt i runden.
 */
export function isMyLapsCsv(text: string): boolean {
  const head = text.slice(0, 400).toLowerCase();
  return head.includes('transponder') && head.includes('laptime') && head.includes('finish to 100m');
}

/** Enkel CSV-linje med anførselstegn. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

export function parseMyLapsCsv(text: string, fileName: string): TimingSession {
  const lines = text.split(/\r?\n/);
  const header = cells(lines[0] ?? '').map((h) => h.toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const iTr = col('transponder'), iDate = col('date'), iStart = col('start time'), iLap = col('laptime'), iMid = col('finish to 100m');
  if (iLap < 0 || iDate < 0 || iStart < 0) throw new Error('Fant ikke kolonnene Date, Start time og Laptime i MyLaps-fila');

  type Row = { tr: string; date: string; start: string; lap: number; mid: number | null };
  const groups: Row[][] = [];
  let cur: Row[] | null = null;
  for (const line of lines.slice(1)) {
    const c = cells(line);
    const lap = parseLapTime(c[iLap] ?? '');
    if (lap === null || !c[iDate]) { cur = null; continue; } // tom rad: ny bolk
    if (!cur) { cur = []; groups.push(cur); }
    cur.push({ tr: c[iTr] ?? '', date: c[iDate], start: c[iStart], lap, mid: iMid >= 0 ? parseLapTime(c[iMid] ?? '') : null });
  }
  if (!groups.length) throw new Error('Ingen runder i MyLaps-fila');

  // Flere transpondere i samme fil: bruk den som har flest runder
  const count = new Map<string, number>();
  for (const g of groups) for (const r of g) count.set(r.tr, (count.get(r.tr) ?? 0) + 1);
  const tr = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];

  const blocks = groups
    .map((g) => g.filter((r) => r.tr === tr))
    .filter((g) => g.length)
    .map((g, i) => {
      const lapTimes = g.map((r) => r.lap);
      const b = makeBlock(i, 0, lapTimes);
      // Starttiden står i hele sekunder for hver runde. Hver runde gir et intervall for bolkens start
      // (starttid minus tiden siden første passering, + 0–1 s); snittet av det strammeste intervallet gir under sekundet.
      let lo = -Infinity, hi = Infinity;
      g.forEach((r, k) => {
        const [d, m, y] = r.date.split(/[-./]/).map(Number);
        const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const [hh, mm, ss] = r.start.split(':').map(Number);
        const ms = Date.parse(`${iso}T00:00:00Z`) - osloOffsetMinutes(iso) * 60000 + (hh * 3600 + mm * 60 + (ss || 0)) * 1000 - b.passings[k] * 1000;
        lo = Math.max(lo, ms); hi = Math.min(hi, ms + 1000);
      });
      b.startMs = Math.round(lo <= hi ? (lo + hi) / 2 : lo);
      b.mids = g.map((r, k) => (r.mid !== null && r.mid > 0 && r.mid < r.lap ? b.passings[k] + r.mid : null));
      return { ...b, index: i };
    });
  return { name: fileName, blocks, source: 'mylaps', transponder: tr };
}
