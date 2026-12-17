<script lang="ts">
  /**
   * CdA-siden for en trening: stillingene du kjørte i, bekreftelse til modellen, grafen over rundene, sammenligning
   * med typiske verdier, regnestykket for én runde og CdA i intervallene.
   */
  import type { Snippet } from 'svelte';
  import type { DataGap } from '../gaps';
  import DataGaps from './DataGaps.svelte';
  import type { IntervalRow } from '../analysis';
  import type { Segment } from '../detect';
  import type { CdaLap, DragTest, Stance } from '../profile';
  import { RHO, ETA, G, ROT } from '../constants';
  import { speedAt, wattAt, STANCE_MIN_DAYS } from '../profile';
  import { segmentLabel } from '../detect';
  import AeroBadge from './AeroBadge.svelte';
  import CdaChart from './CdaChart.svelte';
  import CdaScale from './CdaScale.svelte';

  let { gaps,
    riderKg, bikeKg, lapsCda, stancesNow, cdaPick = $bindable(), cdaSel = $bindable(), cdaCalc, intervalRows, intervalCda, crrSrc, aeroTip, crrDay,
    confirmed, markCda, stanceStatus, lapCount, bestOther, highDays, cdaDay, fromCadence, nav, dragNow, dragNote,
  }: {
    /** Det som mangler i dataene for treningen. */
    gaps: DataGap[];
    riderKg: number; bikeKg: number;
    /** CdA per jevn runde i treningen. */
    lapsCda: CdaLap[];
    /** Stillingene i dag (sammenhengende runder med lik CdA). */
    stancesNow: Stance[];
    /** Valgt stilling i tabellen (regnestykket), og den du holder over (grafen). */
    cdaPick: number | null; cdaSel: number | null;
    cdaCalc: (st: Stance) => { lap: number; block: number; P: number; wheel: number; loss: number; roll: number; acc: number; air: number; v: number; m: number; cda: number } | null;
    intervalRows: IntervalRow[];
    intervalCda: (sg: Segment) => { cda: number; n: number } | null;
    crrSrc: { sid: string | null; day: string } | null;
    aeroTip: string;
    crrDay: number;
    /** Målingene er bekreftet til modellen. */
    confirmed: boolean;
    markCda: (yes: boolean) => void;
    stanceStatus: (st: Stance) => { inModel: boolean; text: string };
    /** Antall runder per bolk, til grafen. */
    lapCount: number[];
    /** Beste stilling i modellen fra andre dager. */
    bestOther: number | null;
    /** Dager med CdA mer enn 15 % over den beste. */
    highDays: { n: number; of: number };
    cdaDay: number | null;
    /** Farten er regnet fra kadens og utveksling (ingen fartssensor). */
    fromCadence: boolean;
    nav: (href: string) => void;
    dragNow: DragTest | null;
    dragNote: Snippet<[DragTest]>;
  } = $props();

  const nb2 = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
  const crrTxt = (c: number) => c.toFixed(4).replace('.', ',');
  const m = $derived(riderKg + bikeKg);
  const multi = $derived(new Set(lapsCda.map((x) => x.block)).size > 1);
  const rl = (s: { block: number; from: number; to: number }) => `${multi ? `bolk ${s.block + 1}, ` : ''}${s.from === s.to ? `runde ${s.from}` : `runde ${s.from}–${s.to}`}`;
  const byCda = $derived([...stancesNow].sort((a, b) => a.cda - b.cda));
  const pick = $derived((cdaPick !== null ? stancesNow[cdaPick] : null) ?? byCda[0] ?? null);
  const calc = $derived(pick ? cdaCalc(pick) : null);
  const ivs = $derived(intervalRows.map((x) => ({ x, c: intervalCda(x.segment) })).filter((y) => y.c));
</script>

