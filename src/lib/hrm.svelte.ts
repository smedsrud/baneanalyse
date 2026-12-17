/**
 * Pulsbelte over Bluetooth (Web Bluetooth, Chrome på Mac/PC/Android; ikke Safari). Leser standard pulsmelding
 * (tjeneste 0x180D, 0x2A37): puls, RR-intervaller (1/1024 s, flere per melding) og hudkontakt, og batteri (0x180F).
 * Polar H10 tåler to tilkoblinger, så Zwift/klokka kan være koblet samtidig.
 *
 * Slagene får klokkeslett ved å summere RR fra første melding (meldingene kommer ca 1 gang i sekundet og har ingen
 * egen tid per slag). Ligger summen mer enn 2 s fra klokka (tapte meldinger), startes den på nytt fra mottakstiden.
 * Opptaket lagres i IndexedDB (store.ts) hvert 10. sekund og når forbindelsen stopper, så ingenting går tapt om
 * fanen lukkes. Hvert opptak er én post (id = starttid), flere per dag går fint. Siste opptak lastes inn igjen når
 * appen åpnes, og tidligere opptak kan åpnes fra lista (hrm.list).
 */
import { saveRr, listRr, deleteRr, allSessions, localDate, type RrRecording, type StoredSession } from './store';
import { parseRideFit } from './parse/fit';

/** Minimale typer for Web Bluetooth (ikke med i TypeScript sin DOM-lib). */
interface BtChar extends EventTarget { value?: DataView; startNotifications(): Promise<BtChar>; readValue(): Promise<DataView> }
interface BtService { getCharacteristic(uuid: string | number): Promise<BtChar> }
interface BtServer { getPrimaryService(uuid: string | number): Promise<BtService>; disconnect(): void; connected: boolean }
interface BtDevice extends EventTarget { name?: string; gatt?: { connect(): Promise<BtServer> } }
interface Bt { requestDevice(o: unknown): Promise<BtDevice> }

/** Ett slag: klokkeslett (ms, epoch) ved slutten av intervallet, RR (ms) og om det ser ut som feilslag. */
export interface Beat { ms: number; rr: number; bad: boolean }

/** Et lagret opptak i lista: starttid, varighet, antall slag og feilslag. */
export interface RrMeta { id: string; startMs: number; endMs: number; name: string; n: number; bad: number }
const metaOf = (r: RrRecording): RrMeta => ({ id: r.id, startMs: r.startMs, endMs: r.beats.at(-1)?.ms ?? r.startMs, name: r.name, n: r.beats.length, bad: r.beats.filter((b) => b.bad).length });

export const btSupported = typeof navigator !== 'undefined' && 'bluetooth' in navigator;

export const hrm = $state({
  state: 'off' as 'off' | 'connecting' | 'on' | 'lost',
  name: '' as string,
  battery: null as number | null,
  contact: null as boolean | null,
  hr: null as number | null,
  /** Klokkeslett (ms) for siste pulsmelding fra beltet, til «mottar data» / «mistet forbindelsen». */
  lastMs: null as number | null,
  error: '' as string,
  startMs: null as number | null,
  beats: [] as Beat[],
  /** Lagrede opptak, nyeste først. */
  list: [] as RrMeta[],
  /** Opptak koblet til en lagret trening (samme dag, overlapper på klokkeslett), med LT1/LT2 derfra. */
  links: [] as RrLink[],
});

let server: BtServer | null = null;
let device: BtDevice | null = null;
let clock: number | null = null;

/** Feilslag: utenfor 300–2000 ms, eller mer enn 20 % fra medianen av de siste gode slagene. */
function isBad(rr: number): boolean {
  if (rr < 300 || rr > 2000) return true;
  const ref = hrm.beats.filter((b) => !b.bad).slice(-9).map((b) => b.rr).sort((a, b) => a - b);
  if (ref.length < 5) return false;
  const med = ref[ref.length >> 1];
  return Math.abs(rr - med) > 0.2 * med;
}

