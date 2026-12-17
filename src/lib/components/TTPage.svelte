<script lang="ts">
  /** Tempoløpssiden: tid, gir, bekreftelse, watt i starten og underveis, grafen, deltider og det appen leser ut. */
  import type { Snippet } from 'svelte';
  import type { DataGap } from '../gaps';
  import DataGaps from './DataGaps.svelte';
  import type { TT, TTSplit } from '../tt';
  import type { TrackConfig } from '../track';
  import { valueAt } from '../model';
  import { gearInches } from '../gear';
  import { speedAt } from '../profile';
  import DayChart, { type DayBlock, type DayLine, type DaySeg, type DayMark } from './DayChart.svelte';

  let { gaps,
    t, wbalView, lapsCda, ttGear, ttMarks, ttChart, ttLapLabel, distAt, hrMax, wSizeKj, ttRead, bestStance, riderKg, bikeKg, crrDay, track,
    fav, ontogglefav, markTT, onplay, nav, note, star,
  }: {
    /** Det som mangler i dataene for treningen. */
    gaps: DataGap[];
    t: TT;
    /** W′bal gjennom bolken løpet ligger i. */
    wbalView: Parameters<typeof valueAt>[0] | null;
    /** CdA per runde i treningen (de jevne rundene i løpet brukes). */
    lapsCda: { block: number; lap: number; cda: number }[];
    ttGear: { front: number; rear: number; mpr: number; estimated: boolean } | null;
    ttMarks: Record<string, 'yes' | 'no'>;
    ttChart: { blocks: DayBlock[]; lines: DayLine[]; posAt: (i: number, t: number) => number | null; segs: DaySeg[]; marks: DayMark[] } | null;
    ttLapLabel: (bi: number, k: number) => string | null;
    /** Meter fra start ved et tidspunkt, til grafen. */
    distAt: (bi: number, x: number) => number | null;
    hrMax: number | null;
    wSizeKj: number;
    /** Det appen leser ut av løpet, i setninger. */
    ttRead: string[];
    bestStance: { cda: number } | null;
    riderKg: number; bikeKg: number; crrDay: number;
    track: TrackConfig;
    fav: boolean;
    ontogglefav: () => void;
    markTT: (id: string, v: 'yes' | 'no' | null) => void;
    onplay: () => void;
    nav: (href: string) => void;
    note: Snippet<[string]>;
    star: Snippet<[boolean, () => void]>;
  } = $props();

  const nb2 = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
  const fmtTT = (x: number) => { const m = Math.floor(x / 60), r = x - 60 * m; return (m ? `${m}:${r.toFixed(3).padStart(6, '0')}` : r.toFixed(3)).replace('.', ','); };
  const wb = $derived(wbalView ? valueAt(wbalView!, t.tf) : null);
  const lapC = $derived(lapsCda.filter((x) => x.block === t.block && x.lap - 1 >= t.lapFrom && x.lap - 1 <= t.lapTo));
  const bestLap = $derived(t.splits.filter((x) => x.label.startsWith('Runde') && x.w !== null).reduce<TTSplit | null>((m, x) => (!m || x.w! > m.w! ? x : m), null));
  const wv = (x: number | null) => (x === null ? '–' : x);
</script>

