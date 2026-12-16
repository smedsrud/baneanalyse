/**
 * Lagring av økter i nettleseren (IndexedDB), med eksport og import til én fil.
 * Alt blir på denne enheten. Eksport/import er måten å ta backup eller flytte mellom nettlesere.
 */
import type { TimingSession } from './types';
import type { SessionSummary } from './profile';
import type { SessionMeta } from './tests';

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
  /** Sammendrag til profilen (kraftkurve, stillinger, F200), lagret når økta analyseres. */
  summary?: SessionSummary;
  /**
   * Hash av hver fil for seg (banedata og sykkeldata), så en fil som allerede ligger i en trening kjennes igjen også
   * når den lastes opp alene eller sammen med en annen fil. Mangler i eldre treninger: fylles inn av fileHashes().
   */
  timingHash?: string;
  rideHash?: string;
  /** Type (trening, test, ritt) og hvilke tester treningen er, satt av brukeren. */
  meta?: SessionMeta;
}
/** Innetrening (Zwift eller rulle): bare fila fra sykkelcomputeren, brukes som referanse i profilen. */
export interface IndoorSession { id: string; date: string; startMs: number; ride: StoredFile; summary: SessionSummary; created: number }
export type SessionInfo = Omit<StoredSession, 'timing' | 'ride'> & { timing: Omit<StoredFile, 'data'>; ride: Omit<StoredFile, 'data'> | null };

const DB = 'baneanalyse';
const STORE = 'sessions';
const INDOOR = 'indoor';
const RR = 'rr';
let dbp: Promise<IDBDatabase> | null = null;

