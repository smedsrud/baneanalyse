<script lang="ts">
  import { Spring } from 'svelte/motion';
  import type { Snippet } from 'svelte';
  type Dock = 'bottom' | 'left' | 'right';
  /**
   * Panel som kan dokkes nederst eller på en av sidene, med fjæring og stopp (snaps, i px).
   * header er alltid synlig (grep og avspilling), children er innholdet under.
   * - Grepet (prikkene) dras for å flytte panelet: slipp nederst, til venstre eller til høyre.
   * - Kanten mot banen (eller grepfeltet nederst) dras for størrelse; dras det helt inn, minimeres panelet.
   * - Minimer-knappen viser bare avspillingen.
   */
  let { side = 'bottom', snaps, index = $bindable(0), min = $bindable(false), onside, header, children }: {
    side?: Dock; snaps: number[]; index?: number; min?: boolean; onside?: (s: Dock) => void;
    header?: Snippet; children: Snippet;
  } = $props();

  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const size = new Spring(0, { stiffness: 0.16, damping: 0.72 });
  // Følg valgt stopp (også når skjermen endrer størrelse)
  $effect(() => { const t = snaps[Math.min(index, snaps.length - 1)] ?? 0; size.set(t, { instant: reduce || size.current === 0 }); });

  let el: HTMLDivElement, gripH = $state(60);
  /** Ingen tekstmarkering mens noe dras (ellers markeres all tekst når pekeren går over siden). */
  function noSelect(on: boolean) {
    const b = document.body.style as CSSStyleDeclaration & { webkitUserSelect: string };
    b.userSelect = b.webkitUserSelect = on ? 'none' : '';
    if (on) window.getSelection()?.removeAllRanges();
  }
  let dragging = false, moved = false, start = 0, startSize = 0, lastP = 0, lastT = 0, vel = 0;
  const pos = (e: PointerEvent) => (side === 'bottom' ? e.clientY : e.clientX);
  /** Fortegn: hvor mye panelet vokser per piksel pekeren flyttes. */
  const dir = $derived(side === 'left' ? 1 : -1);
  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button, input, select, label')) return;
    dragging = true;
    e.preventDefault();
    noSelect(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (min) {
      // Dra ut fra minimert: start fra det som vises nå
      min = false;
      size.set(side === 'bottom' ? gripH : snaps[0] * 0.7, { instant: true });
    }
    start = lastP = pos(e); lastT = e.timeStamp; startSize = size.current; vel = 0; moved = false;
  }
  function move(e: PointerEvent) {
    if (!dragging) return;
    const p = pos(e);
    if (Math.abs(p - start) > 4) moved = true;
    const lo = side === 'bottom' ? gripH : snaps[0] * 0.5, hi = snaps[snaps.length - 1] * 1.04;
    size.set(Math.min(hi, Math.max(lo, startSize + dir * (p - start))), { instant: true });
    const dt = e.timeStamp - lastT;
    if (dt > 4) { vel = (dir * (p - lastP)) / dt; lastP = p; lastT = e.timeStamp; }
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    noSelect(false);
    // Nærmeste stopp der panelet ville havnet med farten det ble sluppet med; godt under minste stopp = minimert
    const proj = size.current + Math.max(-3, Math.min(3, vel)) * 220;
    if (moved && proj < snaps[0] * 0.65) { min = true; index = 0; size.set(snaps[0], { instant: true }); return; }
    let best = 0;
    snaps.forEach((s, i) => { if (Math.abs(s - proj) < Math.abs(snaps[best] - proj)) best = i; });
    if (best === index) size.set(snaps[best]); else index = best;
  }

  // Flytte panelet: grepet dras fritt, og slippes i en av tre soner
  const sx = new Spring(0, { stiffness: 0.2, damping: 0.8 }), sy = new Spring(0, { stiffness: 0.2, damping: 0.8 });
  let moving = $state(false), mx = 0, my = 0, mMoved = false, zone = $state<Dock | null>(null);
  function zoneAt(x: number, y: number): Dock {
    const b = el.parentElement!.getBoundingClientRect();
    if (y > b.bottom - b.height * 0.3) return 'bottom';
    return x < b.left + b.width / 2 ? 'left' : 'right';
  }
  function mDown(e: PointerEvent) {
    e.stopPropagation();
    moving = true; mMoved = false; mx = e.clientX; my = e.clientY;
    noSelect(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function mMove(e: PointerEvent) {
    if (!moving) return;
    const dx = e.clientX - mx, dy = e.clientY - my;
    if (Math.hypot(dx, dy) > 6) mMoved = true;
    if (!mMoved) return;
    sx.set(dx, { instant: true }); sy.set(dy, { instant: true });
    zone = zoneAt(e.clientX, e.clientY);
  }
  function mUp(e: PointerEvent) {
    if (!moving) return;
    e.stopPropagation();
    moving = false;
    noSelect(false);
    const target = zone;
    zone = null;
    if (mMoved && target && target !== side) {
      onside?.(target);
      sx.set(0, { instant: true }); sy.set(0, { instant: true });
    } else { sx.set(0); sy.set(0); }
  }
  function handleClick() {
    if (moved || mMoved) { moved = mMoved = false; return; }
    if (min) { min = false; return; }
    index = index < snaps.length - 1 ? index + 1 : 0;
  }
  function key(e: KeyboardEvent) {
    const more = side === 'bottom' ? 'ArrowUp' : side === 'right' ? 'ArrowLeft' : 'ArrowRight';
    const less = side === 'bottom' ? 'ArrowDown' : side === 'right' ? 'ArrowRight' : 'ArrowLeft';
    if (e.key === more) { e.preventDefault(); if (min) min = false; else index = Math.min(snaps.length - 1, index + 1); }
    if (e.key === less) { e.preventDefault(); if (index === 0) min = true; else index = index - 1; }
    const order: Dock[] = ['left', 'bottom', 'right'];
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); onside?.(order[(order.indexOf(side) + (e.key === 'End' ? 1 : 2)) % 3]); }
  }
