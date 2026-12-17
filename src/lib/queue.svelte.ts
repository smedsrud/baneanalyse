/**
 * Opplastingskøen og workeren: filene leses i workeren og grupperes per dag så snart de slippes, og hver dag lagres og
 * analyseres for seg, én om gangen, mens du slipper flere. Køen eier radene den viser; det den trenger fra resten av
 * appen (lagrede treninger, steder, analysen med innstillingene, oppdatering av lista og profilen) gis inn.
 */
import type { WorkJob, WorkResult, ReadJob, ReadResult } from './analyse.worker';
import type { TimingItem, RideItem } from './group';
import type { SessionInfo, StoredSession } from './store';
import type { SessionSummary } from './profile';
import type { Ride } from './types';
import type { Where } from './where';
import { localDate, setSummary, hashOf, fileHashes } from './store';
import { ingest, rideInfo } from './ingest';
import { isRrCsv, importRrCsv } from './hrm.svelte';

const NO_TRACK = 'Ingen bane';

/** Analysen i egen tråd (Web Worker), så siden ikke hakker mens køen går. Startes ved første bruk. */
let worker: Worker | null = null;
let workSeq = 0;
const workWait = new Map<number, (r: WorkResult | ReadResult) => void>();
function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./analyse.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkResult | ReadResult>) => { workWait.get(e.data.id)?.(e.data); workWait.delete(e.data.id); };
  }
  return worker;
}
/** Les en fil i workeren (dekoding av FIT er tungt): banedata eller sykkeldata, tidsrom og om det er innetrening. */
export async function readInWorker(f: File): Promise<ReadResult> {
  const w = getWorker(), id = ++workSeq;
  const data = f.name.toLowerCase().endsWith('.csv') ? await f.text() : await f.arrayBuffer();
  return new Promise((res) => { workWait.set(id, res as (r: WorkResult | ReadResult) => void); w.postMessage({ type: 'read', id, name: f.name, data } satisfies ReadJob); });
}
/** Send en analysejobb til workeren (id settes her) og vent på svaret. */
export function analyseJob(job: Omit<WorkJob, 'id'>): Promise<WorkResult> {
  const w = getWorker();
  const id = ++workSeq;
  return new Promise((res) => { workWait.set(id, res as (r: WorkResult | ReadResult) => void); w.postMessage({ ...job, id } as WorkJob); });
}

/**
 * Opplastingskøen: filene leses og grupperes per dag så snart de slippes, og hver dag analyseres for seg, én om
 * gangen, mens du slipper flere. En dag med bare banedata eller bare sykkeldata venter 5 s på resten, med mindre resten allerede er lagret.
 */
export type QKind = 'Banedata' | 'Sykkeldata' | 'Innetrening' | 'RR-opptak';
export interface QItem { /** RR-opptaket raden gjelder (id), så den kan smelte sammen med treningen det kobles til. */ rr?: string; key: string; date: string; files: { name: string; kind: QKind }[]; status: 'venter' | 'analyserer' | 'ferdig' | 'fantes' | 'feil'; waitUntil: number; sids: string[]; msg: string }
const WAIT = 5000;

/** Det køen trenger fra appen. */
export interface QueueDeps {
  /** Lagrede treninger og stedene deres (til «kommer resten?» og duplikater). */
  sessions: () => SessionInfo[];
  whereMap: () => Record<string, Where>;
  /** Analyser en lagret trening i workeren med innstillingene og profilen som gjelder. */
  analyse: (rec: StoredSession) => Promise<WorkResult>;
  refreshSessions: () => Promise<void>;
  loadProfile: () => Promise<void>;
  resolveWhere: (sid: string, timingName: string, ride: Ride | null) => void;
  /** Slå sammen treninger lastet opp hver for seg (gir dem som ble koblet). */
  mergeOrphans: () => Promise<StoredSession[]>;
  /** Kalles når nye filer slippes (tøm feilmelding og melding). */
  onstart: () => void;
}

export class UploadQueue {
  /** Radene i køen, slik opplastingssiden viser dem. */
  items = $state<QItem[]>([]);
  /** Filene per kø-rad (utenfor tilstanden, så de ikke gjøres reaktive). */
  private qData = new Map<string, { timings: TimingItem[]; rides: RideItem[] }>();
  private pumping = false;
  constructor(private d: QueueDeps) {}