function onMeasure(e: Event) {
  const v = (e.target as BtChar).value;
  if (!v) return;
  const now = Date.now();
  const flags = v.getUint8(0);
  let i = 1;
  const hr = flags & 1 ? v.getUint16(i, true) : v.getUint8(i);
  i += flags & 1 ? 2 : 1;
  if (flags & 4) hrm.contact = !!(flags & 2);
  if (flags & 8) i += 2; // energiforbruk, ikke i bruk
  const rrs: number[] = [];
  if (flags & 16) for (; i + 1 < v.byteLength; i += 2) rrs.push((v.getUint16(i, true) / 1024) * 1000);

  hrm.hr = hr;
  hrm.lastMs = now;
  if (hrm.startMs === null) hrm.startMs = now;
  if (!rrs.length) return;
  const sum = rrs.reduce((a, b) => a + b, 0);
  if (clock === null || Math.abs(clock + sum - now) > 2000) clock = now - sum;
  for (const rr of rrs) { clock += rr; hrm.beats.push({ ms: Math.round(clock), rr: Math.round(rr), bad: isBad(rr) }); }
  if (now - savedAt >= 10_000) save();
}

let savedAt = 0;
/** Lagre opptaket slik det er nå (samme id hele opptaket, så det skrives over). */
function save() {
  savedAt = Date.now();
  if (hrm.startMs === null || !hrm.beats.length) return;
  const rec: RrRecording = { id: String(hrm.startMs), startMs: hrm.startMs, name: hrm.name, beats: $state.snapshot(hrm.beats) };
  void saveRr(rec).catch(() => { /* lagringen full eller sperret */ });
  hrm.list = [metaOf(rec), ...hrm.list.filter((m) => m.id !== rec.id)].sort((a, b) => b.startMs - a.startMs);
}


// Siste opptak tilbake når appen åpnes
if (typeof indexedDB !== 'undefined') void listRr().then((all) => {
  all.sort((a, b) => b.startMs - a.startMs);
  hrm.list = all.map(metaOf);
  const last = all[0];
  if (last && !hrm.beats.length) { hrm.beats = last.beats; hrm.startMs = last.startMs; hrm.name = last.name; }
}).catch(() => { /* ingen lagring */ });

export async function connectHrm() {
  const bt = (navigator as unknown as { bluetooth?: Bt }).bluetooth;
  if (!bt) { hrm.error = 'Nettleseren støtter ikke Bluetooth. Bruk Chrome på Mac, PC eller Android.'; return; }
  hrm.error = '';
  // Mer enn 10 min siden siste slag: nytt opptak (det gamle ligger lagret)
  const last = hrm.beats.at(-1);
  if (last && Date.now() - last.ms > 600_000) clearHrm();
  try {
    const d = await bt.requestDevice({ filters: [{ services: [0x180d] }], optionalServices: [0x180f] });
    if (d !== device) {
      device = d;
      device.addEventListener('gattserverdisconnected', onLost);
    }
    hrm.name = device.name ?? 'Pulsbelte';
    hrm.state = 'connecting';
    await attach();
  } catch (e) {
    // Avbrutt valg i Chrome-dialogen er ingen feil
    if (!(e instanceof DOMException && e.name === 'NotFoundError')) hrm.error = e instanceof Error ? e.message : String(e);
    // Feilet selve tilkoblingen: av. Avbrutt valg mens den prøver igjen: la den fortsette å prøve
    if (hrm.state === 'connecting') hrm.state = 'off';
  }
}

/** Koble til beltet som er valgt, og start pulsmeldingene. */
async function attach() {
  clearTimeout(retryId);
  server = await device!.gatt!.connect();
  const ch = await (await server.getPrimaryService(0x180d)).getCharacteristic(0x2a37);
  ch.removeEventListener('characteristicvaluechanged', onMeasure);
  ch.addEventListener('characteristicvaluechanged', onMeasure);
  await ch.startNotifications();
  hrm.state = 'on';
  retries = 0;
  try { hrm.battery = (await (await (await server.getPrimaryService(0x180f)).getCharacteristic(0x2a19)).readValue()).getUint8(0); } catch { /* ikke alle belter har batteri */ }
}

/**
 * Forbindelsen røk uten at du trykket Stopp (utenfor rekkevidde, beltet tatt av, Mac-en sov): prøv igjen av seg selv,
 * først raskt, så hvert 15. s, så lenge siden er åpen. Etter at siden er lastet på nytt må du velge beltet igjen
 * (Chrome krever et trykk).
 */
let retryId: ReturnType<typeof setTimeout> | undefined;
let retries = 0;
function onLost() {
  save();
  if (hrm.state === 'off') return;
  hrm.state = 'lost';
  retryId = setTimeout(retry, [1000, 2000, 5000, 10_000][retries] ?? 15_000);
}
async function retry() {
  if (hrm.state !== 'lost' || !device) return;
  retries++;
  try { await attach(); } catch { onLost(); }
}

export function disconnectHrm() {
  hrm.state = 'off';
  clearTimeout(retryId);
  save();
  server?.disconnect();
  server = null;
}