</script>

{#if zone}
  <div class="dropzone {zone}" style:--size="{snaps[0]}px" aria-hidden="true"></div>
{/if}
<div class="drawer {side}" class:moving class:min bind:this={el} style:--size="{size.current}px" style:--min="{snaps[0]}px" style:--sx="{sx.current}px" style:--sy="{sy.current}px">
  {#if side !== 'bottom' && !min}
    <!-- Kanten mot banen: dra for bredde -->
    <div class="edge" role="separator" aria-orientation="vertical" aria-label="Dra for å endre bredden" title="Dra for å endre bredden"
      onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}><span></span></div>
  {/if}
  <div class="grip" bind:clientHeight={gripH} role="group" aria-label="Dra for å vise mer eller mindre" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
    <div class="griprow">
      <button class="handle" aria-label="Flytt panelet (dra nederst, til venstre eller til høyre), eller trykk for å vise mer" title="Dra for å flytte panelet"
        onpointerdown={mDown} onpointermove={mMove} onpointerup={mUp} onpointercancel={mUp} onclick={handleClick} onkeydown={key}>
        <svg viewBox="0 0 24 10" width="30" height="12" aria-hidden="true">{#each [3, 9, 15, 21] as x}<circle cx={x} cy="2.5" r="1.6" /><circle cx={x} cy="7.5" r="1.6" />{/each}</svg>
      </button>
      <button class="minbtn" onclick={() => (min = !min)} aria-pressed={min} aria-label={min ? 'Vis hele panelet' : 'Minimer til bare avspilling'} title={min ? 'Vis hele panelet' : 'Minimer'}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">{#if min}<path d="M3 10 8 5l5 5" />{:else}<path d="M3 6l5 5 5-5" />{/if}</svg>
      </button>
    </div>
    {@render header?.()}
  </div>
  {#if !min}<div class="body">{@render children()}</div>{/if}
</div>

<style>
  .drawer { position: absolute; z-index: 6; display: flex; flex-direction: column; overflow: hidden;
    background: color-mix(in srgb, var(--surface-1) 80%, transparent); -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px);
    box-shadow: 0 -6px 24px rgb(0 0 0 / 0.25); transform: translate(var(--sx), var(--sy)); }
  .drawer.bottom { left: 0; right: 0; bottom: 0; height: var(--size); border-radius: 18px 18px 0 0; }
  .drawer.right, .drawer.left { top: 0; bottom: 0; width: var(--size); }
  .drawer.right { right: 0; border-radius: 18px 0 0 18px; box-shadow: -6px 0 24px rgb(0 0 0 / 0.25); }
  .drawer.left { left: 0; border-radius: 0 18px 18px 0; box-shadow: 6px 0 24px rgb(0 0 0 / 0.25); }
  /* Minimert: bare avspillingen */
  .drawer.min.bottom { height: auto; }
  .drawer.min.right, .drawer.min.left { top: auto; bottom: calc(8px + env(safe-area-inset-bottom, 0px)); width: var(--min); }
  .drawer.min.right { right: 8px; border-radius: 16px; }
  .drawer.min.left { left: 8px; border-radius: 16px; }
  .drawer.moving { opacity: 0.85; box-shadow: 0 10px 40px rgb(0 0 0 / 0.45); z-index: 8; }

  .dropzone { position: absolute; z-index: 7; pointer-events: none; border: 2px dashed var(--brand-yellow); border-radius: 18px;
    background: color-mix(in srgb, var(--brand-yellow) 14%, transparent); }
  .dropzone.bottom { left: 6px; right: 6px; bottom: 6px; height: 150px; }
  .dropzone.left { left: 6px; top: 6px; bottom: 6px; width: var(--size); }
  .dropzone.right { right: 6px; top: 6px; bottom: 6px; width: var(--size); }

  .edge { position: absolute; top: 0; bottom: 0; width: 16px; z-index: 2; touch-action: none; cursor: ew-resize; display: grid; place-items: center; }
  .right .edge { left: 0; }
  .left .edge { right: 0; }
  .edge span { width: 5px; height: 48px; border-radius: 3px; background: var(--grid-strong); transition: background 0.15s, height 0.15s; }
  .edge:hover span, .edge:active span { background: var(--brand-yellow); height: 64px; }

  .grip, .edge, .handle { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .grip { flex: none; touch-action: none; cursor: grab; padding: 2px 10px 6px; }
  .bottom .grip { cursor: ns-resize; }
  .left:not(.min) .grip, .left:not(.min) .body { padding-right: 18px; }
  .right:not(.min) .grip, .right:not(.min) .body { padding-left: 18px; }
  .griprow { position: relative; display: flex; justify-content: center; }
  .handle { display: flex; justify-content: center; padding: 6px 18px 6px; border: 0; background: none; cursor: move; touch-action: none; }
  .handle:hover { background: none; }
  .handle svg { fill: var(--grid-strong); transition: fill 0.15s; }
  .handle:hover svg, .moving .handle svg { fill: var(--brand-yellow); }
  .minbtn { position: absolute; right: 0; top: 2px; width: 28px; height: 24px; padding: 0; display: grid; place-items: center; border: 0; background: none; border-radius: 8px; }
  .minbtn:hover { background: var(--surface-2); }
  .minbtn svg { fill: none; stroke: var(--text-secondary); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 10px calc(12px + env(safe-area-inset-bottom, 0px)); }
  .min .grip { padding-bottom: calc(8px + env(safe-area-inset-bottom, 0px)); }
</style>
