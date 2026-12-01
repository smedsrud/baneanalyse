<script lang="ts">
  import type { F200Report } from '../analysis';

  let { report }: { report: F200Report } = $props();
  const r = $derived(report);
  const h = $derived(r.hill);
  const pr = $derived(r.ideal?.profile ?? null);

  const W = 680, H = 230, padL = 44, padR = 14, y0 = 24, y1 = 196;
  const iw = W - padL - padR;
  const xMax = $derived(Math.min(260, h && h.fall.pts.length ? h.fall.pts[0].x : 260));
  const xs = (x: number) => padL + ((xMax - x) / xMax) * iw;
  const all = $derived(h ? [...h.fall.pts, ...h.hold.pts, ...(h.w140?.pts ?? [])].filter((q) => q.x <= xMax) : []);
  const lo = $derived(Math.floor(Math.min(...all.map((q) => q.kmh)) / 5) * 5);
  const hi = $derived(Math.ceil(Math.max(...all.map((q) => q.kmh)) / 5) * 5);
  const ys = (k: number) => y1 - ((k - lo) / Math.max(1, hi - lo)) * (y1 - y0);
  const path = (pts: { x: number; kmh: number }[]) => pts.filter((q) => q.x <= xMax).map((q, i) => `${i ? 'L' : 'M'}${xs(q.x).toFixed(1)} ${ys(q.kmh).toFixed(1)}`).join(' ');
  const gridY = $derived(Array.from({ length: Math.floor((hi - lo) / 5) + 1 }, (_, i) => lo + i * 5));
  const ticks = [250, 200, 150, 100, 50, 0].filter((t) => t <= xMax);
  const d = $derived(h ? h.hold.wkj - h.fall.wkj : 0);
</script>

