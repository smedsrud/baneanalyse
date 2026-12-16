/**
 * Pulsbelte over Bluetooth (Web Bluetooth, Chrome på Mac/PC/Android; ikke Safari). Leser standard pulsmelding
 * (tjeneste 0x180D, 0x2A37): puls, RR-intervaller (1/1024 s, flere per melding) og hudkontakt, og batteri (0x180F).
 * Polar H10 tåler to tilkoblinger, så Zwift/klokka kan være koblet samtidig.
 *
 * Slagene får klokkeslett ved å summere RR fra første melding (meldingene kommer ca 1 gang i sekundet og har ingen
 * egen tid per slag). Ligger summen mer enn 2 s fra klokka (tapte meldinger), startes den på nytt fra mottakstiden.
 * Opptaket lagres i IndexedDB (store.ts) hvert 10. sekund og når forbindelsen stopper, så ingenting går tapt om
 * fanen lukkes. Siste opptak lastes inn igjen når appen åpnes.
 */
import { saveRr, listRr } from './store';

/** Minimale typer for Web Bluetooth (ikke med i TypeScript sin DOM-lib). */
interface BtChar extends EventTarget { value?: DataView; startNotifications(): Promise<BtChar>; readValue(): Promise<DataView> }
interface BtService { getCharacteristic(uuid: string | number): Promise<BtChar> }
interface BtServer { getPrimaryService(uuid: string | number): Promise<BtService>; disconnect(): void; connected: boolean }
interface BtDevice extends EventTarget { name?: string; gatt?: { connect(): Promise<BtServer> } }
interface Bt { requestDevice(o: unknown): Promise<BtDevice> }

/** Ett slag: klokkeslett (ms, epoch) ved slutten av intervallet, RR (ms) og om det ser ut som feilslag. */
export interface Beat { ms: number; rr: number; bad: boolean }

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
  void saveRr({ id: String(hrm.startMs), startMs: hrm.startMs, name: hrm.name, beats: $state.snapshot(hrm.beats) }).catch(() => { /* lagringen full eller sperret */ });
}

// Siste opptak tilbake når appen åpnes
if (typeof indexedDB !== 'undefined') void listRr().then((all) => {
  const last = all.sort((a, b) => b.startMs - a.startMs)[0];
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
    device = await bt.requestDevice({ filters: [{ services: [0x180d] }], optionalServices: [0x180f] });
    hrm.state = 'connecting';
    hrm.name = device.name ?? 'Pulsbelte';
    device.addEventListener('gattserverdisconnected', () => { if (hrm.state !== 'off') hrm.state = 'lost'; save(); });
    server = await device.gatt!.connect();
    const ch = await (await server.getPrimaryService(0x180d)).getCharacteristic(0x2a37);
    ch.addEventListener('characteristicvaluechanged', onMeasure);
    await ch.startNotifications();
    hrm.state = 'on';
    try { hrm.battery = (await (await (await server.getPrimaryService(0x180f)).getCharacteristic(0x2a19)).readValue()).getUint8(0); } catch { /* ikke alle belter har batteri */ }
  } catch (e) {
    // Avbrutt valg i Chrome-dialogen er ingen feil
    if (!(e instanceof DOMException && e.name === 'NotFoundError')) hrm.error = e instanceof Error ? e.message : String(e);
    hrm.state = hrm.beats.length ? 'lost' : 'off';
  }
}

export function disconnectHrm() {
  hrm.state = 'off';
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