<div class="insight wide">
  <p class="kicker">{t.event} · start på {t.startAt === 0 ? 'start/mål' : t.startAt === 100 ? '100 m-merket' : `pursuit ${t.startAt > 100 ? 'front' : 'back'} (${t.startAt} m)`}</p>
  <div class="hubtop"><h1 class="ih"><em>{fmtTT(t.time)}</em> s</h1>{@render star(fav, ontogglefav)}</div>
  {#if ttGear}<p class="ttgear"><b>{nb2(gearInches(ttGear.mpr), 1)} in</b> · {ttGear.estimated ? 'ca ' : ''}{ttGear.front}/{ttGear.rear} · {nb2(ttGear.mpr)} m per tråkk</p>{/if}
  {@render note(t.id)}
  <div class="ttconf">
    <label class="ttsw big">
      <input type="checkbox" role="switch" checked={ttMarks[t.id] === 'yes'} onchange={(e) => markTT(t.id, (e.currentTarget as HTMLInputElement).checked ? 'yes' : null)} />
      <span class="sw" aria-hidden="true"><i></i></span><span class="swl">{ttMarks[t.id] === 'yes' ? `Bekreftet: ${t.event}` : `Bekreft at dette var ${t.event}`}</span>
    </label>
    <button class="linkbtn" onclick={() => { markTT(t.id, 'no'); nav('#/funnet'); }}>Det var ikke et tempoløp</button>
  </div>
  <p class="gnote">Gjenkjent fra {t.reasons.join(', ')}.</p>
  <DataGaps {gaps} />
  <div class="kpis ttk">
    <div><span>Snitt</span><b>{t.avgW === null ? '–' : Math.round(t.avgW)}</b><small>W</small></div>
    <div><span>Toppwatt</span><b>{wv(t.w.peak)}</b><small>W</small></div>
    <div><span>Første 5 s</span><b>{wv(t.w.first5)}</b><small>W</small></div>
    <div><span>Beste 5 s</span><b>{wv(t.w.best5)}</b><small>W</small></div>
    <div><span>Beste 10 s</span><b>{wv(t.w.best10)}</b><small>W</small></div>
    {#if bestLap}<div><span>Beste runde</span><b>{Math.round(bestLap.w!)}</b><small>W · {bestLap.label.toLowerCase()}</small></div>{/if}
    {#if wb !== null && wSizeKj}<div><span>W′bal ved mål</span><b>{Math.round((100 * wb) / wSizeKj)}</b><small>% · {nb2(wb, 1)} kJ</small></div>{/if}
  </div>
  {#if ttChart}<DayChart blocks={ttChart.blocks} lines={ttChart.lines} posAt={ttChart.posAt} {track} segs={ttChart.segs} marks={ttChart.marks} lapLabel={ttLapLabel} placeLaps={1} {distAt} {hrMax} wholeLabel="Vis hele løpet" />{/if}
  <div class="tablewrap ttt">
    <table>
      <thead><tr><th>Del</th><th>Tid</th><th>km/t</th><th>Watt</th><th>Av snitt</th><th>Endring</th><th>Fra start</th></tr></thead>
      <tbody>
        {#each t.parts as x, k (k)}
          {@const prev = t.parts.slice(0, k).reverse().find((y) => y.kmh !== null)}
          <tr class="ttkm"><td>{x.label}</td><td>{nb2(x.time)}</td><td>{x.kmh === null ? '–' : nb2(x.kmh, 1)}</td>
            <td>{x.w === null ? '–' : Math.round(x.w)}</td><td>{x.w !== null && t.avgW ? `${Math.round((100 * x.w) / t.avgW)} %` : '–'}</td>
            <td>{x.kmh !== null && prev?.kmh != null ? `${Math.abs(x.kmh - prev.kmh) < 0.05 ? '±' : x.kmh > prev.kmh ? '+' : '−'}${nb2(Math.abs(x.kmh - prev.kmh), 1)}` : '–'}</td><td>{nb2(x.at)}</td></tr>
        {/each}
        {#if t.km.length}{#each t.splits.filter((x) => x.label.startsWith('Runde')) as x (x.label)}<tr><td>{x.label}</td><td>{nb2(x.time)}</td><td>{nb2(x.kmh, 1)}</td><td>{x.w === null ? '–' : Math.round(x.w)}</td><td>{x.w !== null && t.avgW ? `${Math.round((100 * x.w) / t.avgW)} %` : '–'}</td><td></td><td></td></tr>{/each}{/if}
      </tbody>
    </table>
  </div>
  {#if ttRead.length || lapC.length >= 3}
    <ul class="ttan">
      {#each ttRead as n, k (k)}<li>{n}</li>{/each}
      {#if lapC.length >= 3}
        {@const cda = [...lapC.map((x) => x.cda)].sort((a, b) => a - b)[Math.floor(lapC.length / 2)]}
        <li>CdA i de jevne rundene ca {nb2(cda)}.{bestStance && cda - bestStance.cda > 0.012 ? ` I din raskeste stilling (${nb2(bestStance.cda)}) ville samme watt gitt ca ${nb2((speedAt(t.avgW ?? 0, bestStance.cda, riderKg + bikeKg, crrDay) * 3.6 - (t.dist / t.time) * 3.6), 1)} km/t mer.` : ''}</li>
      {/if}
    </ul>
  {/if}
  <button class="btn-primary playbtn" onclick={onplay}><span aria-hidden="true">▶</span> Spill av på banen</button>
</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .linkbtn { border: 0; background: none; padding: 6px 2px; font-size: 14px; font-weight: 600; color: var(--text-secondary); }
  .linkbtn:hover { background: none; color: var(--text-primary); }
  .insight { max-width: 680px; margin: 0 auto; }
  .insight.wide { max-width: none; }
  .kicker { margin: 4px 0 6px; font-size: 13px; color: var(--text-secondary); }
  .ih { margin: 0; font-size: 30px; font-weight: 800; letter-spacing: -0.01em; line-height: 1.15; }
  .ih em { font-style: italic; font-weight: 900; }
  .ttsw { flex: none; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 6px 8px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); cursor: pointer; font-size: 11px; color: var(--text-secondary); }
  .ttsw input { position: absolute; opacity: 0; pointer-events: none; }
  .ttsw .sw { position: relative; width: 38px; height: 22px; border-radius: 999px; background: var(--grid-strong); transition: background 0.2s; }
  .ttsw .sw i { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform 0.2s; }
  .ttsw input:checked + .sw { background: #3fae5a; }
  .ttsw input:checked + .sw i { transform: translateX(16px); }
  .ttsw input:focus-visible + .sw { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
  .ttsw.big { flex-direction: row; gap: 10px; padding: 10px 14px; font-size: 14px; color: var(--text-primary); }
  .ttconf { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 12px 0 0; }
  .ttt { margin-top: 14px; max-width: 100%; overflow-x: auto; }
  .insight.wide { min-width: 0; }
  @media (max-width: 560px) { .ttt table { font-size: 13px; } .ttt th, .ttt td { padding: 6px 5px; white-space: nowrap; } }
  .ttt table { width: 100%; border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums; }
  .ttt th, .ttt td { text-align: right; padding: 6px 10px; border-bottom: 1px solid var(--grid); }
  .ttt th:first-child, .ttt td:first-child { text-align: left; }
  .ttt tr.ttkm td { font-weight: 700; }
  .insight .playbtn { margin-top: 16px; }
  .gnote { margin: 8px 0 0; font-size: 13px; line-height: 1.45; color: var(--text-secondary); }
  @media (max-width: 480px) { .ih { font-size: 26px; } }
  .kpis.ttk { margin-top: 20px; }
  .ttgear { margin: 4px 0 14px; color: var(--text-secondary); font-size: 15px; }
  .ttgear b { color: var(--text-primary); }
  .ttan { margin: 14px 0 18px; padding-left: 18px; color: var(--text-secondary); font-size: 14px; line-height: 1.6; }
  .playbtn { display: inline-flex; gap: 8px; align-items: center; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  th { position: sticky; top: 0; background: var(--surface-1); text-align: right; font-weight: 600; padding: 6px 10px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  td { text-align: right; padding: 4px 10px; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  tbody tr { cursor: pointer; }
  tbody tr:hover { background: var(--surface-2); }
  @media (max-width: 600px) {
    .playbtn { width: 100%; justify-content: center; }
  }
</style>
