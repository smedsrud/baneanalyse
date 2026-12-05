<script lang="ts" module>
  /** Et utsnitt fra dagsgrafen: ett stykke per bolk det dekker, med klokketid og rundene. */
  export interface DaySel {
    parts: { block: number; t0: number; t1: number }[];
    startMs: number;
    endMs: number;
    /** Sekunder med kjøring (summen av stykkene; pausene mellom bolkene regnes ikke med). */
    dur: number;
    lapFrom: number | null;
    lapTo: number | null;
  }
</script>

<script lang="ts">
  /**
   * Lagre et utsnitt som segment (eget drag): viser start, slutt, totaltid og rundene, og et navnefelt med forslag.
   * Fritekst er lov; navnene du bruker huskes og foreslås først neste gang.
   */
  import { suggestNames } from '../segnames';
  let { sel, onsave, oncancel, title = 'Lagre utsnitt som segment', initial = '', ok = 'Lagre' }: {
    sel: DaySel; onsave: (name: string) => void; oncancel: () => void;
    /** Samme popup til å endre navn: egen tittel, navnet som står, og teksten på knappen. */
    title?: string; initial?: string; ok?: string;
  } = $props();

  // svelte-ignore state_referenced_locally
  let name = $state(initial);
  // svelte-ignore state_referenced_locally
  let open = $state(!initial);
  let active = $state(-1);
  let input = $state<HTMLInputElement>();
  const list = $derived(suggestNames(name));
  // Fokus i feltet; ved endring av navn er hele navnet merket, så du kan skrive rett over det
  $effect(() => { input?.focus(); if (initial) input?.select(); });

  const clock = (ms: number) => new Date(ms).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Oslo' });
  const dur = (s: number) => { const m = Math.floor(s / 60), r = s - m * 60; return m ? `${m}:${r.toFixed(1).padStart(4, '0').replace('.', ',')}` : `${r.toFixed(1).replace('.', ',')} s`; };
  const laps = $derived(sel.lapFrom === null ? '–' : sel.lapFrom === sel.lapTo ? `Runde ${sel.lapFrom}` : `Runde ${sel.lapFrom}–${sel.lapTo}`);

  function pick(n: string) { name = n; open = false; active = -1; input?.focus(); }
  function save() { const n = name.trim(); if (n) onsave(n); }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); open = true; active = Math.min(list.length - 1, active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(-1, active - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (open && active >= 0 && list[active]) pick(list[active].name); else save(); }
    else if (e.key === 'Escape') { e.preventDefault(); if (open && list.length) open = false; else oncancel(); }
  }
</script>

<div class="scrim" role="presentation" onclick={oncancel}></div>
<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="sdh">
  <h2 id="sdh">{title}</h2>
  <dl class="facts">
    <div><dt>Start</dt><dd>{clock(sel.startMs)}</dd></div>
    <div><dt>Slutt</dt><dd>{clock(sel.endMs)}</dd></div>
    <div><dt>Totaltid</dt><dd>{dur(sel.dur)}</dd></div>
    <div><dt>Runder</dt><dd>{laps}</dd></div>
  </dl>
  {#if sel.parts.length > 1}<p class="note">Utsnittet går over {sel.parts.length} bolker. Det lagres som ett segment per bolk, med samme navn. Totaltiden er uten pausene.</p>{/if}

  <label class="lbl" for="segname">Navn</label>
  <div class="combo">
    <input id="segname" bind:this={input} bind:value={name} autocomplete="off" placeholder="Skriv eller velg, f.eks. Flying 200 meter"
      role="combobox" aria-expanded={open && list.length > 0} aria-controls="segnames" aria-autocomplete="list"
      aria-activedescendant={active >= 0 ? `sn${active}` : undefined}
      oninput={() => { open = true; active = -1; }} onfocus={() => (open = true)} onkeydown={key} />
    {#if open && list.length}
      <ul id="segnames" role="listbox">
        {#each list as x, i (x.name)}
          <li id="sn{i}" role="option" aria-selected={i === active} class:act={i === active}
            onpointerdown={(e) => { e.preventDefault(); pick(x.name); }}>{x.name}{#if x.own}<small>brukt før</small>{/if}</li>
        {/each}
      </ul>
    {/if}
  </div>

  <div class="btns">
    <button type="button" onclick={oncancel}>Avbryt</button>
    <button type="button" class="save" onclick={save} disabled={!name.trim()}>{ok}</button>
  </div>
</div>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && document.activeElement !== input) oncancel(); }} />

<style>
  .scrim { position: fixed; inset: 0; z-index: 60; background: rgba(0, 0, 0, 0.5); }
  .dlg { position: fixed; z-index: 61; left: 50%; top: 14vh; transform: translateX(-50%); width: min(460px, calc(100vw - 32px));
    padding: 20px 20px 16px; border-radius: 14px; background: var(--surface-1); border: 1px solid var(--grid-strong); box-shadow: 0 16px 50px rgba(0, 0, 0, 0.45); }
  h2 { margin: 0 0 14px; font-size: 18px; font-weight: 800; }
  .facts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin: 0 0 12px; }
  .facts div { min-width: 0; }
  dt { font-size: 12px; color: var(--text-secondary); }
  dd { margin: 2px 0 0; font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
  @media (max-width: 420px) { .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .note { margin: 0 0 12px; font-size: 13px; color: var(--text-secondary); line-height: 1.4; }
  .lbl { display: block; font-size: 12px; color: var(--text-secondary); margin: 4px 0 4px; }
  .combo { position: relative; }
  input { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--grid-strong); background: transparent;
    color: var(--text-primary); font: inherit; font-size: 15px; }
  input:focus { outline: 2px solid var(--brand-cyan); outline-offset: 0; }
  ul { position: absolute; z-index: 2; left: 0; right: 0; top: calc(100% + 4px); margin: 0; padding: 4px; list-style: none; max-height: 260px; overflow-y: auto;
    border-radius: 10px; background: var(--surface-1); border: 1px solid var(--grid-strong); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35); }
  li { display: flex; justify-content: space-between; gap: 10px; padding: 8px 10px; border-radius: 7px; cursor: pointer; font-size: 14px; }
  li:hover, li.act { background: color-mix(in srgb, var(--text-primary) 9%, transparent); }
  li small { color: var(--text-secondary); font-size: 11px; }
  .btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  .btns button { padding: 9px 16px; border-radius: 10px; border: 1.5px solid var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-weight: 600; cursor: pointer; }
  .btns .save:not(:disabled) { border-color: var(--text-secondary); }
  .btns button:disabled { opacity: 0.45; cursor: default; }
  .btns button:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 1px; }
</style>
