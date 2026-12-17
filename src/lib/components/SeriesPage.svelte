<script lang="ts">
  /** Seriesiden: alle dragene i en serie med snitt, utvikling fra første til siste, grafen og tabellen. */
  import type { Snippet } from 'svelte';
  import type { DataGap } from '../gaps';
  import DataGaps from './DataGaps.svelte';
  import type { IntervalReport, IntervalRow } from '../analysis';
  import type { Segment } from '../detect';
  import type { TrackConfig } from '../track';
  import { fmtTime } from '../model';
  import DayChart, { type DayBlock, type DayLine, type DaySeg } from './DayChart.svelte';
  import IntervalPanel from './IntervalPanel.svelte';
  import Roll from './Roll.svelte';
  import TrackPlay from './TrackPlay.svelte';

  let { gaps,
    series: sr, report, chart: pc, segs, day, trackless, indoor, fav, round, hrMax, track, seriesOnly = $bindable(), cda, wbal,
    onjump, ontogglefav, onround, onremove, nav, note,
  }: {
    /** Det som mangler i dataene for treningen. */
    gaps: DataGap[];
    series: { id: string; label: string; rows: IntervalRow[] };
    report: IntervalReport;
    chart: { blocks: DayBlock[]; lines: DayLine[]; posAt: (i: number, t: number) => number | null };
    /** Dragene i grafen (med inn/ut-watt og puls). */
    segs: DaySeg[];
    /** Dagen, til lenka øverst (null uten dato). */
    day: string | null;
    trackless: boolean; indoor: boolean;
    fav: boolean;
    /** Vis avrundede tall. */
    round: boolean;
    hrMax: number | null;
    track: TrackConfig;
    /** «Vis bare drag» i grafen. */
    seriesOnly: boolean;
    cda: Record<string, number | null>;
    wbal: Record<string, [number | null, number | null]>;
    onjump: (s: Segment) => void; ontogglefav: () => void; onround: (v: boolean) => void; onremove: (id: string) => void;
    nav: (href: string) => void;
    note: Snippet<[string]>;
  } = $props();

  const wAvg = $derived(sr.rows.some((x) => x.avgW !== null) ? sr.rows.reduce((a, x) => a + (x.avgW ?? 0) * x.duration, 0) / sr.rows.reduce((a, x) => a + (x.avgW !== null ? x.duration : 0), 0) : null);
  const kAvg = $derived(sr.rows.reduce((a, x) => a + x.kmh * x.duration, 0) / sr.rows.reduce((a, x) => a + x.duration, 0));
</script>

<div class="hub own">
  {#if day}<p class="kicker"><button class="cfgl" onclick={() => nav('#/funnet')}>{day} ›</button></p>{/if}
  <div class="hubtop">
    <h1 class="hubh">{sr.label}</h1>
    {#if !trackless}<button class="hubbtn" onclick={() => onjump(sr.rows[0].segment)} aria-label="Spill av på banen" title="Spill av på banen"><TrackPlay size={26} /></button>{/if}
    <button class="hubbtn fav" class:on={fav} onclick={ontogglefav} aria-pressed={fav} aria-label="Favoritt" title={fav ? 'Fjern som favoritt' : 'Marker som favoritt'}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg></button>
    <button class="lnk rnd" onclick={() => onround(!round)}>{round ? 'Avrundet – vis eksakt' : 'Rund av'}</button>
  </div>
  {@render note(sr.id)}
  <DataGaps {gaps} />
  <div class="kpis">
    <div><span>Drag</span><b>{sr.rows.length}</b><small>{fmtTime(sr.rows.reduce((a, x) => a + x.duration, 0))} til sammen</small></div>
    {#if wAvg !== null}<div><span>Snittwatt</span><b><Roll value={wAvg} /></b><small>W</small></div>{/if}
    {#if kAvg && !indoor}<div><span>Snittfart</span><b><Roll value={kAvg} digits={1} /></b><small>km/t</small></div>{/if}
    {#if indoor && sr.rows[0].hrEnd !== null && sr.rows[sr.rows.length - 1].hrEnd !== null}<div><span>Puls ut, første → siste</span><b>{Math.round(sr.rows[0].hrEnd!)} → {Math.round(sr.rows[sr.rows.length - 1].hrEnd!)}</b><small>bpm</small></div>{/if}
    {#if report.dropW !== null}<div><span>Siste mot første</span><b>{report.dropW >= 0 ? '+' : '−'}{Math.abs(report.dropW).toFixed(1)}</b><small>% watt</small></div>{/if}
    {#if kAvg && !trackless}<div><span>Fart, siste mot første</span><b>{report.dropKmh >= 0 ? '+' : '−'}{Math.abs(report.dropKmh).toFixed(1)}</b><small>%</small></div>{/if}
  </div>
  <DayChart blocks={pc.blocks} lines={pc.lines} posAt={pc.posAt} {track} {hrMax} wholeLabel="Vis hele serien" onlyDrag={seriesOnly} ononly={(v) => (seriesOnly = v)} {segs} />
  <IntervalPanel {report} speed={!indoor} {onjump} onremove={(sg) => onremove(sg.id)} {cda} {wbal} />
</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .kicker { margin: 4px 0 6px; font-size: 13px; color: var(--text-secondary); }
  .cfgl { margin-top: 6px; padding: 2px 0; border: 0; background: none; font-size: 13px; font-weight: 600; color: var(--text-secondary); }
  .cfgl:hover { background: none; color: var(--text-primary); }
  .hub.own .kpis { margin-top: 14px; }
  .lnk.rnd { font-size: 13px; font-weight: 500; color: var(--text-secondary); }
  .lnk.rnd:hover { color: var(--brand-cyan); }
  .hubbtn.fav svg { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linejoin: round; }
  .hubbtn.fav.on { color: var(--brand-yellow); }
  .hubbtn.fav.on svg { fill: currentColor; }
  .hubbtn { display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 1.5px dashed var(--grid-strong);
    background: transparent; color: var(--text-primary); cursor: pointer; }
  .hubbtn svg { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
  .hubbtn:hover { border-color: var(--brand-cyan); color: var(--brand-cyan); }
  .hubbtn:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
</style>
