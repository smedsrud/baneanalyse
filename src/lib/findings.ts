import type { Cause, F200Report, Phase } from './analysis';

/** Et nøkkelfunn: en setning om hva som skjedde, hva det kostet, og hvor i bolken det skjedde. */
export interface Finding {
  id: string;
  /** F200-en funnet gjelder. */
  report: F200Report;
  kind: 'loss' | 'good';
  phase: Phase['key'] | null;
  phaseLabel: string | null;
  /** Hele setningen som vises (tidstapet vises for seg, stort ved siden av). */
  text: string;
  /** Tid tapt (s), om den finnes, og hele avstanden fra F200-en til din ideelle F200 (s). */
  lossS: number | null;
  totalS: number | null;
  /** Fasen i bolkens tid, og øyeblikket det skjer (avspillingen starter to sekunder før). */
  t0: number;
  t1: number;
  at: number;
  /** Utfyllende forklaring (fasens tekst). */
  detail: string;
  /** Taktikk (feil sted, plassering) eller krefter (for lite brukt). */
  cause?: Cause;
}

/** Øyeblikket i fasen funnet handler om. */
function momentOf(p: Phase): number {
  if (p.key === 'speed') return p.t1; // der opptrappingen startet
  if (p.key === 'sprint') return (p.t0 + p.t1) / 2; // midt i sprinten, så den ikke faller sammen med opptrappingen
  if (p.key === 'height' && p.maxT != null) return p.maxT; // der toppwatten opp i banen kom
  return (p.t0 + p.t1) / 2;
}

const s2 = (x: number) => x.toFixed(2).replace('.', ',');
/** Hele avstanden til din ideelle F200 med samme energi (samme grunnlag som tapene per fase). */
const totalOf = (r: F200Report) => (r.losses ? Math.max(0, r.lapTime - r.losses.fromP2) : r.ideal?.gainS ?? null);

/** Alle funn i én F200 (faser med tidstap, og for hardt opp i banen), i den rekkefølgen de skjer. */
export function reportFindings(r: F200Report): Finding[] {
  const out: Finding[] = [];
  for (const p of r.phases) {
    const l = p.lossS ?? 0;
    if (l > 0.04 && (p.note ?? p.short)) out.push({ id: `${r.segment.id}:${p.key}`, report: r, kind: 'loss', phase: p.key, phaseLabel: p.label, text: p.note ?? `${p.short}.`, lossS: l, totalS: totalOf(r), t0: p.t0, t1: p.t1, at: momentOf(p), detail: p.text, cause: p.cause });
  }
  const h = r.phases.find((x) => x.key === 'height' && x.short);
  if (h && !out.some((f) => f.phase === 'height')) out.push({ id: `${r.segment.id}:height`, report: r, kind: 'loss', phase: 'height', phaseLabel: h.label, text: h.note ?? `${h.short}.`, lossS: null, totalS: totalOf(r), t0: h.t0, t1: h.t1, at: momentOf(h), detail: h.text, cause: h.cause });
  return out.sort((a, b) => a.at - b.at);
}

/**
 * De største tidstapene på tvers av alle F200 (maks tre), og det som var best utført.
 * Tapene kommer fra fasene: hvor mye raskere 200m kunne vært gitt det du hadde ved starten av fasen, mot ved slutten.
 */
export function keyFindings(reports: F200Report[], bestId: string | null, max = 3): Finding[] {
  const losses: Finding[] = [];
  for (const r of reports) {
    for (const p of r.phases) {
      const l = p.lossS ?? 0;
      if (l <= 0.04 || !(p.note ?? p.short)) continue;
      losses.push({
        id: `${r.segment.id}:${p.key}`, report: r, kind: 'loss', phase: p.key, phaseLabel: p.label,
        text: p.note ?? `${p.short}.`, lossS: l, totalS: totalOf(r), t0: p.t0, t1: p.t1, at: momentOf(p), detail: p.text, cause: p.cause,
      });
    }
  }
  losses.sort((a, b) => (b.lossS ?? 0) - (a.lossS ?? 0));
  const out = losses.slice(0, max);
  // Er det færre enn tre tidstap: ta med for mye kraft for å komme opp i banen (uten tidstap å vise)
  if (out.length < max) {
    for (const r of reports) {
      const p = r.phases.find((x) => x.key === 'height' && x.short);
      if (p && out.length < max) out.push({ id: `${r.segment.id}:height`, report: r, kind: 'loss', phase: 'height', phaseLabel: p.label, text: p.note ?? `${p.short}.`, lossS: null, totalS: totalOf(r), t0: p.t0, t1: p.t1, at: momentOf(p), detail: p.text, cause: p.cause });
    }
  }
  const best = reports.find((r) => r.segment.id === bestId) ?? (reports.length === 1 ? reports[0] : null);
  if (best?.ideal) {
    const p4 = best.phases.find((x) => x.key === 'hold');
    const gap = best.ideal.gainS;
    out.push({
      id: `${best.segment.id}:best`, report: best, kind: 'good', phase: null, phaseLabel: null,
      text: gap <= 0.04 ? 'Som planen. Riktig utført.' : `Bare ${s2(gap)} s fra ideell. Nær planen.`,
      lossS: null, totalS: totalOf(best), t0: p4?.t0 ?? best.t0, t1: p4?.t1 ?? best.t1, at: p4?.t0 ?? best.t0,
      detail: best.idealPlan ? `Din ideelle F200 med samme energi ville ${best.idealPlan}, og du var nær den planen.` : '',
    });
  }
  return out;
}
