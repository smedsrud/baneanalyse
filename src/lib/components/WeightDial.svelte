<script lang="ts">
  import { createDetent, DetentNumber } from 'svelte-detent';
  /**
   * Vektskive (etter «Weight dial» i svelte-detent): dra sidelengs, kast eller bruk piltastene.
   * Hjulet under er selve kontrollen (tastatur, dra, skjermleser), SVG-skiva tegner verdien.
   */
  let { value = $bindable(), min, max, step = 1, digits = 0, unit = 'kg', label, deg = 2.5, major = 2, labelEvery = 10 }: {
    value: number; min: number; max: number; step?: number; digits?: number; unit?: string; label: string;
    /** Grader per hakk, hakk mellom store streker, hakk mellom tall. */
    deg?: number; major?: number; labelEvery?: number;
  } = $props();

  const values = $derived(Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => +(min + i * step).toFixed(digits)));
  const snapped = $derived(values.reduce((a, b) => (Math.abs(b - value) < Math.abs(a - value) ? b : a), values[0]));
  /** Hakk lenger unna nålen enn dette skjules: skiva viser hele buen (ca 170°). */
  const REACH = $derived(Math.floor(86 / deg));
  const uid = `wd${Math.random().toString(36).slice(2, 8)}`;

  const d = createDetent<number>(() => ({
    items: values,
    value: snapped,
    onChange: (v: number) => (value = v),
    itemSize: 9,
    visibleCount: 21,
    orientation: 'horizontal',
    label,
    getLabel: (v: number) => `${v.toFixed(digits)} ${unit}`,
  }));

  let ring: SVGGElement | undefined = $state();
  const marks: (SVGGElement | undefined)[] = [];
  let shown = $state(d.selectedIndex);
  $effect(() =>
    d.subscribe(({ offset }) => {
      shown = Math.min(values.length - 1, Math.max(0, Math.round(offset)));
      ring?.setAttribute('transform', `rotate(${(-(deg * offset)).toFixed(3)} 160 168)`);
      marks.forEach((g, i) => {
        if (!g) return;
        const far = Math.abs(i - offset) > REACH;
        if (g.hasAttribute('visibility') !== far) far ? g.setAttribute('visibility', 'hidden') : g.removeAttribute('visibility');
      });
    }),
  );
  const selected = $derived(d.selectedIndex);
</script>

<div class="wd">
  <div {...d.rootAttrs} class="dial" style={d.rootStyle + 'position:relative;width:min(280px, 100%);aspect-ratio:320 / 150;cursor:grab;border-radius:16px;outline-offset:4px'} {@attach d.attachRoot}>
    <svg viewBox="0 18 320 150" aria-hidden="true">
      <defs>
        <linearGradient id="{uid}-fade" x1="0" x2="1">
          <stop offset="0.02" stop-color="#fff" stop-opacity="0" />
          <stop offset="0.14" stop-color="#fff" />
          <stop offset="0.86" stop-color="#fff" />
          <stop offset="0.98" stop-color="#fff" stop-opacity="0" />
        </linearGradient>
        <mask id="{uid}-mask"><rect x="0" y="0" width="320" height="172" fill="url(#{uid}-fade)" /></mask>
      </defs>
      <path d="M 26 168 A 134 134 0 0 1 294 168" fill="none" stroke="color-mix(in srgb, currentColor 7%, transparent)" stroke-width="46" stroke-linecap="round" />
      <g mask="url(#{uid}-mask)">
        <g bind:this={ring} transform="rotate({-(deg * selected)} 160 168)">
          {#each values as v, i (v)}
            {@const big = i % major === 0}
            <!-- svelte-ignore binding_property_non_reactive -->
            <g bind:this={marks[i]} transform="rotate({deg * i} 160 168)" visibility={Math.abs(i - selected) > REACH ? 'hidden' : undefined}>
              <line x1="160" x2="160" y1="40" y2={40 + (big ? 20 : 11)} stroke="currentColor" stroke-width={big ? 2 : 1.2} stroke-linecap="round" opacity={big ? 0.9 : 0.35} />
              {#if i % labelEvery === 0}
                <text x="160" y="76" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.55">{v.toFixed(step < 1 && v % 1 ? digits : 0)}</text>
              {/if}
            </g>
          {/each}
        </g>
      </g>
      <line x1="160" x2="160" y1="26" y2="64" stroke="var(--brand-red, #f2333a)" stroke-width="3" stroke-linecap="round" />
      <circle cx="160" cy="64" r="4.5" fill="var(--brand-red, #f2333a)" />
    </svg>
    <div class="readout">
      <output aria-label="{values[selected]?.toFixed(digits)} {unit}"><DetentNumber value={values[shown] ?? 0} locales="en-US" format={{ minimumFractionDigits: digits, maximumFractionDigits: digits }} snapDuration={320} /></output>
      <span class="unit">{unit}</span>
    </div>
    <div {...d.trackAttrs} style={d.trackStyle + 'opacity:0;pointer-events:none'} {@attach d.attachTrack}>
      {#each d.rows as r (r.key)}<div {...r.attrs} style={r.style}></div>{/each}
    </div>
  </div>
  <div {...d.liveRegionAttrs} style={d.liveRegionStyle}>{d.announcement}</div>
</div>

<style>
  .wd { display: grid; width: 100%; color: var(--text-primary); }
  .dial:focus-visible { outline: 2px solid var(--brand-cyan); }
  .dial > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .readout { position: absolute; left: 0; right: 0; top: 54%; display: flex; justify-content: center; align-items: baseline; gap: 4px; pointer-events: none; }
  output { font-size: 34px; font-weight: 700; letter-spacing: -0.03em; line-height: 1; font-variant-numeric: tabular-nums; }
  .unit { font-size: 13px; color: var(--text-secondary); }
</style>
