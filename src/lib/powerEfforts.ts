/**
 * Drag funnet i watten alene, der det ikke er bane (ingen rundetider): intervaller og spurter.
 *
 * Intervaller: 30 s glidende snitt over terskelen i minst 60 s (korte dupp under 20 s slås sammen). Terskelen er
 * 85 % av FTP når den finnes, ellers midt mellom rolig og hardt (to-gruppe k-means), og minst 20 % over den typiske
 * watten i treningen. Et «drag» over 60 % av kjøretiden er ikke et intervall. Start og slutt finjusteres der
 * 3 s-watten krysser nivået midt mellom watten før/etter og watten i draget.
 * Spurter: 3 s-watt over 1,6 × FTP (ellers 2 × median watt i bevegelse), 4–40 s lange, utenfor intervallene.
 */
export interface PowerEffort { kind: 'interval' | 'sprint'; t0: number; t1: number; avgW: number; best: { s5: number | null; s10: number | null; s20: number | null } }

/** Watt per sekund fra t (s) og verdier; hull fylles med 0. */
function perSecond(t: number[], w: (number | null)[]): { t0: number; w: number[] } {
  if (!t.length) return { t0: 0, w: [] };
  const t0 = Math.floor(t[0]), n = Math.ceil(t[t.length - 1] - t0) + 1;
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < t.length; i++) { const k = Math.round(t[i] - t0); if (k >= 0 && k < n && w[i] !== null) out[k] = w[i]!; }
  return { t0, w: out };
}
const rolling = (w: number[], win: number) => {
  const out = new Array<number>(w.length).fill(0), h = Math.floor(win / 2);
  let sum = 0;
  const pre = [0];
  for (const x of w) pre.push((sum += x));
  for (let i = 0; i < w.length; i++) { const a = Math.max(0, i - h), b = Math.min(w.length, i + win - h); out[i] = (pre[b] - pre[a]) / Math.max(1, b - a); }
  return out;
};
const meanOf = (w: number[], a: number, b: number) => { a = Math.max(0, Math.floor(a)); b = Math.min(w.length, Math.ceil(b)); let s = 0; for (let i = a; i < b; i++) s += w[i]; return b > a ? s / (b - a) : 0; };
const bestOf = (w: number[], a: number, b: number, d: number) => {
  if (b - a < d) return null;
  let best = 0;
  for (let i = a; i + d <= b; i++) best = Math.max(best, meanOf(w, i, i + d));
  return Math.round(best);
};
function twoMeans(xs: number[]): [number, number] {
  let lo = Math.min(...xs), hi = Math.max(...xs);
  for (let it = 0; it < 20; it++) {
    const mid = (lo + hi) / 2, a = xs.filter((x) => x < mid), b = xs.filter((x) => x >= mid);
    if (!a.length || !b.length) break;
    lo = a.reduce((s, x) => s + x, 0) / a.length; hi = b.reduce((s, x) => s + x, 0) / b.length;
  }
  return [lo, hi];
}

