import type { BlockView } from './model';
import type { Series } from './types';
import { mean, bestRolling, median } from './stats';
import { findTT, type TT } from './tt';

/**
 * Gjenkjenner hva treningen inneholdt, ut fra rundetider (alltid) og watt (hvis sykkelcomputer).
 * Segmentene følger runder, ikke VinkSite-bolker, men går aldri på tvers av bolker.
 */
export type SegmentType = 'warmup' | 'interval' | 'tempo' | 'rest' | 'f200' | 'sprint' | 'cooldown' | 'easy' | 'tt';

export interface Segment {
  id: string;
  type: SegmentType;
  block: number;
  /** Første og siste runde (0-basert, inklusiv). */
  lapFrom: number;
  lapTo: number;
  /** Tid relativt til bolkens første passering. */
  t0: number;
  t1: number;
  /** Nummer innen typen (Intervall 1, 2, ...). */
  n: number;
  /** F200: indeks for den flygende runden. */
  flyingLap?: number;
  /** Tempoløp (500 m, kilo, forfølgelse). */
  tt?: TT;
  /** Hardt drag laget av et avvist tempoløp (id-en til tempoløpet). */
  fromTT?: string;
}

export interface Detection {
  segments: Segment[];
  /** Tempoløp funnet (også med i segments). */
  tts: TT[];
  /** Tempoløp brukeren har avvist: vises som vanlig hardt drag, og kan hentes tilbake («Vis originalen»). */
  ttsRejected: TT[];
  /** Kort sammendrag, f.eks. "2 intervaller · 1 F200". */
  summary: string;
  ftp: number | null;
  /** Fartsterskel (km/t) mellom rolig og hardt. */
  thresholdKmh: number | null;
}

export const TYPE_LABEL: Record<SegmentType, string> = {
  warmup: 'Oppvarming', interval: 'Intervall', tempo: 'Hardt drag', rest: 'Pause',
  f200: 'F200', sprint: 'Sprint', cooldown: 'Nedkjøring', easy: 'Rolig', tt: 'Tempoløp',
};

/** Et drag teller som hardt (intervall) fra denne andelen av FTP, når watt finnes. */
const HARD_FTP = 0.85;

interface LapInfo { block: number; i: number; kmh: number; stop: boolean }

/** To-gruppe k-means i én dimensjon. */
function twoMeans(xs: number[]): [number, number] {
  const s = [...xs].sort((a, b) => a - b);
  let lo = s[Math.floor(s.length * 0.2)], hi = s[Math.floor(s.length * 0.8)];
  for (let it = 0; it < 30; it++) {
    const mid = (lo + hi) / 2;
    const a = s.filter((x) => x < mid), b = s.filter((x) => x >= mid);
    if (!a.length || !b.length) break;
    const nlo = a.reduce((x, y) => x + y, 0) / a.length, nhi = b.reduce((x, y) => x + y, 0) / b.length;
    if (Math.abs(nlo - lo) < 1e-6 && Math.abs(nhi - hi) < 1e-6) break;
    lo = nlo; hi = nhi;
  }
  return [lo, hi];
}

/**
 * F200-kjennetegn, fra rundetidene (den mest presise målingen), med watt oppå. F200 er ikke en reservetype for
 * «raskeste runde»: tilløpet og fallet etter må synes. Hvor watten ligger er ikke et krav (feil plassert watt er det
 * analysen skal finne), bare at det var en kort maksinnsats. Fordelingen 0–100/100–200 m er heller ikke et krav.
 * Målt 29.11 og 2.12 (6 F200): runden før 1,45–1,78 × flygende tid, runden etter 1,39–1,55 ×, beste 5 s 2,9–3,4 × FTP.
 * 500 m 6.12: runden før bare 1,09 × (jevn fart gjennom løpet).
 */