  async enqueue(files: File[]) {
    this.d.onstart();
    // RR-opptak lastet ned fra appen: rett til opptakene, koblet til treningen de overlapper
    const rest: File[] = [];
    for (const f of files) {
      const text = f.name.toLowerCase().endsWith('.csv') ? await f.text() : '';
      if (!isRrCsv(text)) { rest.push(f); continue; }
      const row: QItem = { key: `r${Date.now()}${Math.random()}`, date: '', files: [{ name: f.name, kind: 'RR-opptak' }], status: 'ferdig', waitUntil: 0, sids: [], msg: '' };
      try {
        const r = await importRrCsv(text, f.name);
        row.rr = r.id; row.date = localDate(r.startMs);
        if (r.dup) row.status = 'fantes';
      } catch (e) { row.status = 'feil'; row.msg = e instanceof Error ? e.message : String(e); }
      this.items.push(row);
    }
    files = rest;
    if (!files.length) return;
    // Lesingen skjer i workeren, så siden ikke hakker mens store FIT-filer dekodes
    const read: { timings: TimingItem[]; rides: RideItem[]; notes: string[] } = { timings: [], rides: [], notes: [] };
    // Leses samtidig, men behandles i rekkefølgen filene kom i, så radene i køen ikke avhenger av hvilken som ble lest ferdig først
    const results = await Promise.all(files.map((f) => readInWorker(f)));
    for (const [i, f] of files.entries()) {
      const r = results[i];
      if (!r.ok) { read.notes.push(r.error); continue; }
      const lower = f.name.toLowerCase();
      if (r.kind === 'timing') {
        const data = lower.endsWith('.csv') ? await f.text() : await f.arrayBuffer();
        read.timings.push({ file: f, stored: { name: f.name, kind: lower.endsWith('.csv') ? 'csv' : 'fit', data, size: f.size }, t: r.t, t0: r.t0, t1: r.t1 });
      } else {
        const item: RideItem = { file: f, stored: { name: f.name, kind: 'fit', data: await f.arrayBuffer(), size: f.size }, t0: r.t0, t1: r.t1 };
        rideInfo.set(item, { indoor: r.indoor, summary: r.indoorSummary });
        read.rides.push(item);
      }
    }
    for (const n of read.notes) this.items.push({ key: `e${Date.now()}${Math.random()}`, date: '', files: [], status: 'feil', waitUntil: 0, sids: [], msg: n });
    // Duplikater med en gang: filer som allerede ligger i en trening får sin egen rad med lenke, og går ikke i køen
    const known = await fileHashes().catch(() => new Map<string, string>());
    const mine = new Set<string>();
    const dupRow = (date: string, name: string, kind: QKind, sid: string) => {
      const it = this.items.find((x) => mine.has(x.key) && x.date === date && x.sids.includes(sid));
      if (it) { if (!it.files.some((f) => f.name === name)) it.files.push({ name, kind }); return; }
      const key = `d${Date.now()}${Math.random()}`;
      mine.add(key);
      this.items.push({ key, date, files: [{ name, kind }], status: 'fantes', waitUntil: 0, sids: [sid], msg: '' });
    };
    for (const t of [...read.timings]) {
      const sid = known.get(await hashOf([t.stored.data]));
      if (sid) { dupRow(localDate(t.t0), t.file.name, 'Banedata', sid); read.timings.splice(read.timings.indexOf(t), 1); }
    }
    for (const r of [...read.rides]) {
      const sid = known.get(await hashOf([r.stored.data]));
      if (sid) { dupRow(localDate(r.t0), r.file.name, rideInfo.get(r)?.indoor ? 'Innetrening' : 'Sykkeldata', sid); read.rides.splice(read.rides.indexOf(r), 1); }
    }
    const add = (date: string, f: { name: string; kind: QKind }, put: (d: { timings: TimingItem[]; rides: RideItem[] }) => void) => {
      let it = this.items.find((x) => x.date === date && x.status === 'venter');
      if (!it) { this.items.push({ key: `${date}-${Date.now()}-${Math.random()}`, date, files: [], status: 'venter', waitUntil: 0, sids: [], msg: '' }); it = this.items[this.items.length - 1]; this.qData.set(it.key, { timings: [], rides: [] }); }
      if (!it.files.some((x) => x.name === f.name)) { it.files.push(f); put(this.qData.get(it.key)!); }
      const d = this.qData.get(it.key)!;
      // Komplett når dagen har både bane og sykkel, bare innetrening, eller når makkeren allerede ligger lagret
      // (banetrening uten sykkeldata, eller sykkeldata uten bane, samme dag): da trengs ingen venting
      const storedTrackNoRide = this.d.sessions().some((x) => x.date === date && x.timing.name !== NO_TRACK && !x.ride);
      const storedLooseRide = this.d.sessions().some((x) => x.date === date && x.timing.name === NO_TRACK && this.d.whereMap()[x.id]?.kind !== 'indoor');
      const complete = d.timings.length > 0 ? d.rides.length > 0 || storedLooseRide : d.rides.every((r) => rideInfo.get(r)?.indoor) || storedTrackNoRide;
      it.waitUntil = complete ? 0 : Date.now() + WAIT;
    };
    for (const t of read.timings) add(localDate(t.t0), { name: t.file.name, kind: 'Banedata' }, (d) => d.timings.push(t));
    for (const r of read.rides) {
      const ind = rideInfo.get(r)?.indoor ?? false;
      add(localDate(r.t0), { name: r.file.name, kind: ind ? 'Innetrening' : 'Sykkeldata' }, (d) => d.rides.push(r));
    }
    void this.pump();
  }

