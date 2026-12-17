<script lang="ts">
  /**
   * Panelet i avspillingen (skuffen): avspillingsknapp, tidslinje og fart, tallene nå, energi (W′bal, også ideell),
   * grafene og rundetidene i bolken. Tilstanden (tidspunkt, fart på avspillingen, valgene i grafene) eies av App og
   * bindes inn, så avspillingen og banen over følger med.
   */
  import type { ComponentProps } from 'svelte';
  import type { BlockView, Position } from '../model';
  import type { Block, Ride, TimingSession } from '../types';
  import type { Segment } from '../detect';
  import type { TrackConfig } from '../track';
  import { fmtClock, fmtLap, fmtTime } from '../model';
  import { segmentLabel } from '../detect';
  import Battery from './Battery.svelte';
  import Chart from './Chart.svelte';
  import Drawer from './Drawer.svelte';
  import Roll from './Roll.svelte';

  type Dock = 'bottom' | 'left' | 'right';
  type ChartProps = ComponentProps<typeof Chart>;
  let {
    dock, snaps, drawerIdx = $bindable(), dmin = $bindable(), setDock, playing, togglePlay, view, cursor = $bindable(), scrub, rate = $bindable(),
    pos, block, speedNow, powerNow, wbalView, idealBat, wSizeKj, balNow, cp, batSections, timing, blockIdx, onblock,
    windowLaps = $bindable(), xMode = $bindable(), speedSeries, win, bands, xAxis, ride, lapExtra, detection, jumpToLap, track, hasLaterals,
  }: {
    dock: Dock;
    snaps: number[];
    drawerIdx: number;
    dmin: boolean;
    setDock: (d: Dock) => void;
    playing: boolean;
    togglePlay: () => void;
    view: BlockView;
    /** Tidspunktet i bolken (s). */
    cursor: number;
    /** Brukeren drar i tidslinjen eller en graf (stopper avspillingen). */
    scrub: () => void;
    rate: number;
    pos: Position | null;
    block: Block;
    speedNow: number | null; powerNow: number | null;
    wbalView: ChartProps['series'][number] | null;
    idealBat: { level: number; drainW: number | null; sections: ComponentProps<typeof Battery>['sections'] } | null;
    wSizeKj: number;
    balNow: number | null;
    cp: number | null;
    batSections: ComponentProps<typeof Battery>['sections'];
    timing: TimingSession;
    blockIdx: number;
    /** Bytt bolk. */
    onblock: (i: number) => void;
    /** Runder i grafene (0 = alle). */
    windowLaps: number;
    xMode: 'time' | 'dist';
    speedSeries: ChartProps['series'];
    win: { t0: number; t1: number };
    bands: ChartProps['bands'];
    xAxis: Pick<ChartProps, 'xOf' | 'tOf'>;
    ride: Ride | null;
    /** Ekstra meter per runde mot svart strek. */
    lapExtra: number[] | null;
    detection: { segments: Segment[] };
    jumpToLap: (i: number) => void;
    track: TrackConfig;
    /** Høyde i banen finnes (krever FIT-fila). */
    hasLaterals: boolean;
  } = $props();

  const LAP_CHOICES = [1, 3, 5, 10, 20, 40, 50];
</script>

