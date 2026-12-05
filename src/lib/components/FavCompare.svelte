<script lang="ts">
  /**
   * Favoritt-F200 på tvers av dager i samme graf: watt eller fart langs banen (meter før start/mål til mål), én linje
   * per F200. Trykk på en F200 under grafen for å skjule den. Tegnes 1:1 som dagsgrafen.
   */
  import { favKey, type FavF200 } from '../favorites';
  let { favs, dayLabel }: { favs: FavF200[]; dayLabel: (ms: number) => string } = $props();

  let cw = $state(680);
  const W = $derived(Math.max(300, Math.round(cw)));
  const padL = 40, padR = 14, y0 = 26, y1 = 246, H = 278;
  const iw = $derived(W - padL - padR);
  let metric = $state<'w' | 'v'>('w');
  let off = $state<Record<string, boolean>>({});

  /** Fast fargerekkefølge etter tid (raskest først), så fargen følger F200-en og ikke hvilke som er på. */
  const COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-7)', 'var(--brand-cyan)', 'var(--brand-yellow)', 'var(--series-8)', 'var(--text-secondary)'];
  const list = $derived([...favs].sort((a, b) => a.lapTime - b.lapTime).map((f, i) => ({ f, key: favKey(f), color: COLORS[i % COLORS.length] })));
  const curve = (f: FavF200) => (metric === 'w' ? f.wattAlong : f.kmhAlong) ?? [];
  const withData = $derived(list.filter((x) => curve(x.f).length));
  const shown = $derived(withData.filter((x) => !off[x.key]));

  /** Felles x: fra den lengste tilløpet som vises (maks 700 m) til 200 m inne. */
  const X_MAX = $derived(Math.min(700, Math.max(260, ...shown.map((x) => Math.max(...curve(x.f).map((q) => q[0]))))));
  const X_MIN = -200;
  const xs = (x: number) => padL + ((X_MAX - x) / (X_MAX - X_MIN)) * iw;
  const range = $derived.by(() => {
    let hi = -Infinity, lo = Infinity;
    for (const x of shown) for (const [px, v] of curve(x.f)) if (px <= X_MAX) { hi = Math.max(hi, v); lo = Math.min(lo, v); }
    if (!Number.isFinite(hi)) return { min: 0, max: metric === 'w' ? 1000 : 70 };
    const st = metric === 'w' ? 250 : 10;
    const min = metric === 'w' ? 0 : Math.max(0, Math.floor(lo / st) * st);
    return { min, max: Math.max(min + st, Math.ceil(hi / st) * st) };
  });
  const ys = (v: number) => y1 - ((v - range.min) / (range.max - range.min)) * (y1 - y0);
  const ticksY = $derived.by(() => { const st = metric === 'w' ? 250 : 10; const o: number[] = []; for (let v = range.min; v <= range.max + 1e-6; v += st) o.push(v); return o; });
  const ticksX = $derived.by(() => { const o: number[] = []; for (let t = Math.floor(X_MAX / 100) * 100; t >= X_MIN; t -= 100) o.push(t); return o; });
  const path = (f: FavF200) => curve(f).filter((q) => q[0] <= X_MAX).map((q, i) => `${i ? 'L' : 'M'}${xs(q[0]).toFixed(1)} ${ys(q[1]).toFixed(1)}`).join(' ');
  const lab = (x: number) => (x > 0 ? `−${x}` : `${-x}`);

  let hoverX = $state<number | null>(null);
  function onmove(e: PointerEvent) {
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    hoverX = Math.max(X_MIN, Math.min(X_MAX, X_MAX - ((px - padL) / iw) * (X_MAX - X_MIN)));
  }
  const valAt = (f: FavF200, x: number) => { let best: number | null = null, d = Infinity; for (const [px, v] of curve(f)) if (Math.abs(px - x) < d) { d = Math.abs(px - x); best = v; } return d <= 4 ? best : null; };
  const fmt = (v: number) => (metric === 'w' ? `${Math.round(v)} W` : `${v.toFixed(1).replace('.', ',')} km/t`);
  const short = (ms: number) => new Date(ms).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', timeZone: 'Europe/Oslo' });
</script>

