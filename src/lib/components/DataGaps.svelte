<script lang="ts">
  /** Hva som mangler i dataene for treningen, og hva det betyr. Ingenting vises når alt er der. */
  import type { DataGap } from '../gaps';
  let { gaps }: { gaps: DataGap[] } = $props();
</script>

{#if gaps.length}
  <div class="gaps" role="status">
    <b>Mangler i dataene</b>
    <ul>{#each gaps as g (g.key)}<li>{g.text}</li>{/each}</ul>
  </div>
{/if}

<style>
  .gaps { margin: 12px 0; padding: 10px 12px; border-radius: 8px; background: var(--surface-2); border-left: 3px solid var(--status-warn); font-size: 14px; }
  .gaps ul { margin: 4px 0 0; padding-left: 18px; }
</style>
