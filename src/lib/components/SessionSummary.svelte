<script lang="ts">
  import type { SessionAnalysis } from '../session';
  let { data, onopen }: { data: SessionAnalysis; onopen: (id: string) => void } = $props();
  const nb = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
</script>

{#if data.series.length || (data.f200 && data.f200.n >= 2)}
  <section class="ss" aria-label="Treningen samlet">
    <h2>Treningen samlet</h2>

    {#each data.series as s (s.id)}
      {@const w = s.ws.filter((x) => x !== null) as number[]}
      {@const lo = w.length ? Math.min(...w) * 0.9 : 0}
      {@const hi = w.length ? Math.max(...w) : 1}
      <article class="card">
        <header><b>Serie: {s.title}</b>{#if s.avgW}<span class="muted">snitt {Math.round(s.avgW)} W {#if s.trendPct !== null} · siste mot første {s.trendPct >= 0 ? '+' : '−'}{nb(Math.abs(s.trendPct), 0)} %{/if}</span>{/if}</header>
        <div class="bars" role="img" aria-label="Snittwatt per intervall">
          {#each s.rows as r, i (r.segment.id)}
            {@const hot = s.notes.some((n) => n.at === i)}
            <button class="bar" class:hot onclick={() => onopen(r.segment.id)} title="Åpne intervall {i + 1}">
              <span class="col" style:height="{s.ws[i] !== null ? Math.max(6, (100 * (s.ws[i]! - lo)) / Math.max(1, hi - lo)) : 0}%"></span>
              <span class="v">{s.ws[i] !== null ? Math.round(s.ws[i]!) : '–'}</span>
              <span class="n">{i + 1}</span>
            </button>
          {/each}
        </div>
        <ul>{#each s.notes as n}<li class:hotli={n.at >= 0}>{n.text}</li>{/each}</ul>
      </article>
    {/each}

    {#if data.f200 && data.f200.n >= 2}
      <article class="card">
        <header><b>F200 samlet</b><span class="muted">{data.f200.n} løp</span></header>
        <div class="times">
          {#each data.f200.times as t (t.id)}<span><small>{t.label}</small>{nb(t.s)} s</span>{/each}
        </div>
        {#if data.f200.tally.length}
          <div class="tally" role="img" aria-label="Faser som tapte tid">
            {#each data.f200.tally as p (p.key)}
              <div class="trow"><span class="tl">{p.label}</span><span class="tb"><i style:width="{(100 * p.count) / data.f200.n}%"></i></span><span class="tc">{p.count} av {data.f200.n} · {nb(p.meanLoss)} s</span></div>
            {/each}
          </div>
        {/if}
        <ul>{#each data.f200.texts as t}<li>{t}</li>{/each}</ul>
      </article>
    {/if}

    {#if data.across.length}
      <article class="card"><header><b>På tvers av seriene</b></header><ul>{#each data.across as t}<li>{t}</li>{/each}</ul></article>
    {/if}
  </section>
{/if}

<style>
  .ss { display: flex; flex-direction: column; gap: 10px; margin: 18px 0 6px; }
  h2 { font-size: 15px; margin: 0; }
  .card { border: 1px solid var(--grid); background: var(--surface-1); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
  header { display: flex; flex-wrap: wrap; gap: 2px 12px; align-items: baseline; }
  .muted { color: var(--text-secondary); font-size: 13px; }
  .bars { display: flex; gap: 6px; align-items: flex-end; height: 96px; }
  .bar { flex: 1; min-width: 0; max-width: 64px; display: grid; grid-template-rows: 1fr auto auto; justify-items: center; align-items: end; height: 100%; padding: 0; border: 0; background: none; cursor: pointer; }
  .col { width: 100%; background: var(--series-1); opacity: 0.55; border-radius: 4px 4px 0 0; transition: opacity 0.15s; }
  .bar:hover .col, .bar.hot .col { opacity: 1; }
  .bar.hot .col { background: var(--status-warn); }
  .v { font-size: 11px; font-variant-numeric: tabular-nums; margin-top: 3px; }
  .n { font-size: 11px; color: var(--text-secondary); }
  ul { margin: 0; padding-left: 18px; font-size: 14px; line-height: 1.45; }
  li.hotli::marker { color: var(--status-warn); }
  .times { display: flex; flex-wrap: wrap; gap: 6px 16px; font-variant-numeric: tabular-nums; font-weight: 600; }
  .times small { display: block; font-weight: 400; color: var(--text-secondary); font-size: 11px; }
  .tally { display: grid; gap: 4px; }
  .trow { display: grid; grid-template-columns: 9em 1fr 9em; gap: 8px; align-items: center; font-size: 13px; }
  .tb { height: 8px; background: var(--surface-2); border-radius: 4px; overflow: hidden; }
  .tb i { display: block; height: 100%; background: var(--status-warn); }
  .tc { color: var(--text-secondary); font-size: 12px; text-align: right; }
  @media (prefers-reduced-motion: reduce) { .col { transition: none; } }
</style>
