import type { Block, Ride } from './types';

/**
 * Utveksling per bolk på fastnav. Rytteren kan bytte tannhjul mellom bolkene (f.eks. 15T til 14T før en F200).
 *
 * - Med hjulsensor: forholdet hjulfart / kadens gir meter per pedalomdreining i hver bolk, uavhengig av linjen i banen.
 *   Hjulsensoren har sin egen omkrets innstilt, så forholdet skaleres med én felles faktor k fra rundetidene
 *   (de raskeste rundene antas på svart strek, 200 m).
 * - Uten hjulsensor: meter per omdreining fra de raskeste rundene i bolken, ellers nærmeste bolk.
 * - Bolker med samme gir (innen 2,5 %) får felles meter per omdreining: median av de raske rundene i gruppen.
 * Kadens gir da nøyaktig fart (fastnav), uten forsinkelsen og støyen i hjulsensoren.
 *
 * Med klinge og målt hjulomkrets (oppsettet) brukes den fysiske utviklingen: klinge/tannhjul × omkrets. Rundene brukes da
 * bare til å finne hvilket tannhjul som satt på i bolken. Det antar ingenting om linjen i banen: også de raskeste rundene
 * kjøres ofte over svart (på rød), og distansen per runde blir det du faktisk kjørte.
 */
export interface BlockGear {
  index: number;
  /** Meter per pedalomdreining. */
  mpr: number;
  source: 'oppsett' | 'hjul' | 'runder' | 'nærmeste';
  /** Tannhjul bak (fra oppsettet, eller anslått fra rundene). */
  cog: number | null;
  /** Oppsettet passer ikke med rundene (de raskeste rundene ble kortere enn svart eller mye lengre). */
  mismatch: boolean;
  /** Hjulfart / kadens (m per omdreining med hjulsensorens omkrets), hvis målt. */
  wheelRatio: number | null;
  /** Fra de raskeste rundene (200 m / omdreininger), hvis noen. */
  lapMpr: number | null;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y), m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export function calibrateGears(blocks: Block[], ride: Ride, offsetMs: number, trackLength: number, setup: { chainring: number; circMm: number } | null = null): BlockGear[] {
  const ss = ride.samples;
  const revsBetween = (a: number, b: number) => {
    let r = 0;
    for (let i = 1; i < ss.length; i++) {
      const t0 = ss[i - 1].ms, t1 = ss[i].ms;
      if (t1 <= a || t0 >= b) continue;
      const lo = Math.max(a, t0), hi = Math.min(b, t1);
      const c = ((ss[i - 1].cadence ?? 0) + (ss[i].cadence ?? 0)) / 2;
      r += (c / 60) * ((hi - lo) / 1000);
    }
    return r;
  };
  const raw = blocks.map((b) => {
    const t0 = b.startMs + offsetMs, t1 = t0 + b.passings[b.passings.length - 1] * 1000;
    const ratios = ss.filter((s) => s.ms >= t0 && s.ms <= t1 && (s.cadence ?? 0) > 60 && (s.speed ?? 0) > 5).map((s) => s.speed! / (s.cadence! / 60));
    // Raskeste runder i bolken (innen 5 % av den raskeste), antatt på svart
    const kmh = b.lapTimes.map((lt) => trackLength / lt);
    const top = Math.max(...kmh.filter((_, i) => !b.slowLaps[i]));
    const revs = b.lapTimes.map((_, i) => (!b.slowLaps[i] && kmh[i] >= 0.95 * top ? revsBetween(t0 + b.passings[i] * 1000, t0 + b.passings[i + 1] * 1000) : 0)).filter((r) => r > 5);
    const rv = median(revs);
    return { wheelRatio: ratios.length >= 20 ? median(ratios) : null, lapMpr: rv ? trackLength / rv : null };
  });
  // Felles skala for hjulsensorens omkrets
  const k = median(raw.filter((r) => r.wheelRatio && r.lapMpr).map((r) => r.lapMpr! / r.wheelRatio!));
  // Første anslag per bolk, så grupper bolker med samme gir (innen 2,5 %): forholdet hjul/kranker er fast på et gir,
  // så alle bolker på samme gir får samme meter per tråkk (median av de raske rundene i gruppen).
  const first = raw.map((r) => (r.wheelRatio && k ? r.wheelRatio * k : r.lapMpr));
  const groups: number[][] = [];
  first.forEach((m, i) => {
    if (m == null) return;
    const g = groups.find((gr) => Math.abs(first[gr[0]]! / m - 1) < 0.025);
    if (g) g.push(i); else groups.push([i]);
  });
  const out: BlockGear[] = raw.map((r, i) => ({ index: i, mpr: NaN, source: 'nærmeste' as BlockGear['source'], cog: null, mismatch: false, ...r }));
  for (const gr of groups) {
    const laps = gr.map((i) => raw[i].lapMpr).filter((x): x is number => x !== null);
    const mpr = laps.length ? median(laps)! : median(gr.map((i) => first[i]!))!;
    for (const i of gr) { out[i].mpr = mpr; out[i].source = raw[i].wheelRatio ? 'hjul' : 'runder'; }
  }
  // Bolker uten mål: nærmeste bolk med mål
  for (const g of out) if (!Number.isFinite(g.mpr)) {
    let best: BlockGear | null = null;
    for (const h of out) if (Number.isFinite(h.mpr) && (!best || Math.abs(h.index - g.index) < Math.abs(best.index - g.index))) best = h;
    g.mpr = best?.mpr ?? NaN;
  }
  // Fysisk utvikling fra oppsettet. Utviklingen fra rundene antar 200 m på de raskeste rundene, så den er lik eller litt
  // kortere enn den virkelige (rundene er aldri kortere enn svart). Nærmeste tannhjul gir den virkelige; passer det ikke
  // (mer enn 1,2 % for lang eller 4,5 % for kort), stemmer ikke klinge eller omkrets, og rundene brukes som før.
  const dev = setup ? (setup.chainring * setup.circMm) / 1000 : null;
  for (const g of out) {
    if (!Number.isFinite(g.mpr)) continue;
    if (!dev) { g.cog = null; continue; }
    const cog = Math.round(dev / g.mpr), phys = dev / cog, ratio = g.mpr / phys;
    g.cog = cog;
    if (ratio >= 0.955 && ratio <= 1.012) { g.mpr = phys; g.source = 'oppsett'; } else g.mismatch = true;
  }
  return out;
}

/** Fart fra kadens med utvekslingen i hver bolk. Punkter mellom bolkene får nærmeste bolks utveksling. */
export function withBlockCadenceSpeed(ride: Ride, blocks: Block[], offsetMs: number, gears: BlockGear[]): Ride {
  const spans = blocks.map((b, i) => ({ a: b.startMs + offsetMs, b: b.startMs + offsetMs + b.passings[b.passings.length - 1] * 1000, mpr: gears[i]?.mpr }));
  const mprAt = (ms: number) => {
    let best = spans[0], dist = Infinity;
    for (const s of spans) {
      const d = ms < s.a ? s.a - ms : ms > s.b ? ms - s.b : 0;
      if (d < dist) { dist = d; best = s; }
    }
    return best?.mpr;
  };
  return {
    ...ride,
    speedSource: 'cadence',
    samples: ride.samples.map((s) => {
      const m = mprAt(s.ms);
      return { ...s, speed: s.cadence === null || !m || !Number.isFinite(m) ? null : (s.cadence / 60) * m };
    }),
  };
}

/** Gear inches fra meter per pedalomdreining (utvikling): utvikling / π, i tommer. */
export function gearInches(mpr: number): number {
  return mpr / Math.PI / 0.0254;
}
