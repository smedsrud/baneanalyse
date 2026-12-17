<script lang="ts">
  /** Siden for et eget drag (et felt du har merket selv): navn, nøkkeltall, grafen og redigering av lengden. */
  import type { Snippet } from 'svelte';
  import type { Mark } from '../choices.svelte';
  import type { TrackConfig } from '../track';
  import { fmtTime } from '../model';
  import DayChart, { type DayBlock, type DayLine } from './DayChart.svelte';
  import Roll from './Roll.svelte';
  import TrackPlay from './TrackPlay.svelte';

  let { m, st, lr, chart, hrMax, track, fav, editLen = $bindable(), onrename, onplay, ontogglefav, ondelete, adj, note, star }: {
    m: Mark;
    /** Tall for feltet (watt, fart, energi, puls), null uten data. */
    st: { avgW: number | null; maxW: number | null; kmh: number | null; km: number | null; kj: number | null; wkj: number | null; hr: number | null } | null;
    /** Runder i feltet, som tekst. */
    lr: string | null;
    chart: { blocks: DayBlock[]; lines: DayLine[]; posAt: (i: number, t: number) => number | null };
    hrMax: number | null;
    track: TrackConfig;
    fav: boolean;
    editLen: boolean;
    onrename: () => void; onplay: () => void; ontogglefav: () => void; ondelete: () => void;
    /** Flytt start (a) eller slutt (b) en runde eller ett sekund. */
    adj: (edge: 'a' | 'b', kind: 'lap' | 'sec', dir: -1 | 1) => void;
    note: Snippet<[string]>;
    star: Snippet<[boolean, () => void]>;
  } = $props();
</script>

<div class="hub own">
  <div class="hubtop">
    <h1 class="hubh"><button class="hubname" onclick={onrename} title="Endre navn">{m.label}</button></h1>
    <button class="hubbtn" onclick={onplay} aria-label="Spill av på banen" title="Spill av på banen"><TrackPlay size={26} /></button>
    {@render star(fav, ontogglefav)}
    <button class="hubbtn" onclick={ondelete} aria-label="Slett" title="Slett">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
    </button>
  </div>
  {@render note(m.id)}
  <div class="kpis">
    <div><span>Tid</span><b>{fmtTime(m.b - m.a)}</b>{#if lr}<small>{lr}</small>{/if}</div>
    {#if st?.avgW != null}<div><span>Snittwatt</span><b><Roll value={st.avgW} /></b><small>W, topp {Math.round(st.maxW ?? 0)}</small></div>{/if}
    {#if st?.kmh != null}<div><span>Snittfart</span><b><Roll value={st.kmh} digits={1} /></b><small>km/t, {st.km?.toFixed(2)} km</small></div>{/if}
    {#if st?.kj != null}<div><span>Energi</span><b>{st.kj.toFixed(1)}</b><small>kJ, {st.wkj?.toFixed(1) ?? '–'} over terskel</small></div>{/if}
    {#if st?.hr != null}<div><span>Puls</span><b>{Math.round(st.hr)}</b><small>bpm{hrMax ? `, ${Math.round((100 * st.hr) / hrMax)} % av maks` : ''}</small></div>{/if}
  </div>
  <div class="segwrap" class:editing={editLen}>
    {#if editLen}
      <div class="lenb">
        <button onclick={() => adj('a', 'lap', -1)}>Legg til runde</button>
        <button onclick={() => adj('a', 'sec', -1)}>Legg til 1 s</button>
        <button onclick={() => adj('a', 'sec', 1)}>Fjern 1 s</button>
        <button onclick={() => adj('a', 'lap', 1)}>Fjern runde</button>
      </div>
    {/if}
    <div class="segchart">
      <DayChart blocks={chart.blocks} lines={chart.lines} segs={[]} {hrMax} wholeLabel="Vis hele segmentet" {track}
        posAt={chart.posAt}>
        {#snippet links()}<button type="button" class="lnk" onclick={() => (editLen = !editLen)}>{editLen ? 'Ferdig' : 'Rediger lengde på segment'}</button>{/snippet}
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
</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .hubname { all: unset; cursor: pointer; border-radius: 6px; }
  .hubname:hover { text-decoration: underline; text-decoration-color: var(--grid-strong); text-underline-offset: 6px; }
  .hubname:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
  .hub.own .kpis { margin-top: 14px; }
  .segwrap { display: flex; align-items: center; gap: 12px; }
  .segchart { flex: 1; min-width: 0; }
  .lenb { flex: none; display: flex; flex-direction: column; gap: 6px; }
  .lenb button { padding: 6px 10px; border-radius: 8px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-size: 12px; white-space: nowrap; cursor: pointer; }
  .lenb button:hover { border-color: var(--text-secondary); }
  .lenb button:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 1px; }
  .hubbtn { display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 1.5px dashed var(--grid-strong);
    background: transparent; color: var(--text-primary); cursor: pointer; }
  .hubbtn svg { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
  .hubbtn:hover { border-color: var(--brand-cyan); color: var(--brand-cyan); }
  .hubbtn:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
</style>
