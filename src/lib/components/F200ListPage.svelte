<script lang="ts">
  /** F200-lista i en trening: beste tid og utførelse, grafen med alle F200 og tabellen med tallene for hver. */
  import type { F200Report } from '../analysis';
  import type { Segment } from '../detect';
  import type { TrackConfig } from '../track';
  import { fmtLap } from '../model';
  import { segmentLabel } from '../detect';
  import DayChart, { type DayBlock, type DayLine, type DaySeg } from './DayChart.svelte';
  import FavLists from './FavLists.svelte';
  import GearCell from './GearCell.svelte';
  import TrackPlay from './TrackPlay.svelte';

  let {
    f200s, pc, segs, track, hrMax, seriesOnly = $bindable(), bestF200, potF200, fastestF200, isFav, toggleFav, teethOf, gearOf, nav, onplay,
    hasFavs, curSid, dayName, where, open,
  }: {
    f200s: F200Report[];
    /** Grafen: bolkene kuttet til F200-ene. */
    pc: { blocks: DayBlock[]; lines: DayLine[]; posAt: (i: number, t: number) => number | null };
    segs: DaySeg[];
    track: TrackConfig;
    hrMax: number | null;
    /** «Vis bare drag» i grafen. */
    seriesOnly: boolean;
    bestF200: string | null; potF200: string | null; fastestF200: string | null;
    isFav: (id: string) => boolean;
    toggleFav: (r: F200Report) => void;
    /** Tenner foran/bak i bolken, og giret med målene. */
    teethOf: (block: number) => string | null;
    gearOf: (block: number) => { front: number; rear: number; mpr: number; phys: number | null; estimated: boolean } | null;
    nav: (href: string) => void;
    onplay: (s: Segment) => void;
    /** Favoritter finnes (lista vises da under tabellen). */
    hasFavs: boolean;
    curSid: string | null;
    dayName: (ms: number) => string;
    where: (sid: string, noTrack: boolean) => string;
    open: (sid: string, href: string) => void;
  } = $props();
</script>

<div class="hub own">
  <div class="hubtop">
    <h1 class="hubh">{f200s.length} × F200</h1>
    <button class="hubbtn" onclick={() => onplay(f200s[0].segment)} aria-label="Spill av på banen" title="Spill av på banen"><TrackPlay size={26} /></button>
  </div>
  <div class="kpis">
    <div><span>Beste tid</span><b>{fmtLap(Math.min(...f200s.map((r) => r.lapTime)))}</b><small>s</small></div>
    {#if f200s.some((r) => r.scoreTotal !== null)}<div><span>Beste utførelse</span><b>{Math.max(...f200s.map((r) => r.scoreTotal ?? 0))}</b><small>% av ideell innsats</small></div>{/if}
    <div><span>Snitt</span><b>{fmtLap(f200s.reduce((a, r) => a + r.lapTime, 0) / f200s.length)}</b><small>s</small></div>
  </div>
  <DayChart blocks={pc.blocks} lines={pc.lines} posAt={pc.posAt} {track} {hrMax} wholeLabel="Vis alle F200" onlyDrag={seriesOnly} ononly={(v) => (seriesOnly = v)} {segs} />
  <div class="tw">
        <table>
          <thead><tr><th aria-label="Favoritt"></th><th>F200</th><th>Tid</th><th title="Tenner foran/bak">Gir (T/T)</th><th title="Gear inches: meter per tråkk / π / 0,0254">Gear inches</th><th>Utførelse</th><th>W′ brukt før start/mål</th><th>Full innsats før</th><th>Siste økning</th><th>Fart ved start/mål</th><th title="Fart fra start til mål på 200m">Fartsendring på 200</th><th title="W′ (anaerob kapasitet) igjen ved mål">W′ gjenstående</th></tr></thead>
          <tbody>
            {#each f200s as r (r.segment.id)}
              <tr class:bestrow={r.segment.id === bestF200} onclick={() => nav(`#/f200/${encodeURIComponent(r.segment.id)}`)}>
                <td class="favc"><button class="favb" class:on={isFav(r.segment.id)} onclick={(e) => { e.stopPropagation(); toggleFav(r); }} aria-pressed={isFav(r.segment.id)} aria-label="Favoritt" title={isFav(r.segment.id) ? 'Fjern som favoritt' : 'Marker som favoritt'}><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg></button></td>
                <td>{segmentLabel(r.segment)}{r.segment.id === bestF200 ? ' (best utført)' : ''}{r.segment.id === potF200 ? ' (mest potensial)' : ''}</td>
                <td class:fast={r.segment.id === fastestF200}>{fmtLap(r.lapTime)}</td>
                <td>{teethOf(r.segment.block) ?? '–'}</td>
                <td>{#if r.gearInches && gearOf(r.segment.block)}{@const gi = gearOf(r.segment.block)!}<GearCell front={gi.front} rear={gi.rear} mpr={r.mpr ?? gi.mpr} phys={gi.phys} estimated={gi.estimated} />{:else if r.gearInches}{r.gearInches.toFixed(1).replace('.', ',')} in{:else}–{/if}</td>
                <td>{r.scoreTotal ?? '–'}{r.scoreTotal !== null ? ' %' : ''}</td>
                <td>{r.wkjApproach?.toFixed(1) ?? '–'} kJ</td>
                <td>{r.ideal ? `${r.ideal.actualJumpS.toFixed(1)} s` : '–'}</td>
                <td>{r.accelMeters !== null ? `${Math.round(r.accelMeters)} m` : '–'}</td>
                <td>{r.ideal ? r.ideal.targetKmh.toFixed(1) : r.entryKmh?.toFixed(1) ?? '–'}</td>
                <td>{r.dropPct !== null ? `${r.dropPct > 0 ? '−' : '+'}${Math.abs(r.dropPct).toFixed(1)} %` : '–'}</td>
                <td>{r.balFinish !== null ? `${r.balFinish.toFixed(1)} kJ${r.balSize ? ` (${Math.round((r.balFinish / r.balSize) * 100)} %)` : ''}` : '–'}</td>
              </tr>
            {/each}
          </tbody>
        </table>
  </div>
  {#if hasFavs}
    <h2 class="favh"><button class="lnk favhl" onclick={() => nav('#/favoritter')}>Favoritter</button></h2>
    <FavLists {curSid} {dayName} {where} {open} f200Only />
  {/if}
</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .hub.own .kpis { margin-top: 14px; }
  .favb svg { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linejoin: round; }
  .favb.on { color: var(--brand-yellow); }
  .favb.on svg { fill: currentColor; }
  .favc { width: 28px; padding-right: 0; }
  .favb { padding: 2px; border: 0; background: none; color: var(--text-secondary); line-height: 0; cursor: pointer; }
  .favb:hover { color: var(--text-primary); background: none; }
  .favhl { color: var(--text-primary); font-weight: 800; }
  .hubbtn { display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 1.5px dashed var(--grid-strong);
    background: transparent; color: var(--text-primary); cursor: pointer; }
  .hubbtn:hover { border-color: var(--brand-cyan); color: var(--brand-cyan); }
  .hubbtn:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  th { position: sticky; top: 0; background: var(--surface-1); text-align: right; font-weight: 600; padding: 6px 10px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  td { text-align: right; padding: 4px 10px; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  tbody tr { cursor: pointer; }
  tbody tr:hover { background: var(--surface-2); }
</style>