export function isF200(lapTimes: number[], passings: number[], j: number, pw: Series | null, ftp: number | null): boolean {
  const lt = lapTimes[j];
  // Tilløp: runden før er en klart roligere akselerasjonsrunde, og runden før den er roligere igjen (når de finnes i bolken).
  // Første runde i bolken: tilløpet lå før første passering, og da avgjør watten alene.
  if (j >= 1 && lapTimes[j - 1] < 1.25 * lt) return false;
  if (j >= 2 && lapTimes[j - 2] <= lapTimes[j - 1]) return false;
  // Fall etter: runden etter er klart roligere (eller bolken slutter)
  if (j + 1 < lapTimes.length && lapTimes[j + 1] < 1.2 * lt) return false;
  // Watt: en kort maksinnsats et sted i tilløpet eller den flygende runden
  if (pw && ftp) {
    const a = passings[Math.max(0, j - 1)] - 15, z = passings[j + 1];
    let best = 0;
    for (let t = a; t + 5 <= z; t += 0.5) best = Math.max(best, mean(pw, t, t + 5) ?? 0);
    if (best > 0 && best < 1.8 * ftp) return false;
  }
  return true;
}

/**
 * rejectTT: tempoløp brukeren har sagt ikke var tempoløp (id). De blir et hardt drag over samme tid, aldri F200 eller
 * del av en intervallserie: F200 er ikke en reservetype, den må gjenkjennes på egne kjennetegn.
 */
