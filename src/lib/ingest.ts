/**
 * Lagring av opplastede filer: par banedata med sykkeldata, lagre innetrening og treninger uten bane, og slå sammen
 * treninger som hører sammen men ble lastet opp hver for seg. Ingen skjermeffekter; App viser køen og resultatet.
 */
import { parseRideFit, isIndoorFit } from './parse/fit';
import { pair, type TimingItem, type RideItem } from './group';
import { makeSession, saveSession, getSession, deleteSession, requestPersist, allSessions, addRide, localDate, saveIndoor, hashOf, fileHashes, type StoredFile, type StoredSession } from './store';
import { summarize, type SessionSummary } from './profile';
import type { Where } from './where';

const NO_TRACK = 'Ingen bane';

/** Lagre en sykkelfil som trening uten bane (ingen tidtaking). Gir den lagrede treningen, også om den fantes fra før. */
export async function saveNoTrack(r: { stored: StoredFile; t0: number }): Promise<StoredSession | null> {
  try {
    const id = await hashOf([r.stored.data]);
    const rec: StoredSession = { id, date: localDate(r.t0), startMs: r.t0, nBlocks: 0, nLaps: 0, timing: { name: NO_TRACK, kind: 'csv', data: '', size: 0 }, ride: r.stored, created: Date.now(), rideHash: id };
    await saveSession(rec);
    return (await getSession(id)) ?? rec;
  } catch { return null; }
}

/**
 * Lagre filene fra én dag (allerede lest): innetrening i profilen og som trening uten bane, banedata paret med
 * sykkeldata, sykkeldata alene koblet til lagret banetrening fra samme tid (ellers trening uten bane).
 * Gir treningene som skal analyseres, og hvor mange som fantes fra før. Ingen skjermeffekter.
 */
export async function ingest(timingsIn: TimingItem[], allRidesIn: RideItem[], onIndoor: () => void): Promise<{ recs: StoredSession[]; dup: number; dupSids: string[]; notes: string[] }> {
  const notes: string[] = [], recs: StoredSession[] = [];
  let dup = 0;
  // Filer som allerede ligger i en lagret trening (alene eller sammen med en annen fil) hoppes over. En kjent
  // banefil sammen med ny sykkelfil går videre som sykkeldata alene, og kobles da på treningen den hører til.
  const known = await fileHashes();
  /** Treningene filene fantes i fra før, til lenken i køen. */
  const dupSids: string[] = [];
  const knownSid = async (d: string | ArrayBuffer) => known.get(await hashOf([d])) ?? null;
  const timings: TimingItem[] = [], allRides: RideItem[] = [];
  for (const t of timingsIn) { const k = await knownSid(t.stored.data); if (k) { dup++; if (!dupSids.includes(k)) dupSids.push(k); } else timings.push(t); }
  for (const r of allRidesIn) { const k = await knownSid(r.stored.data); if (k) { dup++; if (!dupSids.includes(k)) dupSids.push(k); } else allRides.push(r); }
  const isIn = (r: RideItem) => rideInfo.get(r)?.indoor ?? (r.stored.data instanceof ArrayBuffer && isIndoorFit(r.stored.data));
  const indoor = allRides.filter(isIn);
  const rides = allRides.filter((r) => !indoor.includes(r));
  for (const r of indoor) {
    try {
      const sum = rideInfo.get(r)?.summary ?? summarize('indoor', parseRideFit(r.stored.data as ArrayBuffer, r.file.name), r.t0);
      const id = await hashOf([r.stored.data]);
      await saveIndoor({ id, date: localDate(r.t0), startMs: r.t0, ride: r.stored, summary: sum, created: Date.now() });
    } catch (e) { notes.push(`${r.file.name}: kunne ikke lagres i profilen (${e instanceof Error ? e.message : e})`); }
    const known = (await getSession(await hashOf([r.stored.data]))) !== undefined;
    const rec = await saveNoTrack(r);
    if (rec) { if (known && rec.summary) dup++; else recs.push(rec); }
  }
  if (indoor.length) onIndoor();
  if (!timings.length) {
    const waiting = (await allSessions()).filter((x) => !x.ride);
    for (const r of rides) {
      let best: StoredSession | null = null, bd = Infinity;
      for (const x of waiting) {
        if (x.ride) continue;
        const inside = x.startMs >= r.t0 - 3600e3 && x.startMs <= r.t1;
        if (!inside && localDate(x.startMs) !== localDate(r.t0)) continue;
        const d = Math.abs(x.startMs - r.t0);
        if (d < bd) { bd = d; best = x; }
      }
      if (best) { const rec = await addRide(best, r.stored); best.ride = r.stored; recs.push(rec); }
      else {
        const known = (await getSession(await hashOf([r.stored.data]))) !== undefined;
        const rec = await saveNoTrack(r);
        if (rec) { if (known && rec.summary) dup++; else recs.push(rec); }
      }
    }
    return { recs, dup, dupSids, notes };
  }
  const g = pair(timings, rides);
  notes.push(...g.notes);
  for (const grp of g.groups) {
    try {
      const rec = await makeSession(grp.timing.t, grp.timing.stored, grp.ride?.stored ?? null);
      if (await saveSession(rec)) recs.push(rec);
      else { const old = await getSession(rec.id); if (old?.summary) dup++; else recs.push(rec); }
    } catch (e) { notes.push(`Kunne ikke lagres: ${e instanceof Error ? e.message : e}`); }
  }
  // Sykkelfiler som ikke fant sin tidtaking i denne dagen: som over
  if (g.looseRides.length) { const more = await ingest([], g.looseRides, onIndoor); recs.push(...more.recs); dup += more.dup; dupSids.push(...more.dupSids.filter((x) => !dupSids.includes(x))); notes.push(...more.notes); }
  void requestPersist();
  return { recs, dup, dupSids, notes };
}

/** Innetrening og sammendraget til profilen, fra lesingen i workeren. */
export const rideInfo = new WeakMap<RideItem, { indoor: boolean; summary: SessionSummary | null }>();

/**
 * Slå sammen treninger som hører sammen men ble lastet opp hver for seg: en banetrening uten sykkeldata og en
 * trening uten bane (sykkeldata alene) fra samme dag, med start innen 4 timer. Den nærmeste i tid kobles på
 * banetreningen, og treningen uten bane fjernes. Innetrening (Zwift, rulle) kobles aldri på banen.
 */
export async function mergeOrphans(whereMap: Record<string, Where>, refresh: () => Promise<void>): Promise<StoredSession[]> {
  const all = await allSessions();
  const tracks = all.filter((x) => x.timing.name !== NO_TRACK && !x.ride);
  const loose = all.filter((x) => x.timing.name === NO_TRACK && x.ride && whereMap[x.id]?.kind !== 'indoor');
  const merged: StoredSession[] = [];
  for (const t of tracks.sort((a, b) => a.startMs - b.startMs)) {
    const c = loose.filter((x) => localDate(x.startMs) === localDate(t.startMs) && Math.abs(x.startMs - t.startMs) < 4 * 3600e3)
      .sort((a, b) => Math.abs(a.startMs - t.startMs) - Math.abs(b.startMs - t.startMs))[0];
    if (!c || !c.ride) continue;
    const rec = await addRide(t, c.ride);
    await deleteSession(c.id);
    loose.splice(loose.indexOf(c), 1);
    merged.push(rec);
  }
  if (merged.length) await refresh();
  return merged;
}
