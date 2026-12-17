<script lang="ts">
  /** Dagen: hvor mange drag analysen fant, avspilling av hele treningen og dagsgrafen med alle dragene. */
  import type { Snippet } from 'svelte';
  import type { TrackConfig } from '../track';
  import type { TT } from '../tt';
  import { MODEL_VERSION } from '../constants';
  import DayChart, { type DayBlock, type DayLine, type DaySeg, type DayGroup } from './DayChart.svelte';
  import type { DaySel } from './SegmentDialog.svelte';
  import Roll from './Roll.svelte';
  import TrackPlay from './TrackPlay.svelte';

  let {
    nDrag, storedMv, onupdate, ritt, fav, ontogglefav, hasBlocks, onplayall, blocks, lines, segs, hrMax, onsegment, track, groups, posAt, hidden, onlyDrag, saveHidden,
    ondelete, ttsRejected, onunreject, fitHint, star,
  }: {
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
    /** Vis hintet om å laste inn FIT-fila. */
    fitHint: boolean;
    star: Snippet<[boolean, () => void]>;
  } = $props();

  const ononly = (v: boolean) => saveHidden(hidden, v);
  const onhide = (id: string, h: boolean) => saveHidden(h ? [...new Set([...hidden, id])] : hidden.filter((x) => x !== id), onlyDrag);
</script>

<div class="hub">
  <div class="hubtop">
    {#if nDrag}<h1 class="hubh">Analysen fant <b><Roll value={nDrag} /></b> drag</h1>{:else}<h1 class="hubh">Analysen fant ingen strukturerte drag</h1>{/if}
    {#if storedMv !== null && storedMv !== MODEL_VERSION}<button class="lnk avup" onclick={onupdate} title="Feeden viser funnene fra modell {storedMv}">Analysert med modell {storedMv} · oppdater til {MODEL_VERSION}</button>{/if}
    {#if ritt}{@render star(fav, ontogglefav)}{/if}
    {#if hasBlocks}<button class="hubbtn play" onclick={onplayall} aria-label="Spill av hele treningen" title="Spill av hele treningen på banen"><TrackPlay size={26} /></button>{/if}
  </div>
  <DayChart {blocks} {lines} {segs} {hrMax} {onsegment} {track} {groups}
    {posAt}
    {hidden} {onlyDrag} {ononly}
    {onhide}
    {ondelete} />
{#if ttsRejected.length}<p class="serie">{#each ttsRejected as r (r.id)}<button class="lnk" onclick={() => onunreject(r.id)}>Vis originalen: {r.event}</button>{/each}</p>{/if}
{#if fitHint}<p class="muted">Last inn FIT fra sykkelcomputeren for watt, kadens og vurdering av utførelsen.</p>{/if}

</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .muted { color: var(--text-secondary); font-size: 13px; }
  .avup { font-size: 13px; color: var(--text-secondary); }
  .serie { display: flex; align-items: center; gap: 14px; margin: 0; font-size: 13px; color: var(--text-secondary); }
  .hubbtn { display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 1.5px dashed var(--grid-strong);
    background: transparent; color: var(--text-primary); cursor: pointer; }
  .hubbtn:hover { border-color: var(--brand-cyan); color: var(--brand-cyan); }
  .hubbtn:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
</style>
