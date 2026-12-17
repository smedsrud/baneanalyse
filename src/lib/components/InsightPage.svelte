<script lang="ts">
  /**
   * Innsikten (feeden på forsiden): opplasting, tester som går ut, gruppering, kalender, «Bare bane» og funnene per
   * dag, per øvelse eller fra favorittene. Kortene og notatene er snippets fra App, så de ser like ut der de brukes ellers.
   */
  import type { Snippet } from 'svelte';
  import type { FeedDay, MultiRow, SensorGap } from '../feedview';
  import type { DragTest, Stance } from '../profile';
  import type { FavF200, FavSeries } from '../favorites';
  import type { Fav } from '../favs.svelte';
  import type { Where } from '../where';
  import type { TestStatus } from './ProfilePage.svelte';
  import FavLists from './FavLists.svelte';
  import { hrm } from '../hrm.svelte';
  import RrCard from './RrCard.svelte';
  import StepCard from './StepCard.svelte';
  import type { StepTest } from '../profile';

  const NO_TRACK = 'Ingen bane';
  let {
    testsDue, groupBy = $bindable(), feedRows, favs, favSeries, favAny, feed, feedShown, onlyTrack, setOnlyTrack, curSid, dayName, whereMap, inSession, nav,
    dragNow, stancesNow, cdaOk, sensorGaps, clock, noLapPress, align, sign, cdaOkOf, analyzingN, analyzeMissing, feedKind, ontests,
    fcard, whereTag, dragNote, stanceNote, onrr, stepsOf,
  }: {
    /** Tester som er gått ut eller går ut snart. */
    testsDue: TestStatus[];
    groupBy: 'day' | 'type' | 'fav';
    /** Dagene som har lagrede funn, alle dager, og dagene som vises («Bare bane»). */
    feedRows: FeedDay[]; feed: FeedDay[]; feedShown: FeedDay[];
    favs: FavF200[]; favSeries: FavSeries[]; favAny: Fav[];
    onlyTrack: boolean;
    setOnlyTrack: (v: boolean) => void;
    curSid: string | null;
    dayName: (ms: number) => string;
    whereMap: Record<string, Where>;
    inSession: (sid: string, f: () => void) => void;
    nav: (href: string) => void;
    dragNow: DragTest | null;
    stancesNow: Stance[];
    /** CdA-målingene i den åpne treningen er bekreftet. */
    cdaOk: boolean;
    sensorGaps: SensorGap[];
    clock: (ms: number) => string;
    /** Sykkeldataene i den åpne treningen har ingen lap-trykk. */
    noLapPress: boolean;
    align: { offsetMs: number; rangeMs: [number, number] } | null;
    sign: (ms: number) => string;
    cdaOkOf: (sid: string) => boolean;
    /** Antall treninger som analyseres nå. */
    analyzingN: number;
    analyzeMissing: () => void;
    feedKind: (sid: string) => string;
    ontests: () => void;
    /** Åpne RR-opptaket i profilen. */
    onrr: (id: string) => void;
    /** Trappa i treningen (progressiv belastningstest), fra sammendraget. */
    stepsOf: (sid: string) => StepTest | null;
    fcard: Snippet<[MultiRow, string]>;
    whereTag: Snippet<[Where]>;
    dragNote: Snippet<[DragTest]>;
    stanceNote: Snippet<[Stance[], string | null, boolean]>;
  } = $props();
</script>

