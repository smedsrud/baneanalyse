<script lang="ts">
  import { DetentNumber } from 'svelte-detent';
  import { onMount, untrack } from 'svelte';
  /**
   * Tall som ruller som et telleverk (svelte-detent). Ruller fra 0 til verdien når det vises første gang,
   * og videre når verdien endres. intro = false: bare ved endringer.
   */
  let { value, digits = 0, intro = true, ms = 1100 }: { value: number | null | undefined; digits?: number; intro?: boolean; ms?: number } = $props();
  let shown = $state(untrack(() => (intro ? 0 : value ?? 0)));
  let ready = $state(false);
  onMount(() => {
    if (!intro) { ready = true; return; }
    // Vent en ramme, så telleverket rekker å tegne 0 før det ruller
    const id = requestAnimationFrame(() => (ready = true));
    return () => cancelAnimationFrame(id);
  });
  $effect(() => { if (ready && value != null && Number.isFinite(value)) shown = value; });
  const format = $derived({ minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
</script>

{#if value == null || !Number.isFinite(value)}–{:else}<DetentNumber value={ready || !intro ? shown : 0} locales="en-US" {format} snapDuration={ms} />{/if}
