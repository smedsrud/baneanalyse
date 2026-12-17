<script lang="ts">
  /** Annet i en trening: sprinter og bolker uten F200 eller intervaller, som kort du kan spille av. */
  import type { Segment, SegmentType } from '../detect';
  import type { Block } from '../types';
  import { fmtClock, fmtTime } from '../model';
  import { segmentLabel, TYPE_LABEL } from '../detect';
  import Roll from './Roll.svelte';

  let { sprints, otherBlocks, blocks, blockTypes, onplay, onplayblock }: {
    sprints: Segment[];
    /** Bolkene som ikke har F200, intervaller eller tempo. */
    otherBlocks: number[];
    blocks: Block[];
    blockTypes: (i: number) => SegmentType[];
    onplay: (s: Segment) => void;
    onplayblock: (i: number) => void;
  } = $props();
</script>

<section class="group">
            <div class="cards">
    {#each sprints as s (s.id)}
      <button class="card sprint" onclick={() => onplay(s)}>
        <span class="ct">{segmentLabel(s)}</span>
        <span class="big">{fmtTime(s.t1 - s.t0)}</span>
        <span class="sub">Spill av på banen</span>
        <span class="go" aria-hidden="true">▶</span>
      </button>
    {/each}
    {#each otherBlocks as i}
      {@const b = blocks[i]}
      <button class="card block" onclick={() => onplayblock(i)}>
        <span class="ct">Bolk {i + 1} · {fmtClock(b.startMs)}</span>
        <span class="big"><Roll value={b.lapTimes.length} /><small> runder</small></span>
        <span class="sub">{blockTypes(i).length ? blockTypes(i).map((t) => TYPE_LABEL[t]).join(', ') : 'Rolig kjøring'}{#each blockTypes(i) as t}<i class="dot {t}"></i>{/each}</span>
        <span class="go" aria-hidden="true">▶</span>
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
  .card .big small { font-size: 14px; font-weight: 400; font-style: normal; color: var(--text-secondary); }
  .card .sub { font-size: 13px; display: inline-flex; gap: 5px; align-items: center; flex-wrap: wrap; }
  .card .go { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); font-size: 22px; color: var(--text-secondary); }
  @media (prefers-reduced-motion: reduce) { .card { transition: none; } .card:hover { transform: none; } }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--series-1); }
  .dot.f200 { background: var(--brand-red); }
  .dot.interval, .dot.tempo { background: var(--brand-cyan); }
  .dot.sprint { background: var(--series-7); }
  .t { flex: none; font-variant-numeric: tabular-nums; font-size: 14px; font-weight: 600; min-width: 52px; text-align: right; }
</style>