export function powerEfforts(t: number[], wIn: (number | null)[], ftp: number | null): PowerEffort[] {
  const { t0, w } = perSecond(t, wIn);
  if (w.length < 60) return [];
  const moving = w.filter((x) => x > 30);
  if (moving.length < 60) return [];
  const s30 = rolling(w, 30), s3 = rolling(w, 3);
  const out: PowerEffort[] = [];

  // Intervaller. Terskel: 85 % av FTP (ellers midt mellom rolig og hardt). Et intervall må ligge minst 15 % over watten
  // de 3 minuttene før og etter (jevn kjøring over terskelen er ikke et intervall). Står du jevnt over terskelen, letes
  // det etter harde deler inne i draget med terskel 15 % over snittet i draget.
  let thr: number;
  if (ftp) thr = 0.85 * ftp;
  else { const [easy, hard] = twoMeans(s30.filter((x) => x > 30)); thr = hard / easy >= 1.2 ? easy + 0.5 * (hard - easy) : Infinity; }
  const around = (a: number, b: number) => {
    let s = 0, n = 0;
    for (let i = Math.max(0, a - 180); i < a; i++) if (w[i] > 30) { s += w[i]; n++; }
    for (let i = b; i < Math.min(w.length, b + 180); i++) if (w[i] > 30) { s += w[i]; n++; }
    return n >= 30 ? s / n : null;
  };
  const found: [number, number][] = [];
  const search = (lo: number, hi: number, th: number, depth: number) => {
    const rs: [number, number][] = [];
    let start = -1;
    for (let i = lo; i <= hi; i++) {
      const on = i < hi && s30[i] >= th;
      if (on && start < 0) start = i;
      if (!on && start >= 0) { rs.push([start, i]); start = -1; }
    }
    const mg: [number, number][] = [];
    for (const r of rs) { const l = mg[mg.length - 1]; if (l && r[0] - l[1] < 20) l[1] = r[1]; else mg.push([...r]); }
    for (const [a, b] of mg) {
      if (b - a < 60) continue;
      const mid = meanOf(w, a, b), loc = around(a, b);
      if (b - a <= 0.6 * moving.length && (loc === null || mid >= 1.15 * loc)) found.push([a, b]);
      else if (depth < 2) search(a, b, 1.15 * mid, depth + 1);
    }
  };
  search(0, w.length, thr, 0);
  found.sort((x, y) => x[0] - y[0]);
  for (const [a0, b0] of found) {
    const mid = meanOf(w, a0 + 15, b0 - 15);
    const before = meanOf(w, a0 - 60, a0 - 20), after = meanOf(w, b0 + 20, b0 + 60);
    const lvA = before + 0.5 * (mid - before), lvB = after + 0.5 * (mid - after);
    let a = a0, b = b0;
    for (let i = Math.max(0, a0 - 30); i < Math.min(w.length, a0 + 30); i++) if (s3[i] >= lvA && meanOf(w, i, i + 5) >= lvA) { a = i; break; }
    for (let i = Math.min(w.length - 1, b0 + 30); i > Math.max(0, b0 - 30); i--) if (s3[i] >= lvB && meanOf(w, i - 5, i) >= lvB) { b = i; break; }
    if (b - a < 30) continue;
    out.push({ kind: 'interval', t0: t0 + a, t1: t0 + b, avgW: Math.round(meanOf(w, a, b)), best: { s5: bestOf(w, a, b, 5), s10: bestOf(w, a, b, 10), s20: bestOf(w, a, b, 20) } });
  }

  // Spurter
  const med = [...moving].sort((x, y) => x - y)[Math.floor(moving.length / 2)];
  const sThr = ftp ? 1.6 * ftp : 2 * med;
  const inInterval = (i: number) => out.some((e) => e.kind === 'interval' && i >= e.t0 - t0 - 5 && i <= e.t1 - t0 + 5);
  for (let i = 0; i < w.length; i++) {
    if (s3[i] < sThr || inInterval(i)) continue;
    // Fra toppen: ut til der 3 s-watten faller under halvveis mellom watten før og toppen
    let pk = i;
    while (pk + 1 < w.length && s3[pk + 1] >= s3[pk]) pk++;
    const rest = meanOf(w, i - 40, i - 10), lv = rest + 0.5 * (s3[pk] - rest);
    let a = i, b = pk;
    while (a > 0 && s3[a - 1] >= lv) a--;
    while (b + 1 < w.length && s3[b + 1] >= lv) b++;
    if (b - a >= 4 && b - a <= 40) out.push({ kind: 'sprint', t0: t0 + a, t1: t0 + b + 1, avgW: Math.round(meanOf(w, a, b + 1)), best: { s5: bestOf(w, a, b + 1, 5), s10: bestOf(w, Math.max(0, a - 5), b + 6, 10), s20: bestOf(w, Math.max(0, a - 10), b + 11, 20) } });
    i = b + 10;
  }
  return out.sort((x, y) => x.t0 - y.t0);
}