<div class="hub own">
  <div class="hubtop"><h1 class="hubh">CdA</h1></div>
  <DataGaps {gaps} />
  {#if lapsCda.length}
    <div class="kpis">
      {#if byCda.length}<div><span>Beste stilling</span><b>{nb2(byCda[0].cda)}</b><small>{rl(byCda[0])}</small></div>{/if}
      <div><span>Jevne runder</span><b>{lapsCda.length}</b><small>median CdA {nb2([...lapsCda].sort((a, b) => a.cda - b.cda)[Math.floor(lapsCda.length / 2)].cda)}</small></div>
      <div><span>Rullemotstand<AeroBadge verified={!!crrSrc} text={aeroTip} /></span><b>{crrTxt(crrDay)}</b><small>{crrSrc ? `test ${crrSrc.day}` : 'standard, ikke testet'}</small></div>
    </div>
    {#if stancesNow.length}
      {@const ok = confirmed}
      <section class="cdaok" class:on={ok} aria-label="Bekreft målinger">
        <label class="ttsw inl">
          <input type="checkbox" role="switch" checked={ok} onchange={(e) => markCda((e.currentTarget as HTMLInputElement).checked)} />
          <span class="sw" aria-hidden="true"><i></i></span><span class="swl"><b>{ok ? 'Bekreftet for fremtidige utregninger' : 'Bekreft målinger for fremtidige utregninger'}</b></span>
        </label>
        <ul>
          {#each stancesNow as st, k (k)}
            {@const stat = stanceStatus(st)}
            <li><b>CdA {nb2(st.cda)}</b><span>{rl(st)}</span><span class="cst" class:in={stat.inModel}>{ok ? 'Med i modellen, bekreftet' : stat.inModel ? `Med i modellen, ${stat.text.replace('Gjentatt, ', '')}` : 'Ikke med i modellen, sett én gang'}</span></li>
          {/each}
        </ul>
        <p>{ok ? 'Alle stillingene over brukes i profilen og i utregningene for andre dager. Slå av for å ta dem ut igjen.' : `Bekrefter du, brukes alle stillingene over i profilen og i utregningene for andre dager. Uten bekreftelse blir en stilling med først når den er sett på ${STANCE_MIN_DAYS} dager. Kan slås av igjen.`}</p>
      </section>
    {/if}
    <CdaChart laps={lapsCda} stances={stancesNow} {lapCount} sel={cdaSel} />
    {#if byCda.length > 1}
      {@const best = byCda[0]}
      {@const worst = byCda[byCda.length - 1]}
      <p class="cdav">Raskest i {rl(best)}: CdA {nb2(best.cda)} mot {nb2(worst.cda)} i {rl(worst)}. Det er {Math.round(wattAt(50, worst.cda, m, crrDay) - wattAt(50, best.cda, m, crrDay))} W mindre for å holde 50 km/t.</p>
    {:else if byCda.length}
      <p class="cdav">Én stilling gjennom dagen: CdA {nb2(byCda[0].cda)}, {Math.round(wattAt(50, byCda[0].cda, m, crrDay))} W for å holde 50 km/t.</p>
    {/if}
    {#if stancesNow.length}
      <div class="tw">
        <table>
          <thead><tr><th>Stilling</th><th>CdA</th><th>Runder</th><th>Fart</th><th>Watt</th><th title="Watt for å holde 50 km/t med denne CdA-en">W for 50 km/t</th><th title="Farten du får på 300 W med denne CdA-en">km/t på 300 W</th></tr></thead>
          <tbody>
            {#each stancesNow as st, k (k)}
              <tr class:bestrow={st === byCda[0] && byCda.length > 1} class:picked={st === pick} onpointerenter={() => (cdaSel = k)} onpointerleave={() => (cdaSel = null)} onclick={() => (cdaPick = k)}>
                <td>{rl(st)}</td>
                <td>{nb2(st.cda, 3)}</td>
                <td>{st.laps}</td>
                <td>{nb2(st.kmh, 1)} km/t</td>
                <td>{Math.round(st.w)} W</td>
                <td>{Math.round(wattAt(50, st.cda, m, crrDay))} W</td>
                <td>{nb2(speedAt(300, st.cda, m, crrDay) * 3.6, 1)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    {#if byCda.length && bestOther !== null && byCda[0].cda > bestOther * 1.15}
      <p class="cdav warn">Ingen stilling i dag er nær din beste i modellen ({nb2(bestOther)}). Kjørte du bare oppreist, eller er {nb2(bestOther)} for god?</p>
    {/if}
    {#if highDays.n >= 3 && highDays.n * 2 >= highDays.of}
      <p class="cdav warn">{highDays.n} av {highDays.of} dager ligger mer enn 15 % over din beste stilling. Den beste kan være målt på hjul.</p>
    {/if}

    <h2 class="favh">Mot typiske verdier</h2>
    <CdaScale marks={stancesNow.map((x) => ({ cda: x.cda, label: rl(x) }))} best={cdaDay} />
    <p class="cdaf">Omtrentlige verdier fra vindtunnel- og banemålinger. Under 0,15 er ikke mulig for et menneske på sykkel; da er det nesten alltid hjulkjøring eller feil i dataene. Stiplet strek er din beste stilling i modellen.</p>

    {#if calc && pick}
      <h2 class="favh">Regnestykket</h2>
      <p class="cdaf">{multi ? `Bolk ${calc.block + 1}, runde ${calc.lap}` : `Runde ${calc.lap}`}, medianrunden i {rl(pick)}. Hver runde regnes slik, og stillingen er medianen av rundene.</p>
      <div class="cbar" aria-hidden="true">
        <i class="air" style:flex={Math.max(0, calc.air)}></i><i class="roll" style:flex={Math.max(0, calc.roll)}></i><i class="loss" style:flex={calc.loss}></i>{#if calc.acc > 0}<i class="acc" style:flex={calc.acc}></i>{/if}
      </div>
      <div class="tw">
        <table class="calc">
          <tbody>
            <tr><td>Watt fra wattmåleren</td><td class="num">{Math.round(calc.P)} W</td><td class="sym">P</td><td></td></tr>
            <tr><td><i class="ck loss"></i>Tap i drivverket</td><td class="num">− {nb2(calc.loss, 1)} W</td><td class="sym">(1 − η) · P</td><td class="how">η = {nb2(ETA)}</td></tr>
            <tr><td><i class="ck acc"></i>Til fartsendring</td><td class="num">{calc.acc >= 0 ? '−' : '+'} {nb2(Math.abs(calc.acc), 1)} W</td><td class="sym">½ · {nb2(ROT)} · m · (v₂² − v₁²) / (2t)</td><td class="how">v₁ runden før, v₂ runden etter, t rundetid · {nb2(ROT)} for hjulene som roterer</td></tr>
            <tr><td><i class="ck roll"></i>Rullemotstand</td><td class="num">− {nb2(calc.roll, 1)} W</td><td class="sym">Crr · m · g · v</td><td class="how">{crrTxt(crrDay)} · {nb2(calc.m, 1)} kg · {nb2(G)} · {nb2(calc.v, 2)} m/s</td></tr>
            <tr class="sum"><td><i class="ck air"></i>Igjen til luftmotstand</td><td class="num">{nb2(calc.air, 1)} W</td><td class="sym">P<sub>luft</sub></td><td></td></tr>
            <tr class="sum"><td>CdA</td><td class="num">{nb2(calc.cda, 3)} m²</td><td class="sym">P<sub>luft</sub> / (½ · ρ · v³)</td><td class="how">{nb2(calc.air, 1)} / (0,5 · {nb2(RHO, 1)} · {nb2(calc.v, 2)}³)</td></tr>
          </tbody>
        </table>
      </div>
      <ul class="cdadef">
        <li><b>P</b> watt fra wattmåleren, snitt over runden.</li>
        <li><b>v</b> fart: {fromCadence ? 'distanse fra kadens og utveksling' : 'distanse fra fartssensoren'} delt på rundetiden fra banen ({nb2(calc.v * 3.6, 1)} km/t).</li>
        <li><b>m</b> rytter og sykkel fra innstillingene ({nb2(calc.m, 1)} kg).</li>
        <li><b>Crr</b> rullemotstand: {crrSrc ? `fra CdA/Crr-testen ${crrSrc.day}` : 'standard for tre med høyt dekktrykk, ikke testet'}.</li>
        <li><b>ρ</b> lufttetthet: {nb2(RHO, 1)} kg/m³, standard. Ikke målt; varierer med temperatur og trykk.</li>
        <li><b>η</b> virkningsgrad i drivverket: {nb2(ETA)}, standard.</li>
        <li><b>g</b> tyngdeakselerasjon: {nb2(G)} m/s².</li>
      </ul>
    {/if}

    {#if ivs.length}
      <h2 class="favh">Intervaller</h2>
      <div class="tw">
        <table>
          <thead><tr><th>Intervall</th><th>CdA</th><th>Jevne runder</th><th>Watt</th></tr></thead>
          <tbody>
            {#each ivs as y (y.x.segment.id)}
              <tr onclick={() => nav(`#/intervall/${encodeURIComponent(y.x.segment.id)}`)}>
                <td>{segmentLabel(y.x.segment)}</td>
                <td>{nb2(y.c!.cda, 3)}</td>
                <td>{y.c!.n}</td>
                <td>{y.x.avgW !== null ? `${Math.round(y.x.avgW)} W` : '–'}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    {#if dragNow}{@render dragNote(dragNow)}{/if}
{#if !calc}<p class="cdaf">Regnet med {nb2(m, 1)} kg og rullemotstand {crrTxt(crrDay)}. {fromCadence ? 'Fart regnes fra kadens og utveksling' : 'Fart måles fra sykkelens fartssensor'}, delt på rundetid fra banen.</p>{/if}
    {#if confirmed}<p><button class="cfgl" onclick={() => nav('#/profil')}>Se profilen ›</button></p>{/if}
  {:else}
    <p class="gnone">Ingen jevne runder med både fart og watt å regne CdA fra.</p>
  {/if}
</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .ttsw { flex: none; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 6px 8px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); cursor: pointer; font-size: 11px; color: var(--text-secondary); }
  .ttsw input { position: absolute; opacity: 0; pointer-events: none; }
  .ttsw .sw { position: relative; width: 38px; height: 22px; border-radius: 999px; background: var(--grid-strong); transition: background 0.2s; }
  .ttsw .sw i { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform 0.2s; }
  .ttsw input:checked + .sw { background: #3fae5a; }
  .ttsw input:checked + .sw i { transform: translateX(16px); }
  .ttsw input:focus-visible + .sw { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
  .ttsw.inl { flex-direction: row; gap: 10px; padding: 0; margin-top: 8px; background: none; border: 0; font-size: 13px; color: var(--text-primary); }
  .cfgl { margin-top: 6px; padding: 2px 0; border: 0; background: none; font-size: 13px; font-weight: 600; color: var(--text-secondary); }
  .cdav { margin: 10px 0 4px; font-size: 15px; line-height: 1.5; }
  .cdav.warn { color: var(--status-warn); }
  tr.picked td { font-weight: 600; }
  .cbar { display: flex; gap: 2px; height: 10px; margin: 10px 0 4px; }
  .cbar i, .ck { display: block; border-radius: 3px; }
  .ck { display: inline-block; width: 10px; height: 10px; margin-right: 8px; vertical-align: -1px; }
  .air { background: var(--series-1); }
  .roll { background: var(--grid-strong); }
  .loss { background: var(--text-secondary); }
  .acc { background: var(--series-7); }
  table.calc td { white-space: nowrap; }
  table.calc .sym { font-style: italic; }
  table.calc .how { color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  table.calc .sym, table.calc .how { text-align: left; }
  table.calc .num { text-align: right; font-variant-numeric: tabular-nums; }
  table.calc tr.sum td { font-weight: 700; border-top: 1px solid var(--grid-strong); }
  .cdadef { margin: 10px 0 0; padding: 0; list-style: none; display: grid; gap: 3px; font-size: 13px; color: var(--text-secondary); }
  .cdadef b { display: inline-block; min-width: 2.2em; color: var(--text-primary); font-style: italic; }
  .cdaok { margin: 4px 0 18px; padding: 12px 14px; border: 1px solid var(--grid-strong); border-radius: 12px; }
  .cdaok.on { border-color: var(--status-good); }
  .cdaok .ttsw.inl { margin: 0; font-size: 14px; }
  .cdaok ul { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 4px; }
  .cdaok li { display: grid; grid-template-columns: 5.5em 10em minmax(0, 1fr); gap: 2px 10px; font-size: 13px; font-variant-numeric: tabular-nums; }
  @media (max-width: 480px) { .cdaok li { grid-template-columns: 5.5em minmax(0, 1fr); } .cdaok li .cst { grid-column: 1 / -1; } }
  .cdaok .cst { color: var(--text-secondary); }
  .cdaok .cst.in { color: var(--text-primary); }
  .cdaok p { margin: 10px 0 0; font-size: 13px; line-height: 1.45; color: var(--text-secondary); }
  .cdaf { margin: 18px 0 0; font-size: 13px; color: var(--text-secondary); }
  .cfgl:hover { background: none; color: var(--text-primary); }
  .gnone { margin: 8px 0 0; font-size: 13px; color: var(--text-secondary); }
  .hub.own .kpis { margin-top: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  th { position: sticky; top: 0; background: var(--surface-1); text-align: right; font-weight: 600; padding: 6px 10px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  td { text-align: right; padding: 4px 10px; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  tbody tr { cursor: pointer; }
  tbody tr:hover { background: var(--surface-2); }
</style>
