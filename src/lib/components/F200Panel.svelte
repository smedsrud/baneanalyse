<script lang="ts">
  import type { F200Report } from '../analysis';
  import { fmtLap } from '../model';
  import Checks from './Checks.svelte';
  import ScoreSpider from './ScoreSpider.svelte';
  import ScoreBars from './ScoreBars.svelte';
  import KjMap from './KjMap.svelte';
  import WattMap from './WattMap.svelte';
  import { fade } from 'svelte/transition';
  import HillMap from './HillMap.svelte';
  let map = $state<'kj' | 'watt' | 'hill'>('kj');

  let { report, title, onjump, best = false, fastest = false }: { report: F200Report; title: string; onjump?: () => void; best?: boolean; fastest?: boolean } = $props();
  const r = $derived(report);
  const id = $derived(r.ideal);
  const at = (m: number) => (m >= 0 ? `${Math.round(m)} m før start` : `${Math.round(-m)} m etter start`);
  let view = $state<'spider' | 'bars' | 'splits' | 'details'>('spider');
  let half = $state(true);
  const splits = $derived(half ? r.splitsHalf : r.splitsLap);
  const hasW = $derived(splits.some((x) => x.wkj !== null));
  const hasIdeal = $derived(splits.some((x) => x.idealWkj !== null));
  const maxBar = $derived(Math.max(0.001, ...splits.flatMap((x) => [hasW ? x.wkj ?? 0 : x.kj ?? 0, x.idealWkj ?? 0])));
  const pct = (kj: number | null) => (kj === null || !r.balSize ? '–' : `${Math.round((kj / r.balSize) * 100)} %`);
  const span = (x: { fromM: number; toM: number; flying: boolean }) =>
    x.flying ? `200 m: ${Math.round(-x.fromM)}–${Math.round(-x.toM)}` : `${Math.round(x.fromM)}–${Math.round(Math.max(0, x.toM))} m før`;
  const w = (x: number | null) => (x === null ? '–' : Math.round(x).toString());
  const k1 = (x: number | null) => (x === null ? '–' : x.toFixed(1));
  const diff = (a: number | null, b: number | null) => (a === null || b === null ? '' : `${a - b >= 0 ? '+' : '−'}${Math.abs(a - b).toFixed(1)}`);
</script>