  async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      for (;;) {
        const now = Date.now();
        const it = this.items.find((x) => x.status === 'venter' && x.waitUntil <= now);
        if (!it) {
          const w = this.items.filter((x) => x.status === 'venter');
          if (!w.length) break;
          await new Promise((r) => setTimeout(r, Math.max(100, Math.min(...w.map((x) => x.waitUntil)) - now + 50)));
          continue;
        }
        it.status = 'analyserer';
        try {
          const d = this.qData.get(it.key) ?? { timings: [], rides: [] };
          const res = await ingest(d.timings, d.rides, () => void this.d.loadProfile());
          await this.d.refreshSessions();
          for (const rec of [...res.recs].sort((a, b) => a.startMs - b.startMs)) {
            const r = await this.d.analyse(rec);
            if (!r.ok) throw new Error(r.error);
            await setSummary(rec.id, r.summary as SessionSummary);
            this.d.resolveWhere(rec.id, rec.timing.name, r.ride ? ({ indoor: r.ride.indoor, maker: r.ride.maker, start: r.ride.start } as Ride) : null);
            it.sids.push(rec.id);
            void this.d.refreshSessions();
          }
          if (res.recs.length) void this.d.loadProfile();
          // Hører noe sammen med det som allerede er lagret (lastet opp hver for seg)? Koble og analyser på nytt
          const merged = await this.d.mergeOrphans();
          for (const rec of merged) {
            const r = await this.d.analyse(rec);
            if (r.ok) { await setSummary(rec.id, r.summary as SessionSummary); this.d.resolveWhere(rec.id, rec.timing.name, null); }
            it.sids.push(rec.id);
          }
          // Duplikat: lenke til treningen fila allerede ligger i (finnes den fortsatt)
          if (!res.recs.length && !merged.length) for (const id of res.dupSids) if (this.d.sessions().some((x) => x.id === id)) it.sids.push(id);
          it.status = res.recs.length || merged.length ? 'ferdig' : res.dup ? 'fantes' : 'feil';
          it.msg = [merged.length ? `Koblet sammen med ${merged.length === 1 ? 'sykkeldata' : 'sykkeldata og banedata'} lastet opp tidligere.` : '', ...res.notes.filter((n) => !(merged.length && /ingen sykkeldata fra samme tid/.test(n)))].filter(Boolean).join(' ');
          this.qData.delete(it.key);
        } catch (e) { it.status = 'feil'; it.msg = String(e instanceof Error ? e.message : e); }
        await this.d.refreshSessions();
      }
    } finally { this.pumping = false; }
  }
}