<div class="insight">
  <button class="upl" onclick={() => nav('#/last-opp')}>
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" /></svg>Last opp treningsdata
  </button>
  <h2 class="gh fz">Feed zone</h2>
  {#if testsDue.length}
    <p class="tdue">{testsDue.map((x) => x.state === 'ute' ? `${x.t.name.split(' (')[0]} gikk ut ${new Date(x.until!).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })}` : `${x.t.name.split(' (')[0]} går ut om ${x.left} ${x.left === 1 ? 'dag' : 'dager'}`).join(' · ')} · <button class="lnk" onclick={ontests}>Tester ›</button></p>
  {/if}
  {#if feedRows.length > 1 || favs.length || favSeries.length || favAny.length}
    <div class="gpill" role="radiogroup" aria-label="Grupper funnene">
      <button role="radio" aria-checked={groupBy === 'day'} class:on={groupBy === 'day'} onclick={() => (groupBy = 'day')}>Dag</button>
      {#if feedRows.length > 1}<button role="radio" aria-checked={groupBy === 'type'} class:on={groupBy === 'type'} onclick={() => (groupBy = 'type')}>Øvelse</button>{/if}
      {#if favs.length || favSeries.length || favAny.length}<button role="radio" aria-checked={groupBy === 'fav'} class:on={groupBy === 'fav'} onclick={() => (groupBy = 'fav')}>Favoritter</button>{/if}
    </div>
  {/if}
  <button class="onlyt calb" onclick={() => nav('#/kalender')} title="Kalender">
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>Kalender
  </button>
  {#if feed.some((d) => d.noTrack) && feed.some((d) => !d.noTrack)}
    <button class="onlyt" class:on={onlyTrack} aria-pressed={onlyTrack} onclick={() => setOnlyTrack(!onlyTrack)}>Bare bane</button>
  {/if}
  {#if groupBy === 'fav' && (favs.length || favSeries.length || favAny.length)}
    <p class="favlnk"><button class="lnk" onclick={() => nav('#/favoritter')}>Sammenlign favoritter</button></p>
    {@const favRows = feedRows.flatMap((d) => d.rows!).filter((r) => r.kind === 'f200' && favs.some((f) => f.sid === r.sid && f.segId === r.id))}
    <FavLists {curSid} {dayName} where={(sid, nt) => whereMap[sid]?.label ?? (nt ? NO_TRACK : 'Asker')} open={(sid, href) => inSession(sid, () => nav(href))} />
    {#if favRows.length}<ul class="fcards favcards">{#each favRows as r (r.sid + r.id)}{@render fcard(r, feed.find((d) => d.sid === r.sid)?.day ?? '')}{/each}</ul>{/if}
  {:else if groupBy === 'type' && feedRows.length > 1}
    {@const allRows = feedRows.filter((d) => !onlyTrack || !d.noTrack).flatMap((d) => d.rows!)}
    {#each [['tt', 'Tempoløp'], ['f200', 'F200'], ['interval', 'Intervaller']] as [k, title] (k)}
      {@const rows = allRows.filter((r) => r.kind === k)}
      {#if rows.length}
        <h2 class="gh">{title}</h2>
        <ul class="fcards">{#each rows as r (r.sid + r.id)}{@render fcard(r, feed.find((d) => d.sid === r.sid)?.day ?? '')}{/each}</ul>
      {/if}
    {/each}
  {:else}
    {#each feedShown as d (d.sid)}
      <h2 class="fday"><button class="fdd" onclick={() => inSession(d.sid, () => nav('#/funnet'))} title="Se hele dagen">{d.day}<span class="fdgo" aria-hidden="true">›</span></button><small class="where">{@render whereTag(whereMap[d.sid] ?? (d.noTrack ? { kind: 'outdoor', label: NO_TRACK } : { kind: 'track', label: 'Asker' }))}{feedKind(d.sid) ? ` · ${feedKind(d.sid)}` : ''}{d.kicker && !d.noTrack ? ` · ${d.kicker.replace(/\bF200\b/g, 'Flying 200m')}` : ''}{d.ftp ? ` · FTP ${d.ftp} W` : ''}</small></h2>
      {@const st = stepsOf(d.sid)}
      {@const rrs = hrm.links.filter((l) => l.sid === d.sid)}
      <!-- Trappetest: ett kort med trinnene og DFA-α1, i stedet for intervallen analysen fant oppå trappa -->
      {#if st}<ul class="fcards"><StepCard steps={st} rr={rrs[0] ?? null} onclick={() => inSession(d.sid, () => nav('#/funnet'))} /></ul>
      {:else if rrs.length}<ul class="fcards">{#each rrs as l (l.id)}<RrCard {l} {onrr} />{/each}</ul>{/if}
      {#if d.rows}
        {@const rows = st ? d.rows.filter((r) => r.kind !== 'interval') : d.rows}
        {#if rows.length}
          <ul class="fcards">{#each rows as r (r.sid + r.id)}{@render fcard(r, '')}{/each}</ul>
        {:else if !st}<p class="gnone">Ingen F200 eller intervaller med noe å si.</p>{/if}
        {#if d.live}
          {#if dragNow}{@render dragNote(dragNow)}{/if}
          {#if stancesNow.length}{@render stanceNote(stancesNow, null, cdaOk)}{/if}
          {#if sensorGaps.length}
            <aside class="cfg" aria-label="Bolker uten sensordata">
              <span class="cfgi" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M2 12h4l3-7 4 14 3-7h6" /><path d="M3 3l18 18" /></svg></span>
              <div class="cfgb">
                {#each sensorGaps as g, k (k)}
                  {@const which = g.from === g.to ? `Bolk ${g.from}` : `Bolk ${g.from}–${g.to}`}
                  <p class="cfgh">{#if g.kind === 'tom'}<b>Ingen sensordata i {which.toLowerCase()} ({clock(g.t0)}–{clock(g.t1)}).</b> Verken watt, kadens eller puls, selv om sykkelcomputeren logget. Var den med på sykkelen, eller mistet den sensorene? Bolkene får bare rundetider.{:else}<b>{which} ({clock(g.t0)}–{clock(g.t1)}) har ikke korresponderende sykkeldata.</b> Viser kun rundetider fra banen. Sykkelfila dekker ikke denne tiden: ble opptaket startet sent eller stoppet tidlig, eller går klokka på sykkelcomputeren feil? Juster tiden under synkroniseringen, eller last opp fila som dekker hele økta.{/if}</p>
                {/each}
              </div>
            </aside>
          {/if}
          {#if noLapPress}
            <aside class="cfg" aria-label="Synkronisering uten lap-trykk">
              <span class="cfgi" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 2h6" /></svg></span>
              <div class="cfgb">
                <p class="cfgh"><b>Ingen lap-trykk i sykkeldataene.</b> Tiden er i stedet justert mot klokka og farten{align ? ` (forskyvning ${sign(align.offsetMs)} s, sannsynlig ${sign(align.rangeMs[0])} til ${sign(align.rangeMs[1])} s)`.replace(/(\d)\.(\d)/g, '$1,$2') : ''}. Det er vanligvis bra nok, men trykk lap ved passering av start/mål neste gang for sikrere synkronisering.</p>
                <button class="cfgl" onclick={() => nav('#/innstillinger')}>Sjekk synkroniseringen ›</button>
              </div>
            </aside>
          {/if}
        {:else if d.stances.length}{@render stanceNote(d.stances, d.sid, cdaOkOf(d.sid))}{/if}
      {:else}
        <button class="fco fpend" disabled={analyzingN > 0} onclick={() => analyzeMissing()}><small>{d.noTrack ? 'Sykkeldata uten bane' : `${d.nLaps} runder, ${d.hasRide ? 'banedata og sykkeldata' : 'banedata med kun rundetider'}`}. Ikke analysert med denne versjonen ennå.</small><span class="fpgo">{analyzingN > 0 ? `Analyserer (${analyzingN} igjen)` : 'Analyser ›'}</span></button>
      {/if}
    {/each}
  {/if}

  <p class="ifoot">Resultat → mulig: for F200 er det tiden minus det modellen mener kunne vært spart. For intervaller er tapet tiden som gikk da farten falt mot slutten, mot farten i første del (første runde, akselerasjonen, regnes ikke med). Tidene er anslag fra en modell av deg, sykkelen og banen. Bruk dem til å se hva som betyr mest, ikke som fasit.</p>
</div>

<style>
  /* Kopiert fra App.svelte: reglene som treffer denne siden, i samme rekkefølge. */
  .insight { max-width: 680px; margin: 0 auto; }
  .fcards { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .fco { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: stretch; gap: 3px; text-align: left; padding: 11px 13px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); }
  .fco:hover { border-color: var(--grid-strong); }
  .fco small { font-size: 13px; line-height: 1.4; color: var(--text-secondary); }
  .cfg { display: flex; gap: 12px; margin: 14px 0 0; padding: 12px 4px 12px 0; border-top: 1px dashed var(--grid-strong); border-bottom: 1px dashed var(--grid-strong); }
  .cfgi { flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; color: var(--text-secondary); border: 1px solid var(--grid-strong); }
  .cfgi svg { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
  .cfgb { min-width: 0; flex: 1; }
  .cfgh { margin: 0 0 6px; font-size: 13px; line-height: 1.45; color: var(--text-secondary); }
  .cfgh b { color: var(--text-primary); }
  .cfgl { margin-top: 6px; padding: 2px 0; border: 0; background: none; font-size: 13px; font-weight: 600; color: var(--text-secondary); }
  .cfgl:hover { background: none; color: var(--text-primary); }
  .fday { display: flex; flex-direction: column; gap: 2px; margin: 26px 0 10px; padding-top: 14px; border-top: 1px solid var(--grid); font-size: 17px; font-weight: 800; }
  .insight > .fday:first-of-type { margin-top: 4px; padding-top: 0; border-top: 0; }
  .fday .fdd { all: unset; cursor: pointer; display: inline-flex; align-items: baseline; gap: 6px; font: inherit; color: var(--day-c); }
  .fday .fdd:hover { color: var(--brand-cyan); }
  .fday .fdd:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; border-radius: 4px; }
  .fday .fdd::first-letter { text-transform: uppercase; }
  .fdgo { font-size: 20px; font-weight: 400; color: var(--text-secondary); }
  /* Vanlig grå knapp (som Kalender), ikke en stiplet slippsone: selve opplastingsområdet er på opplastingssiden */
  .upl { display: inline-flex; align-items: center; gap: 6px; margin: 4px 0 6px; padding: 5px 12px; border-radius: 999px; border: 1px solid var(--grid-strong);
    background: transparent; color: var(--text-secondary); font: inherit; font-size: 13px; cursor: pointer; }
  .upl:hover { color: var(--text-primary); }
  .upl svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .fz { margin-top: 14px; }
  .fday small { font-size: 12.5px; font-weight: 500; color: var(--text-secondary); }
  .fpend { width: 100%; display: flex; flex-direction: row; align-items: center; justify-content: space-between; gap: 10px; text-align: left; }
  .fpgo { flex: none; font-size: 13px; font-weight: 700; color: var(--brand-yellow); }
  .gpill { display: inline-flex; margin: 10px 0 4px; padding: 3px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--grid); }
  .gpill button { padding: 5px 14px; border: 0; border-radius: 999px; background: none; font-size: 13px; font-weight: 600; color: var(--text-secondary); }
  .gpill button.on { background: var(--brand-ink); color: var(--brand-cream); }
  @media (prefers-color-scheme: dark) { .gpill button.on { background: var(--brand-cream); color: var(--brand-ink); } }
  .gh { display: flex; align-items: baseline; gap: 10px; margin: 22px 0 0; font-size: 17px; font-weight: 800; }
  .gh::first-letter { text-transform: uppercase; }
  .gnone { margin: 8px 0 0; font-size: 13px; color: var(--text-secondary); }
  .ifoot { margin: 18px 0 20px; font-size: 13px; line-height: 1.5; color: var(--text-secondary); }
  .onlyt { margin: 0 0 10px 8px; padding: 5px 12px; border-radius: 999px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-secondary); font: inherit; font-size: 13px; cursor: pointer; }
  .calb { display: inline-flex; align-items: center; gap: 6px; }
  .calb svg { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
  .onlyt.on { border-color: var(--brand-cream); color: var(--text-primary); }
  .favcards { margin-top: 16px; }
  .favlnk { margin: 0 0 8px; }
  .tdue { margin: 10px 0 0; font-size: 13px; color: var(--text-secondary); }
</style>
