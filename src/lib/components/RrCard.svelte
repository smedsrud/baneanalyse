<script lang="ts">
  /** LT1/LT2 fra RR-opptaket som er koblet til treningen (DFA-α1); trykk åpner opptaket i profilen. */
  import type { RrLink, Lt } from '../hrm.svelte';
  let { l, onrr }: { l: RrLink; onrr: (id: string) => void } = $props();
  const ltTxt = (n: string, t: Lt) => `${n} ${t.w != null ? `${Math.round(t.w)} W · ${Math.round(t.hr)} bpm` : `${Math.round(t.hr)} bpm`}`;
  const hm = (ms: number) => new Date(ms).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });
</script>

<li><button class="fco" onclick={() => onrr(l.id)}>
  <span class="fct"><b>DFA-α1</b><span class="fcres">{l.lt1 ? [ltTxt('LT1', l.lt1), l.lt2 && ltTxt('LT2', l.lt2)].filter(Boolean).join(' · ') : 'Ingen LT1'}</span></span>
  <small>{l.lt1 ? (l.lt2 ? '' : 'α1 kom ikke ned til 0,5. ') : 'α1 falt ikke tydelig gjennom 0,75. '}RR-opptak fra {hm(l.startMs)} ›</small>
</button></li>

<style>
  .fco { width: 100%; display: flex; flex-direction: column; align-items: stretch; gap: 3px; text-align: left; padding: 11px 13px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); font: inherit; color: inherit; cursor: pointer; }
  .fco:hover { border-color: var(--grid-strong); }
  .fco small { font-size: 13px; line-height: 1.4; color: var(--text-secondary); }
  .fct { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
  .fct b { font-size: 15px; }
  .fcres { margin-left: auto; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>
