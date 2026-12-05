<script lang="ts" module>
  export interface CalDay { sid: string; startMs: number; kind: 'track' | 'outdoor' | 'indoor'; place: string; lines: string[] }
</script>

<script lang="ts">
  /**
   * Kalender: én måned om gangen (mandag først), med treningene på dagen de var. Hver trening viser sted (ikon) og et
   * kort sammendrag av dragene. Trykk på en trening for å åpne dagen. Starter på måneden med siste trening.
   */
  let { days, onopen }: { days: CalDay[]; onopen: (sid: string) => void } = $props();

  const TZ = 'Europe/Oslo';
  /** År, måned (0–11) og dag i norsk tid. */
  const ymd = (ms: number) => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms).split('-').map(Number); return { y: p[0], m: p[1] - 1, d: p[2] }; };
  const key = (y: number, m: number, d: number) => `${y}-${m}-${d}`;
  // svelte-ignore state_referenced_locally
  let cur = $state((() => { const t = ymd(days.length ? Math.max(...days.map((x) => x.startMs)) : Date.now()); return { y: t.y, m: t.m }; })());
  const byDay = $derived.by(() => {
    const map = new Map<string, CalDay[]>();
    for (const x of days) { const t = ymd(x.startMs), k = key(t.y, t.m, t.d); map.set(k, [...(map.get(k) ?? []), x].sort((a, b) => a.startMs - b.startMs)); }
    return map;
  });
  const monthName = $derived(new Date(cur.y, cur.m, 1).toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' }));
  /** Rutene i måneden: tomme ruter før den 1. (mandag først), så dagene. */
  const cells = $derived.by(() => {
    const first = new Date(cur.y, cur.m, 1).getDay(), lead = (first + 6) % 7, n = new Date(cur.y, cur.m + 1, 0).getDate();
    const out: ({ d: number; items: CalDay[] } | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= n; d++) out.push({ d, items: byDay.get(key(cur.y, cur.m, d)) ?? [] });
    while (out.length % 7) out.push(null);
    return out;
  });
  const today = ymd(Date.now());
  /** Typen drag i en linje i sammendraget, til prikken i samme farge som dragene i dagsgrafen. */
  const typeOf = (l: string) => (/F200/.test(l) ? 'f200' : /spurt|sprint/i.test(l) ? 'sprint' : /intervall|×|hardt drag/i.test(l) ? 'interval' : '');
  const isToday = (d: number) => today.y === cur.y && today.m === cur.m && today.d === d;
  const step = (k: number) => { const m = cur.m + k; cur = { y: cur.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 }; };
  const count = $derived(cells.reduce((a, c) => a + (c?.items.length ?? 0), 0));
  /** Måneder med treninger, til hopp. */
  const months = $derived([...new Set(days.map((x) => { const t = ymd(x.startMs); return t.y * 12 + t.m; }))].sort((a, b) => a - b));
  const hasPrev = $derived(months.some((x) => x < cur.y * 12 + cur.m));
  const hasNext = $derived(months.some((x) => x > cur.y * 12 + cur.m));
  const jump = (dir: -1 | 1) => { const c = cur.y * 12 + cur.m; const t = dir < 0 ? [...months].reverse().find((x) => x < c) : months.find((x) => x > c); if (t !== undefined) cur = { y: Math.floor(t / 12), m: t % 12 }; };
</script>

<div class="cal">
  <div class="head">
    <button class="nav" onclick={() => step(-1)} aria-label="Forrige måned">‹</button>
    <h2>{monthName}</h2>
    <button class="nav" onclick={() => step(1)} aria-label="Neste måned">›</button>
    <span class="cnt">{count} {count === 1 ? 'trening' : 'treninger'}</span>
    <span class="jmp">
      <button class="lnk" disabled={!hasPrev} onclick={() => jump(-1)}>‹ forrige med trening</button>
      <button class="lnk" disabled={!hasNext} onclick={() => jump(1)}>neste med trening ›</button>
    </span>
  </div>
  <div class="grid" role="grid" aria-label={monthName}>
    {#each ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn'] as wd (wd)}<div class="wd" role="columnheader">{wd}</div>{/each}
    {#each cells as c, i (i)}
      {#if c}
        <div class="day" class:has={c.items.length} class:today={isToday(c.d)} role="gridcell">
          <span class="dn">{c.d}</span>
          {#each c.items as it (it.sid)}
            <button class="tr {it.kind}" onclick={() => onopen(it.sid)} title="Åpne dagen">
              <span class="pl">
                {#if it.kind === 'track'}
                  <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="6" /><rect x="5" y="8.8" width="14" height="6.4" rx="3.2" class="in" /></svg>
                {:else if it.kind === 'indoor'}
                  <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><circle cx="12" cy="10" r="6.5" /><circle cx="12" cy="10" r="1.6" class="dot" /><path d="M6 21h12M8.5 21l2-4.5M15.5 21l-2-4.5" /></svg>
                {:else}
                  <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 21s-6.5-6.1-6.5-11A6.5 6.5 0 0 1 18.5 10c0 4.9-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></svg>
                {/if}
                {it.place}
              </span>
              {#each it.lines.slice(0, 3) as l (l)}<span class="ln">{#if typeOf(l)}<i class="dot {typeOf(l)}" aria-hidden="true"></i>{/if}{l}</span>{/each}
            </button>
          {/each}
        </div>
      {:else}
        <div class="day empty" role="gridcell"></div>
      {/if}
    {/each}
  </div>
</div>

<style>
  .cal { margin: 4px 0 10px; }
  .head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
  h2 { margin: 0; font-size: 20px; font-weight: 800; min-width: 170px; text-align: center; }
  h2::first-letter { text-transform: uppercase; }
  .nav { width: 32px; height: 32px; padding: 0; border-radius: 8px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-primary); font-size: 18px; line-height: 1; cursor: pointer; }
  .cnt { font-size: 13px; color: var(--text-secondary); }
  .jmp { margin-left: auto; display: flex; gap: 14px; }
  .lnk { all: unset; cursor: pointer; color: var(--brand-cyan); font-size: 13px; font-weight: 600; }
  .lnk:disabled { opacity: 0.35; cursor: default; }
  .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
  .wd { font-size: 12px; color: var(--text-secondary); padding: 0 4px 2px; }
  .day { min-height: 92px; border-radius: 8px; border: 1px solid var(--grid); padding: 4px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .day.empty { border-color: transparent; }
  .day.today .dn { background: var(--brand-cream); color: var(--brand-ink); border-radius: 999px; padding: 0 6px; }
  .dn { align-self: flex-start; font-size: 12px; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .day.has .dn { color: var(--text-primary); font-weight: 700; }
  .tr { all: unset; cursor: pointer; display: flex; flex-direction: column; gap: 1px; padding: 2px 0; min-width: 0; }
  .tr:hover .pl { text-decoration: underline; text-underline-offset: 3px; }
  .tr:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; border-radius: 3px; }
  .pl { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pl svg { flex: none; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .pl svg .in { opacity: 0.45; stroke-width: 1.2; }
  .pl svg .dot { fill: currentColor; stroke: none; }
  .dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin-right: 5px; vertical-align: 1px; }
  .dot.f200 { background: var(--brand-red); }
  .dot.interval { background: var(--brand-cyan); }
  .dot.sprint { background: var(--series-7); }
  .ln { font-size: 11px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  @media (max-width: 640px) { .day { min-height: 64px; } .ln { display: none; } }
</style>
