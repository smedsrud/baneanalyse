<script lang="ts">
  import { Detent } from 'svelte-detent';
  /**
   * Liggende hjulvelger for tall (svelte-detent): dra, kast eller bruk piltastene. Klikker på plass.
   */
  let { value = $bindable(), min, max, step = 1, digits = 0, unit = '', label }: {
    value: number; min: number; max: number; step?: number; digits?: number; unit?: string; label: string;
  } = $props();
  const items = $derived(Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => +(min + i * step).toFixed(digits)));
  /** Nærmeste verdi i lista, så hjulet alltid står på et hakk. */
  const snapped = $derived(items.reduce((a, b) => (Math.abs(b - value) < Math.abs(a - value) ? b : a), items[0]));
</script>

<div class="wheel">
  <Detent {items} value={snapped} onChange={(v: number) => (value = v)} orientation="horizontal" visibleCount={7} itemHeight={54} height={44} width="100%" {label} preset="ios">
    {#snippet item(v: number, { selected })}<span class="n" class:sel={selected}>{v.toFixed(digits)}</span>{/snippet}
  </Detent>
  {#if unit}<span class="unit">{unit}</span>{/if}
</div>

<style>
  .wheel { display: flex; align-items: center; gap: 8px; width: min(100%, 380px); }
  .wheel :global([role='listbox']), .wheel > :global(:first-child) { flex: 1; min-width: 0; }
  .n { font-variant-numeric: tabular-nums; font-size: 15px; color: var(--text-secondary); }
  .n.sel { color: var(--text-primary); font-weight: 700; font-size: 17px; }
  .unit { flex: none; font-size: 13px; color: var(--text-secondary); min-width: 2em; }
</style>
