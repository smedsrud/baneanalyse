<script lang="ts">
  /**
   * Favorittene: F200 (tabell), intervallserier (tabell) og de andre typene (lister). Brukes på favorittsiden (page:
   * med tall og sammenligning av F200) og i feeden gruppert etter favoritter.
   */
  import { favStore } from '../favs.svelte';
  import { favKey, favSeriesKey, type FavF200, type FavSeries } from '../favorites';
  import { fmtLap } from '../model';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import FavCompare from './FavCompare.svelte';
  let { page = false, f200Only = false, curSid, dayName, where, open }: {
    page?: boolean;
    /** Bare F200-tabellen (på F200-siden i en trening). */
    f200Only?: boolean;
    curSid: string | null;
    dayName: (ms: number) => string;
    /** Stedet for en trening (banenavn). */
    where: (sid: string, noTrack: boolean) => string;
    /** Åpne en lenke i en trening. */
    open: (sid: string, href: string) => void;
  } = $props();

  const favs = $derived(favStore.list.filter((f) => f.kind === 'f200' && f.f200).map((f): FavF200 => ({ sid: f.sid, segId: f.id, dayMs: f.dayMs, label: f.label, ...f.f200! })));
  const favSeries = $derived(favStore.list.filter((f) => f.kind === 'serie' && f.series).map((f): FavSeries => ({ sid: f.sid, seriesId: f.id, dayMs: f.dayMs, label: f.label, ...f.series! })));
  const favAny = $derived(favStore.list.filter((f) => f.kind !== 'f200' && f.kind !== 'serie'));
  /** Favoritten du er i ferd med å fjerne (spør først). */
  let del = $state<{ sid: string; id: string; title: string } | null>(null);
  const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
</script>

