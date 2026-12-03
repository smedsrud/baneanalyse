<script lang="ts">
  /** Merkelapp på et funn: taktikk (krefter feil sted, plassering i banen) eller krefter (for lite brukt). */
  import { CAUSE_LABEL, type Cause } from '../analysis';
  let { cause, dark = false }: { cause: Cause; dark?: boolean } = $props();
  const l = $derived(CAUSE_LABEL[cause]);
</script>

<span class="ct" class:tak={l.kind === 'Taktikk'} class:kr={l.kind === 'Krefter'} class:dark title={`${l.kind}: ${l.what}`}>
  {#if l.kind === 'Taktikk'}
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="3.5" cy="12.5" r="1.8" /><circle cx="12.5" cy="3.5" r="1.8" /><path d="M5 12.5h3.5a2.5 2.5 0 0 0 0-5h-1a2.5 2.5 0 0 1 0-5H11" /></svg>
  {:else}
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="1.5" y="4.5" width="11" height="7" rx="1.5" /><path d="M14.5 7v2" /><path class="lvl" d="M3.5 6.5v3" /></svg>
  {/if}
  <b>{l.kind}</b><span>{l.what}</span>
</span>

<style>
  .ct { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px 1px 5px; border-radius: 999px; font-size: 11px; line-height: 1.5; white-space: nowrap; vertical-align: middle;
    border: 1px solid var(--c); color: var(--text-primary); background: color-mix(in srgb, var(--c) 12%, transparent); }
  .ct.dark { color: var(--brand-cream); }
  .tak { --c: var(--brand-cyan); }
  .kr { --c: var(--brand-red); }
  .ct b { font-weight: 700; }
  .ct span { color: var(--text-secondary); }
  .ct.dark span { color: color-mix(in srgb, var(--brand-cream) 75%, transparent); }
  svg { fill: none; stroke: var(--c); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; flex: none; }
  .lvl { stroke-width: 2.2; }
</style>
