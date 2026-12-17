<script lang="ts">
  /**
   * Banen i avspillingen: 3D-banen (eller banen ovenfra), spøkelset, rundebrikken og funnet som boks med strek ned
   * til stedet. Avspillingen og funnene eies av App; målene på vinduet og boksen bindes ut, så App kan plassere
   * boksen og merkene.
   */
  import type { ComponentProps, Snippet } from 'svelte';
  import type { Position } from '../model';
  import type { Finding } from '../findings';
  import type { TrackConfig } from '../track';
  import { segmentLabel } from '../detect';
  import CauseTag from './CauseTag.svelte';
  import Track3D from './Track3D.svelte';
  import TrackView from './TrackView.svelte';

  type Dock = 'bottom' | 'left' | 'right';
  type T3 = ComponentProps<typeof Track3D>;
  type XY = { x: number; y: number };
  let {
    stageEl = $bindable(), stageW = $bindable(), stageH = $bindable(), boxEl = $bindable(), boxW = $bindable(), boxH = $bindable(),
    focusOpen = $bindable(), ghostXY = $bindable(), portraitHint = $bindable(),
    layersOpen, dock, dmin, snaps, mode3d, track, pos, powerNow, cadNow, hrNow, cursor, floorF200, floorTT, ghost, lateral, marks, ridePmax,
    focusPins, focusLats, setPins, focus, blockIdx, leader, pinXY, markers, openFinding, bdrag, boxPos, boxDown, boxMove, boxUp, focusList, focusIdx,
    closeFocus, readMore, lapInfo, viewTools, findIcon,
  }: {
    stageEl: HTMLElement | null; stageW: number; stageH: number;
    boxEl: HTMLElement | null; boxW: number; boxH: number;
    /** Funnet er åpnet («Mer om funnet»). */
    focusOpen: boolean;
    /** Spøkelset på skjermen (til merkelappen «Ideell»). */
    ghostXY: XY | null;
    /** Tipset om å snu telefonen. */
    portraitHint: boolean;
    layersOpen: boolean;
    dock: Dock; dmin: boolean; snaps: number[];
    mode3d: boolean;
    track: TrackConfig;
    pos: Position | null;
    powerNow: number | null; cadNow: number | null; hrNow: number | null;
    cursor: number;
    floorF200: { timer: number; delta: number | null; done: boolean } | null;
    floorTT: { timer: number; done: boolean; remain: number } | null;
    ghost: T3['ghost'];
    lateral: number;
    marks: T3['marks'];
    ridePmax: number | null;
    focusPins: number[]; focusLats: number[];
    setPins: (ps: (XY | null)[]) => void;
    /** Funnet som vises, med de andre funnene i samme drag som merker. */
    focus: Finding | null;
    blockIdx: number;
    leader: { x0: number; y0: number; d: string } | null;
    pinXY: (XY & { out?: boolean }) | null;
    markers: { f: Finding; i: number; x: number; y: number; p: XY }[];
    openFinding: (f: Finding) => void;
    bdrag: { dx: number; dy: number } | null;
    boxPos: XY;
    boxDown: (e: PointerEvent) => void; boxMove: (e: PointerEvent) => void; boxUp: () => void;
    focusList: Finding[]; focusIdx: number;
    closeFocus: () => void;
    readMore: (f: Finding) => void;
    lapInfo: { lap: string | number; role: string } | null;
    viewTools: Snippet;
    findIcon: Snippet<[Finding['kind']]>;
  } = $props();
</script>

