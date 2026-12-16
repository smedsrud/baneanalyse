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
import { saveRr, listRr, deleteRr, type RrRecording } from './store';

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
  error: '' as string,
  startMs: null as number | null,
  beats: [] as Beat[],
  /** Lagrede opptak, nyeste først. */
  list: [] as RrMeta[],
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
  // Integrert serie: kumulativ sum av avvik fra snittet
  const mean = rr.reduce((a, b) => a + b, 0) / rr.length;
  const y: number[] = [];
  let acc = 0;
  for (const v of rr) { acc += v - mean; y.push(acc); }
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
export function rrCsv(): string {
  return 'tid,ms,rr_ms,feilslag\n' + hrm.beats.map((b) => `${new Date(b.ms).toISOString()},${b.ms},${b.rr},${b.bad ? 1 : 0}`).join('\n') + '\n';
}

/** α1 og snittpuls (gode slag) i samme 2-minuttersvindu, hvert 5. s; v er null der α1 er for usikker. */
export interface DfaPoint { ms: number; v: number | null; hr: number | null }
export function dfaSeries(beats: Beat[], startMs: number): DfaPoint[] {
  const o: DfaPoint[] = [];
  const end = beats.at(-1)?.ms ?? startMs;
  let lo = 0;
  for (let t = startMs + 120_000; t <= end; t += 5000) {
    while (lo < beats.length && beats[lo].ms <= t - 120_000) lo++;
    let s = 0, n = 0;
    for (let k = lo; k < beats.length && beats[k].ms <= t; k++) if (!beats[k].bad) { s += 60000 / beats[k].rr; n++; }
    o.push({ ms: t, v: dfaA1(beats, t), hr: n ? s / n : null });
  }
  return o;
}

/**
 * LT1 og LT2 i puls fra α1: rett linje α1 = a + b·puls gjennom punktene der α1 ligger mellom 0,3 og 1,1 (der den
 * faller gjennom testen), lest av ved 0,75 og 0,5 (Rogers mfl. 2021). Bare når α1 faktisk har gått fra over 0,75 til
 * under, med minst 12 punkter og tydelig sammenheng (r ≤ −0,7). LT2 bare når α1 har vært nede ved 0,55 eller lavere.
 * Ikke over høyeste puls i testen. ms er første gang snittpulsen nådde terskelen (til markeringen i grafen).
 */
export interface Lt { hr: number; ms: number | null }
export function thresholds(pts: DfaPoint[]): { lt1: Lt | null; lt2: Lt | null } {
  const use = pts.filter((p): p is DfaPoint & { v: number; hr: number } => p.v !== null && p.hr !== null && p.v >= 0.3 && p.v <= 1.1);
  const none = { lt1: null, lt2: null };
  if (use.length < 12 || !use.some((p) => p.v > 0.8) || !use.some((p) => p.v < 0.7)) return none;
  const n = use.length, mx = use.reduce((a, p) => a + p.hr, 0) / n, my = use.reduce((a, p) => a + p.v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const p of use) { sxy += (p.hr - mx) * (p.v - my); sxx += (p.hr - mx) ** 2; syy += (p.v - my) ** 2; }
  if (!sxx || !syy) return none;
  const b = sxy / sxx, r = sxy / Math.sqrt(sxx * syy);
  if (b >= 0 || r > -0.7) return none;
  // Bare innenfor pulsen testen faktisk nådde (ikke forleng linja forbi siste trinn)
  const top = Math.max(...use.map((p) => p.hr));
  const at = (v: number): Lt | null => { const hr = mx + (v - my) / b; return hr > top ? null : { hr, ms: pts.find((p) => p.hr !== null && p.hr >= hr)?.ms ?? null }; };
  return { lt1: at(0.75), lt2: use.some((p) => p.v <= 0.55) ? at(0.5) : null };
}
