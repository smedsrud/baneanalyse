<script lang="ts">
  /** F200-siden: én flygende 200 m med nøkkeltall, grafen for draget og hele F200-analysen. */
  import type { Snippet } from 'svelte';
  import type { F200Report } from '../analysis';
  import type { TrackConfig } from '../track';
  import { fmtLap } from '../model';
  import { segmentLabel } from '../detect';
  import DayChart, { type DayBlock, type DayLine } from './DayChart.svelte';
  import F200Detail from './F200Detail.svelte';
  import TrackPlay from './TrackPlay.svelte';

  let { report: r, f200s, fastestF200, bestF200, potF200, teeth, lane, chart: pc, hrMax, track, fav, onplay, ontogglefav, nav, note }: {
    report: F200Report;
    /** Alle F200 i treningen (til forrige/neste). */
    f200s: F200Report[];
    /** Id-ene til raskeste, beste og den med størst potensial i dag. */
    fastestF200: string | null; bestF200: string | null; potF200: string | null;
    /** Tenner foran/bak i bolken, f.eks. «ca 60/14». */
    teeth: string | null;
    lane: { x0: number; x1: number; m: number }[] | null;
    /** Grafen for draget (bolken kuttet til F200). */
    chart: { blocks: DayBlock[]; lines: DayLine[]; posAt: (i: number, t: number) => number | null };
    hrMax: number | null;
    track: TrackConfig;
    fav: boolean;
    onplay: () => void;
    ontogglefav: () => void;
    nav: (href: string) => void;
    /** Notatfeltet (felles for alle dragsidene). */
    note: Snippet<[string]>;
  } = $props();

  const fi = $derived(f200s.indexOf(r));
</script>

<div class="hub own">
  <div class="hubtop">
    <h1 class="hubh">{segmentLabel(r.segment)}</h1>
    <button class="hubbtn" onclick={onplay} aria-label="Spill av på banen" title="Spill av på banen"><TrackPlay size={26} /></button>
    <button class="hubbtn fav" class:on={fav} onclick={ontogglefav} aria-pressed={fav} aria-label="Favoritt" title={fav ? 'Fjern som favoritt' : 'Marker som favoritt'}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>
    </button>
  </div>
  {@render note(r.segment.id)}
  {#if f200s.length > 1}
    <p class="serie">
      <button class="lnk" onclick={() => nav('#/f200')}>{f200s.length} × F200</button>
      <span class="sernav">
        <button class="sp" disabled={fi <= 0} onclick={() => nav(`#/f200/${encodeURIComponent(f200s[fi - 1].segment.id)}`)} aria-label="Forrige">‹</button>
        {fi + 1} av {f200s.length}
        <button class="sp" disabled={fi >= f200s.length - 1} onclick={() => nav(`#/f200/${encodeURIComponent(f200s[fi + 1].segment.id)}`)} aria-label="Neste">›</button>
      </span>
    </p>
  {/if}
  <div class="kpis">
    <div><span>Tid</span><b>{fmtLap(r.lapTime)}</b><small>s, {r.kmh.toFixed(1)} km/t{r.segment.id === fastestF200 && f200s.length > 1 ? ', raskest i dag' : ''}</small></div>
    {#if r.scoreTotal !== null}<div><span>Utførelse</span><b>{r.scoreTotal}</b><small>% av ideell innsats{r.ideal && r.ideal.gainS > 0.02 ? `, ca ${fmtLap(r.lapTime - r.ideal.gainS)} s mulig` : ''}{r.segment.id === bestF200 && f200s.length > 1 ? ', best i dag' : ''}</small></div>{/if}
    {#if r.topKmh !== null}<div><span>Toppfart</span><b>{r.topKmh.toFixed(1)}</b><small>km/t</small></div>{/if}
    {#if r.peakW !== null}<div><span>Toppwatt</span><b>{Math.round(r.peakW)}</b><small>W</small></div>{/if}
    {#if teeth || r.gearInches}<div><span>Gir</span><b>{teeth ?? `${r.gearInches?.toFixed(1)} in`}</b>{#if teeth && r.gearInches}<small>{r.gearInches.toFixed(1)} in</small>{/if}</div>{/if}
  </div>
  <DayChart blocks={pc.blocks} lines={pc.lines} posAt={pc.posAt} {track} segs={[]} {hrMax} wholeLabel="Vis hele F200" />
  <F200Detail report={r} bare teeth={teeth} potential={r.segment.id === potF200} {lane} best={r.segment.id === bestF200} fastest={r.segment.id === fastestF200} />
</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .hub.own .kpis { margin-top: 14px; }
  .hubbtn.fav svg { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linejoin: round; }
  .hubbtn.fav.on { color: var(--brand-yellow); }
  .hubbtn.fav.on svg { fill: currentColor; }
  .serie { display: flex; align-items: center; gap: 14px; margin: 0; font-size: 13px; color: var(--text-secondary); }
  .sernav { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
  .sp { width: 24px; height: 24px; padding: 0; border-radius: 6px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-primary); line-height: 1; cursor: pointer; }
  .sp:disabled { opacity: 0.3; cursor: default; }
  .hubbtn { display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 1.5px dashed var(--grid-strong);
    background: transparent; color: var(--text-primary); cursor: pointer; }
  .hubbtn svg { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
  .hubbtn:hover { border-color: var(--brand-cyan); color: var(--brand-cyan); }
  .hubbtn:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
</style>