/** Nytt opptak: det forrige ligger lagret, visningen starter på nytt. */
export function clearHrm() {
  hrm.beats = []; hrm.startMs = null; clock = null;
}

/** RMSSD (ms) over gode slag i et tidsvindu som slutter ved endMs. Par der ett av slagene er feilslag, hoppes over. */
export function rmssd(beats: Beat[], endMs: number, winMs = 60_000): number | null {
  let s = 0, n = 0;
  for (let k = 1; k < beats.length; k++) {
    const a = beats[k - 1], b = beats[k];
    if (b.ms > endMs) break;
    if (b.ms < endMs - winMs || a.bad || b.bad) continue;
    s += (b.rr - a.rr) ** 2; n++;
  }
  return n >= 20 ? Math.sqrt(s / n) : null;
}

/**
 * DFA-α1 (korttids skalering, boksene 4–16 slag) over gode slag i et vindu på 2 min som slutter ved endMs.
 * Rundt 1 i rolig fart, ca 0,75 ved LT1 og ca 0,5 ved LT2 (Rogers mfl. 2021). Feilslag tas ut; er mer enn 5 % av
 * slagene i vinduet feilslag, eller færre enn 80 gode, gir den null (for usikkert).
 */
export function dfaA1(beats: Beat[], endMs: number, winMs = 120_000): number | null {
  const rr: number[] = [];
  let bad = 0;
  for (const b of beats) {
    if (b.ms <= endMs - winMs) continue;
    if (b.ms > endMs) break;
    if (b.bad) bad++; else rr.push(b.rr);
  }
  if (rr.length < 80 || bad > 0.05 * (rr.length + bad)) return null;
  // Integrert serie: kumulativ sum av RR etter at den langsomme trenden er tatt ut
  const y: number[] = [];
  let acc = 0;
  for (const v of detrend(rr)) { acc += v; y.push(acc); }
  // F(n): rest etter lineær trend i hver boks på n slag
  const lx: number[] = [], ly: number[] = [];
  for (let n = 4; n <= 16; n++) {
    const boxes = Math.floor(y.length / n);
    let ss = 0;
    const xm = (n - 1) / 2, sxx = (n * (n * n - 1)) / 12;
    for (let k = 0; k < boxes; k++) {
      let ym = 0, sxy = 0;
      for (let i = 0; i < n; i++) ym += y[k * n + i];
      ym /= n;
      for (let i = 0; i < n; i++) sxy += (i - xm) * (y[k * n + i] - ym);
      const slope = sxy / sxx;
      for (let i = 0; i < n; i++) { const r = y[k * n + i] - (ym + slope * (i - xm)); ss += r * r; }
    }
    const f = Math.sqrt(ss / (boxes * n));
    if (f > 0) { lx.push(Math.log(n)); ly.push(Math.log(f)); }
  }
  if (lx.length < 5) return null;
  const mx = lx.reduce((a, b) => a + b, 0) / lx.length, my = ly.reduce((a, b) => a + b, 0) / ly.length;
  let num = 0, den = 0;
  for (let i = 0; i < lx.length; i++) { num += (lx[i] - mx) * (ly[i] - my); den += (lx[i] - mx) ** 2; }
  return num / den;
}

/**
 * Tar ut langsom trend i RR med «smoothness priors» (Tarvainen mfl. 2002, λ = 500, som Kubios), så pulsdrift og
 * korte bølger (et dypt pust, en slurk) ikke løfter α1. Trenden z løser (I + λ²·D₂ᵀD₂)·z = rr, der D₂ er andre
 * differanse; matrisen er symmetrisk med fem bånd og løses med båndvis eliminasjon. Gir rr − z.
 */
function detrend(rr: number[], lam = 500): number[] {
  const n = rr.length, l2 = lam * lam;
  // Rad i: kolonnene i−2 … i+2 på plass 0 … 4
  const A = Array.from({ length: n }, () => [0, 0, 0, 0, 0]);
  const c = [1, -2, 1];
  for (let k = 0; k + 2 < n; k++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) A[k + i][2 + j - i] += l2 * c[i] * c[j];
  for (let i = 0; i < n; i++) A[i][2] += 1;
  const y = rr.slice();
  for (let i = 0; i < n; i++) for (let k = 1; k <= 2 && i + k < n; k++) {
    const f = A[i + k][2 - k] / A[i][2];
    for (let j = 0; j <= 2; j++) A[i + k][2 - k + j] -= f * A[i][2 + j];
    y[i + k] -= f * y[i];
  }
  const z = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) { let v = y[i]; for (let j = 1; j <= 2 && i + j < n; j++) v -= A[i][2 + j] * z[i + j]; z[i] = v / A[i][2]; }
  return rr.map((v, i) => v - z[i]);
}

