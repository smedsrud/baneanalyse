<script lang="ts">
  /** Intervallsiden: ett drag med nøkkeltall, grafen, redigering av lengden og rundetabellen. */
  import type { Snippet } from 'svelte';
  import type { DataGap } from '../gaps';
  import DataGaps from './DataGaps.svelte';
  import type { IntervalRow } from '../analysis';
  import type { TrackConfig } from '../track';
  import type { TT } from '../tt';
  import { fmtTime } from '../model';
  import { segmentLabel } from '../detect';
  import DayChart, { type DayBlock, type DayLine } from './DayChart.svelte';
  import LapTable from './LapTable.svelte';
  import Roll from './Roll.svelte';
  import TrackPlay from './TrackPlay.svelte';

  let { gaps,
    row: x, series: sr, chart: pc, trackless, indoor, hrSimulated, orig, outOfSeries, wbal, cda, fixed, fav, hrMax, track, editLen = $bindable(),
    onplay, ontogglefav, onunreject, onputback, onresetfix, adj, nav, note, star,
  }: {
    /** Det som mangler i dataene for treningen. */
    gaps: DataGap[];
    row: IntervalRow;
    /** Serien draget hører til, hvis noen. */
    series: { id: string; label: string; rows: IntervalRow[] } | null;
    chart: { blocks: DayBlock[]; lines: DayLine[]; posAt: (i: number, t: number) => number | null };
    /** Draget er uten bane (fra en trening uten tidtaking). */
    trackless: boolean;
    indoor: boolean; hrSimulated: boolean;
    /** Tempoløpet draget kom fra, hvis du avviste det som tempoløp. */
    orig: TT | null;
    /** Du har tatt draget ut av serien. */
    outOfSeries: boolean;
    /** W′bal inn og ut (kJ). */
    wbal: [number | null, number | null] | undefined;
    cda: { cda: number; n: number } | null;
    /** Lengden er endret for hånd. */
    fixed: boolean;
    fav: boolean;
    hrMax: number | null;
    track: TrackConfig;
    editLen: boolean;
    onplay: () => void; ontogglefav: () => void; onunreject: (id: string) => void; onputback: () => void; onresetfix: () => void;
    /** Flytt start (a) eller slutt (b) en runde eller ett sekund. */
    adj: (edge: 'a' | 'b', kind: 'lap' | 'sec', dir: -1 | 1) => void;
    nav: (href: string) => void;
    note: Snippet<[string]>;
    star: Snippet<[boolean, () => void]>;
  } = $props();

  const NO_TRACK = 'Ingen bane';
  const nb2 = (v: number, d = 2) => v.toFixed(d).replace('.', ',');
  const si = $derived(sr ? sr.rows.findIndex((y) => y.segment.id === x.segment.id) : -1);
</script>

