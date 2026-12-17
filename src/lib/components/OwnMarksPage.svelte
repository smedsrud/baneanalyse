<script lang="ts">
  /** Egne drag i en trening: et kort per felt du har merket selv. */
  import type { Mark } from '../choices.svelte';
  import { fmtTime } from '../model';

  let { ownMarks, markStats, nav }: {
    ownMarks: Mark[];
    /** Snittwatt og fart for et felt (null uten data). */
    markStats: (block: number, a: number, b: number) => { avgW: number | null; kmh: number | null } | null;
    nav: (href: string) => void;
  } = $props();
</script>

<section class="group">
  <div class="cards">
    {#each ownMarks as m (m.id)}
      {@const st = markStats(m.block, m.a, m.b)}
      <button class="card" onclick={() => nav(`#/merket/${encodeURIComponent(m.id)}`)}>
        <span class="ct">{m.label}</span>
        <span class="big">{fmtTime(m.b - m.a)}</span>
        <span class="sub">{st?.avgW != null ? `${Math.round(st.avgW)} W · ` : ''}{st?.kmh != null ? `${st.kmh.toFixed(1)} km/t · ` : ''}Bolk {m.block + 1}</span>
        <span class="go" aria-hidden="true">›</span>
      </button>
    {/each}
  </div>
</section>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  /* Første gruppe på kategorisiden uten luft over (siden rundt ligger i App). */
  :global(.screen.cat) .group:first-child { margin-top: 0; }
  .group { margin-top: 22px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: 10px; }
  .card { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; padding: 14px 40px 14px 16px; border-radius: 14px;
    border: 1px solid var(--grid); background: var(--surface-1); transition: transform 0.15s ease, box-shadow 0.15s ease; }
  .card:hover { background: var(--surface-1); transform: translateY(-2px); box-shadow: 0 6px 18px rgb(0 0 0 / 0.12); }
  .card .ct { font-size: 13px; font-weight: 600; color: var(--text-secondary); display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .card .big { font-size: 30px; font-weight: 800; font-style: italic; font-variant-numeric: tabular-nums; line-height: 1.15; }
  .card .sub { font-size: 13px; display: inline-flex; gap: 5px; align-items: center; flex-wrap: wrap; }
  .card .go { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); font-size: 22px; color: var(--text-secondary); }
  @media (prefers-reduced-motion: reduce) { .card { transition: none; } .card:hover { transform: none; } }
</style>