/** Vis et lagret opptak (bare når beltet ikke er koblet til). */
export async function openRr(id: string) {
  if (hrm.state !== 'off') return;
  const r = (await listRr()).find((x) => x.id === id);
  if (r) { hrm.beats = r.beats; hrm.startMs = r.startMs; hrm.name = r.name; clock = null; }
}

/** Slett opptaket som vises; viser det nyeste av de andre etterpå. */
export async function deleteShownRr() {
  if (hrm.state !== 'off' || hrm.startMs === null) return;
  const id = String(hrm.startMs);
  await deleteRr(id);
  hrm.list = hrm.list.filter((m) => m.id !== id);
  clearHrm();
  if (hrm.list[0]) await openRr(hrm.list[0].id);
}

/** Opptaket som vises, som CSV: klokkeslett (ISO og ms), RR (ms), feilslag (0/1). */
const CSV_HEAD = 'tid,ms,rr_ms,feilslag';
export function rrCsv(): string {
  return CSV_HEAD + '\n' + hrm.beats.map((b) => `${new Date(b.ms).toISOString()},${b.ms},${b.rr},${b.bad ? 1 : 0}`).join('\n') + '\n';
}
export const isRrCsv = (text: string) => text.trimStart().startsWith(CSV_HEAD);

/**
 * Lagre et opptak lastet ned fra appen (rrCsv), f.eks. tatt opp på en annen maskin. Starttiden er første slag minus
 * RR-en dens. Gir id-en (også når opptaket allerede finnes, samme første slag) og om det fantes.
 */
export async function importRrCsv(text: string, name: string): Promise<{ id: string; startMs: number; dup: boolean }> {
  const beats: Beat[] = [];
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    const [, ms, rr, bad] = line.split(',');
    if (Number.isFinite(+ms) && +rr > 0) beats.push({ ms: +ms, rr: +rr, bad: bad?.trim() === '1' });
  }
  if (!beats.length) throw new Error(`${name}: ingen slag i fila.`);
  const all = await listRr();
  const had = all.find((r) => r.beats[0]?.ms === beats[0].ms);
  if (had) return { id: had.id, startMs: had.startMs, dup: true };
  const rec: RrRecording = { id: String(beats[0].ms - beats[0].rr), startMs: beats[0].ms - beats[0].rr, name: 'Fra fil', beats };
  await saveRr(rec);
  hrm.list = [metaOf(rec), ...hrm.list].sort((a, b) => b.startMs - a.startMs);
  await linkRr();
  return { id: rec.id, startMs: rec.startMs, dup: false };
}

/** Treningen samme dag som dekker mest av tidsrommet på klokkeslett (Zwift-fila på rulla, Karoo på banen), med watten. */
export interface RideMatch { sid: string; name: string; zwift: boolean; samples: PowerSample[] }
export function rideFor(t0: number, t1: number, all: StoredSession[]): RideMatch | null {
  let best: RideMatch | null = null, bo = 0;
  for (const x of all) {
    if (!x.ride || !(x.ride.data instanceof ArrayBuffer) || (x.date !== localDate(t0) && x.date !== localDate(t1))) continue;
    try {
      const r = parseRideFit(x.ride.data, x.ride.name);
      const samples = r.samples.filter((p) => p.power !== null).map((p) => ({ ms: p.ms, w: p.power! }));
      if (!samples.length) continue;
      const ov = Math.min(t1, samples.at(-1)!.ms) - Math.max(t0, samples[0].ms);
      if (ov > bo) { bo = ov; best = { sid: x.id, name: x.ride.name, zwift: r.maker === 'zwift', samples }; }
    } catch { /* fila kan ikke leses */ }
  }
  return best;
}

/** Koble hvert lagret opptak til treningen det overlapper, med LT1/LT2 (puls og watt). Kjøres når treningene endres. */
export interface RrLink { id: string; startMs: number; sid: string; lt1: Lt | null; lt2: Lt | null }
export async function linkRr() {
  const [recs, all] = await Promise.all([listRr(), allSessions()]);
  const out: RrLink[] = [];
  for (const r of recs) {
    const t1 = r.beats.at(-1)?.ms ?? r.startMs;
    const m = rideFor(r.startMs, t1, all);
    if (m) out.push({ id: r.id, startMs: r.startMs, sid: m.sid, ...thresholds(dfaSeries(r.beats, r.startMs, m.samples)) });
  }
  hrm.links = out;
}