{#if h && pr && all.length}
  <div class="hm">
    <svg viewBox="0 0 {W} {H}" role="img" aria-label="Fart i tilløpet: vente til toppen mot å gå på opp bakken">
      <text x={padL} y="12" class="cap">Fart i tilløpet <tspan class="dim">(km/t, samme fart ved start/mål)</tspan></text>
      {#each gridY as g}
        <line x1={padL} x2={W - padR} y1={ys(g)} y2={ys(g)} class="grid" />
        <text x={padL - 6} y={ys(g) + 3} class="tick" text-anchor="end">{g}</text>
      {/each}
      {#if pr.upFrom <= xMax}
        <rect x={xs(pr.upFrom)} y={y0} width={Math.max(0, xs(pr.upTo) - xs(pr.upFrom))} height={y1 - y0} class="hillzone" />
        <text x={xs(pr.upFrom) + 4} y={y0 + 11} class="mark">Opp bakken</text>
      {/if}
      <line x1={xs(0)} y1={y0} x2={xs(0)} y2={y1} class="start" />
      <text x={xs(0) - 4} y={y1 - 4} class="mark" text-anchor="end">Start</text>
      {#if h.w140}<path d={path(h.w140.pts)} class="w140" />{/if}
      <path d={path(h.hold.pts)} class="hold" />
      <path d={path(h.fall.pts)} class="fall" />
      {#each ticks as t}<text x={xs(t)} y={y1 + 14} class="tick" text-anchor="middle">{t}</text>{/each}
      <text x={W - padR} y={H - 2} class="tick" text-anchor="end">meter før start/mål</text>
    </svg>
    <div class="legend">
      <span><i class="sw fall"></i>Vent til toppen: {h.fall.wkj.toFixed(1)} kJ W′, full gass fra {Math.round(h.fall.jumpX)} m</span>
      {#if !h.w140}<span>Wind fra 140 m: når ikke farten alene, modellen trenger andre opptrappingspunkter</span>{:else}<span><i class="sw w140"></i>Wind fra 140 m: {h.w140.wkj.toFixed(1)} kJ W′, full gass fra {Math.round(h.w140.jumpX)} m, {h.w140.diveKmh?.toFixed(0) ?? '–'} km/t ut av sving 4</span>{/if}
      <span><i class="sw hold"></i>Gå på opp bakken: {h.hold.wkj.toFixed(1)} kJ W′, full gass fra {Math.round(h.hold.jumpX)} m</span>
    </div>
    <p class="read">
      {#if d > 0.05}Å gå på allerede opp bakken koster {d.toFixed(1)} kJ mer for samme fart ved start/mål.
      {:else if d < -0.05}Å gå på allerede opp bakken sparer {(-d).toFixed(1)} kJ for samme fart ved start/mål.
      {:else}Modellen finner ingen gevinst i å gå på tidligere: begge linjene er like fordi beste valg er å vente til etter bakken. {/if}
      Å holde farten helt uten å gå på ville krevd mer enn maksimal sprintwatt, så det er ikke et alternativ.
      Begge variantene velger selv beste opptrapping og tidspunkt for full gass.
    </p>
    {#if r.dive}
      <h4>Hvor lav kan farten ut av sving 4 være?</h4>
      <table class="dt">
        <thead><tr><th>Fart ut av sving 4</th><th>Maks fart ved start/mål</th><th>W′ for å nå målet</th><th>Full gass fra</th></tr></thead>
        <tbody>
          {#each r.dive.rows as row}
            <tr class:me={r.dive.actualKmh !== null && Math.abs(row.startKmh - r.dive.actualKmh) < 1}>
              <td>{row.startKmh} km/t</td><td>{row.maxKmh.toFixed(1)} km/t</td>
              {#if row.wkj !== null}<td>{row.wkj.toFixed(1)} kJ</td><td>{Math.round(row.jumpX ?? 0)} m før start/mål</td>
              {:else}<td colspan="2">når ikke målet</td>{/if}
            </tr>
          {/each}
        </tbody>
      </table>
      <p class="read">Mål: {r.dive.targetKmh.toFixed(1)} km/t ved start/mål (det modellen når fra din fart ut av sving 4{r.dive.actualKmh !== null ? `, ca ${r.dive.actualKmh.toFixed(0)} km/t, uthevet` : ''}). Maks fart ved start/mål er med full gass hele dykket.</p>
    {/if}
  </div>
{/if}

<style>
  .hm { margin: 10px 0 4px; }
  svg { width: 100%; height: auto; display: block; }
  .cap { font-size: 12px; font-weight: 600; fill: var(--text-primary, currentColor); }
  .dim { font-weight: 400; fill: var(--text-secondary); }
  .grid { stroke: var(--grid); stroke-width: 1; }
  .hillzone { fill: var(--text-secondary); opacity: 0.08; }
  .fall { fill: none; stroke: var(--series-1); stroke-width: 2.5; }
  .w140 { fill: none; stroke: var(--status-warn); stroke-width: 2.5; }
  .hold { fill: none; stroke: var(--series-2); stroke-width: 2.5; stroke-dasharray: 5 3; }
  .start { stroke: var(--text-secondary); stroke-width: 1; stroke-dasharray: 2 3; }
  .mark { font-size: 11px; fill: var(--text-secondary); }
  .tick { font-size: 10px; fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .legend { display: flex; gap: 14px; font-size: 12px; color: var(--text-secondary); margin: 2px 0 0 4px; flex-wrap: wrap; }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .sw { display: inline-block; width: 14px; height: 0; border-top: 3px solid var(--series-1); }
  .sw.w140 { border-top: 3px solid var(--status-warn); }
  .sw.hold { border-top: 3px dashed var(--series-2); }
  h4 { margin: 14px 4px 4px; font-size: 13px; }
  .dt { width: 100%; border-collapse: collapse; font-size: 13px; margin-left: 4px; }
  .dt th, .dt td { text-align: left; padding: 3px 8px 3px 0; border-bottom: 1px solid var(--grid); }
  .dt th { font-weight: 600; color: var(--text-secondary); }
  .dt tr.me td { font-weight: 600; }
  .read { margin: 6px 0 0 4px; font-size: 13px; color: var(--text-secondary); line-height: 1.4; }
</style>
