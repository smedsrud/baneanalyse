<script lang="ts">
  import type { Score } from '../analysis';
  let { scores }: { scores: Score[] } = $props();
</script>

<ul class="bars">
  {#each scores as s (s.key)}
    <li title={s.note}>
      <div class="top"><span class="lab">{s.label}</span><b>{s.value}</b></div>
      <div class="track" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow={s.value} aria-label={s.label}>
        <span class="fill" style:width="{s.value}%"></span>
      </div>
      <div class="sub">Deg: {s.actual} · Estimert maks: {s.perfect}</div>
    </li>
  {/each}
</ul>

<style>
  .bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .top { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; }
  .top b { font-variant-numeric: tabular-nums; font-size: 14px; }
  .track { position: relative; height: 10px; border-radius: 5px; background: var(--grid); margin: 3px 0; }
  .fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 5px; background: var(--series-1); }
  .sub { font-size: 12px; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
</style>
