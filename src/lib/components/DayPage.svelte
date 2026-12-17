<script lang="ts">
  /** Dagen: hvor mange drag analysen fant, avspilling av hele treningen og dagsgrafen med alle dragene. */
  import type { Snippet } from 'svelte';
  import type { DataGap } from '../gaps';
  import DataGaps from './DataGaps.svelte';
  import type { TrackConfig } from '../track';
  import type { TT } from '../tt';
  import { MODEL_VERSION } from '../constants';
  import DayChart, { type DayBlock, type DayLine, type DaySeg, type DayGroup, type DayMark } from './DayChart.svelte';
  import type { DaySel } from './SegmentDialog.svelte';
  import Roll from './Roll.svelte';
  import TrackPlay from './TrackPlay.svelte';
  import type { StepTest } from '../profile';
  import type { RrLink } from '../hrm.svelte';
  import RrCard from './RrCard.svelte';
  import StepCard from './StepCard.svelte';

  let { gaps,
    nDrag, storedMv, onupdate, ritt, fav, ontogglefav, hasBlocks, onplayall, blocks, lines, segs, hrMax, onsegment, track, groups, posAt, hidden, onlyDrag, saveHidden,
    ondelete, ttsRejected, onunreject, star, steps, rr, marks, onrr,
  }: {
    /** Trappa i treningen (progressiv belastningstest), RR-opptaket som dekker den med LT1/LT2, markeringene av dem i grafen, og åpning av opptaket i profilen. */
    steps: StepTest | null;
    rr: RrLink | null;
    marks: DayMark[];
    onrr: (id: string) => void;
    /** Det som mangler i dataene for treningen. */
    gaps: DataGap[];
    /** Antall drag analysen fant. */
    nDrag: number;
    /** Modellversjonen sammendraget ble laget med (null uten lagret sammendrag). */
    storedMv: string | null;
    onupdate: () => void;
    /** Treningen er merket som ritt (kan da bli favoritt). */
    ritt: boolean;
    fav: boolean;
    ontogglefav: () => void;
    hasBlocks: boolean;
    onplayall: () => void;
    blocks: DayBlock[]; lines: DayLine[]; segs: DaySeg[]; groups: DayGroup[];
    hrMax: number | null;
    onsegment: (x: DaySel) => void;
    track: TrackConfig;
    posAt: (bi: number, t: number) => number | null;
    /** Drag som er skjult i grafen, og «vis bare drag». */
    hidden: string[]; onlyDrag: boolean;
    saveHidden: (ids: string[], only: boolean) => void;
    /** Slett et eget drag (spør først). */
    ondelete: (id: string) => void;
    /** Tempoløp du har avvist (kan vises igjen). */
    ttsRejected: TT[];
    onunreject: (id: string) => void;
    star: Snippet<[boolean, () => void]>;
  } = $props();

  const ononly = (v: boolean) => saveHidden(hidden, v);
  const onhide = (id: string, h: boolean) => saveHidden(h ? [...new Set([...hidden, id])] : hidden.filter((x) => x !== id), onlyDrag);
</script>

<div class="hub">
  <div class="hubtop">
    {#if steps}<h1 class="hubh">Analysen fant en progressiv belastningstest</h1>
    {:else if nDrag}<h1 class="hubh">Analysen fant <b><Roll value={nDrag} /></b> drag</h1>{:else}<h1 class="hubh">Analysen fant ingen strukturerte drag</h1>{/if}
    {#if storedMv !== null && storedMv !== MODEL_VERSION}<button class="lnk avup" onclick={onupdate} title="Feeden viser funnene fra modell {storedMv}">Analysert med modell {storedMv} · oppdater til {MODEL_VERSION}</button>{/if}
    {#if ritt}{@render star(fav, ontogglefav)}{/if}
    {#if hasBlocks}<button class="hubbtn play" onclick={onplayall} aria-label="Spill av hele treningen" title="Spill av hele treningen på banen"><TrackPlay size={26} /></button>{/if}
  </div>
  {#if steps || rr}
    <ul class="fcards">
      {#if steps}<StepCard {steps} {rr} onclick={rr ? () => onrr(rr.id) : undefined} />
      {:else if rr}<RrCard l={rr} {onrr} />{/if}
    </ul>
  {/if}
  <DataGaps {gaps} />
  <DayChart {blocks} {lines} {segs} {hrMax} {onsegment} {track} {groups}
    {posAt} {marks}
    {hidden} {onlyDrag} {ononly}
    {onhide}
    {ondelete} />
{#if ttsRejected.length}<p class="serie">{#each ttsRejected as r (r.id)}<button class="lnk" onclick={() => onunreject(r.id)}>Vis originalen: {r.event}</button>{/each}</p>{/if}

</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .avup { font-size: 13px; color: var(--text-secondary); }
  .fcards { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .fco { display: flex; flex-direction: column; gap: 3px; padding: 11px 13px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); }
  .fco small { font-size: 13px; line-height: 1.4; color: var(--text-secondary); }
  .fct { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
  .fct b { font-size: 15px; }
  .fcres { margin-left: auto; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .serie { display: flex; align-items: center; gap: 14px; margin: 0; font-size: 13px; color: var(--text-secondary); }
  .hubbtn { display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 1.5px dashed var(--grid-strong);
    background: transparent; color: var(--text-primary); cursor: pointer; }
  .hubbtn:hover { border-color: var(--brand-cyan); color: var(--brand-cyan); }
  .hubbtn:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
</style>