<div class="hub own">
  <div class="hubtop">
    <h1 class="hubh">{segmentLabel(x.segment)}</h1>
    {#if !trackless}<button class="hubbtn" onclick={onplay} aria-label="Spill av på banen" title="Spill av på banen"><TrackPlay size={26} /></button>{/if}
    {@render star(fav, ontogglefav)}
  </div>
  {@render note(x.segment.id)}
  {#if orig}<p class="serie"><button class="lnk" onclick={() => onunreject(orig.id)}>Vis originalen: {orig.event}</button></p>{/if}
  {#if outOfSeries}<p class="serie"><button class="lnk" onclick={onputback}>Legg tilbake i serien</button></p>{/if}
  {#if sr}
    <p class="serie">
      <button class="lnk" onclick={() => nav(`#/serie/${encodeURIComponent(sr.id)}`)}>{sr.label}</button>
      <span class="sernav">
        <button class="sp" disabled={si <= 0} onclick={() => nav(`#/intervall/${encodeURIComponent(sr.rows[si - 1].segment.id)}`)} aria-label="Forrige">‹</button>
        {si + 1} av {sr.rows.length}
        <button class="sp" disabled={si >= sr.rows.length - 1} onclick={() => nav(`#/intervall/${encodeURIComponent(sr.rows[si + 1].segment.id)}`)} aria-label="Neste">›</button>
      </span>
    </p>
  {/if}
  <DataGaps {gaps} />
  <div class="kpis">
    <div><span>Tid</span><b>{fmtTime(x.duration)}</b>{#if x.laps}<small>{x.laps} runder</small>{:else}<small>{NO_TRACK.toLowerCase()}</small>{/if}</div>
    {#if x.avgW !== null}<div><span>Snittwatt</span><b><Roll value={x.avgW} /></b><small>W{x.wIn !== null && x.wOut !== null ? `, inn ${Math.round(x.wIn)} → ut ${Math.round(x.wOut)}` : ''}</small></div>{/if}
    {#if x.kmh && !indoor}<div><span>Snittfart</span><b><Roll value={x.kmh} digits={1} /></b><small>km/t</small></div>{/if}
    <div><span>Jevnhet</span><b>{x.lapCv.toFixed(1)}</b><small>{trackless ? '% variasjon i watt (10 s)' : '% variasjon i rundetid'}</small></div>
    {#if trackless}{#if x.fadeW !== null}<div><span>Fall i draget</span><b>{x.fadeW >= 0 ? '+' : '−'}{Math.abs(x.fadeW).toFixed(1)}</b><small>% watt, siste mot første tredjedel</small></div>{/if}{:else}<div><span>Fall i draget</span><b>{x.fadeKmh >= 0 ? '+' : '−'}{Math.abs(x.fadeKmh).toFixed(1)}</b><small>% fart, siste mot første tredjedel</small></div>{/if}
    {#if x.avgHr !== null}<div><span>Puls</span><b>{Math.round(x.avgHr)}</b><small>bpm{x.hrStart !== null && x.hrEnd !== null ? `, inn ${Math.round(x.hrStart)} → ut ${Math.round(x.hrEnd)}` : ''}{hrSimulated ? ' (simulert)' : ''}</small></div>{/if}
    {#if x.restBefore !== null}<div><span>Pause før</span><b>{fmtTime(x.restBefore)}</b></div>{/if}
    {#if wbal?.[0] != null && wbal?.[1] != null}<div><span>W′bal</span><b>{nb2(wbal[1]!, 1)}</b><small>kJ ut, inn {nb2(wbal[0]!, 1)} kJ</small></div>{/if}
    {#if cda}{@const c = cda}<div><span>CdA</span><b>{nb2(c.cda, 3)}</b><small>median av {c.n} jevne runder</small></div>{/if}
  </div>
  <div class="segwrap">
    {#if editLen}
      <div class="lenb">
        <button onclick={() => adj('a', 'lap', -1)}>Legg til runde</button>
        <button onclick={() => adj('a', 'sec', -1)}>Legg til 1 s</button>
        <button onclick={() => adj('a', 'sec', 1)}>Fjern 1 s</button>
        <button onclick={() => adj('a', 'lap', 1)}>Fjern runde</button>
      </div>
    {/if}
    <div class="segchart">
      <DayChart blocks={pc.blocks} lines={pc.lines} posAt={pc.posAt} {track} segs={[]} {hrMax} wholeLabel="Vis hele intervallet">
        {#snippet links()}
          {#if !trackless}<button type="button" class="lnk" onclick={() => (editLen = !editLen)}>{editLen ? 'Ferdig' : 'Rediger lengde på intervall'}</button>{/if}
          {#if fixed}<button type="button" class="lnk" onclick={onresetfix}>Tilbakestill</button>{/if}
        {/snippet}
      </DayChart>
    </div>
    {#if editLen}
      <div class="lenb">
        <button onclick={() => adj('b', 'lap', 1)}>Legg til runde</button>
        <button onclick={() => adj('b', 'sec', 1)}>Legg til 1 s</button>
        <button onclick={() => adj('b', 'sec', -1)}>Fjern 1 s</button>
        <button onclick={() => adj('b', 'lap', -1)}>Fjern runde</button>
      </div>
    {/if}
  </div>
  {#if x.laps}<LapTable row={x} />{/if}
</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .hub.own .kpis { margin-top: 14px; }
  .serie { display: flex; align-items: center; gap: 14px; margin: 0; font-size: 13px; color: var(--text-secondary); }
  .sernav { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
  .sp { width: 24px; height: 24px; padding: 0; border-radius: 6px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-primary); line-height: 1; cursor: pointer; }
  .sp:disabled { opacity: 0.3; cursor: default; }
  .segwrap { display: flex; align-items: center; gap: 12px; }
  .segchart { flex: 1; min-width: 0; }
  .lenb { flex: none; display: flex; flex-direction: column; gap: 6px; }
  .lenb button { padding: 6px 10px; border-radius: 8px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-size: 12px; white-space: nowrap; cursor: pointer; }
  .lenb button:hover { border-color: var(--text-secondary); }
  .lenb button:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 1px; }
  .hubbtn { display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 1.5px dashed var(--grid-strong);
    background: transparent; color: var(--text-primary); cursor: pointer; }
  .hubbtn:hover { border-color: var(--brand-cyan); color: var(--brand-cyan); }
  .hubbtn:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
</style>
