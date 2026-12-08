<script lang="ts">
  import type { IntervalReport } from '../analysis';
  import { segmentLabel, type Segment } from '../detect';
  import { fmtTime } from '../model';
  import Checks from './Checks.svelte';

  let { report, onjump, onremove, cda = {}, wbal = {}, speed = true }: { report: IntervalReport; /** Vis fart (av inne, der farten bare er regnet). */ speed?: boolean; onjump?: (s: Segment) => void; onremove?: (s: Segment) => void; cda?: Record<string, number | null>; wbal?: Record<string, [number | null, number | null]> } = $props();
  const hasWbal = $derived(report.rows.some((x) => wbal[x.segment.id]?.[0] != null));
  const kj = (x: number | null | undefined) => (x == null ? '–' : x.toFixed(1).replace('.', ','));
  const hasCda = $derived(report.rows.some((x) => cda[x.segment.id] != null));
  const r = $derived(report);
  const first = $derived(r.rows[0]);
  const pct = (x: number | null) => (x === null ? '–' : `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)} %`);
  const maxW = $derived(Math.max(1, ...r.rows.map((x) => x.avgW ?? 0)));
  const hasW = $derived(r.rows.some((x) => x.avgW !== null));
  const hasHr = $derived(r.rows.some((x) => x.avgHr !== null));
  const has100 = $derived(r.rows.some((x) => x.best100 !== null));
  const s2 = (x: number) => x.toFixed(2);
</script>

{#snippet spark(x: (typeof r.rows)[number])}
  {@const ts = x.lapRows.map((l) => l.time)}
  {@const lo = Math.min(...ts)}
  {@const hi = Math.max(...ts)}
  {@const span = Math.max(0.3, hi - lo)}
  <!-- Rundetidene som stolper: høyere = tregere runde. Jevne stolper = jevnt drag. -->
  <svg class="spark" viewBox="0 0 {ts.length * 6} 18" width={ts.length * 6} height="18" role="img" aria-label="Rundetider fra {lo.toFixed(2)} til {hi.toFixed(2)} s">
    {#each ts as t, i (i)}
      {@const h = 3 + ((t - lo) / span) * 15}
      <rect x={i * 6 + 0.5} y={18 - h} width="4" height={h} rx="1" class:fast={t === lo}><title>Runde {i + 1}: {t.toFixed(2)} s</title></rect>
    {/each}
  </svg>
{/snippet}

<section class="panel">
  <header><h3>Intervaller ({r.rows.length})</h3></header>
  <div class="tablewrap">
    <table>
      <thead>
        <tr>
          <th>Drag</th><th>Varighet</th><th>Runder</th>
          {#if hasW}<th>Snittwatt</th><th class="barcol" aria-label="Watt i forhold til beste"></th><th title="Første hele runde etter akselerasjonen → siste runde">Watt inn → ut</th>{/if}
          {#if speed}<th>km/t</th>{/if}{#if has100}<th title="Beste halve runde (start/mål til 100 m-streken, eller tilbake), regnet fra sykkeldata. Hold over for alle.">Beste 100 m</th>{/if}<th title="Variasjon i rundetid">Jevnhet</th><th class="sparkcol" aria-label="Rundetidene"></th><th title="Fart, siste mot første tredjedel">Fall i draget</th>
          {#if hasW}<th title="Snittwatt i forhold til første drag">Mot første</th>{/if}
          {#if hasHr}<th>Puls</th><th title="Snitt 10 s før start → siste 10 s">Puls inn → ut</th>{/if}
          {#if hasWbal}<th title="Anaerob reserve ved start → ved slutt av draget (kJ)">W′bal inn → ut</th>{/if}
          {#if hasCda}<th title="Luftmotstand × frontareal, median av de jevne rundene etter akselerasjonen">CdA</th>{/if}
          <th>Pause før</th><th></th>
        </tr>
      </thead>
      <tbody>
        {#each r.rows as x}
          <tr>
            <td>{segmentLabel(x.segment)}</td>
            <td>{fmtTime(x.duration)}</td>
            <td>{x.laps || '–'}</td>
            {#if hasW}
              <td>{x.avgW === null ? '–' : Math.round(x.avgW)}</td>
              <td class="barcol"><span class="bar" style:width="{((x.avgW ?? 0) / maxW) * 100}%"></span></td>
              <td>{x.wIn === null ? '–' : Math.round(x.wIn)} → {x.wOut === null ? '–' : Math.round(x.wOut)}</td>
            {/if}
            {#if speed}<td>{x.kmh.toFixed(1)}</td>{/if}
            {#if has100}<td title={x.split100 ? `Alle 100 m: ${x.split100.map(s2).join(' · ')}` : ''}>{x.best100 === null ? '–' : s2(x.best100)}</td>{/if}
            <td>{x.lapCv.toFixed(1)} %</td>
            <td class="sparkcol">{@render spark(x)}</td>
            <td title={x.laps ? 'Fart, siste mot første tredjedel' : 'Watt, siste mot første tredjedel (uten bane)'}>{x.laps ? pct(x.fadeKmh) : pct(x.fadeW)}</td>
            {#if hasW}<td>{first.avgW && x.avgW ? pct(((x.avgW - first.avgW) / first.avgW) * 100) : '–'}</td>{/if}
            {#if hasHr}<td>{x.avgHr === null ? '–' : Math.round(x.avgHr)}</td><td>{x.hrStart === null ? '–' : Math.round(x.hrStart)} → {x.hrEnd === null ? '–' : Math.round(x.hrEnd)}</td>{/if}
            {#if hasWbal}<td>{kj(wbal[x.segment.id]?.[0])} → {kj(wbal[x.segment.id]?.[1])}</td>{/if}
            {#if hasCda}<td>{cda[x.segment.id] != null ? cda[x.segment.id]!.toFixed(3).replace('.', ',') : '–'}</td>{/if}
            <td>{x.restBefore === null ? '–' : fmtTime(x.restBefore)}</td>
            <td>{#if onjump && x.laps}<button onclick={() => onjump(x.segment)}>Vis</button>{/if}{#if onremove}<button onclick={() => onremove(x.segment)} title="Ta ut av serien">Ta ut</button>{/if}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  {#if r.checks.length}
    <h4>Vurdering</h4>
    <p class="muted">Jevn fordeling innen hvert drag og lite fall fra første til siste drag er som regel tegn på god disponering. Tersklene er tommelfingerregler.</p>
    <Checks checks={r.checks} />
  {/if}
</section>

<style>
  .panel { border: 1px solid var(--grid); border-radius: 10px; padding: 14px 16px; }
  h3 { margin: 0; font-size: 16px; }
  h4 { margin: 14px 0 4px; font-size: 13px; }
  .tablewrap { overflow-x: auto; margin-top: 8px; }
  table { border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; width: 100%; }
  th { text-align: right; font-weight: 600; padding: 4px 8px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  td { text-align: right; padding: 4px 8px; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  .barcol { width: 90px; text-align: left; }
  .bar { display: block; height: 8px; border-radius: 0 4px 4px 0; background: var(--series-7); }
  .sparkcol { text-align: left; }
  .spark { display: block; }
  .spark rect { fill: var(--text-secondary); opacity: 0.6; }
  .spark rect.fast { fill: var(--brand-cyan); opacity: 1; }
  .muted { color: var(--text-secondary); font-size: 12px; margin: 6px 0; }
  button { padding: 2px 8px; }
  button + button { margin-left: 4px; }
</style>