<section class="panel">
  <header>
    <h3>{title}{#if best}<span class="badge best">★ Best utført</span>{/if}{#if fastest}<span class="badge">Raskest</span>{/if}</h3>
    {#if onjump}<button onclick={onjump}>Spill av</button>{/if}
  </header>
  <div class="kpis">
    {#if r.scoreTotal !== null}<div class="score"><span>Utførelse</span><b>{r.scoreTotal}<small> %</small></b><small>av perfekt</small></div>{/if}
    <div><span>Tid 200 m</span><b>{fmtLap(r.lapTime)}</b><small>s{id && id.gainS > 0.02 ? `, perfekt ca ${(r.lapTime - id.gainS).toFixed(2)}` : ''}</small></div>
    <div><span>Snittfart</span><b>{r.kmh.toFixed(1)}</b><small>km/t</small></div>
    {#if r.gearInches}<div><span>Utveksling</span><b>{r.gearInches.toFixed(1)}<small> in</small></b><small>{r.mpr?.toFixed(2)} m per tråkk</small></div>{/if}
    <div><span>Maks / snitt på 200</span><b>{w(r.maxW)}<small> / {w(r.avgW)}</small></b><small>W</small></div>
    {#if r.balStart !== null}<div><span>W′ igjen ved start</span><b>{pct(r.balStart)}</b><small>{r.balStart.toFixed(1)} kJ, {pct(r.balFinish)} ved mål</small></div>{/if}
    <div><span>Fartsøkning</span><b>{r.accelMeters === null ? '–' : Math.round(r.accelMeters)}</b><small>m før start{r.accelPlace ? `, ${r.accelPlace}` : ''}</small></div>
    <div><span>Toppfart</span><b>{r.topKmh === null ? '–' : r.topKmh.toFixed(1)}</b><small>km/t{r.topMeters !== null ? `, ${at(r.topMeters)}` : ''}</small></div>
    <div><span>Toppwatt</span><b>{w(r.peakW)}</b><small>W{r.peakMeters !== null ? `, ${at(r.peakMeters)}` : ''}</small></div>
    {#if r.best5}<div><span>Beste 5 s</span><b>{w(r.best5.w)}</b><small>W, {Math.round(r.best5.mFrom)}→{Math.round(r.best5.mTo)} m før start</small></div>{/if}
    {#if r.best10}<div><span>Beste 10 s</span><b>{w(r.best10.w)}</b><small>W, {Math.round(r.best10.mFrom)}→{Math.round(r.best10.mTo)} m før start</small></div>{/if}
  </div>

  {#if r.missing.length}
    <div class="missing" role="status">
      <b>{r.ideal ? 'Merk' : 'Ingen vurdering mot perfekt for denne 200m'}</b>
      <ul>{#each r.missing as m}<li>{m}</li>{/each}</ul>
    </div>
  {/if}
  {#if r.headline.length}
    <div class="headline">
      {#each r.headline as line}<p>{line}</p>{/each}
    </div>
    <div class="tabs maptabs" role="tablist" aria-label="Kart">
      <button role="tab" aria-selected={map === 'kj'} class:sel={map === 'kj'} onclick={() => (map = 'kj')}>Energi (kJ)</button>
      <button role="tab" aria-selected={map === 'watt'} class:sel={map === 'watt'} onclick={() => (map = 'watt')}>Watt</button>
      {#if r.hill}<button role="tab" aria-selected={map === 'hill'} class:sel={map === 'hill'} onclick={() => (map = 'hill')}>Bakken</button>{/if}
    </div>
    {#key map}<div in:fade={{ duration: 180 }}>{#if map === 'kj'}<KjMap report={r} />{:else if map === 'watt'}<WattMap report={r} />{:else}<HillMap report={r} />{/if}</div>{/key}
  {/if}
  {#if r.summary.length}
    <details class="summary">
      <summary>Utfyllende tekst</summary>
      {#each r.summary as line}<p>{line}</p>{/each}
    </details>
  {:else if !id}
    <p class="muted">Vurdering mot perfekt utførelse krever watt, fart (fra hjul eller kadens), terskelwatt og vekt.</p>
  {/if}

  <div class="tabs" role="tablist" aria-label="Visning">
    {#if r.scores.length}
      <button role="tab" aria-selected={view === 'spider'} class:sel={view === 'spider'} onclick={() => (view = 'spider')}>Edderkopp</button>
      <button role="tab" aria-selected={view === 'bars'} class:sel={view === 'bars'} onclick={() => (view = 'bars')}>Søyler</button>
    {/if}
    <button role="tab" aria-selected={view === 'splits' || (!r.scores.length && view !== 'details')} class:sel={view === 'splits' || (!r.scores.length && view !== 'details')} onclick={() => (view = 'splits')}>Strekninger</button>
    <button role="tab" aria-selected={view === 'details'} class:sel={view === 'details'} onclick={() => (view = 'details')}>Detaljer</button>
  </div>

  {#if r.scores.length && view === 'spider'}
    <ScoreSpider scores={r.scores} />
  {:else if r.scores.length && view === 'bars'}
    <ScoreBars scores={r.scores} />
  {:else if view === 'details'}
    {#if r.approachExtra?.length}
      <p class="muted">Tilløp: {r.approachExtra.map((x, i) => `runde ${r.segment.lapFrom + i + 1} +${x.toFixed(0)} m`).join(', ')} (høyde i banen fra distanse per runde).</p>
    {/if}
    <Checks checks={r.checks} />
    {#if id}
      <p class="muted">Modellen: {(id.rider.massKg).toFixed(1)} kg, CdA {r.cdA?.toFixed(3)} m² (fra 200m), terskel {Math.round(id.rider.cp)} W, sprintwatt {Math.round(id.rider.pmax)} W fersk, fall med tidskonstant {Math.round(id.rider.tauF)} s (tilpasset dine beste snitt 1–15 s i økta), dykk {id.profile.H.toFixed(1)} m ut av sving 4. Perfekt hopp fra toppen: {Math.round(id.jumpX)} m før streken ({r.idealJumpPlace}), {id.jumpS.toFixed(1)} s, snitt {Math.round(id.jumpW)} W.</p>
    {/if}
  {:else}
    <div class="splithead">
      <div class="legend">
        {#if hasIdeal}<span><i class="sw you"></i>Deg</span><span><i class="sw ideal"></i>Perfekt</span>{/if}
      </div>
      <div class="seg" role="group" aria-label="Strekning">
        <button class:sel={half} aria-pressed={half} onclick={() => (half = true)}>Halv runde</button>
        <button class:sel={!half} aria-pressed={!half} onclick={() => (half = false)}>Runde</button>
      </div>
    </div>
    <div class="tw">
      <table class="splits">
        <thead>
          <tr>
            <th>Strekning</th><th>Hvor</th>
            <th title="W′ brukt: kJ over terskelwatt">{hasW ? 'W′ kJ' : 'kJ'}{hasIdeal ? ' deg / perfekt' : ''}</th><th></th>
            {#if hasIdeal}<th>Diff</th>{/if}
            <th>km/t ut{hasIdeal ? ' deg / perfekt' : ''}</th><th>kJ totalt</th><th>Snitt W</th>
          </tr>
        </thead>
        <tbody>
          {#each splits as x}
            {@const mine = hasW ? x.wkj : x.kj}
            <tr class:fly={x.flying}>
              <td>{span(x)}</td>
              <td class="muted2">{x.where}</td>
              <td>{k1(mine)}{#if hasIdeal}<span class="muted2"> / {k1(x.idealWkj)}</span>{/if}</td>
              <td class="barcell">
                <span class="bar you" class:fly={x.flying} style:width="{((mine ?? 0) / maxBar) * 100}%"></span>
                {#if hasIdeal}<span class="bar ideal" style:width="{((x.idealWkj ?? 0) / maxBar) * 100}%"></span>{/if}
              </td>
              {#if hasIdeal}<td class:over={(mine ?? 0) - (x.idealWkj ?? 0) > 0.3}>{diff(mine, x.idealWkj)}</td>{/if}
              <td>{k1(x.kmhOut)}{#if hasIdeal}<span class="muted2"> / {k1(x.idealKmhOut)}</span>{/if}</td>
              <td>{k1(x.kj)}</td>
              <td>{w(x.avgW)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <p class="muted">{hasW ? 'W′ kJ er det som brukes over terskelwatt. kJ totalt er all energi. ' : ''}Perfekt = samme fart ved streken med minst mulig innsats, fra fysikkmodellen. Meter er regnet bakover fra startstreken langs svart strek.</p>
  {/if}
</section>

<style>
  .panel { border: 1px solid var(--grid); border-radius: 10px; padding: 14px 16px; }
  .panel:has(.badge.best) { border-color: var(--series-1); box-shadow: inset 0 0 0 1px var(--series-1); }
  .badge { display: inline-block; margin-left: 8px; padding: 1px 8px; border-radius: 10px; font-size: 12px; font-weight: 600; vertical-align: 2px; border: 1px solid var(--grid-strong); color: var(--text-secondary); }
  .badge.best { background: var(--series-1); border-color: var(--series-1); color: #fff; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  h3 { margin: 0; font-size: 16px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 10px; margin-top: 10px; }
  .kpis div { display: flex; flex-direction: column; }
  .kpis span { font-size: 12px; color: var(--text-secondary); }
  .kpis b { font-size: 22px; font-variant-numeric: tabular-nums; }
  .kpis small { color: var(--text-secondary); font-size: 12px; font-weight: 400; }
  .kpis .score b { font-size: 28px; color: var(--series-1); }
  .summary { margin: 12px 0 4px; padding: 10px 12px; border-radius: 8px; background: var(--surface-2); font-size: 13px; line-height: 1.45; }
  .summary p { margin: 6px 0 0; }
  .summary p:last-child { font-weight: 600; }
  .summary summary { cursor: pointer; font-weight: 600; color: var(--text-secondary); }
  .missing { margin: 12px 0 4px; padding: 10px 12px; border-radius: 8px; background: var(--surface-2); border-left: 3px solid var(--status-warn); font-size: 14px; }
  .missing ul { margin: 4px 0 0; padding-left: 18px; }
  .headline { margin: 12px 0 4px; padding: 10px 12px; border-radius: 8px; background: var(--surface-2); font-size: 14px; line-height: 1.45; }
  .headline p { margin: 0 0 4px; }
  .headline p:first-child { font-weight: 600; font-size: 15px; }
  .headline p:last-child { margin: 0; }
  .muted { color: var(--text-secondary); font-size: 12px; margin: 6px 0; }
  .tabs { display: flex; flex-wrap: wrap; gap: 4px; margin: 12px 0 10px; border-bottom: 1px solid var(--grid); padding-bottom: 8px; }
  .maptabs { border-bottom: 0; margin: 8px 0 0; padding-bottom: 0; }
  .tabs button { padding: 3px 10px; font-size: 13px; }
  .tabs button.sel, .seg button.sel { border-color: var(--series-1); box-shadow: inset 0 0 0 1px var(--series-1); }
  .splithead { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .legend { display: flex; gap: 12px; font-size: 12px; color: var(--text-secondary); }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .sw { display: inline-block; width: 12px; height: 8px; border-radius: 2px; background: var(--series-1); }
  .sw.ideal { background: var(--text-secondary); opacity: 0.55; }
  .seg { display: flex; gap: 4px; }
  .seg button { padding: 2px 9px; font-size: 12px; }
  .tw { overflow-x: auto; margin-top: 6px; }
  .splits { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  .splits th { text-align: right; font-weight: 600; font-size: 12px; color: var(--text-secondary); padding: 3px 6px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  .splits td { text-align: right; padding: 3px 6px; white-space: nowrap; }
  .splits th:nth-child(-n+2), .splits td:nth-child(-n+2) { text-align: left; }
  .splits tr.fly td { font-weight: 600; }
  td.over { color: var(--status-warn); font-weight: 600; }
  .muted2 { color: var(--text-secondary); font-weight: 400; }
  .barcell { width: 26%; min-width: 70px; }
  .bar { display: block; height: 6px; border-radius: 0 3px 3px 0; }
  .bar + .bar { margin-top: 2px; }
  .bar.you { background: var(--series-1); }
  .bar.you.fly { background: var(--series-2); }
  .bar.ideal { background: var(--text-secondary); opacity: 0.55; }
</style>
