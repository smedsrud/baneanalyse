/**
 * Modellen: de personlige tallene analysen regner med (CdA, Crr, CP, W′, FTP, makspuls), verdiene i bruk og loggen over
 * endringene. Lagres på enheten (localStorage «tp.modelSnap» og «tp.modelLog»), med i backupen. Vekt har egen historikk
 * (weight.ts). Anslagene (hva dataene sier nå) regnes i appen fra profilen; her avgjøres når de tas i bruk.
 */
import { wattAt, speedAt, CRR_DEFAULT } from './profile';
import { ROT } from './constants';
import { localDate } from './store';

export type ModelKey = 'cda' | 'crr' | 'cp' | 'wp' | 'ftp' | 'maxHr';
export const MODEL_KEYS: ModelKey[] = ['cda', 'crr', 'cp', 'wp', 'ftp', 'maxHr'];
export interface ModelLogEntry { ms: number; /** Når verdien gjaldt fra (datoen i dataene som ga den), ellers ms. */ at?: number; key: ModelKey; from: number | null; to: number | null; src: string; sid?: string; day?: string; user?: boolean }
/** Et anslag nå: verdi, kilde, om du har satt/bekreftet det selv, standardfeil og dato for siste bekreftende måling. */
export interface ModelNow { v: number | null; src: string; sid?: string; day?: string; user: boolean; se: number | null; ms: number | null }
export type Model = Partial<Record<ModelKey, number | null>>;

const nb2 = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d; } catch { return d; } };

/**
 * Verdiene modellen regner med. Anslagene oppdateres med hver trening, men verdien i bruk byttes først når forskjellen
 * betyr noe (matters). Små endringer i samme retning samler seg, fordi anslaget sammenlignes med verdien i bruk og ikke
 * med forrige anslag.
 */
let use = $state<Model>(read('tp.modelSnap', {}));
let log = $state<ModelLogEntry[]>(read('tp.modelLog', []));

/** Massen og verdiene tersklene og båndene regnes på (rytter + sykkel, Crr og CdA i bruk). */
export interface Ref { m: number; crr: number; cda: number | null }

/**
 * Terskler: en endring tas i bruk når den gir minst 5 W på 50 km/t (CdA, Crr; ca 0,02 s på F200), 5 W (CP, FTP),
 * 1 kJ (W′) eller 2 bpm (makspuls). Tall du setter selv, og bekreftede tester, tas alltid i bruk.
 */
function matters(k: ModelKey, a: number, b: number, user: boolean, r: Ref): boolean {
  if (user) return Math.abs(a - b) > 1e-9;
  if (k === 'cda') return Math.abs(wattAt(50, a, r.m, r.crr) - wattAt(50, b, r.m, r.crr)) >= 5;
  if (k === 'crr') return Math.abs(wattAt(50, r.cda ?? 0.28, r.m, a) - wattAt(50, r.cda ?? 0.28, r.m, b)) >= 5;
  if (k === 'wp') return Math.abs(a - b) >= 1000;
  if (k === 'maxHr') return Math.abs(a - b) >= 2;
  return Math.abs(a - b) >= 5;
}

export const modelStore = {
  get use() { return use; },
  get log() { return log; },
  /**
   * Modellen slik den var på en dato, fra loggen: siste verdi som gjaldt på datoen. Eldre enn loggen: første kjente
   * verdi (det tidligste vi vet), ikke dagens. Treninger analyseres med modellen for sin dato, så en ny modell ikke
   * endrer gamle treninger i det stille. Tall du setter selv (FTP, makspuls, W′ i Innstillinger) gjelder som før.
   */
  at(ms: number): Model {
    const out: Model = {};
    const when = (e: ModelLogEntry) => e.at ?? e.ms;
    const sorted = [...log].sort((a, b) => when(a) - when(b));
    for (const k of MODEL_KEYS) {
      const es = sorted.filter((e) => e.key === k);
      if (es.length) out[k] = (es.filter((e) => when(e) <= ms).at(-1) ?? es[0]).to;
    }
    return out;
  },
  /** Sammenlign anslagene nå med verdiene i bruk, og ta i bruk og logg de som betyr noe. */
  update(now: Record<ModelKey, ModelNow>, r: Ref) {
    const snap = { ...use };
    const add: ModelLogEntry[] = [];
    for (const k of MODEL_KEYS) {
      const a = snap[k] ?? null, b = now[k].v;
      // Byttes når forskjellen betyr noe og (for anslag med usikkerhet) ligger utenfor båndet (±1,96 standardfeil)
      const se = now[k].se;
      if (b === null || (a !== null && (!matters(k, a, b, now[k].user, r) || (!now[k].user && se !== null && Math.abs(a - b) <= 1.96 * se)))) continue;
      add.push({ ms: Date.now(), at: now[k].ms ?? undefined, key: k, from: a, to: b, src: now[k].src, sid: now[k].sid, day: now[k].day, user: now[k].user });
      snap[k] = b;
    }
    if (!add.length) return;
    // Endrer du samme tall flere ganger samme dag, gjelder bare den siste: den erstatter dagens forrige endring av
    // tallet (og beholder verdien den startet fra)
    const next = [...log];
    for (const e of add) {
      const i = next.findLastIndex((x) => x.key === e.key && x.user && e.user && localDate(x.ms) === localDate(e.ms));
      if (i < 0) { next.push(e); continue; }
      // Tilbake til der dagen startet: ingen endring å logge
      if (next[i].from === e.to) next.splice(i, 1); else next[i] = { ...e, from: next[i].from };
    }
    log = next;
    use = snap;
    try { localStorage.setItem('tp.modelLog', JSON.stringify(next)); localStorage.setItem('tp.modelSnap', JSON.stringify(snap)); } catch { /* ingen lagring */ }
  },
};

