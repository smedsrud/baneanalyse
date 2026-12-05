<script lang="ts">
  import { gpsPrefs } from '../gpsprefs.svelte';
  let { label, sub = '', onclick, showCut = false }: { label: string; sub?: string; onclick: (fmt: 'fit' | 'gpx') => void; showCut?: boolean } = $props();
</script>

<div class="gps">
  <button class="gbtn" onclick={() => onclick(gpsPrefs.format)}>
    <span class="gi" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" /></svg></span>
    <span class="gt"><b>{label}</b>{#if sub}<small>{sub}</small>{/if}</span>
  </button>
  <div class="gopts">
    <label>Filtype <select bind:value={gpsPrefs.format}><option value="fit">FIT</option><option value="gpx">GPX (glatt spor)</option></select></label>
    {#if gpsPrefs.format === 'gpx'}<label>Watt, kadens, puls <select bind:value={gpsPrefs.sensors}><option value="first">første punkt i sekundet</option><option value="all">alle punkter</option><option value="split">watt delt på punktene</option></select></label>{/if}
    <label><input type="checkbox" bind:checked={gpsPrefs.follow} /> Følg linja du lå på</label>
    {#if showCut}<label><input type="checkbox" bind:checked={gpsPrefs.cut} /> Klipp bort pauser</label>{/if}
  </div>
</div>

<style>
  .gps { margin-top: 14px; }
  .gbtn { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; padding: 12px 16px; border-radius: 16px; border: 1px solid var(--grid-strong); background: var(--surface-1); }
  .gbtn:hover { transform: translateY(-1px); }
  .gi { flex: none; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: var(--brand-red); color: #fff; }
  .gi svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .gt { display: flex; flex-direction: column; gap: 2px; }
  .gt b { font-size: 15px; font-weight: 700; }
  .gt small { font-size: 13px; color: var(--text-secondary); }
  .gopts { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 8px 4px 0; font-size: 13px; color: var(--text-secondary); }
  .gopts label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
</style>