<div class="stagebox" class:lopen={layersOpen} bind:this={stageEl} bind:clientWidth={stageW} bind:clientHeight={stageH} style:left="{dock === 'left' && !dmin ? snaps[0] : 0}px" style:right="{dock === 'right' && !dmin ? snaps[0] : 0}px" style:bottom="{dock === 'bottom' ? (dmin ? 64 : snaps[0]) : 0}px">
  {#if mode3d}
    <Track3D extra={viewTools} config={track} meters={pos?.meters ?? 0} active={pos?.lap != null} watt={powerNow} cadence={cadNow} hr={hrNow} time={cursor} timer={floorF200?.timer ?? floorTT?.timer ?? null} timerDone={floorF200?.done ?? floorTT?.done ?? false} delta={floorF200?.delta ?? null} remain={floorF200 ? null : floorTT?.remain ?? null} {ghost} {lateral} {marks} wattMax={ridePmax ?? 1000} fill pins={focusPins} pinLats={focusLats} onpins={setPins} onghost={(p) => (ghostXY = p)} minimal={!!focus} />
  {:else}
    <TrackView config={track} meters={pos?.meters ?? 0} active={pos?.lap != null} watt={powerNow} time={cursor} timer={floorF200?.timer ?? floorTT?.timer ?? null} delta={floorF200?.delta ?? null} remain={floorF200 ? null : floorTT?.remain ?? null} {ghost} {lateral} {marks} wattMax={ridePmax ?? 1000} fill pins={focusPins} pinLats={focusLats} onpins={setPins} />
  {/if}
  {#if !mode3d}
  <div class="ptools" role="group" aria-label="Visning">
    {@render viewTools()}
  </div>
  {/if}
  {#if mode3d && ghost && ghostXY}
    <svg class="ghosttag" aria-hidden="true">
      <path d="M{ghostXY.x} {ghostXY.y} Q{ghostXY.x + 10} {ghostXY.y - 30} {ghostXY.x + 34} {ghostXY.y - 38}" />
      <circle cx={ghostXY.x} cy={ghostXY.y} r="2.2" />
      <text x={ghostXY.x + 38} y={ghostXY.y - 35}>Ideell</text>
    </svg>
  {/if}
  {#if lapInfo}
    <div class="lapchip" aria-live="polite"><b>{lapInfo.lap}</b>{#if lapInfo.role}<span>{lapInfo.role}</span>{/if}</div>
  {/if}
  {#if focus && focus.report.segment.block === blockIdx}
    {@const ph = focus.report.phases.find((p) => p.key === focus!.phase)}
    <svg class="leader" aria-hidden="true">
      {#if leader}<path d={leader.d} /><circle cx={leader.x0} cy={leader.y0} r="3.5" class="anchor" />{/if}
      {#if pinXY}{#if !pinXY.out}<circle cx={pinXY.x} cy={pinXY.y} r="9" class="ring" />{/if}<circle cx={pinXY.x} cy={pinXY.y} r="4.5" class="dot" />{/if}
      {#each markers as m (m.f.id)}<path class="mline" d="M{m.x} {m.y} L{m.p.x} {m.p.y}" /><circle cx={m.p.x} cy={m.p.y} r="3" class="mdot" />{/each}
    </svg>
    {#each markers as m (m.f.id)}
      <button class="fmark" style:left="{m.x}px" style:top="{m.y}px" onclick={() => openFinding(m.f)} aria-label="Funn {m.i + 1}: {m.f.phaseLabel ?? ''}" title="{m.f.phaseLabel ?? ''}{m.f.lossS !== null ? ` · −${m.f.lossS.toFixed(2).replace('.', ',')} s` : ''}">{m.i + 1}</button>
    {/each}
    <div class="fbox {focus.kind}" class:dragging={!!bdrag} bind:this={boxEl} bind:offsetWidth={boxW} bind:offsetHeight={boxH}
      style:left="{boxPos.x}px" style:top="{boxPos.y}px" role="group" aria-label="Funnet, dra for å flytte"
      onpointerdown={boxDown} onpointermove={boxMove} onpointerup={boxUp} onpointercancel={boxUp}>
      <div class="fbhead">
        {#if focusList.length > 1}<span class="fbnum" title="Funn {focusIdx + 1} av {focusList.length}">{focusIdx + 1}</span>{:else}{@render findIcon(focus.kind)}{/if}
        <span class="fbwhere">{segmentLabel(focus.report.segment)}{focus.phaseLabel ? ` · ${focus.phaseLabel}` : ''}</span>
        {#if focus.lossS !== null}<span class="fbcost">−{focus.lossS.toFixed(2).replace('.', ',')} s{#if focus.totalS}<small>av {focus.totalS.toFixed(2).replace('.', ',')} s</small>{/if}</span>{/if}
        <button class="fbx" onclick={closeFocus} aria-label="Lukk funnet og vis hele avspilleren">×</button>
      </div>
      <p class="fbtext">{focus.text}</p>
      {#if focus.cause}<div class="fbcause"><CauseTag cause={focus.cause} dark /></div>{/if}
      {#if focusOpen}
        <div class="fbmore">
          {#if focus.detail}<p>{focus.detail}</p>{/if}
          {#if ph}<p class="fbnums">Snitt {ph.avgW !== null ? Math.round(ph.avgW) : '–'} W{ph.maxW !== null ? ` · topp ${Math.round(ph.maxW)} W` : ''}{ph.kmhOut !== null ? ` · ${ph.kmhOut.toFixed(1)} km/t ut` : ''}</p>{/if}
          <button class="fblink" onclick={() => readMore(focus!)}>Alle funn i dette draget ›</button>
        </div>
      {/if}
      <button class="fbtoggle" onclick={() => (focusOpen = !focusOpen)} aria-expanded={focusOpen}>{focusOpen ? 'Mindre' : 'Mer om funnet'}</button>
    </div>
  {/if}
  {#if portraitHint}
    <button class="rotate" onclick={() => (portraitHint = false)} aria-label="Lukk tipset">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M2.5 9.5a8 8 0 0 1 4-5M21.5 14.5a8 8 0 0 1-4 5" /></svg>
      Snu telefonen for større bane
    </button>
  {/if}
</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .title { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; padding-left: 6px; }
  .title small { font-size: 12px; opacity: 0.7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .report { max-width: 1100px; margin: 0 auto; display: grid; gap: 18px; }
  .fbcost small { display: block; font-size: 11px; font-style: normal; font-weight: 600; letter-spacing: 0; text-align: right; color: rgb(239 229 211 / 0.7); }
  .loss { background: var(--text-secondary); }
  .ghosttag { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 2; pointer-events: none; overflow: visible; }
  .ghosttag path { fill: none; stroke: var(--brand-cream); stroke-width: 1.3; stroke-dasharray: 4 3; opacity: 0.8; filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.5)); }
  .ghosttag circle { fill: var(--brand-cream); opacity: 0.9; }
  .ghosttag text { font-size: 12px; font-weight: 800; font-style: italic; fill: var(--brand-cream); paint-order: stroke; stroke: rgb(0 0 0 / 0.45); stroke-width: 3px; }
  .leader { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 3; pointer-events: none; overflow: visible; }
  .leader path { fill: none; stroke: var(--brand-yellow); stroke-width: 2; stroke-dasharray: 5 4; filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.6)); }
  .leader .anchor { fill: var(--brand-yellow); }
  .lapchip { position: absolute; left: 12px; bottom: 12px; z-index: 3; display: flex; align-items: baseline; gap: 8px; padding: 5px 11px; border-radius: 999px;
    background: rgb(0 0 0 / 0.72); color: var(--brand-cream); font-size: 13px; pointer-events: none; font-variant-numeric: tabular-nums; }
  .lapchip b { font-weight: 800; }
  .lapchip span { color: var(--brand-yellow); font-weight: 700; font-size: 12px; }
  .leader .mline { fill: none; stroke: var(--brand-yellow); stroke-width: 1.2; stroke-dasharray: 3 4; opacity: 0.55; }
  .leader .mdot { fill: var(--brand-yellow); opacity: 0.7; }
  .fmark { position: absolute; z-index: 4; translate: -50% -50%; width: 26px; height: 26px; padding: 0; border-radius: 50%; display: grid; place-items: center;
    background: rgb(0 0 0 / 0.85); color: var(--brand-yellow); border: 1.5px solid var(--brand-yellow); font-size: 12px; font-weight: 800; box-shadow: 0 2px 8px rgb(0 0 0 / 0.4); }
  .fmark:hover { background: var(--brand-yellow); color: var(--brand-ink); }
  .fbcause { margin: 6px 0 2px; }
  .fbnum { flex: none; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--brand-yellow); color: var(--brand-ink); font-size: 12px; font-weight: 800; }
  .leader .dot { fill: var(--brand-yellow); stroke: var(--brand-ink); stroke-width: 1.5; }
  .leader .ring { fill: none; stroke: var(--brand-yellow); stroke-width: 2; transform-box: fill-box; transform-origin: center; animation: ping 1.4s ease-out infinite; }
  @keyframes ping { from { transform: scale(0.6); opacity: 1; } to { transform: scale(2.4); opacity: 0; } }
  .stagebox.lopen .fbox { z-index: 3; }
  .fbox { position: absolute; z-index: 4; width: min(360px, calc(100% - 24px)); padding: 14px 12px 8px; background: rgb(0 0 0 / 0.9); color: var(--brand-cream);
    box-shadow: 0 8px 26px rgb(0 0 0 / 0.4); cursor: grab; touch-action: none; user-select: none; }
  .fbox::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 4px; background: var(--stripes); }
  .fbox.dragging { cursor: grabbing; box-shadow: 0 14px 36px rgb(0 0 0 / 0.55); }
  .fbhead { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .fbwhere { flex: 1; font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.75; }
  .fbcost { text-align: right; line-height: 1.05; font-style: italic; font-weight: 900; font-size: 18px; color: var(--brand-yellow); }
  .fbx { border: 0; background: none; color: var(--brand-cream); font-size: 22px; line-height: 1; padding: 0 2px; }
  .fbx:hover { background: none; opacity: 0.7; }
  .fbtext { margin: 8px 0 4px; font-size: 15px; font-weight: 600; line-height: 1.4; }
  .fbmore { font-size: 14px; line-height: 1.45; opacity: 0.9; border-top: 1px solid rgb(239 229 211 / 0.2); margin-top: 6px; padding-top: 6px; }
  .fbmore p { margin: 0 0 6px; }
  .fbnums { font-variant-numeric: tabular-nums; opacity: 0.75; }
  .fbtoggle, .fblink { border: 0; background: none; color: var(--brand-yellow); padding: 4px 0; font-size: 13px; font-weight: 700; }
  .fbtoggle:hover, .fblink:hover { background: none; text-decoration: underline; }
  .fblink { display: block; }
  .sp { width: 24px; height: 24px; padding: 0; border-radius: 6px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-primary); line-height: 1; cursor: pointer; }
  .sp:disabled { opacity: 0.3; cursor: default; }
  .group { margin-top: 22px; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--series-1); }
  .stagebox { position: absolute; left: 0; top: 0; right: 0; bottom: 150px; }
  .ptools { position: absolute; left: 10px; top: 10px; display: flex; gap: 6px; align-items: center; z-index: 2; }
  .rotate { position: absolute; left: 50%; top: 84px; transform: translateX(-50%); z-index: 3; display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 999px;
    border: 0; background: var(--brand-ink); color: var(--brand-cream); font-size: 13px; white-space: nowrap; animation: nudge 1.6s ease-in-out 0.4s 2; }
  .rotate svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
  @keyframes nudge { 0%, 100% { transform: translateX(-50%) rotate(0); } 40% { transform: translateX(-50%) rotate(-4deg); } 60% { transform: translateX(-50%) rotate(4deg); } }
  @media (prefers-reduced-motion: reduce) { .rotate { animation: none; } }
  .t { flex: none; font-variant-numeric: tabular-nums; font-size: 14px; font-weight: 600; min-width: 52px; text-align: right; }
  @media (orientation: landscape) and (max-height: 500px) {
    .title small { display: none; }
  }
</style>
