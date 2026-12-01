<script lang="ts">
  import { Spring } from 'svelte/motion';
  import type { Snippet } from 'svelte';
  /**
   * Skuff som dras opp fra bunnen (portrett) eller inn fra høyre (landskap), med fjæring og stopp (snaps, i px).
   * header er alltid synlig (håndtak og avspilling), children er innholdet under.
   */
  let { side = 'bottom', snaps, index = $bindable(0), header, children }: {
    side?: 'bottom' | 'right'; snaps: number[]; index?: number; header?: Snippet; children: Snippet;
  } = $props();

  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const size = new Spring(0, { stiffness: 0.16, damping: 0.72 });
  // Følg valgt stopp (også når skjermen endrer størrelse)
  $effect(() => { const t = snaps[Math.min(index, snaps.length - 1)] ?? 0; size.set(t, { instant: reduce || size.current === 0 }); });

  let dragging = false, moved = false, start = 0, startSize = 0, lastP = 0, lastT = 0, vel = 0;
  const pos = (e: PointerEvent) => (side === 'bottom' ? e.clientY : e.clientX);
  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button:not(.handle), input, select, label')) return;
    dragging = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    start = lastP = pos(e); lastT = e.timeStamp; startSize = size.current; vel = 0; moved = false;
  }
  function move(e: PointerEvent) {
    if (!dragging) return;
    const p = pos(e);
    if (Math.abs(p - start) > 4) moved = true;
    const lo = snaps[0] * 0.7, hi = snaps[snaps.length - 1] * 1.04;
    size.set(Math.min(hi, Math.max(lo, startSize + (start - p))), { instant: true });
    const dt = e.timeStamp - lastT;
    if (dt > 0) { vel = (lastP - p) / dt; lastP = p; lastT = e.timeStamp; }
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    // Nærmeste stopp der skuffen ville havnet med farten den ble sluppet med
    const proj = size.current + vel * 220;
    let best = 0;
    snaps.forEach((s, i) => { if (Math.abs(s - proj) < Math.abs(snaps[best] - proj)) best = i; });
    if (best === index) size.set(snaps[best]); else index = best;
  }
  function key(e: KeyboardEvent) {
    const more = side === 'bottom' ? 'ArrowUp' : 'ArrowLeft', less = side === 'bottom' ? 'ArrowDown' : 'ArrowRight';
    if (e.key === more) { e.preventDefault(); index = Math.min(snaps.length - 1, index + 1); }
    if (e.key === less) { e.preventDefault(); index = Math.max(0, index - 1); }
  }
</script>

<div class="drawer {side}" style:--size="{size.current}px">
  <div class="grip" role="group" aria-label="Dra for å vise mer eller mindre" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
    <button class="handle" aria-label={index < snaps.length - 1 ? 'Vis mer' : 'Vis mindre'} onclick={() => { if (moved) { moved = false; return; } index = index < snaps.length - 1 ? index + 1 : 0; }} onkeydown={key}><span></span></button>
    {@render header?.()}
  </div>
  <div class="body">{@render children()}</div>
</div>

<style>
  .drawer { position: absolute; z-index: 6; display: flex; background: var(--surface-1); box-shadow: 0 -6px 24px rgb(0 0 0 / 0.25); overflow: hidden; }
  .drawer.bottom { left: 0; right: 0; bottom: 0; height: var(--size); flex-direction: column; border-radius: 18px 18px 0 0; }
  .drawer.right { top: 0; bottom: 0; right: 0; width: var(--size); flex-direction: column; border-radius: 18px 0 0 18px; box-shadow: -6px 0 24px rgb(0 0 0 / 0.25); }
  .grip { flex: none; touch-action: none; cursor: grab; padding: 4px 10px 6px; }
  .grip:active { cursor: grabbing; }
  .handle { display: block; width: 100%; padding: 6px 0 8px; border: 0; background: none; }
  .handle:hover { background: none; }
  .handle span { display: block; width: 42px; height: 5px; border-radius: 3px; margin: 0 auto; background: var(--grid-strong); }
  .body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 10px calc(12px + env(safe-area-inset-bottom, 0px)); }
</style>