<figure class="fc" bind:clientWidth={cw}>
  <div class="mt" role="radiogroup" aria-label="Vis">
    <button role="radio" aria-checked={metric === 'w'} class:on={metric === 'w'} onclick={() => (metric = 'w')}>Watt</button>
    <button role="radio" aria-checked={metric === 'v'} class:on={metric === 'v'} onclick={() => (metric = 'v')}>Fart</button>
  </div>
  {#if withData.length}
    <svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="Favoritter: {metric === 'w' ? 'watt' : 'fart'} langs banen" onpointermove={onmove} onpointerleave={() => (hoverX = null)}>
      {#each ticksY as t (t)}
        <line x1={padL} x2={W - padR} y1={ys(t)} y2={ys(t)} class="grid" />
        <text x={padL - 6} y={ys(t) + 3} class="tick" text-anchor="end">{t}</text>
      {/each}
      <text x={padL - 6} y={y0 - 14} class="unit" text-anchor="end">{metric === 'w' ? 'W' : 'km/t'}</text>
      <line x1={xs(0)} x2={xs(0)} y1={y0} y2={y1} class="start" />
      {#each shown as x (x.key)}<path d={path(x.f)} class="ln" style:stroke={x.color} />{/each}
      {#each ticksX as t (t)}<text x={xs(t)} y={y1 + 16} class="tick" text-anchor="middle">{lab(t)}</text>{/each}
      <text x={W - padR} y={H - 2} class="tick" text-anchor="end">meter fra start/mål</text>
      {#if hoverX !== null}<line x1={xs(hoverX)} x2={xs(hoverX)} y1={y0} y2={y1} class="cursor" />{/if}
    </svg>
    <div class="legend">
      {#each withData as x (x.key)}
        <button type="button" class="tog" class:off={off[x.key]} aria-pressed={!off[x.key]} onclick={() => (off = { ...off, [x.key]: !off[x.key] })}>
          <i class="sw" style:border-color={x.color}></i>{short(x.f.dayMs)} {x.f.label} · {x.f.lapTime.toFixed(3).replace('.', ',')}
        </button>
      {/each}
    </div>
    <p class="read">
      {#if hoverX !== null}
        <b>{hoverX > 0 ? `${Math.round(hoverX)} m før start/mål` : `${Math.round(-hoverX)} m inn i 200m`}</b>
        {#each shown as x (x.key)}{@const v = valAt(x.f, hoverX)}{#if v !== null}{' · '}<span style:color={x.color}>{short(x.f.dayMs)} {x.f.label}</span> {fmt(v)}{/if}{/each}
      {/if}
    </p>
  {/if}
  {#if list.length > withData.length}
    <p class="read">{list.length - withData.length} {list.length - withData.length === 1 ? 'favoritt mangler' : 'favoritter mangler'} kurvene. Åpne treningen én gang, så kommer de med: {list.filter((x) => !curve(x.f).length).map((x) => `${dayLabel(x.f.dayMs)} ${x.f.label}`).join(', ')}.</p>
  {/if}
</figure>

<style>
  .fc { margin: 10px 0 6px; }
  svg { display: block; max-width: 100%; touch-action: pan-y; }
  .mt { display: inline-flex; gap: 2px; padding: 3px; border-radius: 999px; background: color-mix(in srgb, var(--text-primary) 7%, transparent); margin: 0 0 8px; }
  .mt button { border: 0; background: transparent; padding: 5px 14px; border-radius: 999px; font: inherit; font-size: 13px; color: var(--text-secondary); cursor: pointer; }
  .mt button.on { background: var(--brand-cream); color: var(--brand-ink); font-weight: 600; }
  .grid { stroke: var(--grid); stroke-width: 1; }
  .tick { font-size: 11px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .unit { font-size: 11px; font-weight: 600; fill: var(--text-secondary); }
  .start { stroke: var(--text-secondary); stroke-width: 1; stroke-dasharray: 2 3; }
  .ln { fill: none; stroke-width: 1.8; stroke-linejoin: round; }
  .cursor { stroke: var(--text-primary, currentColor); stroke-width: 1; opacity: 0.45; pointer-events: none; }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 10px; margin: 6px 0 0 4px; }
  .tog { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-size: 12px; cursor: pointer; }
  .tog.off { color: var(--text-secondary); opacity: 0.55; text-decoration: line-through; }
  .sw { display: inline-block; width: 16px; height: 0; border-top: 2px solid; }
  .read { margin: 6px 0 0 4px; font-size: 13px; color: var(--text-secondary); min-height: 1.4em; }
  .read b { color: var(--text-primary); }
</style>
