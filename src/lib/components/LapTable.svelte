<script lang="ts">
  import type { IntervalRow } from '../analysis';
  /** Rundene i et intervall: rundetid, fart, begge 100 m, watt, kadens og puls. Raskeste runde og 100 m er uthevet. */
  let { row }: { row: IntervalRow } = $props();
  const L = $derived(row.lapRows);
  const has100 = $derived(L.some((x) => x.h1 !== null));
  const hasW = $derived(L.some((x) => x.avgW !== null));
  const hasCad = $derived(L.some((x) => x.cad !== null));
  const hasHr = $derived(L.some((x) => x.hr !== null));
  const bestLap = $derived(Math.min(...L.map((x) => x.time)));
  const best100 = $derived(row.best100);
  const s2 = (x: number | null) => (x === null ? '–' : x.toFixed(2));
  const r0 = (x: number | null) => (x === null ? '–' : Math.round(x).toString());
</script>

<section class="laps">
  <h3>Rundene</h3>
  <div class="tablewrap">
    <table>
      <thead>
        <tr>
          <th>Runde</th><th>Tid</th><th>km/t</th>
          {#if has100}<th title="Start/mål til 100 m-streken{row.measured100 ? ', målt av tidtakingen' : ', regnet fra sykkeldata'}">0–100 m</th><th title="100 m-streken til start/mål{row.measured100 ? ', målt av tidtakingen' : ', regnet fra sykkeldata'}">100–200 m</th>{/if}
          {#if hasW}<th>Watt</th>{/if}
          {#if hasCad}<th>Kadens</th>{/if}
          {#if hasHr}<th>Puls</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each L as x (x.n)}
          <tr>
            <td>{x.n}</td>
            <td class:best={x.time === bestLap}>{x.time.toFixed(2)}</td>
            <td>{x.kmh.toFixed(1)}</td>
            {#if has100}<td class:best={x.h1 === best100}>{s2(x.h1)}</td><td class:best={x.h2 === best100}>{s2(x.h2)}</td>{/if}
            {#if hasW}<td>{r0(x.avgW)}</td>{/if}
            {#if hasCad}<td>{r0(x.cad)}</td>{/if}
            {#if hasHr}<td>{r0(x.hr)}</td>{/if}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p class="muted">Uthevet: raskeste runde og raskeste 100 m. {row.measured100 ? 'Rundetiden og 100 m-tidene er målt av tidtakingen.' : 'Rundetiden er fra tidtakingen; 100 m-tidene er delt opp med distansen fra sykkeldataene, og forutsetter samme høyde hele runden.'}</p>
</section>

<style>
  .laps { margin: 18px 0; }
  h3 { margin: 0 0 6px; font-size: 16px; }
  .tablewrap { overflow-x: auto; }
  table { border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums; width: 100%; }
  th { text-align: right; font-weight: 600; font-size: 12px; color: var(--text-secondary); padding: 6px 10px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  td { text-align: right; padding: 6px 10px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  td.best { font-weight: 800; box-shadow: inset 0 -3px 0 var(--brand-yellow); }
  .muted { color: var(--text-secondary); font-size: 12px; margin: 6px 0 0; }
</style>
