<script lang="ts">
  /** Enkel bekreftelse (for eksempel før sletting): tittel, tekst og to knapper. Esc eller trykk utenfor avbryter. */
  let { title, text = '', ok = 'Slett', onok, oncancel }: { title: string; text?: string; ok?: string; onok: () => void; oncancel: () => void } = $props();
  let okBtn = $state<HTMLButtonElement>();
  $effect(() => { okBtn?.focus(); });
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') oncancel(); }} />
<div class="scrim" role="presentation" onclick={oncancel}></div>
<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="cdh" aria-describedby="cdt">
  <h2 id="cdh">{title}</h2>
  {#if text}<p id="cdt">{text}</p>{/if}
  <div class="btns">
    <button type="button" onclick={oncancel}>Avbryt</button>
    <button type="button" class="ok" bind:this={okBtn} onclick={onok}>{ok}</button>
  </div>
</div>

<style>
  .scrim { position: fixed; inset: 0; z-index: 60; background: rgba(0, 0, 0, 0.5); }
  .dlg { position: fixed; z-index: 61; left: 50%; top: 20vh; transform: translateX(-50%); width: min(380px, calc(100vw - 32px));
    padding: 20px 20px 16px; border-radius: 14px; background: var(--surface-1); border: 1px solid var(--grid-strong); box-shadow: 0 16px 50px rgba(0, 0, 0, 0.45); }
  h2 { margin: 0 0 8px; font-size: 17px; font-weight: 800; }
  p { margin: 0; font-size: 14px; color: var(--text-secondary); line-height: 1.45; }
  .btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  button { padding: 9px 16px; border-radius: 10px; border: 1.5px solid var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-weight: 600; cursor: pointer; }
  .ok { border-color: var(--text-secondary); }
  button:hover { border-color: var(--text-primary); }
  button:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 1px; }
</style>
