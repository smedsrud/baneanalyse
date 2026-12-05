<script lang="ts">
  /**
   * Nedlasting av FIT-fil for opplasting (Strava m.fl.), i to varianter med samme data (watt, kadens, puls, fart,
   * distanse og runder): uten GPS, eller med GPS-punkter regnet ut fra banen. Begge er merket som banesykling
   * (ikke innendørs: det betyr rulle hos Strava). Uten GPS blir det ikke kart eller segmenter.
   */
  import { gpsPrefs } from '../gpsprefs.svelte';
  let { label, sub = '', onclick, showCut = false }: { label: string; sub?: string; onclick: (kind: 'nogps' | 'gps') => void; showCut?: boolean } = $props();
</script>

<div class="gps">
  <p class="gh"><b>{label}</b>{#if sub}<small>{sub}</small>{/if}</p>
  <div class="gbtns">
    <button class="gbtn" onclick={() => onclick('nogps')}>
      <span class="gi" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" /></svg></span>
      <span class="gt"><b>FIT uten GPS</b><small>All data, uten kart. Ingen segmenter.</small></span>
    </button>
    <button class="gbtn" onclick={() => onclick('gps')}>
      <span class="gi gpsi" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></svg></span>
      <span class="gt"><b>FIT med GPS</b><small>All data, med kartspor fra banen.</small></span>
    </button>
  </div>
  <div class="gopts">
    <label><input type="checkbox" bind:checked={gpsPrefs.follow} /> GPS: følg linja du lå på</label>
    {#if showCut}<label><input type="checkbox" bind:checked={gpsPrefs.cut} /> Klipp bort pauser</label>{/if}
  </div>
</div>

<style>
  .gps { margin-top: 14px; }
  .gh { display: flex; flex-direction: column; gap: 2px; margin: 0 4px 8px; }
  .gh b { font-size: 15px; font-weight: 700; }
  .gh small { font-size: 13px; color: var(--text-secondary); }
  .gbtns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 8px; }
  .gbtn { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; padding: 10px 14px; border-radius: 16px; border: 1px solid var(--grid-strong); background: var(--surface-1); }
  .gbtn:hover { transform: translateY(-1px); }
  .gi { flex: none; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--brand-red); color: #fff; }
  .gi.gpsi { background: var(--brand-cyan); color: var(--brand-ink); }
  .gi svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .gt { display: flex; flex-direction: column; gap: 2px; }
  .gt b { font-size: 14px; font-weight: 700; }
  .gt small { font-size: 12.5px; color: var(--text-secondary); }
  .gopts { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 8px 4px 0; font-size: 13px; color: var(--text-secondary); }
  .gopts label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
</style>