const BLOCKED = 'Lagringen er i bruk av en eldre versjon av appen i en annen fane eller et annet vindu. Lukk de andre (eller start appen på nytt), og prøv igjen.';
/** En oppgradering som venter på at en eldre fane slipper databasen. Nye forespørsler svarer straks i stedet for å stå i kø. */
let waiting = false;
function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  if (waiting) return Promise.reject(new Error(BLOCKED));
  dbp = new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('Nettleseren har ikke lokal lagring (IndexedDB).')); return; }
    const rq = indexedDB.open(DB, 3);
    let blocked = false;
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(INDOOR)) db.createObjectStore(INDOOR, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(RR)) db.createObjectStore(RR, { keyPath: 'id' });
    };
    rq.onsuccess = () => {
      const db = rq.result;
      // En nyere versjon av appen (annen fane) vil oppgradere: slipp databasen, så den ikke blir stående og vente
      db.onversionchange = () => { db.close(); dbp = null; };
      waiting = false;
      // Kom den gjennom etter å ha vært blokkert, er den klar til neste gang
      if (blocked) dbp = Promise.resolve(db); else res(db);
    };
    rq.onerror = () => { waiting = false; rej(rq.error ?? new Error('Kunne ikke åpne lagringen.')); };
    // En eldre versjon av appen holder databasen åpen i en annen fane: si fra i stedet for å vente for alltid
    rq.onblocked = () => { blocked = true; waiting = true; rej(new Error(BLOCKED)); };
  });
  dbp.catch(() => { if (waiting) dbp = null; else dbp = null; });
  return dbp;
}
function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  return open().then((db) => new Promise<T>((res, rej) => {
    const tx = db.transaction(store, mode);
    const rq = f(tx.objectStore(store));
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
  // Uten sikker tilkobling (http på lokalt nett) finnes ikke crypto.subtle: bruk en enkel hash (FNV-1a) i stedet
  if (!globalThis.crypto?.subtle) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < all.length; i++) { h1 = Math.imul(h1 ^ all[i], 0x01000193) >>> 0; h2 = Math.imul(h2 ^ all[all.length - 1 - i], 0x811c9dc5) >>> 0; }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0') + all.length.toString(16).padStart(8, '0');
  }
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
    timingHash: await hashOf([timing.data]), rideHash: ride ? await hashOf([ride.data]) : undefined,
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
/** Lagrer sammendraget for profilen på økta. */
export async function setSummary(id: string, summary: SessionSummary): Promise<void> {
  const s = await getSession(id);
  if (!s) return;
  await run('readwrite', (st) => st.put({ ...s, summary }));
}
/** Type og tester for en trening. */
export async function setMeta(id: string, meta: SessionMeta): Promise<void> {
  const s = await getSession(id);
  if (!s) return;
  await run('readwrite', (st) => st.put({ ...s, meta }));
}
/** Innetreninger (referanse i profilen). */
export async function saveIndoor(rec: IndoorSession): Promise<boolean> {
  const had = await run('readonly', (st) => st.getKey(rec.id), INDOOR);
  if (had !== undefined) return false;
  await run('readwrite', (st) => st.put(rec), INDOOR);
  return true;
}
export const listIndoor = () => run<IndoorSession[]>('readonly', (st) => st.getAll(), INDOOR);
/** Nytt sammendrag for en innetrening (for eksempel kraftkurve med nye varigheter). */
export async function setIndoorSummary(id: string, summary: SessionSummary): Promise<void> {
  const x = await run<IndoorSession | undefined>('readonly', (st) => st.get(id), INDOOR);
  if (x) await run('readwrite', (st) => st.put({ ...x, summary }), INDOOR);
}
export const deleteIndoor = (id: string) => run('readwrite', (st) => st.delete(id), INDOOR);
/** Alle økter med rådata (til å koble sykkelfiler på lagrede økter). */
/** RR-opptak fra pulsbeltet (hrm.svelte.ts). id = starttid (epoch ms) som tekst. */
export interface RrRecording { id: string; startMs: number; name: string; beats: { ms: number; rr: number; bad: boolean }[] }
export const saveRr = (r: RrRecording) => run('readwrite', (st) => st.put(r), RR);
export const listRr = () => run<RrRecording[]>('readonly', (st) => st.getAll(), RR);
export const deleteRr = (id: string) => run('readwrite', (st) => st.delete(id), RR);

export const allSessions = () => run<StoredSession[]>('readonly', (st) => st.getAll());
/** Legger sykkelfila til en lagret økt uten sykkeldata. Økta får ny id (innholdshash), den gamle fjernes. */
export async function addRide(s: StoredSession, ride: StoredFile): Promise<StoredSession> {
  const rec: StoredSession = { ...s, ride, id: await hashOf([s.timing.data, ride.data]), rideHash: await hashOf([ride.data]), timingHash: s.timingHash ?? (s.timing.data === '' ? undefined : await hashOf([s.timing.data])) };
  await run('readwrite', (st) => st.put(rec));
  if (rec.id !== s.id) await run('readwrite', (st) => st.delete(s.id));
  return rec;
}
export const deleteSession = (id: string) => run('readwrite', (st) => st.delete(id));

/**
 * Hashene av alle filer som allerede ligger i lagrede treninger (banedata og sykkeldata hver for seg), og treningen
 * hver fil ligger i. Eldre treninger uten lagrede hasher får dem regnet ut og lagret her (én gang).
 */
export async function fileHashes(): Promise<Map<string, string>> {
  const all = await run<StoredSession[]>('readonly', (st) => st.getAll());
  const out = new Map<string, string>();
  for (const s of all) {
    let th = s.timingHash, rh = s.rideHash;
    const missing = (!th && s.timing.data !== '') || (!rh && s.ride);
    if (!th && s.timing.data !== '') th = await hashOf([s.timing.data]);
    if (!rh && s.ride) rh = await hashOf([s.ride.data]);
    if (missing) await run('readwrite', (st) => st.put({ ...s, timingHash: th, rideHash: rh }));
    if (th) out.set(th, s.id);
    if (rh) out.set(rh, s.id);
  }
  return out;
}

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

/** Alt appen lagrer i localStorage: innstillinger, egne drag, notater, favoritter, bekreftelser, vekt og modellogg. */
const SETTING_KEYS = (k: string) => k.startsWith('baneanalyse.') || k.startsWith('tp.');
/** Lister og oppslag som slås sammen ved import (det som finnes her vinner), i stedet for å hoppes over. */
const MERGE_KEYS = new Set(['tp.notes']);

export async function exportAll(): Promise<{ blob: Blob; count: number; name: string }> {
  const all = await run<StoredSession[]>('readonly', (st) => st.getAll());
  const settings: Record<string, string> = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (SETTING_KEYS(k)) settings[k] = localStorage.getItem(k) ?? ''; } } catch { /* ingen */ }
  const json = JSON.stringify({
    app: 'baneanalyse', version: 1, exported: new Date().toISOString(),
    sessions: all.map((s) => ({ ...s, timing: fileToJson(s.timing), ride: s.ride ? fileToJson(s.ride) : null })),
    indoor: (await listIndoor()).map((x) => ({ ...x, ride: fileToJson(x.ride) })),
    rr: await listRr(),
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
  for (const x of Array.isArray(j.indoor) ? j.indoor : []) {
    try { if (await saveIndoor({ ...x, ride: fileFromJson(x.ride) })) added++; else skipped++; } catch { skipped++; }
  }
  const haveRr = new Set((await listRr()).map((r) => r.id));
  for (const r of Array.isArray(j.rr) ? j.rr : []) {
    try { if (haveRr.has(r.id)) skipped++; else { await saveRr(r); added++; } } catch { skipped++; }
  }
  let settings = false;
  try {
    for (const [k, v] of Object.entries(j.settings ?? {})) {
      if (typeof v !== 'string' || !SETTING_KEYS(k)) continue;
      const here = localStorage.getItem(k);
      if (here === null) { localStorage.setItem(k, v); settings = true; }
      else if (MERGE_KEYS.has(k)) { localStorage.setItem(k, JSON.stringify({ ...JSON.parse(v), ...JSON.parse(here) })); settings = true; }
    }
  } catch { /* ingen */ }
  return { added, skipped, settings };
}
