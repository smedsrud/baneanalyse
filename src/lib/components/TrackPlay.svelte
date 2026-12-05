<script lang="ts">
  /** Felles ikon for «spill av treningen på banen»: banen i miniatyr (ovalen med svart strek og målstrek) med play-tegn inni. */
  let { size = 24 }: { size?: number } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" class="tplay">
  <rect class="deck" x="1.5" y="5" width="21" height="14" rx="7" />
  <rect class="line" x="4.4" y="7.9" width="15.2" height="8.2" rx="4.1" />
  <path class="fin" d="M15.5 16.1v3.1" />
  <path class="tri" d="M10.2 9.4v5.2l4.4-2.6z" />
</svg>

<style>
  .tplay { display: block; flex: none; }
  .deck { fill: none; stroke: currentColor; stroke-width: 2.2; }
  .fin { stroke: currentColor; stroke-width: 1.6; }
  .line { fill: none; stroke: currentColor; stroke-width: 1; opacity: 0.45; }
  .tri { fill: currentColor; stroke: currentColor; stroke-width: 0.8; stroke-linejoin: round; }
</style>