<Drawer side={dock} snaps={snaps} bind:index={drawerIdx} bind:min={dmin} onside={setDock}>
  {#snippet header()}
    <div class="transport">
      <button class="pp" class:on={playing} onclick={togglePlay} aria-label={playing ? 'Pause' : 'Spill av'}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">{#if playing}<path d="M7 5h3.2v14H7zM13.8 5H17v14h-3.2z" />{:else}<path d="M8 4.8 19.5 12 8 19.2z" />{/if}</svg>
      </button>
      <input type="range" min={view.t0} max={view.t1} step="0.05" bind:value={cursor} oninput={scrub} aria-label="Tidspunkt" />
      <span class="t">{fmtTime(cursor)}</span>
      <button class="rate" onclick={() => { const r = [0.5, 1, 2, 4]; rate = r[(r.indexOf(rate) + 1) % r.length] ?? 1; }} title="Avspillingsfart" aria-label="Avspillingsfart {rate}×">{rate}×</button>
    </div>
    {#if !dmin}<dl class="now">
      <div><dt>Runde</dt><dd>{#if pos?.lap != null}<Roll value={pos.lap} intro={false} ms={500} />{:else}–{/if}<small> / {block.lapTimes.length}</small></dd></div>
      <div><dt>Fart</dt><dd>{#if speedNow != null}<Roll value={Math.round(speedNow * 10) / 10} digits={1} intro={false} ms={260} />{:else}–{/if}<small> km/t</small></dd></div>
      <div><dt>Watt</dt><dd>{powerNow != null ? Math.round(powerNow) : '–'}</dd></div>
      <div><dt>Posisjon</dt><dd>{pos?.lap != null ? pos.meters.toFixed(0) : '–'}<small> m</small></dd></div>
    </dl>{/if}
  {/snippet}
  {#if wbalView}
    <section class="psec">
      <h4>Energi</h4>
      <div class="battery">
        <Battery title={idealBat ? 'Deg' : 'W′bal'} size={wSizeKj} level={balNow} drainW={powerNow !== null && cp ? powerNow - cp : null} sections={batSections} />
        {#if idealBat}<Battery title="Ideell" size={wSizeKj} level={idealBat.level} drainW={idealBat.drainW} sections={idealBat.sections} />{/if}
      </div>
    </section>
  {/if}
  <section class="psec">
    <h4>Grafer</h4>
    <div class="dopts">
      {#if timing.blocks.length > 1}
        <select value={blockIdx} onchange={(e) => onblock(Number((e.currentTarget as HTMLSelectElement).value))} aria-label="Bolk">
          {#each timing.blocks as b, i}<option value={i}>Bolk {i + 1} · {fmtClock(b.startMs)}</option>{/each}
        </select>
      {/if}
      <select bind:value={windowLaps} aria-label="Runder i grafene">
        {#each [...new Set([...LAP_CHOICES, windowLaps])].filter((n) => n > 0).sort((a, b) => a - b) as n}<option value={n}>{n} {n === 1 ? 'runde' : 'runder'}</option>{/each}
        <option value={0}>Alle runder</option>
      </select>
      <div class="seg xm" role="group" aria-label="X-akse">
        <button class:sel={xMode === 'time'} aria-pressed={xMode === 'time'} onclick={() => (xMode = 'time')}>Tid</button>
        <button class:sel={xMode === 'dist'} aria-pressed={xMode === 'dist'} onclick={() => (xMode = 'dist')} disabled={!view.hasRide}>Distanse</button>
      </div>
    </div>
  <div class="charts">
    <Chart title="Fart" unit="km/t" digits={1} series={speedSeries} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={140} />
    <Chart title="Watt" unit="W" series={view.power} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={130} />
    <Chart title="Kadens" unit="rpm" series={view.cadence} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={90} />
    {#if wbalView}<Chart title="W′bal" unit="kJ" digits={1} series={[wbalView]} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={80} />{/if}
    <Chart title={ride?.hrSimulated ? 'Puls (simulert)' : 'Puls'} unit="bpm" series={view.hr} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={95} showAxis />
  </div>
  </section>
  <details class="laps">
    <summary>Rundetider i bolken ({block.lapTimes.length})</summary>
    <div class="lapscroll">
      <table>
        <thead><tr><th>#</th><th>Rundetid</th><th>km/t</th>{#if lapExtra}<th title="Ekstra distanse i forhold til svart strek">+m</th>{/if}<th>Segment</th></tr></thead>
        <tbody>
          {#each block.lapTimes as lt, i}
            {@const seg = detection.segments.find((s) => s.block === blockIdx && s.type !== 'sprint' && i >= s.lapFrom && i <= s.lapTo)}
            <tr class:cur={pos?.lap === i + 1} class:slow={block.slowLaps[i]} onclick={() => jumpToLap(i)}>
              <td>{i + 1}</td><td>{fmtLap(lt)}</td><td>{((track.length / lt) * 3.6).toFixed(1)}</td>
              {#if lapExtra}<td class="extra">{lapExtra[i] >= 0 ? '+' : '−'}{Math.abs(lapExtra[i]).toFixed(1)}</td>{/if}
              <td class="segc">{seg ? segmentLabel(seg) : ''}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </details>
  {#if !hasLaterals}<p class="muted">Last inn FIT fra sykkelcomputeren for høyde i banen.</p>{/if}
</Drawer>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .muted { color: var(--text-secondary); font-size: 13px; }
  .psec { margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--grid); }
  .psec h4 { margin: 0 0 8px; font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-secondary); }
  .psec .battery { margin-top: 0; }
  .rate { flex: none; padding: 3px 8px; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; border-radius: 999px; min-width: 38px; }
  .seg { display: flex; gap: 4px; }
  .seg button { padding: 3px 12px; }
  .seg button.sel { background: var(--brand-ink); color: var(--brand-cream); border-color: var(--brand-ink); }
  @media (prefers-color-scheme: dark) { .seg button.sel { background: var(--brand-cream); color: var(--brand-ink); border-color: var(--brand-cream); } }
  .battery { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; padding: 8px 10px; border-radius: 10px; background: var(--surface-2); }
  .now { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 8px 0 2px; }
  /* Skuffen på siden (liggende): to kolonner. Avspilleren rundt ligger i App. */
  :global(.player.land) .now { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 2px; }
  .now div { min-width: 0; }
  .now dt { font-size: 11px; color: var(--text-secondary); }
  .now dd { margin: 0; font-size: 19px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .now small { font-size: 12px; font-weight: 400; color: var(--text-secondary); }
  .transport { display: flex; align-items: center; gap: 10px; }
  .transport input[type='range'] { flex: 1 1 auto; min-width: 0; accent-color: var(--brand-yellow); }
  .pp { position: relative; flex: none; width: 44px; height: 44px; padding: 0; display: grid; place-items: center; border-radius: 50%;
    background: var(--brand-ink); color: var(--brand-cream); border: 2px solid var(--brand-cream); transition: transform 0.15s; }
  .pp svg { fill: currentColor; }
  .pp:hover { background: var(--brand-ink); transform: scale(1.06); }
  .pp:active { transform: scale(0.95); }
  .pp::after { content: ''; position: absolute; left: 6px; right: 6px; bottom: -7px; height: 3px; border-radius: 2px; background: var(--stripes); opacity: 0; transform: scaleX(0.3); transition: opacity 0.2s, transform 0.25s; }
  .pp.on::after { opacity: 1; transform: none; }
  .t { flex: none; font-variant-numeric: tabular-nums; font-size: 14px; font-weight: 600; min-width: 52px; text-align: right; }
  .dopts { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 4px 0 2px; }
  .charts { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin-top: 8px; }
  .laps { border: 1px solid var(--grid); border-radius: 12px; padding: 10px 14px; margin-top: 10px; }
  .laps summary { cursor: pointer; font-weight: 600; }
  .lapscroll { max-height: 420px; overflow-y: auto; margin-top: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  th { position: sticky; top: 0; background: var(--surface-1); text-align: right; font-weight: 600; padding: 6px 10px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  td { text-align: right; padding: 4px 10px; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  td.segc { text-align: left; color: var(--text-secondary); }
  tbody tr { cursor: pointer; }
  tbody tr:hover { background: var(--surface-2); }
  td.extra { color: var(--text-secondary); }
  tr.cur { background: var(--highlight); }
  tr.slow td { color: var(--text-secondary); font-style: italic; }
</style>
