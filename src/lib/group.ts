/**
 * Sorterer en bunke filer i økter: tidtaking (MyLaps/Sporthive CSV, VinkSite CSV/FIT) og sykkelcomputer-FIT som hører sammen på tid.
 */
import { parseVinkFit, isVinkFit } from './parse/vinksite';
import { parseTimingCsv } from './parse/timing';
import { parseRideFit } from './parse/fit';
import type { TimingSession } from './types';
import { localDate, type StoredFile } from './store';

export interface Parsed { file: File; stored: StoredFile }
export interface TimingItem extends Parsed { t: TimingSession; t0: number; t1: number }
export interface RideItem extends Parsed { t0: number; t1: number }
export interface Group { timing: TimingItem; ride: RideItem | null }
export interface Grouped { groups: Group[]; looseRides: RideItem[]; notes: string[] }

export async function readFiles(files: File[]): Promise<{ timings: TimingItem[]; rides: RideItem[]; notes: string[] }> {
  const timings: TimingItem[] = [], rides: RideItem[] = [], notes: string[] = [];
  for (const f of files) {
    const n = f.name.toLowerCase();
    try {
      if (n.endsWith('.csv')) {
        const text = await f.text();
        const t = parseTimingCsv(text, f.name);
        timings.push(withRange({ file: f, stored: { name: f.name, kind: 'csv', data: text, size: f.size } }, t));
      } else if (n.endsWith('.fit')) {
        const buf = await f.arrayBuffer();
        if (isVinkFit(buf)) {
          const t = parseVinkFit(buf, f.name);
          timings.push(withRange({ file: f, stored: { name: f.name, kind: 'fit', data: buf, size: f.size } }, t));
        } else {
          const r = parseRideFit(buf, f.name);
          if (!r.samples.length) { notes.push(`${f.name}: ingen data fra sykkelcomputeren.`); continue; }
          rides.push({ file: f, stored: { name: f.name, kind: 'fit', data: buf, size: f.size }, t0: r.samples[0].ms, t1: r.samples[r.samples.length - 1].ms });
        }
      } else notes.push(`${f.name}: bruk .csv eller .fit`);
    } catch (e) {
      notes.push(`${f.name}: kunne ikke leses (${e instanceof Error ? e.message : 'ukjent feil'}).`);
    }
  }
  return { timings, rides, notes };
}
function withRange(p: Parsed, t: TimingSession): TimingItem {
  const starts = t.blocks.map((b) => b.startMs);
  const ends = t.blocks.map((b) => b.startMs + (b.passings[b.passings.length - 1] ?? 0) * 1000);
  return { ...p, t, t0: Math.min(...starts), t1: Math.max(...ends) };
}

const overlap = (a: { t0: number; t1: number }, b: { t0: number; t1: number }) => Math.max(0, Math.min(a.t1, b.t1) - Math.max(a.t0, b.t0));

/** Parer hver tidtaking med sykkelcomputer-fila som overlapper mest i tid. Hver fil brukes bare en gang. */
export function pair(timings: TimingItem[], rides: RideItem[]): Grouped {
  const free = [...rides];
  const notes: string[] = [];
  const groups: Group[] = timings
    .filter((t) => t.t.blocks.length)
    .sort((a, b) => a.t0 - b.t0)
    .map((t) => {
      let best = -1, bo = 0;
      free.forEach((r, i) => { const o = overlap(t, r); if (o > bo) { bo = o; best = i; } });
      // Ingen overlapp i tid: samme dato regnes som samme økt (klokkene kan være langt av)
      if (best < 0) free.forEach((r, i) => { if (best < 0 && localDate(r.t0) === localDate(t.t0)) best = i; });
      const ride = best >= 0 ? free.splice(best, 1)[0] : null;
      if (!ride) notes.push(`${t.file.name}: ingen sykkelcomputer-fil fra samme tid.`);
      return { timing: t, ride };
    });
  for (const r of free) notes.push(`${r.file.name}: hører ikke til noen tidtaking (${localDate(r.t0)}).`);
  return { groups, looseRides: free, notes };
}