export function detect(views: BlockView[], trackLength: number, ftpIn?: number, rejectTT: Set<string> = new Set()): Detection {
  const laps: LapInfo[] = [];
  for (const v of views) v.block.lapTimes.forEach((lt, i) => laps.push({ block: v.block.index, i, kmh: (trackLength / lt) * 3.6, stop: v.block.slowLaps[i] }));
  const moving = laps.filter((l) => !l.stop).map((l) => l.kmh);
  const segments: Segment[] = [];
  if (moving.length < 3) return { segments, tts: [], ttsRejected: [], summary: 'For få runder til å gjenkjenne noe', ftp: ftpIn ?? null, thresholdKmh: null };

  const [easy, hard] = twoMeans(moving);
  const hasHard = hard / easy >= 1.15;
  const thr = hasHard ? easy + 0.6 * (hard - easy) : Infinity;

  // FTP: fra FIT-fila, ellers anslag fra beste 5 min
  let ftp = ftpIn ?? null;
  if (!ftp) {
    const b5 = views.map((v) => bestRolling(v.power[0], 300, v.t0, v.t1)?.v ?? 0);
    const best = Math.max(0, ...b5);
    ftp = best > 0 ? Math.round(best * 0.9) : null;
  }

  // 0. Tempoløp: stående start, starter og slutter på konkurransedistansen. Rundene deres brukes ikke til noe annet.
  const found = findTT(views, ftp, trackLength, rejectTT);
  const tts = found.filter((x) => !x.rejected), ttsRejected = found.filter((x) => x.rejected);
  for (const tt of tts) segments.push({ id: tt.id, type: 'tt', block: tt.block, lapFrom: tt.lapFrom, lapTo: tt.lapTo, t0: tt.ts, t1: tt.tf, n: 0, tt });

  for (const v of views) {
    const b = v.block, n = b.lapTimes.length;
    const kmh = b.lapTimes.map((lt) => (trackLength / lt) * 3.6);
    const used = new Array(n).fill(false);
    for (const tt of found) if (tt.block === b.index) for (let k = tt.lapFrom; k <= tt.lapTo + 1 && k < n; k++) used[k] = true;
    const segOf = (type: SegmentType, from: number, to: number, extra: Partial<Segment> = {}): Segment => ({
      id: `${type}-${b.index}-${from}`, type, block: b.index, lapFrom: from, lapTo: to,
      t0: b.passings[from], t1: b.passings[to + 1], n: 0, ...extra,
    });

    // 1. F200 / flygende runde: klart raskere enn rundene rundt
    for (let j = 0; j < n; j++) {
      if (b.slowLaps[j] || used[j]) continue; // runder i et tempoløp er ikke F200
      const around: number[] = [];
      for (let k = Math.max(0, j - 4); k <= Math.min(n - 1, j + 4); k++) if (k !== j && !b.slowLaps[k]) around.push(kmh[k]);
      if (around.length < 2) continue;
      // Må være klart raskere enn rundene rundt, raskest i nabolaget, og raskere enn harde runder generelt
      // Raskest innen ±2 runder (to F200 kan ligge tett), uansett hvor mange runder som følger etter
      const flying = kmh[j] >= 1.25 * median(around) && kmh[j] === Math.max(...kmh.slice(Math.max(0, j - 2), j + 3)) && hasHard && kmh[j] >= 1.1 * hard;
      if (!flying || !isF200(b.lapTimes, b.passings, j, v.power[0] ?? null, ftp)) continue;
      {
        // Tilløpet: opptil 3 runder før, men aldri inn i forrige F200
        let from = Math.max(0, j - 3);
        while (from < j && used[from]) from++;
        // Starter tilløpet i første runde, tas rullestarten fra sikkerhetssonen med
        const extra = from === 0 && v.moveStart !== null ? { t0: v.moveStart } : {};
        segments.push(segOf('f200', from, j, { flyingLap: j, ...extra }));
        for (let k = from; k <= j; k++) used[k] = true;
      }
    }

    // 2. Harde runder, med hull på én runde fylt inn
    // Med watt avgjør watten: en hvilerunde holder ofte farten (40 km/t på 150 W), så farten alene slår sammen korte drag.
    // Hard = over fartsgrensen og minst 85 % av FTP i runden. Et hull på én runde fylles bare når watten der er over
    // 70 % av FTP (en dupp i draget, ikke en hvilerunde).
    const lapW = v.power[0] && ftp ? b.lapTimes.map((_, i) => mean(v.power[0], b.passings[i], b.passings[i + 1])) : null;
    const byW = !!lapW && lapW.filter((w) => w !== null).length >= n * 0.8;
    const isHard = kmh.map((x, i) => !used[i] && !b.slowLaps[i] && x >= thr && (!byW || (lapW![i] ?? 0) >= HARD_FTP * ftp!));
    for (let i = 1; i < n - 1; i++) if (!isHard[i] && !used[i] && isHard[i - 1] && isHard[i + 1] && (!byW || (lapW![i] ?? 0) >= 0.7 * ftp!)) isHard[i] = true;
    let i = 0;
    while (i < n) {
      if (!isHard[i]) { i++; continue; }
      let j = i;
      while (j + 1 < n && isHard[j + 1]) j++;
      // Trim kantene: oppbygging/avslutning under 93 % av dragets median
      const med = median(kmh.slice(i, j + 1));
      let a = i, z = j;
      while (a < z && kmh[a] < 0.93 * med) a++;
      while (z > a && kmh[z] < 0.93 * med) z--;
      // Med watt: et drag må være minst 85 % av FTP for å telle som hardt (ellers er det oppvarming eller rolig kjøring,
      // selv om farten skiller seg fra de roligste rundene)
      const dragW = v.power[0] && ftp ? mean(v.power[0], b.passings[a], b.passings[z + 1]) : null;
      const hardEnough = dragW === null || !ftp || dragW >= HARD_FTP * ftp;
      if (z - a + 1 >= 2 && hardEnough) segments.push(segOf('interval', a, z));
      i = j + 1;
    }

    // 3. Sprinter: kort, svært høy watt utenfor F200
    const pw = v.power[0];
    if (pw && ftp) {
      const limit = 2.2 * ftp;
      let t = 0;
      while (t + 5 <= b.passings[n]) {
        const m = mean(pw, t, t + 5);
        if (m !== null && m > limit) {
          const lap = Math.max(0, b.passings.findIndex((p) => p > t + 2.5) - 1);
          const inF200 = segments.some((s) => s.block === b.index && (s.type === 'f200' || s.type === 'tt') && (s.type === 'tt' ? t + 5 >= s.t0 && t <= s.t1 : lap >= s.lapFrom && lap <= s.lapTo));
          const inTT = found.some((x) => x.block === b.index && t + 5 >= x.ts && t <= x.tf); // også avviste: draget er ett drag
          if (!inF200 && !inTT) segments.push({ ...segOf('sprint', lap, lap), t0: t, t1: t + 5 });
          t += 20;
        } else t += 1;
      }
    }
  }

  // 4. Navngi harde drag: ≥2 = intervaller, ett = hardt drag
  const efforts = segments.filter((s) => s.type === 'interval').sort((a, b) => a.block - b.block || a.lapFrom - b.lapFrom);
  if (efforts.length === 1) efforts[0].type = 'tempo';
  efforts.forEach((s, k) => { s.n = k + 1; s.id = `${s.type}-${s.block}-${s.lapFrom}`; });
  // Avviste tempoløp: eget hardt drag over samme tid (ikke med i intervallene)
  for (const tt of ttsRejected) segments.push({ id: `tempo-${tt.block}-${tt.lapFrom}-tt`, type: 'tempo', block: tt.block, lapFrom: tt.lapFrom, lapTo: tt.lapTo, t0: tt.ts, t1: tt.tf, n: 0, fromTT: tt.id });
  let f = 0, sp = 0;
  for (const s of segments) { if (s.type === 'f200') s.n = ++f; if (s.type === 'sprint') s.n = ++sp; }

  // 5. Fyll resten med oppvarming, pause, nedkjøring eller rolig
  const main = segments.filter((s) => s.type !== 'sprint').sort((a, b) => a.block - b.block || a.lapFrom - b.lapFrom);
  const first = main[0], last = main[main.length - 1];
  const fill: Segment[] = [];
  for (const v of views) {
    const b = v.block, n = b.lapTimes.length;
    const covered = new Array(n).fill(false);
    for (const s of main) if (s.block === b.index) for (let k = s.lapFrom; k <= s.lapTo; k++) covered[k] = true;
    let k = 0;
    while (k < n) {
      if (covered[k]) { k++; continue; }
      let z = k;
      while (z + 1 < n && !covered[z + 1]) z++;
      const before = !first || b.index < first.block || (b.index === first.block && z < first.lapFrom);
      const after = !!last && (b.index > last.block || (b.index === last.block && k > last.lapTo));
      const type: SegmentType = !first ? 'easy' : before ? 'warmup' : after ? 'cooldown' : 'rest';
      fill.push({ id: `${type}-${b.index}-${k}`, type, block: b.index, lapFrom: k, lapTo: z, t0: b.passings[k], t1: b.passings[z + 1], n: 0 });
      k = z + 1;
    }
  }
  const all = [...segments, ...fill].sort((a, b) => a.block - b.block || a.t0 - b.t0);

  const parts: string[] = [];
  const count = (t: SegmentType) => all.filter((s) => s.type === t).length;
  if (count('tt')) parts.push(all.filter((x) => x.type === 'tt').map((x) => x.tt!.event).join(', '));
  if (count('interval')) parts.push(`${count('interval')} intervaller`);
  if (count('tempo')) parts.push(`${count('tempo')} ${count('tempo') > 1 ? 'harde drag' : 'hardt drag'}`);
  if (count('f200')) parts.push(`${count('f200')} F200`);
  if (count('sprint')) parts.push(`${count('sprint')} sprint${count('sprint') > 1 ? 'er' : ''}`);
  const summary = parts.length ? parts.join(' · ') : 'Rolig trening';

  return { segments: all, tts, ttsRejected, summary, ftp, thresholdKmh: hasHard ? thr : null };
}

export function segmentLabel(s: Segment): string {
  if (s.type === 'tt' && s.tt) return s.tt.event;
  return s.n ? `${TYPE_LABEL[s.type]} ${s.n}` : TYPE_LABEL[s.type];
}
