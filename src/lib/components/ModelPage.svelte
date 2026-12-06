<script lang="ts">
  /**
   * Modellen: de personlige tallene slik de er i bruk nå (kort med historikk), og et tre med én node per dag.
   * Til venstre det du har satt eller bekreftet selv, til høyre det appen har oppdatert. Hver dag er lukket som
   * standard; åpnet viser den gammel og ny verdi, kilde og utslag. Første versjon av modellen ligger nederst.
   */
  export interface ModelCard { key: string; label: string; value: string; unit: string; band?: string; src: string; own: boolean; uses: string; hist: number[]; color: string }
  export interface ModelEvent { ms: number; key: string; label: string; from: string | null; to: string; src: string; sid?: string; day?: string; impact: string[]; color: string; user: boolean }
  export interface ModelVersion { v: string; ms: number; title: string; text: string }
  let { cards, events, versions, current, onopen }: {
    cards: ModelCard[]; events: ModelEvent[]; versions: ModelVersion[]; current: string; onopen: (sid: string) => void;
  } = $props();

  let only = $state<string | null>(null);
  const dayKey = (ms: number) => new Date(ms).toDateString();
  const date = (ms: number) => new Date(ms).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' });

  type Day = { kind: 'day'; ms: number; user: ModelEvent[]; auto: ModelEvent[] };
  type Ver = { kind: 'ver'; ms: number; ver: ModelVersion };
  const first = $derived(versions.reduce<ModelVersion | null>((a, v) => (!a || v.ms < a.ms ? v : a), null));
  const items = $derived.by<(Day | Ver)[]>(() => {
    const m = new Map<string, Day>();
    for (const e of events) {
      if (only && e.key !== only) continue;
      const k = dayKey(e.ms);
      const d = m.get(k) ?? { kind: 'day' as const, ms: e.ms, user: [], auto: [] };
      d.ms = Math.max(d.ms, e.ms);
      (e.user ? d.user : d.auto).push(e);
      m.set(k, d);
    }
    const later = only ? [] : versions.filter((v) => v !== first).map((ver) => ({ kind: 'ver' as const, ms: ver.ms, ver }));
    return [...m.values(), ...later].sort((a, b) => b.ms - a.ms);
  });
  const summary = (xs: ModelEvent[]) => xs.map((e) => `${e.label} ${e.to}`).join(' · ');

  function spark(v: number[]) {
    if (v.length < 2) return '';
    const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
    return v.map((y, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * 96 + 2).toFixed(1)} ${(22 - ((y - lo) / span) * 18).toFixed(1)}`).join(' ');
  }
</script>

{#snippet change(e: ModelEvent)}
  <div class="ch">
    <p class="cht">
      <span class="pl"><i style:background={e.color}></i>{e.label}</span>
      {#if e.from !== null}<span class="old">{e.from}</span><span class="arr" aria-label="til">→</span>{/if}
      <b>{e.to}</b>
    </p>
    <p class="src">{e.src}{#if e.sid && e.day}{' · '}<button class="lnk" onclick={() => onopen(e.sid!)}>{e.day}</button>{/if}</p>
    {#if e.impact.length}<ul class="imp">{#each e.impact as x, j (j)}<li>{x}</li>{/each}</ul>{/if}
  </div>
{/snippet}

{#snippet branch(xs: ModelEvent[], side: 'user' | 'auto', ms: number)}
  <details class="card {side}">
    <summary><span class="side">{date(ms)} · {side === 'user' ? 'Satt av deg' : 'Automatisk'}</span><span class="sum">{summary(xs)}</span></summary>
    {#each xs as e, k (k)}{@render change(e)}{/each}
  </details>
{/snippet}

<div class="mp">
  <div class="mtop">
    <h1 class="mh">Modellen</h1>
    <span class="mv">versjon {current}</span>
  </div>

  <ul class="cards">
    {#each cards as c (c.key)}
      <li class="pc" class:dim={!c.own}>
        <button type="button" class:sel={only === c.key} onclick={() => (only = only === c.key ? null : c.key)} aria-pressed={only === c.key}>
          <span class="cl">{c.label}</span>
          <span class="cvv"><b>{c.value}</b>{#if c.unit}<small>{c.unit}</small>{/if}</span>
          {#if c.band}<span class="cb" title="Usikkerhet i anslaget (95 %): bare tilfeldig spredning, ikke systematiske feil som hjulkjøring">{c.band}</span>{/if}
          {#if c.hist.length > 1}<svg viewBox="0 0 100 24" class="sp" aria-hidden="true"><path d={spark(c.hist)} style:stroke={c.color} /></svg>{:else}<span class="sp"></span>{/if}
          <span class="cs">{c.src}</span>
          <span class="cu">{c.uses}</span>
        </button>
      </li>
    {/each}
  </ul>

  <div class="tree">
    <div class="heads" aria-hidden="true"><span>Satt av deg</span><span></span><span>Automatisk</span></div>
    {#each items as it, k (k)}
      {#if it.kind === 'ver'}
        <section class="vrow">
          <span class="dot v" aria-hidden="true"></span>
          <details class="card ver">
            <summary><time>{date(it.ms)}</time><span class="sum">Modell {it.ver.v} · {it.ver.title}</span></summary>
            <p class="vt">{it.ver.text}</p>
          </details>
        </section>
      {:else}
        <section class="drow" class:both={it.user.length && it.auto.length}>
          <div class="l">{#if it.user.length}{@render branch(it.user, 'user', it.ms)}{/if}</div>
          <div class="mid"><span class="dot" aria-hidden="true"></span><time>{date(it.ms)}</time></div>
          <div class="r">{#if it.auto.length}{@render branch(it.auto, 'auto', it.ms)}{/if}</div>
        </section>
      {/if}
    {/each}
    {#if first && !only}
      <section class="vrow">
        <span class="dot v" aria-hidden="true"></span>
        <details class="card ver">
          <summary><time>{date(first.ms)}</time><span class="sum">Modell {first.v} · {first.title}</span></summary>
          <p class="vt">{first.text}</p>
        </details>
      </section>
    {/if}
  </div>
</div>

<style>
  .mp { padding-bottom: 30px; }
  .mtop { display: flex; align-items: baseline; gap: 12px; margin: 6px 0 14px; }
  .mh { margin: 0; font-size: 28px; font-weight: 800; }
  .mv { font-size: 13px; color: var(--text-secondary); font-variant-numeric: tabular-nums; }

  /* Kortene: nøytrale, uten fargekanter */
  .cards { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); gap: 10px; }
  .pc button { all: unset; box-sizing: border-box; cursor: pointer; display: grid; gap: 4px; width: 100%; height: 100%; padding: 12px 14px; border-radius: 12px; background: var(--surface-2); border: 1px solid var(--grid); }
  .pc button:hover { border-color: var(--grid-strong); }
  .pc button.sel { border-color: var(--text-primary); }
  .pc.dim button { background: transparent; border-style: dashed; }
  .pc.dim .cvv b { color: var(--text-secondary); }
  .cl { font-size: 12px; color: var(--text-secondary); }
  .cvv { display: flex; align-items: baseline; gap: 4px; }
  .cvv b { font-size: 24px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .cvv small { font-size: 12px; color: var(--text-secondary); }
  .sp { display: block; width: 100%; height: 24px; }
  .sp path { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
  .cb { font-size: 12px; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .cs { font-size: 12px; font-weight: 600; }
  .cu { font-size: 11px; line-height: 1.35; color: var(--text-secondary); }

  /* Treet: stamme i midten, greiner ut til hver side, forskjøvet når begge sider har noe */
  .tree { position: relative; margin-top: 26px; }
  .tree::before { content: ''; position: absolute; left: 50%; top: 30px; bottom: 18px; width: 2px; margin-left: -1px; background: var(--grid-strong); }
  .heads { display: grid; grid-template-columns: 1fr 120px 1fr; margin-bottom: 8px; font-size: 12px; font-weight: 600; color: var(--text-secondary); }
  .heads span:first-child { text-align: right; padding-right: 6px; }
  .heads span:last-child { padding-left: 6px; }
  .drow { display: grid; grid-template-columns: 1fr 120px 1fr; align-items: start; position: relative; padding: 6px 0; }
  .mid { position: relative; display: flex; flex-direction: column; align-items: center; padding-top: 12px; }
  .mid time { margin-top: 6px; padding: 0 4px; font-size: 11px; color: var(--text-secondary); background: var(--surface-1); font-variant-numeric: tabular-nums; position: relative; }
  .dot { width: 12px; height: 12px; border-radius: 50%; background: var(--text-primary); box-shadow: 0 0 0 4px var(--surface-1); position: relative; }
  .l { display: flex; justify-content: flex-end; }
  .r { display: flex; justify-content: flex-start; }
  /* Grenen: en kort strek fra kortet inn mot stammen */
  .l .card, .r .card { position: relative; }
  .l .card::after, .r .card::before { content: ''; position: absolute; top: 17px; width: 60px; height: 2px; background: var(--grid-strong); }
  .l .card::after { right: -60px; }
  .r .card::before { left: -60px; }

  .card { width: min(100%, 360px); border: 1px solid var(--grid); border-radius: 12px; background: var(--surface-2); }
  .card summary { list-style: none; cursor: pointer; display: flex; flex-direction: column; gap: 2px; padding: 9px 12px; }
  .card summary::-webkit-details-marker { display: none; }
  .card summary:hover .sum { text-decoration: underline; text-underline-offset: 3px; }
  .side { display: none; font-size: 11px; color: var(--text-secondary); }
  .sum { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .card[open] summary { border-bottom: 1px solid var(--grid); }
  .ch { padding: 10px 12px; }
  .ch + .ch { border-top: 1px solid var(--grid); }
  .cht { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; font-size: 14px; font-variant-numeric: tabular-nums; }
  .pl { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; margin-right: 4px; }
  .pl i { width: 8px; height: 8px; border-radius: 50%; }
  .old { color: var(--text-secondary); text-decoration: line-through; }
  .arr { color: var(--text-secondary); }
  .src { margin: 3px 0 0; font-size: 12px; color: var(--text-secondary); }
  .lnk { all: unset; cursor: pointer; color: var(--brand-cyan); font-weight: 600; }
  .imp { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
  .imp li { font-size: 12px; padding: 3px 9px; border-radius: 8px; border: 1px solid var(--grid); font-variant-numeric: tabular-nums; }

  .vrow { display: flex; flex-direction: column; align-items: center; padding: 14px 0 6px; position: relative; }
  .dot.v { width: 14px; height: 14px; background: var(--surface-1); border: 2px solid var(--text-primary); margin-bottom: 8px; }
  .card.ver { width: min(100%, 440px); background: var(--surface-1); border-color: var(--grid-strong); position: relative; }
  .card.ver summary { align-items: center; text-align: center; }
  .card.ver summary time { font-size: 11px; color: var(--text-secondary); }
  .vt { margin: 0; padding: 10px 14px 12px; font-size: 13px; line-height: 1.5; color: var(--text-secondary); }

  /* Smalt: stammen til venstre, alt på én side, med «Satt av deg»/«Automatisk» i kortet */
  @media (max-width: 640px) {
    .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .cvv b { font-size: 20px; }
    .tree::before { left: 7px; }
    .heads { display: none; }
    .drow { grid-template-columns: 1fr; padding-left: 26px; gap: 6px; }
    .mid { position: absolute; left: 1px; top: 6px; align-items: flex-start; padding-top: 0; }
    .mid time { display: none; }
    .l, .r { justify-content: flex-start; }
    .l:empty, .r:empty { display: none; }
    .drow.both .r { margin-top: 0; }
    .l .card::after, .r .card::before { display: none; }
    .card { width: 100%; }
    .side { display: block; }
    .vrow { align-items: stretch; padding-left: 26px; }
    .dot.v { position: absolute; left: 0; top: 16px; }
    .card.ver summary { align-items: flex-start; text-align: left; }
  }
</style>
