<script lang="ts">
  import type { F200Report } from '../analysis';
  import { fmtLap } from '../model';
  import Checks from './Checks.svelte';
  import ScoreSpider from './ScoreSpider.svelte';
  import ScoreBars from './ScoreBars.svelte';
  import KjMap from './KjMap.svelte';
  import WattMap from './WattMap.svelte';
  import HillMap from './HillMap.svelte';
  import Slides, { type Slide } from './Slides.svelte';
  import Roll from './Roll.svelte';

  let { report, onplay, best = false, fastest = false, lane = null }: { report: F200Report; onplay?: () => void; best?: boolean; fastest?: boolean; lane?: { x0: number; x1: number; m: number }[] | null } = $props();
  const r = $derived(report);
  const id = $derived(r.ideal);
  const at = (m: number) => (m >= 0 ? `${Math.round(m)} m før start` : `${Math.round(-m)} m etter start`);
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

  const slides = $derived.by((): Slide[] => {
    const out: Slide[] = [];
    if (r.headline.length) out.push({ key: 'kj', label: 'Energi (kJ)', body: kjSlide }, { key: 'watt', label: 'Watt', body: wattSlide });
    if (r.scores.length) out.push({ key: 'spider', label: 'Edderkopp', body: spiderSlide });
    return out;
  });
</script>