{#snippet starBtn(sid: string, id: string, title: string)}
  <td class="favc"><button class="favb on" onclick={(e) => { e.stopPropagation(); del = { sid, id, title }; }} aria-label="Fjern som favoritt" title="Fjern som favoritt"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg></button></td>
{/snippet}

{#snippet seriesTable()}
  <h2 class="favh">Intervallserier</h2>
  <div class="tw">
    <table>
      <thead><tr><th>Dag</th><th>Serie</th><th>Bane</th><th>Snittwatt</th><th>Siste mot første</th><th>Watt inn → ut</th><th>Puls inn → ut</th><th></th></tr></thead>
      <tbody>
        {#each [...favSeries].sort((a, b) => b.dayMs - a.dayMs) as f (favSeriesKey(f))}
          <tr onclick={() => open(f.sid, `#/serie/${encodeURIComponent(f.seriesId)}`)}>
            <td>{dayName(f.dayMs)}</td><td>{f.label}</td><td>{where(f.sid, !!f.noTrack)}</td>
            <td>{f.avgW !== null ? Math.round(f.avgW) : '–'}</td>
            <td>{f.dropW !== null ? `${f.dropW >= 0 ? '+' : '−'}${Math.abs(f.dropW).toFixed(1)} %` : '–'}</td>
            <td>{avg(f.rows.map((x) => x.wIn)) ?? '–'} → {avg(f.rows.map((x) => x.wOut)) ?? '–'}</td><td>{avg(f.rows.map((x) => x.hrIn)) ?? '–'} → {avg(f.rows.map((x) => x.hrOut)) ?? '–'}</td>
            {@render starBtn(f.sid, f.seriesId, `${f.label} ${dayName(f.dayMs)}`)}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

{#snippet f200Table()}
  <div class="tw">
    <table>
      <thead><tr><th>Dag</th><th>F200</th><th>Tid</th><th>km/t</th><th>Utførelse</th><th>Toppfart</th><th>Toppwatt</th><th>Gir</th><th></th></tr></thead>
      <tbody>
        {#each [...favs].sort((a, b) => a.lapTime - b.lapTime) as f (favKey(f))}
          <tr class:cur={f.sid === curSid} onclick={() => open(f.sid, `#/f200/${encodeURIComponent(f.segId)}`)}>
            <td>{dayName(f.dayMs)}</td><td>{f.label}</td><td>{fmtLap(f.lapTime)}</td><td>{f.kmh.toFixed(1)}</td>
            <td>{f.score ?? '–'}{f.score !== null ? ' %' : ''}</td><td>{f.topKmh?.toFixed(1) ?? '–'}</td><td>{f.peakW !== null ? Math.round(f.peakW) : '–'}</td>
            <td>{f.teeth ?? (f.gearInches ? `${f.gearInches.toFixed(1)} in` : '–')}</td>
            {@render starBtn(f.sid, f.segId, `${f.label} ${dayName(f.dayMs)}`)}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

{#snippet anyLists()}
  {#each [['tt', 'Tempoløp'], ['drag', 'Drag'], ['own', 'Egne drag'], ['ritt', 'Ritt']] as [k, title] (k)}
    {@const list = favAny.filter((f) => f.kind === k).sort((a, b) => b.dayMs - a.dayMs)}
    {#if list.length}
      <h2 class="favh">{title}</h2>
      <ul class="favany">
        {#each list as f (f.sid + f.id)}<li><button class="lnk" onclick={() => open(f.sid, f.href)}>{f.label}</button><span>{f.now}</span><small>{dayName(f.dayMs)}</small></li>{/each}
      </ul>
    {/if}
  {/each}
{/snippet}

{#if page}
  {#if favSeries.length}{@render seriesTable()}{/if}
  {@render anyLists()}
  {#if favs.length}
    {@const days = new Set(favs.map((f) => f.sid)).size}
    <h2 class="favh">F200</h2>
    <div class="kpis">
      <div><span>F200</span><b>{favs.length}</b><small>{days} {days === 1 ? 'dag' : 'dager'}</small></div>
      <div><span>Beste tid</span><b>{fmtLap(Math.min(...favs.map((f) => f.lapTime)))}</b><small>s</small></div>
      {#if favs.some((f) => f.score !== null)}<div><span>Beste utførelse</span><b>{Math.max(...favs.map((f) => f.score ?? 0))}</b><small>% av ideell innsats</small></div>{/if}
    </div>
    <FavCompare {favs} dayLabel={dayName} />
    {@render f200Table()}
  {/if}
{:else}
  {#if favs.length}{@render f200Table()}{/if}
  {#if !f200Only}
    {#if favSeries.length}{@render seriesTable()}{/if}
    {@render anyLists()}
  {/if}
{/if}

{#if del}
  {@const d = del}
  <ConfirmDialog title="Fjerne {d.title} fra favoritter?" ok="Fjern" onok={() => { favStore.remove(d.sid, d.id); del = null; }} oncancel={() => (del = null)} />
{/if}

<style>
  table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  th { position: sticky; top: 0; background: var(--surface-1); text-align: right; font-weight: 600; padding: 6px 10px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  td { text-align: right; padding: 4px 10px; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  tbody tr { cursor: pointer; }
  tbody tr:hover { background: var(--surface-2); }
  tr.cur { background: var(--highlight); }
  .favany { list-style: none; margin: 0 0 14px; padding: 0; }
  .favany li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 14px; padding: 8px 0; border-bottom: 1px solid var(--grid); }
  .favany span { font-variant-numeric: tabular-nums; }
  .favany small { color: var(--text-secondary); margin-left: auto; }
  .favc { width: 28px; padding-right: 0; }
  .favb { padding: 2px; border: 0; background: none; color: var(--text-secondary); line-height: 0; cursor: pointer; }
  .favb:hover { color: var(--text-primary); background: none; }
  .favb svg { fill: currentColor; stroke: currentColor; stroke-width: 1.7; stroke-linejoin: round; }
  .favb.on { color: var(--brand-yellow); }
</style>
