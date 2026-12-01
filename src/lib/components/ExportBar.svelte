<script lang="ts">
  import { pngOf, pdfOf, deliver, fileName } from '../exporter';
  /**
   * Knapper for å laste ned eller dele en del av rapporten. target gir elementet(e) som skal med.
   * kind: png for én graf, pdf for en del eller hele rapporten. Knappene selv kommer ikke med (noexp).
   */
  let { target, name, kind = 'png', label = '' }: {
    target: () => HTMLElement[]; name: string; kind?: 'png' | 'pdf'; label?: string;
  } = $props();
  let busy = $state(false), note = $state('');
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  async function go(share: boolean) {
    if (busy) return;
    busy = true; note = '';
    try {
      const els = target();
      const blob = kind === 'png' ? await pngOf(els[0], name) : await pdfOf(els, name);
      const r = await deliver(blob, `${fileName(name)}.${kind}`, share);
      note = r === 'shared' ? 'Delt' : r === 'saved' ? 'Lagret' : '';
    } catch (e) {
      note = 'Feil: ' + (e instanceof Error ? e.message : String(e));
    } finally {
      busy = false;
      if (note) setTimeout(() => (note = ''), 2500);
    }
  }
</script>

<div class="xbar noexp" role="group" aria-label="Last ned eller del {name}">
  {#if label}<span class="lab">{label}</span>{/if}
  <button onclick={() => go(false)} disabled={busy} title="Last ned som {kind.toUpperCase()}">
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10" /></svg>{kind.toUpperCase()}
  </button>
  {#if canShare}
    <button onclick={() => go(true)} disabled={busy} title="Del">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 10V2M5 4.5 8 1.5l3 3M4 7H3v7h10V7h-1" /></svg>Del
    </button>
  {/if}
  {#if busy}<span class="note">Lager {kind.toUpperCase()} …</span>{:else if note}<span class="note" role="status">{note}</span>{/if}
</div>

<style>
  .xbar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .lab { font-size: 13px; color: var(--text-secondary); margin-right: 2px; }
  button { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; font-size: 13px; border-radius: 8px; }
  svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .note { font-size: 12px; color: var(--text-secondary); }
</style>