{#snippet kjSlide()}<KjMap report={r} {lane} />{/snippet}
{#snippet wattSlide()}<WattMap report={r} />{/snippet}
{#snippet spiderSlide()}<ScoreSpider scores={r.scores} />{/snippet}

<div class="f200">
  <div class="hero">
    <div class="time"><b><Roll value={r.lapTime} digits={3} ms={1300} /></b><span>s</span></div>
    <div class="meta">
      {#if best}<span class="badge best">★ Best utført</span>{/if}
      {#if fastest}<span class="badge">Raskest</span>{/if}
      {#if r.scoreTotal !== null}<span class="score"><b><Roll value={r.scoreTotal} /> %</b> av estimert maks</span>{/if}
      <span>{r.kmh.toFixed(1)} km/t{id && id.gainS > 0.02 ? ` · estimert maks ca ${(r.lapTime - id.gainS).toFixed(2)} s` : ''}</span>
    </div>
    {#if onplay}<button class="btn-primary play" onclick={onplay}><span aria-hidden="true">▶</span> Spill av på banen</button>{/if}
  </div>

  {#if slides.length}<div class="vis"><Slides {slides} /></div>{/if}

  {#if r.missing.length}
    <div class="missing" role="status">
      <b>{r.ideal ? 'Merk' : 'Ingen vurdering mot estimert maks for denne 200 m'}</b>
      <ul>{#each r.missing as m}<li>{m}</li>{/each}</ul>
    </div>
  {/if}

  <div class="scrollhint" aria-hidden="true">Analyse og tall ↓</div>

  {#if r.headline.length}
    <section class="headline">
      {#each r.headline as line}<p>{line}</p>{/each}
    </section>
  {/if}

  <section>
    <h3>Nøkkeltall</h3>
    <div class="kpis">
      {#if r.scoreTotal !== null}<div class="score"><span>Utførelse</span><b><Roll value={r.scoreTotal} /><small> %</small></b><small>av estimert maks</small></div>{/if}
      <div><span>Tid 200 m</span><b><Roll value={r.lapTime} digits={3} /></b><small>s{id && id.gainS > 0.02 ? `, estimert maks ca ${(r.lapTime - id.gainS).toFixed(2)}` : ''}</small></div>
      <div><span>Snittfart</span><b><Roll value={r.kmh} digits={1} /></b><small>km/t</small></div>
      {#if r.gearInches}<div><span>Utveksling</span><b><Roll value={r.gearInches} digits={1} /><small> in</small></b><small>{r.mpr?.toFixed(2)} m per tråkk</small></div>{/if}
      <div><span>Maks / snitt på 200</span><b><Roll value={r.maxW} /><small> / {w(r.avgW)}</small></b><small>W</small></div>
      {#if r.balStart !== null}<div><span>W′ igjen ved start</span><b>{pct(r.balStart)}</b><small>{r.balStart.toFixed(1)} kJ, {pct(r.balFinish)} ved mål</small></div>{/if}
      <div><span>Fartsøkning</span><b>{r.accelMeters === null ? '–' : Math.round(r.accelMeters)}</b><small>m før start{r.accelPlace ? `, ${r.accelPlace}` : ''}</small></div>
      <div><span>Toppfart</span><b><Roll value={r.topKmh} digits={1} /></b><small>km/t{r.topMeters !== null ? `, ${at(r.topMeters)}` : ''}</small></div>
      <div><span>Toppwatt</span><b><Roll value={r.peakW} /></b><small>W{r.peakMeters !== null ? `, ${at(r.peakMeters)}` : ''}</small></div>
      {#if r.best5}<div><span>Beste 5 s</span><b><Roll value={r.best5.w} /></b><small>W, {Math.round(r.best5.mFrom)}→{Math.round(r.best5.mTo)} m før start</small></div>{/if}
      {#if r.best10}<div><span>Beste 10 s</span><b><Roll value={r.best10.w} /></b><small>W, {Math.round(r.best10.mFrom)}→{Math.round(r.best10.mTo)} m før start</small></div>{/if}
    </div>
  </section>

  {#if r.summary.length}
    <section class="summary">
      <h3>Hele vurderingen</h3>
      {#each r.summary as line}<p>{line}</p>{/each}
    </section>
  {:else if !id}
    <p class="muted">Vurdering mot estimert maks krever watt, fart (fra hjul eller kadens), terskelwatt og vekt.</p>
  {/if}

  {#if r.hill}
    <section>
      <h3>Bakken inn mot toppen</h3>
      <HillMap report={r} />
    </section>
  {/if}

  {#if r.scores.length}
    <section>
      <h3>Poeng mot estimert maks</h3>
      <ScoreBars scores={r.scores} />
    </section>
  {/if}

  <section>
    <div class="splithead">
      <h3>Strekninger</h3>
      <div class="seg" role="group" aria-label="Strekning">
        <button class:sel={half} aria-pressed={half} onclick={() => (half = true)}>Halv runde</button>
        <button class:sel={!half} aria-pressed={!half} onclick={() => (half = false)}>Runde</button>
      </div>
    </div>
    {#if hasIdeal}<div class="legend"><span><i class="sw you"></i>Deg</span><span><i class="sw ideal"></i>Estimert maks</span></div>{/if}
    <div class="tw">
      <table class="splits">
        <thead>
          <tr>
            <th>Strekning</th><th>Hvor</th>
            <th title="W′ brukt: kJ over terskelwatt">{hasW ? 'W′ kJ' : 'kJ'}{hasIdeal ? ' deg / estimert maks' : ''}</th><th></th>
            {#if hasIdeal}<th>Diff</th>{/if}
            <th>km/t ut{hasIdeal ? ' deg / estimert maks' : ''}</th><th>kJ totalt</th><th>Snitt W</th>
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
    <p class="muted">{hasW ? 'W′ kJ er det som brukes over terskelwatt. kJ totalt er all energi. ' : ''}Estimert maks = samme fart ved streken med minst mulig innsats, fra fysikkmodellen. Meter er regnet bakover fra startstreken langs svart strek.</p>
  </section>

  <section>
    <h3>Detaljer</h3>
    {#if r.approachExtra?.length}
      <p class="muted">Tilløp: {r.approachExtra.map((x, i) => `runde ${r.segment.lapFrom + i + 1} +${x.toFixed(0)} m`).join(', ')} (høyde i banen fra distanse per runde).</p>
    {/if}
    <Checks checks={r.checks} />
    {#if id}
      <p class="muted">Modellen: {(id.rider.massKg).toFixed(1)} kg, CdA {r.cdA?.toFixed(3)} m² (fra 200 m), terskel {Math.round(id.rider.cp)} W, sprintwatt {Math.round(id.rider.pmax)} W fersk, fall med tidskonstant {Math.round(id.rider.tauF)} s (tilpasset dine beste snitt 1–15 s i økta), dykk {id.profile.H.toFixed(1)} m ut av sving 4. Hopp i estimert maks fra toppen: {Math.round(id.jumpX)} m før streken ({r.idealJumpPlace}), {id.jumpS.toFixed(1)} s, snitt {Math.round(id.jumpW)} W.</p>
    {/if}
  </section>
</div>

<style>
  .f200 { display: flex; flex-direction: column; gap: 14px; }
  .hero { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; }
  .time { display: flex; align-items: baseline; gap: 4px; }
  .time b { font-size: 44px; line-height: 1; font-weight: 800; font-style: italic; font-variant-numeric: tabular-nums; letter-spacing: -0.01em; }
  .time span { color: var(--text-secondary); font-size: 16px; }
  .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: 13px; color: var(--text-secondary); flex: 1; min-width: 200px; }
  .meta .score b { color: var(--text-primary); font-size: 15px; }
  .badge { display: inline-block; padding: 2px 9px; border-radius: 10px; font-size: 12px; font-weight: 600; border: 1px solid var(--grid-strong); color: var(--text-secondary); }
  .badge.best { background: var(--brand-yellow); border-color: var(--brand-yellow); color: var(--brand-ink); }
  .play { display: inline-flex; align-items: center; gap: 8px; }
  .vis { border: 1px solid var(--grid); border-radius: 14px; padding: 12px; }
  .scrollhint { text-align: center; font-size: 12px; color: var(--text-secondary); letter-spacing: 0.04em; }

  section { border-top: 1px solid var(--grid); padding-top: 12px; }
  h3 { margin: 0 0 8px; font-size: 15px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 12px; }
  .kpis div { display: flex; flex-direction: column; }
  .kpis span { font-size: 12px; color: var(--text-secondary); }
  .kpis b { font-size: 22px; font-variant-numeric: tabular-nums; }
  .kpis small { color: var(--text-secondary); font-size: 12px; font-weight: 400; }
  .kpis .score b { font-size: 28px; color: var(--series-1); }
  .headline { border: 0; padding: 12px 14px; border-radius: 10px; background: var(--surface-2); font-size: 15px; line-height: 1.5; }
  .headline p { margin: 0 0 6px; }
  .headline p:first-child { font-weight: 600; font-size: 16px; }
  .headline p:last-child { margin: 0; }
  .summary { font-size: 14px; line-height: 1.55; }
  .summary p { margin: 0 0 8px; max-width: 75ch; }
  .summary p:last-child { font-weight: 600; }
  .missing { padding: 10px 12px; border-radius: 8px; background: var(--surface-2); border-left: 3px solid var(--status-warn); font-size: 14px; }
  .missing ul { margin: 4px 0 0; padding-left: 18px; }
  .muted { color: var(--text-secondary); font-size: 12px; margin: 6px 0; }
  .splithead { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .splithead h3 { margin: 0; }
  .legend { display: flex; gap: 12px; font-size: 12px; color: var(--text-secondary); margin-top: 6px; }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .sw { display: inline-block; width: 12px; height: 8px; border-radius: 2px; background: var(--series-1); }
  .sw.ideal { background: var(--text-secondary); opacity: 0.55; }
  .seg { display: flex; gap: 4px; }
  .seg button { padding: 3px 10px; font-size: 12px; }
  .seg button.sel { border-color: var(--series-1); box-shadow: inset 0 0 0 1px var(--series-1); }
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
  @media (max-width: 600px) {
    .play { width: 100%; justify-content: center; }
    .time b { font-size: 38px; }
  }
</style>
