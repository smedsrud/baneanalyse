<script lang="ts">
  import type { F200Report } from '../analysis';
  import { fmtLap } from '../model';
  import Checks from './Checks.svelte';
  import ScoreSpider from './ScoreSpider.svelte';
  import KjMap from './KjMap.svelte';
  import WattMap from './WattMap.svelte';
  import type { Slide } from './Slides.svelte';
  import { send, receive } from '../flip';
  import Roll from './Roll.svelte';
  import CauseTag from './CauseTag.svelte';
  import ExportBar from './ExportBar.svelte';

  let { report, onplay, best = false, fastest = false, potential = false, lane = null, onprev, onnext, pos = '', full = false, title = '', teeth = null, bare = false }: {
    report: F200Report; onplay?: () => void; best?: boolean; fastest?: boolean; potential?: boolean; lane?: { x0: number; x1: number; m: number }[] | null;
    /** Bla til forrige/neste F200 (sveip sidelengs på toppen, eller pilene). pos = «2 av 3». */
    onprev?: (() => void) | null; onnext?: (() => void) | null; pos?: string;
    /** Rapportvisning: alle grafene under hverandre, hver med nedlasting og deling. title = navnet på F200-en. */
    full?: boolean; title?: string;
    /** Tenner foran/bak, f.eks. «60/15». */
    teeth?: string | null;
    /** Uten toppen (tid, merker og avspilling): siden har sin egen topp. */
    bare?: boolean;
  } = $props();
  const figs: Record<string, HTMLElement> = {};
  // Sveip sidelengs på toppen av siden for å bytte F200
  let sx = 0, sy = 0, swiping = false;
  function sdown(e: PointerEvent) { if (e.pointerType === 'mouse') return; sx = e.clientX; sy = e.clientY; swiping = true; }
  function sup(e: PointerEvent) {
    if (!swiping) return;
    swiping = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 50) (dx < 0 ? onnext : onprev)?.();
  }
  const cp = $derived(report.ideal?.rider.cp ?? null);
  /** kJ over terskel som sekunder på toppwatten i fasen. */
  const eqs = (kj: number | null, w: number | null) => (kj === null || w === null || cp === null || w <= cp + 20 || kj < 0.05 ? null : `≈ ${((kj * 1000) / (w - cp)).toFixed(1)} s på ${Math.round(w)} W`);
  const r = $derived(report);
  /** Desimalkomma i tekst. */
  const nb = (x: string) => x.replace('.', ',');
  const id = $derived(r.ideal);
  const at = (m: number) => (m >= 0 ? `${Math.round(m)} m før start/mål` : `${Math.round(-m)} m etter start/mål`);
  let half = $state(true);
  const splits = $derived(half ? r.splitsHalf : r.splitsLap);
  const hasW = $derived(splits.some((x) => x.wkj !== null));
  const hasIdeal = $derived(splits.some((x) => x.idealWkj !== null));
  /** Fasen strekningen hører til (midtpunktet), så overgangene kan vises som en stiplet linje i tabellen. */
  const phaseOf = (x: { fromM: number; toM: number }) => { const m = (x.fromM + x.toM) / 2; return r.phases.find((p) => m <= Math.max(p.x0, p.x1) && m >= Math.min(p.x0, p.x1)) ?? null; };
  const splitPhases = $derived(splits.map(phaseOf));
  const maxBar = $derived(Math.max(0.001, ...splits.flatMap((x) => [hasW ? x.wkj ?? 0 : x.kj ?? 0, x.idealWkj ?? 0])));
  const pct = (kj: number | null) => (kj === null || !r.balSize ? '–' : `${Math.round((kj / r.balSize) * 100)} %`);
  /** Meter fra start/mål: minus før start/mål, pluss inne i 200m. */
  const sm = (m: number) => (m > 0.5 ? `−${Math.round(m)}` : `${Math.round(-m)}`);
  const span = (x: { fromM: number; toM: number }) => `${sm(x.fromM)} → ${sm(x.toM)} m`;
  const w = (x: number | null) => (x === null ? '–' : Math.round(x).toString());
  const k1 = (x: number | null) => (x === null ? '–' : x.toFixed(1));
  const diff = (a: number | null, b: number | null) => (a === null || b === null ? '' : `${a - b >= 0 ? '+' : '−'}${Math.abs(a - b).toFixed(1)}`);

  const slides = $derived.by((): Slide[] => {
    const out: Slide[] = [];
    if (r.headline.length) out.push({ key: 'watt', label: 'Watt', body: wattSlide }, { key: 'kj', label: 'Energi (kJ)', body: kjSlide });
    if (r.scores.length) out.push({ key: 'spider', label: 'Spider', body: spiderSlide });
    return out;
  });
