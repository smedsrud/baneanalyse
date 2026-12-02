/**
 * Lagring av økter i nettleseren (IndexedDB), med eksport og import til én fil.
 * Alt blir på denne enheten. Eksport/import er måten å ta backup eller flytte mellom nettlesere.
 */
import type { TimingSession } from './types';

export interface StoredFile { name: string; kind: 'csv' | 'fit'; /** csv som tekst, fit som bytes */ data: string | ArrayBuffer; size: number }
export interface StoredSession {
  /** Innholdshash av filene, så samme økt aldri lagres to ganger. */
  id: string;
  /** Lokal dato, YYYY-MM-DD. */
  date: string;
  /** Første passering (epoch ms), til sortering. */
  startMs: number;
  nBlocks: number;
  nLaps: number;
  timing: StoredFile;
  ride: StoredFile | null;
  created: number;
}
export type SessionInfo = Omit<StoredSession, 'timing' | 'ride'> & { timing: Omit<StoredFile, 'data'>; ride: Omit<StoredFile, 'data'> | null };

const DB = 'baneanalyse';
const STORE = 'sessions';
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('Nettleseren har ikke lokal lagring (IndexedDB).')); return; }
    const rq = indexedDB.open(DB, 1);
    rq.onupgradeneeded = () => { rq.result.createObjectStore(STORE, { keyPath: 'id' }); };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error ?? new Error('Kunne ikke åpne lagringen.'));
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}
function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((res, rej) => {
    const tx = db.transaction(STORE, mode);
    const rq = f(tx.objectStore(STORE));
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
    tx.onabort = () => rej(tx.error ?? new Error('Lagringen ble avbrutt (kanskje full).'));
  }));
}

/** Kort hash (SHA-256) av innholdet. */
export async function hashOf(parts: (string | ArrayBuffer)[]): Promise<string> {
  const enc = new TextEncoder();
  const bufs = parts.map((p) => (typeof p === 'string' ? enc.encode(p) : new Uint8Array(p)));
  const all = new Uint8Array(bufs.reduce((a, b) => a + b.length, 0));
  let o = 0;
  for (const b of bufs) { all.set(b, o); o += b.length; }
  const d = await crypto.subtle.digest('SHA-256', all);
  return [...new Uint8Array(d)].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');
}

export const localDate = (ms: number) => new Date(ms).toLocaleDateString('sv-SE');

export async function makeSession(t: TimingSession, timing: StoredFile, ride: StoredFile | null): Promise<StoredSession> {
  const startMs = Math.min(...t.blocks.map((b) => b.startMs));
  return {
    id: await hashOf([timing.data, ...(ride ? [ride.data] : [])]),
    date: localDate(startMs), startMs,
    nBlocks: t.blocks.length, nLaps: t.blocks.reduce((a, b) => a + b.lapTimes.length, 0),
    timing, ride, created: Date.now(),
  };
}

/** Lagrer økta. Returnerer false hvis den allerede var lagret. */
export async function saveSession(s: StoredSession): Promise<boolean> {
  const had = await run('readonly', (st) => st.getKey(s.id));
  if (had !== undefined) return false;
  await run('readwrite', (st) => st.put(s));
  return true;
}
export const getSession = (id: string) => run<StoredSession | undefined>('readonly', (st) => st.get(id));
export const deleteSession = (id: string) => run('readwrite', (st) => st.delete(id));

/** Alle økter uten rådata i resultatet, nyeste først. */
export async function listSessions(): Promise<SessionInfo[]> {
  const all = await run<StoredSession[]>('readonly', (st) => st.getAll());
  return all
    .map(({ timing, ride, ...rest }) => ({ ...rest, timing: { name: timing.name, kind: timing.kind, size: timing.size }, ride: ride ? { name: ride.name, kind: ride.kind, size: ride.size } : null }))
    .sort((a, b) => b.startMs - a.startMs);
}

/** Bruk og kvote, og be nettleseren om å ikke slette dataene. */
export async function usage(): Promise<{ used: number; quota: number; persisted: boolean } | null> {
  try {
    const e = await navigator.storage.estimate();
    const persisted = (await navigator.storage.persisted?.()) ?? false;
    return { used: e.usage ?? 0, quota: e.quota ?? 0, persisted };
  } catch { return null; }
}
export async function requestPersist(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

// ---- Eksport og import ----
const b64 = (buf: ArrayBuffer) => {
  let s = '';
  const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer as ArrayBuffer;
interface FileJson { name: string; kind: 'csv' | 'fit'; size: number; text?: string; b64?: string }
const fileToJson = (f: StoredFile): FileJson => ({ name: f.name, kind: f.kind, size: f.size, ...(typeof f.data === 'string' ? { text: f.data } : { b64: b64(f.data) }) });
const fileFromJson = (j: FileJson): StoredFile => ({ name: j.name, kind: j.kind, size: j.size, data: j.text !== undefined ? j.text : unb64(j.b64 ?? '') });

/** Innstillinger og egne markeringer som ligger i localStorage. */
const SETTING_KEYS = (k: string) => k.startsWith('baneanalyse.') || k.startsWith('tp.ownMarks.') || k.startsWith('tp.dock.');

export async function exportAll(): Promise<{ blob: Blob; count: number; name: string }> {
  const all = await run<StoredSession[]>('readonly', (st) => st.getAll());
  const settings: Record<string, string> = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (SETTING_KEYS(k)) settings[k] = localStorage.getItem(k) ?? ''; } } catch { /* ingen */ }
  const json = JSON.stringify({
    app: 'baneanalyse', version: 1, exported: new Date().toISOString(),
    sessions: all.map((s) => ({ ...s, timing: fileToJson(s.timing), ride: s.ride ? fileToJson(s.ride) : null })),
    settings,
  });
  return { blob: new Blob([json], { type: 'application/json' }), count: all.length, name: `baneanalyse-backup-${localDate(Date.now())}.json` };
}

export interface ImportResult { added: number; skipped: number; settings: boolean }
/** Slår sammen med det som finnes. Samme økt (samme filer) hoppes over. Innstillinger skrives bare hvis de mangler her. */
export async function importAll(file: File): Promise<ImportResult> {
  let j: any;
  try { j = JSON.parse(await file.text()); } catch { throw new Error('Fila er ikke en gyldig backup (kunne ikke leses som JSON).'); }
  if (j?.app !== 'baneanalyse' || !Array.isArray(j.sessions)) throw new Error('Fila ser ikke ut som en backup fra Baneanalyse.');
  let added = 0, skipped = 0;
  for (const s of j.sessions) {
    try {
      const rec: StoredSession = { ...s, timing: fileFromJson(s.timing), ride: s.ride ? fileFromJson(s.ride) : null };
      if (await saveSession(rec)) added++; else skipped++;
    } catch { skipped++; }
  }
  let settings = false;
  try {
    for (const [k, v] of Object.entries(j.settings ?? {})) {
      if (typeof v === 'string' && SETTING_KEYS(k) && localStorage.getItem(k) === null) { localStorage.setItem(k, v); settings = true; }
    }
  } catch { /* ingen */ }
  return { added, skipped, settings };
}
