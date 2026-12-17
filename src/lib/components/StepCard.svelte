<script lang="ts">
  /**
   * En trappetest i ett kort: trinnene, og LT1/LT2 fra DFA-α1 når et RR-opptak dekker den. Uten RR (for eksempel en
   * FTP-trapp) bare trinnene.
   */
  import type { StepTest } from '../profile';
  import type { RrLink, Lt } from '../hrm.svelte';
  let { steps, rr = null, onclick }: { steps: StepTest; rr?: RrLink | null; onclick?: () => void } = $props();
  const lt = (n: string, t: Lt) => `${n} ${t.w != null ? `${Math.round(t.w)} W · ` : ''}${Math.round(t.hr)} bpm`;
</script>

<li><button class="fco" {onclick} disabled={!onclick}>
  <span class="fct"><b>Progressiv belastningstest</b><span class="fcres">{steps.n} × {String(steps.stepS / 60).replace('.', ',')} min, +{steps.stepW} W</span></span>
  <small>{steps.fromW}–{steps.toW} W{#if rr}{' · '}DFA-α1: {rr.lt1 ? lt('LT1', rr.lt1) : 'ingen tydelig LT1'}{rr.lt1 ? (rr.lt2 ? `, ${lt('LT2', rr.lt2)}` : ', LT2 ikke nådd (α1 kom ikke ned til 0,5)') : ''}{/if}{onclick ? ' ›' : ''}</small>
</button></li>

<style>
  .fco { width: 100%; display: flex; flex-direction: column; align-items: stretch; gap: 3px; text-align: left; padding: 11px 13px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); font: inherit; color: inherit; cursor: pointer; }
  .fco:hover:not(:disabled) { border-color: var(--grid-strong); }
  .fco:disabled { cursor: default; opacity: 1; }
  .fco small { font-size: 13px; line-height: 1.4; color: var(--text-secondary); }
  .fct { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
  .fct b { font-size: 15px; color: color-mix(in srgb, var(--c-zone) 80%, var(--text-primary)); }
  .fcres { margin-left: auto; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>
