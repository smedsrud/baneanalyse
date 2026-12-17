<script lang="ts">
  /** Rapporten for en trening: nøkkelfunn, hver F200 i detalj og intervallene, med PDF-eksport per del og for alt. */
  import type { F200Report, IntervalReport } from '../analysis';
  import type { Finding } from '../findings';
  import { segmentLabel } from '../detect';
  import ExportBar from './ExportBar.svelte';
  import F200Detail from './F200Detail.svelte';
  import IntervalPanel from './IntervalPanel.svelte';

  let { dayStartMs, timingName, rideName, summary, findings, f200s, teethOf, potF200, bestF200, fastestF200, lanes, intervals, indoor }: {
    dayStartMs: number | null;
    timingName: string; rideName: string | null;
    /** Det analysen fant, i en setning. */
    summary: string;
    findings: Finding[];
    f200s: F200Report[];
    teethOf: (block: number) => string | null;
    potF200: string | null; bestF200: string | null; fastestF200: string | null;
    lanes: Map<string, { x0: number; x1: number; m: number }[] | null>;
    intervals: IntervalReport | null;
    indoor: boolean;
  } = $props();

  /** Delene av rapporten, til PDF-eksporten. */
  let rsecs = $state<HTMLElement[]>([]);
  const day = $derived(dayStartMs ? new Date(dayStartMs).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
</script>

<div class="report">
  <section class="rsec rhead" bind:this={rsecs[0]}>
    <h1 class="hubh">Rapport</h1>
    <p class="meta">{day} · {timingName}{rideName ? ` · ${rideName}` : ''}</p>
    <p class="meta">{summary}</p>
    <ExportBar kind="pdf" label="Hele rapporten" target={() => rsecs.filter(Boolean)} name="Rapport {day}" />
  </section>
  {#if findings.length}
    <section class="rsec" bind:this={rsecs[1]}>
      <div class="rtop"><h2>Nøkkelfunn</h2><ExportBar kind="pdf" target={() => [rsecs[1]]} name="Nøkkelfunn {day}" /></div>
      <ol class="rfinds">
        {#each findings as f (f.id)}
          <li class:good={f.kind === 'good'}><b>{segmentLabel(f.report.segment)}{f.phaseLabel ? ` · ${f.phaseLabel}` : ''}:</b> {f.kind === 'good' ? 'Best utført. ' : ''}{f.text}{f.lossS !== null ? ` Kostet ca ${f.lossS.toFixed(2).replace('.', ',')} s.` : ''}</li>
        {/each}
      </ol>
    </section>
  {/if}
  {#each f200s as r, i (r.segment.id)}
    <section class="rsec" bind:this={rsecs[2 + i]}>
      <div class="rtop"><h2>{segmentLabel(r.segment)}</h2><ExportBar kind="pdf" target={() => [rsecs[2 + i]]} name="{segmentLabel(r.segment)} {day}" /></div>
      <F200Detail report={r} teeth={teethOf(r.segment.block)} full title={segmentLabel(r.segment)} potential={r.segment.id === potF200} lane={lanes.get(r.segment.id) ?? null} best={r.segment.id === bestF200} fastest={r.segment.id === fastestF200} />
    </section>
  {/each}
  {#if intervals}
    <section class="rsec" bind:this={rsecs[2 + f200s.length]}>
      <div class="rtop"><h2>Intervaller</h2><ExportBar kind="pdf" target={() => [rsecs[2 + f200s.length]]} name="Intervaller {day}" /></div>
      <IntervalPanel report={intervals} speed={!indoor} />
    </section>
  {/if}
</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .report { max-width: 1100px; margin: 0 auto; display: grid; gap: 18px; }
  .rsec { padding: 14px 4px; border-bottom: 1px solid var(--grid); background: var(--surface-0, var(--bg, transparent)); }
  .rhead { display: grid; gap: 6px; }
  .rhead .meta { margin: 0; }
  .rtop { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .rtop h2 { margin: 0; font-size: 22px; }
  .rfinds { margin: 10px 0 0; padding-left: 20px; display: grid; gap: 8px; font-size: 15px; line-height: 1.45; }
  .meta { margin: 2px 0 6px; font-size: 13px; color: var(--text-secondary); }
</style>