</script>

{#snippet kjSlide()}<KjMap report={r} {lane} />{/snippet}
{#snippet wattSlide()}<WattMap report={r} />{/snippet}
{#snippet spiderSlide()}<ScoreSpider scores={r.scores} />{/snippet}

<div class="f200">
  {#if !bare}
  <div class="hero" role="group" aria-label="Tid og handlinger, sveip sidelengs for å bytte F200" onpointerdown={sdown} onpointerup={sup} onpointercancel={() => (swiping = false)}>
    {#if onprev || onnext}
      <div class="pager">
        <button onclick={() => onprev?.()} disabled={!onprev} aria-label="Forrige F200">‹</button>
        <span>{pos}</span>
        <button onclick={() => onnext?.()} disabled={!onnext} aria-label="Neste F200">›</button>
      </div>
    {/if}
    <div class="time" in:receive|global={{ key: `t-${r.segment.id}` }} out:send|global={{ key: `t-${r.segment.id}` }}><b><Roll value={r.lapTime} digits={3} ms={1300} /></b><span>s</span></div>
    <div class="meta">
      {#if best}<span class="badge best">★ Best utført</span>{/if}
      {#if fastest}<span class="badge">Raskest</span>{/if}
      {#if potential}<span class="badge pot">Mest potensial</span>{/if}
      {#if r.scoreTotal !== null}<span class="score"><b><Roll value={r.scoreTotal} /> %</b> av ideell innsats</span>{/if}
      <span>{r.kmh.toFixed(1)} km/t{id && id.gainS > 0.02 ? ` · ideell innsats ca ${(r.lapTime - id.gainS).toFixed(2)} s` : ''}</span>
    </div>
    {#if onplay}<button class="btn-primary play" onclick={onplay}><span aria-hidden="true">▶</span> Spill av på banen</button>{/if}
  </div>
  {/if}

  {#if full}
    <div class="figs">
      {#each slides as sl (sl.key)}
        <figure class="fig" bind:this={figs[sl.key]}>
          <figcaption><span><b>{title}</b> · {sl.label}</span><ExportBar target={() => [figs[sl.key]]} name="{title} {sl.label}" /></figcaption>
          {@render sl.body()}
        </figure>
      {/each}
    </div>
  {:else if slides.length}
    <!-- Grafene i full bredde under hverandre, i samme stil som dagsgrafen -->
    <div class="gstack">
      {#each slides as sl (sl.key)}
        <section class="gfig" class:spider={sl.key === 'spider'} aria-label={sl.label}>{@render sl.body()}</section>
      {/each}
    </div>
  {/if}

  {#if r.missing.length}
    <div class="missing" role="status">
      <b>{r.ideal ? 'Merk' : 'Ingen vurdering mot ideell innsats for denne 200 m'}</b>
      <ul>{#each r.missing as m}<li>{m}</li>{/each}</ul>
    </div>
  {/if}

  {#if r.phases.length}
    <section class="phases" aria-label="Faser">
      <h3>Fasene</h3>
      {#if r.losses && r.idealPlan}
        {@const gap = r.lapTime - r.losses.fromP2}
        <p class="idealrun">Din ideelle F200 med samme energi som du brukte: <b>{nb(r.losses.fromP2.toFixed(2))} s</b>. Den ville {r.idealPlan}. Du kjørte {nb(r.lapTime.toFixed(2))} s{gap > 0.01 ? `, ${nb(gap.toFixed(2))} s fra planen. Her er hvor tiden gikk:` : ', like raskt eller raskere enn planen. Fasene viser hva som fortsatt kan forbedres.'}</p>
      {/if}
      <ol>
        {#each r.phases as ph, i (ph.key)}
          <li class="ph {ph.status}" id="fase-{ph.key}" style:--i={i}>
            <div class="phtop">
              <span class="num">{i + 1}</span>
              <b>{ph.label}</b>
              <span class="st"><i aria-hidden="true">{ph.status === 'ok' ? '✓' : ph.status === 'warn' ? '!' : '✕'}</i>{ph.status === 'ok' ? 'Bra' : ph.status === 'warn' ? 'Kan forbedres' : 'Feil'}</span>
            </div>
            {#if ph.cause && ph.status !== 'ok'}<div class="phcause"><CauseTag cause={ph.cause} /></div>{/if}
            {#if ph.lossS != null}<p class="loss">{ph.lossS < 0.01 ? 'Ingen tid tapt her' : `Tapt her: ${nb(ph.lossS.toFixed(2))} s`}</p>{/if}
            <p>{ph.text}</p>
            <dl>
              <div><dt>Hvor</dt><dd>{sm(ph.x0)} → {sm(ph.x1)} m</dd></div>
              <div><dt>Tid</dt><dd>{(ph.t1 - ph.t0).toFixed(1)} s</dd></div>
              <div><dt>Energi</dt><dd>{k1(ph.kj)} kJ<small class="sub">{w(ph.avgW)} W i {(ph.t1 - ph.t0).toFixed(0)} s</small></dd></div>
              <div><dt>Over terskel</dt><dd>{k1(ph.wkj)}{#if ph.idealWkj !== null}<small> / {k1(ph.idealWkj)}</small>{/if} kJ{#if eqs(ph.wkj, ph.maxW)}<small class="sub">{eqs(ph.wkj, ph.maxW)}</small>{/if}</dd></div>
              <div><dt>Fart ut</dt><dd>{k1(ph.kmhOut)}{#if ph.idealKmhOut !== null}<small> / {k1(ph.idealKmhOut)}</small>{/if}</dd></div>
              <div><dt>Snitt / topp</dt><dd>{w(ph.avgW)} / {w(ph.maxW)} W</dd></div>
            </dl>
          </li>
        {/each}
      </ol>
      <p class="muted">Tall etter skråstrek er ideell innsats.</p>
    </section>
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
      {#if r.scoreTotal !== null}<div class="score"><span>Utførelse</span><b><Roll value={r.scoreTotal} /><small> %</small></b><small>av ideell innsats</small></div>{/if}
      <div><span>Tid 200 m</span><b><Roll value={r.lapTime} digits={3} /></b><small>s{r.split100 ? ` · 100 m: ${r.split100[0].toFixed(3).replace('.', ',')} + ${r.split100[1].toFixed(3).replace('.', ',')}` : ''}{id && id.gainS > 0.02 ? `, ideell innsats ca ${(r.lapTime - id.gainS).toFixed(2)}` : ''}</small></div>
      <div><span>Snittfart</span><b><Roll value={r.kmh} digits={1} /></b><small>km/t</small></div>
      {#if r.gearInches}<div><span>Utveksling</span><b><Roll value={r.gearInches} digits={1} /><small> in</small></b><small>{teeth ? `${teeth} · ` : ''}{r.mpr?.toFixed(2).replace('.', ',')} m per tråkk</small></div>{/if}
      <div><span>Maks / snitt på 200</span><b><Roll value={r.maxW} /><small> / {w(r.avgW)}</small></b><small>W</small></div>
      {#if r.balStart !== null}<div><span>W′bal ved start/mål</span><b>{pct(r.balStart)}</b><small>{r.balStart.toFixed(1)} kJ, {pct(r.balFinish)} ved mål</small></div>{/if}
      <div><span>Fartsøkning</span><b>{r.accelMeters === null ? '–' : Math.round(r.accelMeters)}</b><small>m før start/mål{r.accelPlace ? `, ${r.accelPlace}` : ''}</small></div>
      <div><span>Toppfart</span><b><Roll value={r.topKmh} digits={1} /></b><small>km/t{r.topMeters !== null ? `, ${at(r.topMeters)}` : ''}</small></div>
      <div><span>Toppwatt</span><b><Roll value={r.peakW} /></b><small>W{r.peakMeters !== null ? `, ${at(r.peakMeters)}` : ''}</small></div>
      {#if r.best5}<div><span>Beste 5 s</span><b><Roll value={r.best5.w} /></b><small>W, {Math.round(r.best5.mFrom)}→{Math.round(r.best5.mTo)} m før start/mål</small></div>{/if}
      {#if r.best10}<div><span>Beste 10 s</span><b><Roll value={r.best10.w} /></b><small>W, {Math.round(r.best10.mFrom)}→{Math.round(r.best10.mTo)} m før start/mål</small></div>{/if}
    </div>
  </section>

  {#if r.summary.length}
    <section class="summary">
      <h3>Hele vurderingen</h3>
      {#each r.summary as line}<p>{line}</p>{/each}
    </section>
  {:else if !id}
    <p class="muted">Vurdering mot ideell innsats krever watt, fart (fra hjul eller kadens), terskelwatt og vekt.</p>
  {/if}

  <section>
    <div class="splithead">
      <h3>Strekninger</h3>
      <div class="seg" role="group" aria-label="Strekning">
        <button class:sel={half} aria-pressed={half} onclick={() => (half = true)}>Deler av banen</button>
        <button class:sel={!half} aria-pressed={!half} onclick={() => (half = false)}>Runde</button>
      </div>
    </div>
    <p class="explain">{#if hasW}<b>W′ kJ</b> er energien over terskelwatt ({r.ideal ? Math.round(r.ideal.rider.cp) : 'FTP'} W), den som tømmes i en sprint. Den er 0,0 der du ligger under terskel, selv om du tråkker. <b>kJ totalt</b> er all energi.{/if} <b>Ideell innsats</b> er samme fart ved start/mål med minst mulig W′, fra fysikkmodellen. Meter er regnet fra start/mål langs svart strek, minus før start/mål.</p>
    {#if hasIdeal}<div class="legend"><span><i class="sw you"></i>Deg</span><span><i class="sw ideal"></i>Ideell innsats</span><span>Fet rad = 200m</span></div>{/if}
    <div class="tw">
      <table class="splits">
        <thead>
          <tr>
            <th>Strekning</th><th>Hvor</th>
            <th title="W′ brukt: kJ over terskelwatt">{hasW ? 'W′ kJ' : 'kJ'}{hasIdeal ? ' deg / ideell' : ''}</th><th></th>
            {#if hasIdeal}<th>Diff</th>{/if}
            <th>km/t ut{hasIdeal ? ' deg / ideell' : ''}</th><th>kJ totalt</th><th>Snitt W</th>
          </tr>
        </thead>
        <tbody>
          {#each splits as x, i}
            {@const mine = hasW ? x.wkj : x.kj}
            {@const ph = splitPhases[i]}
            {#if ph && ph !== splitPhases[i - 1]}
              <tr class="phrow" class:first={i === 0}><td colspan={hasIdeal ? 8 : 7}><span>{ph.label}</span></td></tr>
            {/if}
            <tr class:fly={x.flying}>
              <td>{span(x)}</td>
              <td class="muted2">{x.where}</td>
              <td>{k1(mine)}{#if hasIdeal}<span class="muted2"> / {k1(x.idealWkj)}</span>{/if}</td>
              <td class="barcell">
                <span class="bar you" style:width="{((mine ?? 0) / maxBar) * 100}%"></span>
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
  </section>

  <section>
    <h3>Detaljer</h3>
    {#if r.approachExtra?.length}
      <p class="muted">Tilløp: {r.approachExtra.map((x, i) => `runde ${r.segment.lapFrom + i + 1} +${x.toFixed(0)} m`).join(', ')} (høyde i banen fra distanse per runde).</p>
    {/if}
    <Checks checks={r.checks} />
    {#if id}
      <p class="muted">Modellen: {(id.rider.massKg).toFixed(1)} kg, CdA {id.rider.cdA.toFixed(2).replace('.', ',')} m² i sprintstilling (tilpasset så watten din gir tiden din på 200 m), terskel {Math.round(id.rider.cp)} W, sprintwatt {Math.round(id.rider.pmax)} W, holdt i ca {Math.round(id.rider.tau0 ?? 0)} s full innsats og så fall med tidskonstant {Math.round(id.rider.tauF)} s (tilpasset watten i denne F200-en), dykk {id.profile.H.toFixed(1)} m ut av sving 4. Hopp med ideell innsats fra toppen: {Math.round(id.jumpX)} m før start/mål ({r.idealJumpPlace}), {id.jumpS.toFixed(1)} s, snitt {Math.round(id.jumpW)} W.</p>
    {/if}
  </section>
</div>

<style>
  .gstack { display: flex; flex-direction: column; gap: 22px; margin: 14px 0 8px; }
  .gfig { min-width: 0; }
  .gfig.spider { max-width: 520px; }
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
  .figs { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 12px; margin: 14px 0; }
  .fig { margin: 0; padding: 10px 12px; border: 1px solid var(--grid); border-radius: 12px; background: var(--surface-1); }
  .fig figcaption { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 13px; margin-bottom: 6px; }
  .phases { border: 0; padding: 0; }
  .ph:target, .ph.flash { animation: flash 1.6s ease-out 0.3s 2; }
  @keyframes flash { 50% { box-shadow: 0 0 0 3px var(--brand-yellow); } }
  .phases ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 10px; }
  .ph { border: 1px solid var(--grid-strong); border-radius: 12px; padding: 10px 12px 8px; background: var(--surface-1); animation: rise 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.15) both; animation-delay: calc(0.12s * var(--i)); }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .ph { animation: none; } }
  .pager { display: flex; align-items: center; gap: 6px; width: 100%; justify-content: flex-end; margin-bottom: -6px; font-size: 12px; color: var(--text-secondary); }
  .pager button { width: 34px; height: 30px; padding: 0; font-size: 20px; line-height: 1; border-radius: 8px; }
  .pager button:disabled { opacity: 0.3; cursor: default; }
  .phtop { display: flex; align-items: center; gap: 8px; }
  .num { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 700; background: var(--surface-2); }
  .phtop b { flex: 1; font-size: 15px; }
  .st { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; color: var(--status-good); }
  .warn .st { color: var(--status-warn); }
  .bad .st { color: var(--status-critical); }
  .st i { font-style: normal; display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 50%; border: 1.5px solid currentColor; font-size: 10px; }
  .ph p { margin: 6px 0 8px; font-size: 13px; line-height: 1.45; }
  .ph p.loss { margin: 4px 0 0; font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .idealrun { font-size: 14px; line-height: 1.5; margin: 0 0 10px; max-width: 90ch; }
  .ph dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px 10px; margin: 0; }
  .ph dt { font-size: 11px; color: var(--text-secondary); }
  .ph dd { margin: 0; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .ph dd small { font-weight: 400; color: var(--text-secondary); }
  .ph dd .sub { display: block; font-size: 11px; }
  .badge.pot { border-color: var(--text-primary); color: var(--text-primary); }
  .scrollhint { text-align: center; font-size: 12px; color: var(--text-secondary); letter-spacing: 0.04em; }

  section { border-top: 1px solid var(--grid); padding-top: 12px; }
  h3 { margin: 0 0 8px; font-size: 15px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 12px; margin-bottom: 0; }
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
  .explain { font-size: 13px; line-height: 1.45; margin: 6px 0 4px; color: var(--text-secondary); max-width: 80ch; }
  .explain b { color: var(--text-primary); }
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
  .bar.ideal { background: var(--text-secondary); opacity: 0.55; }
  @media (max-width: 600px) {
    /* Grafikken får hele bredden på mobil: ingen ramme og polstring rundt */
    .vis { border: 0; padding: 0; border-radius: 0; }
    .play { width: 100%; justify-content: center; }
    .time b { font-size: 38px; }
  }
  /* Fasene i strekningstabellen: en stiplet linje med fasens navn i liten, svak skrift */
  .splits tr.phrow td { padding: 3px 0 1px; border-bottom: 0; border-top: 1px dashed var(--grid-strong); font-size: 10.5px; line-height: 1.1; font-weight: 500; letter-spacing: 0.02em; color: var(--text-secondary); text-align: left; }
  .splits tr.phrow.first td { border-top: 0; }
  .phcause { margin-top: 6px; }
</style>
