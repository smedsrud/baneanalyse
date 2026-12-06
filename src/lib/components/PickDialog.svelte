<script lang="ts">
  /** Velg ett av flere alternativer i en liten dialog (samme liste som navnene på egne segmenter). Esc eller trykk utenfor avbryter. */
  let { title, options, current = null, onpick, oncancel }: {
    title: string;
    options: { value: string; label: string; sub?: string }[];
    current?: string | null;
    onpick: (value: string) => void;
    oncancel: () => void;
  } = $props();
  // svelte-ignore state_referenced_locally
  let active = $state(Math.max(0, options.findIndex((o) => o.value === current)));
  let list = $state<HTMLUListElement>();
  $effect(() => { list?.focus(); });
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(options.length - 1, active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (options[active]) onpick(options[active].value); }
    else if (e.key === 'Escape') { e.preventDefault(); oncancel(); }
  }
</script>

<div class="scrim" role="presentation" onclick={oncancel}></div>
<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="pdh">
  <h2 id="pdh">{title}</h2>
  <ul role="listbox" tabindex="0" bind:this={list} onkeydown={key} aria-activedescendant="pd{active}">
    {#each options as o, i (o.value)}
      <!-- svelte-ignore a11y_click_events_have_key_events (tastaturet styres på listen: piler og Enter) -->
      <li id="pd{i}" role="option" aria-selected={o.value === current} class:act={i === active} class:cur={o.value === current}
        onpointerenter={() => (active = i)} onclick={() => onpick(o.value)}>
        <span>{o.label}</span>{#if o.sub}<small>{o.sub}</small>{:else if o.value === current}<small>valgt</small>{/if}
      </li>
    {/each}
  </ul>
  <div class="btns"><button type="button" onclick={oncancel}>Avbryt</button></div>
</div>

<style>
  .scrim { position: fixed; inset: 0; z-index: 60; background: rgba(0, 0, 0, 0.5); }
  .dlg { position: fixed; z-index: 61; left: 50%; top: 14vh; transform: translateX(-50%); width: min(380px, calc(100vw - 32px));
    padding: 20px 20px 16px; border-radius: 14px; background: var(--surface-1); border: 1px solid var(--grid-strong); box-shadow: 0 16px 50px rgba(0, 0, 0, 0.45); }
  h2 { margin: 0 0 12px; font-size: 17px; font-weight: 800; }
  ul { margin: 0; padding: 4px; list-style: none; max-height: 50vh; overflow-y: auto; border-radius: 10px; border: 1px solid var(--grid-strong); outline: none; }
  ul:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 1px; }
  li { display: flex; justify-content: space-between; gap: 10px; padding: 8px 10px; border-radius: 7px; cursor: pointer; font-size: 14px; }
  li.act { background: color-mix(in srgb, var(--text-primary) 9%, transparent); }
  li.cur span { font-weight: 700; }
  li small { color: var(--text-secondary); font-size: 11px; }
  .btns { display: flex; justify-content: flex-end; margin-top: 14px; }
  .btns button { padding: 9px 16px; border-radius: 10px; border: 1.5px solid var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-weight: 600; cursor: pointer; }
  .btns button:hover { border-color: var(--text-primary); }
</style>