const crrTxt = (c: number) => c.toFixed(4).replace('.', ',');
export const MODEL_META: Record<ModelKey | 'kg', { label: string; color: string; uses: string; fmt: (v: number) => string; unit: string }> = {
  kg: { label: 'Vekt', color: 'var(--series-3)', uses: 'CdA, Crr, fartsendring, F200-modellen og W/kg', fmt: (v) => nb2(v, 1), unit: 'kg' },
  cda: { label: 'CdA', color: 'var(--series-1)', uses: '«Kunne spart» i intervaller og tempoløp, fartene i CdA/Crr-testen', fmt: (v) => nb2(v, 3), unit: '' },
  crr: { label: 'Crr', color: 'var(--series-2)', uses: 'All CdA, F200-modellen og watt for en gitt fart', fmt: (v) => crrTxt(v), unit: '' },
  cp: { label: 'CP', color: 'var(--series-7)', uses: 'W′bal, intervaller og F200 (W′ brukt)', fmt: (v) => String(Math.round(v)), unit: 'W' },
  wp: { label: 'W′', color: 'var(--series-7)', uses: 'W′bal, intervaller og F200 (W′ brukt)', fmt: (v) => nb2(v / 1000, 1), unit: 'kJ' },
  ftp: { label: 'FTP', color: 'var(--brand-cyan)', uses: 'Hva som regnes som drag, og hvilke runder som gir CdA', fmt: (v) => String(Math.round(v)), unit: 'W' },
  maxHr: { label: 'Makspuls', color: 'var(--series-8)', uses: 'Pulsaksen i grafene', fmt: (v) => String(Math.round(v)), unit: 'bpm' },
};

/** Utslag av en endring på faste referanser (alt annet som nå). bikeKg trengs for vekt; cp og wp for CP og W′. */
export function modelImpact(key: ModelKey | 'kg', a: number | null, b: number, x: { m: number; bikeKg: number; crr: number | null; cda: number | null; cp: number | null; wp: number | null }): string[] {
  if (a === null) return [];
  const m = x.m, crr = x.crr ?? CRR_DEFAULT, cda = x.cda ?? 0.28;
  const w50 = (c: number, cr: number, mm: number) => Math.round(wattAt(50, c, mm, cr));
  const v300 = (c: number, cr: number, mm: number) => nb2(speedAt(300, c, mm, cr) * 3.6, 1);
  if (key === 'cda') return [`50 km/t: ${w50(a, crr, m)} → ${w50(b, crr, m)} W`, `300 W: ${v300(a, crr, m)} → ${v300(b, crr, m)} km/t`];
  if (key === 'crr') return [`50 km/t: ${w50(cda, a, m)} → ${w50(cda, b, m)} W`, `300 W: ${v300(cda, a, m)} → ${v300(cda, b, m)} km/t`];
  if (key === 'kg') {
    const ke = (kg: number) => nb2((0.5 * (kg + x.bikeKg) * ROT * (60 / 3.6) ** 2) / 1000, 1);
    return [`Energi til 60 km/t: ${ke(a)} → ${ke(b)} kJ`, `50 km/t: ${nb2(wattAt(50, cda, a + x.bikeKg, crr), 1)} → ${nb2(wattAt(50, cda, b + x.bikeKg, crr), 1)} W`, ...(x.cp ? [`CP: ${nb2(x.cp / a, 2)} → ${nb2(x.cp / b, 2)} W/kg`] : [])];
  }
  const empty = (c: number, w: number) => Math.round(w / (0.2 * c));
  if (key === 'cp' && x.wp) return [`Tom på 120 % av CP: ${empty(a, x.wp)} → ${empty(b, x.wp)} s`];
  if (key === 'wp' && x.cp) return [`Tom på 120 % av CP: ${empty(x.cp, a)} → ${empty(x.cp, b)} s`];
  return [];
}

/**
 * Alder i båndet: usikkerheten vokser med tiden siden forrige bekreftende måling, lineært til en antatt endring ved
 * levetiden (CdA 0,01 på 6 mnd, CP 5 % og W′ 10 % på 8 uker). Brukes i visningen og i «sikker/trolig», ikke i byttet.
 */
function agedSe(k: ModelKey, v: number, se: number, ms: number | null): number {
  if (ms === null) return se;
  const age = Math.max(0, (Date.now() - ms) / 864e5);
  const drift = k === 'cda' ? (0.01 * age) / 182 : k === 'cp' ? (0.05 * v * age) / 56 : k === 'wp' ? (0.1 * v * age) / 56 : 0;
  return Math.sqrt(se * se + (drift / 1.96) ** 2);
}
/** Usikkerheten i et anslag som tekst (± halve båndet) og om det er sikkert nok til å bety lite for utregningene. */
export function modelBand(k: ModelKey, v: number | null, se0: number | null, ms: number | null, r: Ref): { text: string; sure: boolean } | null {
  if (v === null || se0 === null) return null;
  const h = 1.96 * agedSe(k, v, se0, ms);
  if (k === 'cda') return { text: `± ${nb2(h, 3)}`, sure: wattAt(50, v + h, r.m, r.crr) - wattAt(50, v, r.m, r.crr) < 5 };
  if (k === 'cp') return { text: `± ${Math.round(h)} W`, sure: h < 5 };
  if (k === 'wp') return { text: `± ${nb2(h / 1000, 1)} kJ`, sure: h < 1000 };
  return null;
}