/**
 * α1, snittpuls (gode slag) og snittwatt i samme 2-minuttersvindu, hvert 5. s; v er null der α1 er for usikker.
 * Watt kommer fra treningen som dekker opptaket (Zwift- eller Karoo-fila, lagt på klokkeslett), null uten den eller
 * når fila mangler mer enn en firedel av sekundene i vinduet.
 */
export interface DfaPoint { ms: number; v: number | null; hr: number | null; w: number | null }
export interface PowerSample { ms: number; w: number }
export function dfaSeries(beats: Beat[], startMs: number, power: PowerSample[] = []): DfaPoint[] {
  const o: DfaPoint[] = [];
  const end = beats.at(-1)?.ms ?? startMs;
  let lo = 0, plo = 0;
  for (let t = startMs + 120_000; t <= end; t += 5000) {
    while (lo < beats.length && beats[lo].ms <= t - 120_000) lo++;
    let s = 0, n = 0;
    for (let k = lo; k < beats.length && beats[k].ms <= t; k++) if (!beats[k].bad) { s += 60000 / beats[k].rr; n++; }
    while (plo < power.length && power[plo].ms <= t - 120_000) plo++;
    let ws = 0, wn = 0;
    for (let k = plo; k < power.length && power[k].ms <= t; k++) { ws += power[k].w; wn++; }
    o.push({ ms: t, v: dfaA1(beats, t), hr: n ? s / n : null, w: wn >= 90 ? ws / wn : null });
  }
  return o;
}

/**
 * LT1 og LT2 fra α1: rett linje α1 = a + b·puls (og α1 = a + b·watt når watt finnes) gjennom punktene der α1 ligger
 * mellom 0,3 og 1,1 (der den faller gjennom testen), lest av ved 0,75 og 0,5 (Rogers mfl. 2021). Bare når α1 faktisk
 * har gått fra over 0,75 til under, med minst 12 punkter og tydelig sammenheng (r ≤ −0,7). LT2 bare når α1 har vært
 * nede ved 0,55 eller lavere. Ikke over høyeste puls eller watt i testen, og bare punktene fram til høyeste puls. ms er første gang snittpulsen nådde
 * terskelen (til markeringen i grafen).
 */
export interface Lt { hr: number; w: number | null; ms: number | null }
type Pt = DfaPoint & { v: number; hr: number };
/** α1 mot puls eller watt: verdien der α1 = v, null når sammenhengen er svak eller verdien ligger over testens høyeste. */
function fit(use: Pt[], x: (p: Pt) => number): ((v: number) => number | null) | null {
  const n = use.length;
  if (n < 12) return null;
  const mx = use.reduce((a, p) => a + x(p), 0) / n, my = use.reduce((a, p) => a + p.v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const p of use) { sxy += (x(p) - mx) * (p.v - my); sxx += (x(p) - mx) ** 2; syy += (p.v - my) ** 2; }
  if (!sxx || !syy) return null;
  const b = sxy / sxx, r = sxy / Math.sqrt(sxx * syy);
  if (b >= 0 || r > -0.7) return null;
  const top = Math.max(...use.map(x));
  return (v) => { const at = mx + (v - my) / b; return at > top ? null : at; };
}
export function thresholds(pts: DfaPoint[]): { lt1: Lt | null; lt2: Lt | null } {
  // Bare fram til høyeste puls: nedsyklingen etter testen (puls ned, α1 opp) hører ikke med
  let peak = 0;
  pts.forEach((p, i) => { if ((p.hr ?? 0) > (pts[peak].hr ?? 0)) peak = i; });
  pts = pts.slice(0, peak + 1);
  const use = pts.filter((p): p is Pt => p.v !== null && p.hr !== null && p.v >= 0.3 && p.v <= 1.1);
  if (!use.some((p) => p.v > 0.8) || !use.some((p) => p.v < 0.7)) return { lt1: null, lt2: null };
  const byHr = fit(use, (p) => p.hr);
  if (!byHr) return { lt1: null, lt2: null };
  const byW = fit(use.filter((p) => p.w !== null), (p) => p.w!);
  const at = (v: number): Lt | null => {
    const hr = byHr(v);
    return hr === null ? null : { hr, w: byW?.(v) ?? null, ms: pts.find((p) => p.hr !== null && p.hr >= hr)?.ms ?? null };
  };
  return { lt1: at(0.75), lt2: use.some((p) => p.v <= 0.55) ? at(0.5) : null };
}
