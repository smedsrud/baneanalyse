/**
 * Vekthistorikk: vekten gjelder fra datoen den ble satt, så en trening regnes med vekten du hadde den dagen.
 * Første oppføring (ms = 0) gjelder alt før neste endring, også treninger fra før du begynte å føre vekt.
 */
export interface WeightEntry { ms: number; kg: number }
const KEY = 'tp.weightLog';

export function loadWeights(): WeightEntry[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveWeights(log: WeightEntry[]) {
  try { localStorage.setItem(KEY, JSON.stringify(log)); } catch { /* ingen lagring */ }
}
const dayOf = (ms: number) => new Date(ms).toDateString();

/** Vekten som gjaldt på et tidspunkt. */
export function weightAt(log: WeightEntry[], ms: number, fallback: number): number {
  let kg: number | null = null;
  for (const e of log) if (e.ms <= ms) kg = e.kg;
  return kg ?? log[0]?.kg ?? fallback;
}

/** Ny vekt fra i dag. Samme dag erstattes; lik forrige gir ingen ny oppføring. */
export function recordWeight(log: WeightEntry[], kg: number, now = Date.now()): WeightEntry[] {
  if (!log.length) return [{ ms: 0, kg }];
  const last = log[log.length - 1];
  if (last.ms && dayOf(last.ms) === dayOf(now)) {
    const prev = log[log.length - 2];
    return prev && prev.kg === kg ? log.slice(0, -1) : [...log.slice(0, -1), { ms: now, kg }];
  }
  if (last.kg === kg) return log;
  return [...log, { ms: now, kg }];
}
