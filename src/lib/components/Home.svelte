<script lang="ts">
  import Logo from './Logo.svelte';
  import { isVinkFit } from '../parse/vinksite';
  import type { SessionInfo } from '../store';
  import { hrm } from '../hrm.svelte';
  import { flip } from 'svelte/animate';
  import { crossfade, scale, slide } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';

  let { onanalyze, queue = [], kindOf, kindCheck, onkind, onqueueopen, ontest, oncontinue = null, onsettings, onprofile, error = '', notice = '', sessions = [], usage = null, onopen, ondelete, onbackup, onrestore }: {
    /** Legg filene i køen: de grupperes per dag og analyseres én dag om gangen. */
    onanalyze: (files: File[]) => void;
    /** Køen: én rad per dag med filene, status og treningene som ble analysert. */
    queue?: { rr?: string; key: string; date: string; files: { name: string; kind: string }[]; status: string; sids: string[]; msg: string }[];
    /** Type per trening (Trening, Ritt, Test: …) som lenke; trykk åpner valget. */
    kindOf?: (sid: string) => string;
    /** Sjekken når treningen er merket som test: godkjent eller ikke, og hvorfor. */
    kindCheck?: (sid: string) => { ok: boolean; text: string } | null;
    onkind?: (sid: string) => void;
    onqueueopen?: (sid: string) => void;
    ontest: () => void;
    /** Data er allerede lastet: vis snarvei tilbake til analysen. */
    oncontinue?: (() => void) | null;
    /** Åpne innstillingene (rytter og sykkel), også før filene er lastet inn. */
    onsettings?: () => void;
    /** Åpne profilen (kraftkurve, CP, W′, sittestilling). */
    onprofile?: () => void;
    error?: string;
    /** Melding etter lagring/import. */
    notice?: string;
    sessions?: SessionInfo[];
    usage?: { used: number; quota: number; persisted: boolean } | null;
    /** Mange filer på en gang: sorter etter dato og lagre som økter. */
    onopen?: (id: string) => void;
    ondelete?: (id: string) => void;
    onbackup?: () => void;
    onrestore?: (file: File) => void;
  } = $props();

  /** Introen spilles første gang logoen vises i denne treningen. */
  const intro = (() => { try { if (sessionStorage.getItem('tp.intro')) return false; sessionStorage.setItem('tp.intro', '1'); } catch { /* ingen lagring */ } return true; })();

  let over = $state(false);
  /** Slipp eller velg filer: rett i køen. */
  function take(files: FileList | File[] | null | undefined) { const fs = [...(files ?? [])]; if (fs.length) onanalyze(fs); }
  const STATUS: Record<string, string> = { venter: 'Venter', analyserer: 'Analyserer', ferdig: 'Ferdig', fantes: 'Duplikat', feil: 'Feil' };
  /** Lange filnavn kortes i midten, så både starten og datoen på slutten synes. */
  const short = (n: string) => (n.length > 30 ? `${n.slice(0, 12)}…${n.slice(-15)}` : n);
  /** «onsdag 2. des 2026» */
  const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }).replace(/\.(?= \d{4})/, '');
  const pick = (e: Event) => { take((e.currentTarget as HTMLInputElement).files); (e.currentTarget as HTMLInputElement).value = ''; };
  /**
   * Et RR-opptak som er koblet til treningen i en annen rad, smelter inn i den raden: fila flyr over, og raden den
   * lå i krymper bort.
   */
  const [send, receive] = crossfade({ duration: 500, easing: cubicOut, fallback: (n) => scale(n, { start: 0.9, duration: 250 }) });
  const rows = $derived.by(() => {
    const extra = new Map<string, QRow['files']>(), gone = new Set<string>();
    for (const q of queue) {
      const sid = q.rr ? hrm.links.find((l) => l.id === q.rr)?.sid : undefined;
      const host = sid ? queue.find((x) => !x.rr && x.sids.includes(sid)) : undefined;
      if (host) { gone.add(q.key); extra.set(host.key, [...(extra.get(host.key) ?? []), ...q.files]); }
    }
    return queue.filter((q) => !gone.has(q.key)).map((q) => (extra.has(q.key) ? { ...q, files: [...q.files, ...extra.get(q.key)!] } : q));
  });
  type QRow = (typeof queue)[number];
  /** Lagrede treninger, 5 per side (nyeste først). */
  const PER = 5;
  let page = $state(0);
  const pages = $derived(Math.max(1, Math.ceil(sessions.length / PER)));
  $effect(() => { if (page >= pages) page = pages - 1; });
  const shownSessions = $derived(sessions.slice(page * PER, (page + 1) * PER));
  function drop(e: DragEvent) { e.preventDefault(); over = false; take(e.dataTransfer?.files); }
</script>

<div class="home">
  <div class="hero">
    {#if onprofile}
      <button class="gear prof" onclick={onprofile} aria-label="Din profil" title="Din profil">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.2 3.6-7 8-7s8 2.8 8 7" /></svg>
      </button>
    {/if}
    {#if onsettings}
      <button class="gear" onclick={onsettings} aria-label="Innstillinger" title="Rytter og sykkel">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
      </button>
    {/if}
    <div class="mark"><Logo animate={intro} /></div>
    <p class="payoff" class:late={intro}>Your <em>slightly</em> smarter-than-you analysis tool for individual track performances</p>
  </div>

  <div class="form">
    <label class="zone" class:over
      ondragover={(e) => { e.preventDefault(); over = true; }} ondragleave={() => (over = false)} ondrop={drop}>
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" /></svg>
      <b>Slipp filene her</b>
      <small>FIT, CSV</small>
      <input type="file" accept=".csv,.fit" multiple onchange={pick} />
    </label>
    {#if queue.length}
      <ul class="queue" aria-live="polite">
        {#each [...rows].reverse() as q (q.key)}
          <li class="q {q.status}" animate:flip={{ duration: 400, easing: cubicOut }} out:slide={{ duration: 400, easing: cubicOut }}>
            <div class="qh">
              <b>{q.date ? dayLabel(q.date) : 'Fil'}</b>
              {#if q.sids.length && onkind && kindOf && (q.status === 'ferdig' || q.status === 'fantes')}<button class="qkl" onclick={() => onkind(q.sids[q.sids.length - 1])} title="Type trening">{kindOf(q.sids[q.sids.length - 1])}</button>{/if}
              <span class="qs">{#if q.status === 'analyserer' || q.status === 'venter'}<i class="spin" aria-hidden="true"></i>{/if}{STATUS[q.status] ?? q.status}</span>
              {#if q.sids.length && onqueueopen}<button class="qo" onclick={() => onqueueopen(q.sids[q.sids.length - 1])}>Åpne ›</button>{/if}
            </div>
            {#if q.files.length}
              <ul class="qf">
                {#each q.files as f (f.name)}<li in:receive={{ key: f.name }} out:send|global={{ key: f.name }}><span class="chip {f.kind === 'Banedata' ? 'tr' : f.kind === 'Innetrening' ? 'in' : 'ri'}">{f.kind}</span><span class="fn" title={f.name}>{short(f.name)}</span></li>{/each}
              </ul>
            {/if}
            {#if q.msg}<small class="qm">{q.msg}</small>{/if}
            {#if q.sids.length && kindCheck}{@const kc = kindCheck(q.sids[q.sids.length - 1])}{#if kc}<small class="qm" class:qbad={!kc.ok}>{kc.text}</small>{/if}{/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}

    <div class="or"><span>eller</span></div>
    <button class="test" onclick={ontest}>Prøv med eksempeldata <small>29.11: 3 intervaller og 3 F200</small></button>
    {#if oncontinue}<button class="test" onclick={oncontinue}>Til innsikt →</button>{/if}

    {#if notice}<p class="ok" role="status">{notice}</p>{/if}

    {#if sessions.length}
      <h2 class="sess-h">Lagrede treninger</h2>
      <ul class="sess">
        {#each shownSessions as s (s.id)}
          <li>
            <button class="open" onclick={() => onopen?.(s.id)}>
              <b>{dayLabel(s.date)}</b>
              <small>{s.timing.name === 'Ingen bane' ? 'Sykkeldata uten bane' : `${s.nLaps} runder, ${s.ride ? 'banedata og sykkeldata' : 'banedata med kun rundetider'}`}</small>
            </button>
            <button class="del" onclick={() => { if (confirm(`Slette treningen ${dayLabel(s.date)}?`)) ondelete?.(s.id); }} aria-label="Slett treningen {s.date}" title="Slett">×</button>
          </li>
        {/each}
      </ul>
      {#if pages > 1}
        <nav class="pg" aria-label="Sider med lagrede treninger">
          <button onclick={() => (page = Math.max(0, page - 1))} disabled={page === 0} aria-label="Nyere"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg></button>
          <span>{page + 1} av {pages}</span>
          <button onclick={() => (page = Math.min(pages - 1, page + 1))} disabled={page === pages - 1} aria-label="Eldre"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg></button>
        </nav>
      {/if}
    {/if}

    {#if onbackup || onrestore}
      <div class="backup">
        <button class="link" onclick={onbackup} disabled={!sessions.length}>Last ned backup</button>
        <label class="link">Importer backup<input type="file" accept=".json,application/json" onchange={(e) => { const f = (e.currentTarget as HTMLInputElement).files?.[0]; if (f) onrestore?.(f); (e.currentTarget as HTMLInputElement).value = ''; }} /></label>
        {#if usage}<small>{sessions.length} treninger · {(usage.used / 1e6).toFixed(1)} MB brukt av ca {(usage.quota / 1e9).toFixed(1)} GB{usage.persisted ? '' : ' · nettleseren kan slette dem hvis plassen blir trang. Last ned backup av og til'}</small>{/if}
      </div>
    {/if}

    <p class="priv">Filene leses bare på denne enheten, og treningene lagres i nettleseren din. For turer ute sendes bare startpunktet til OpenStreetMap, for å finne stedet.</p>
  </div>
</div>

<style>
  .qkl { all: unset; cursor: pointer; font-size: 13px; color: var(--text-secondary); text-decoration: underline; text-decoration-color: var(--grid-strong); text-underline-offset: 3px; }
  .qkl:hover { color: var(--text-primary); }
  .qbad { color: var(--status-warn); }
  .zone { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 34px 16px; border: 2px dashed var(--grid-strong); border-radius: 14px; text-align: center; cursor: pointer; color: var(--text-primary); transition: border-color 0.15s, background 0.15s; }
  .zone:hover, .zone.over { border-color: var(--brand-cyan); background: color-mix(in srgb, var(--brand-cyan) 6%, transparent); }
  .zone svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; opacity: 0.8; }
  .zone b { font-size: 16px; }
  .zone small { color: var(--text-secondary); font-size: 13px; }
  .zone input { display: none; }
  .queue { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .q { border: 1px solid var(--grid); border-radius: 10px; padding: 8px 12px; }
  .q.feil { border-color: color-mix(in srgb, var(--brand-red) 60%, var(--grid)); }
  .qh { display: flex; align-items: center; gap: 10px; }
  .qh b { font-size: 14px; }
  .qh b::first-letter { text-transform: uppercase; }
  .qs { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; font-size: 12px; color: var(--text-secondary); }
  .q.ferdig .qs { color: var(--status-good); }
  .qo { all: unset; cursor: pointer; color: var(--brand-cyan); font-size: 13px; font-weight: 600; }
  .qf { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
  .qf li { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .fn { font-size: 12px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .chip { flex: none; }
  .chip { font-size: 11px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--grid-strong); color: var(--text-secondary); }
  .chip.tr { border-color: var(--brand-red); }
  .chip.ri { border-color: var(--series-7); }
  .chip.in { border-color: var(--brand-cyan); }
  .qm { display: block; margin-top: 4px; color: var(--text-secondary); font-size: 12px; }
  .spin { width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--grid-strong); border-top-color: var(--brand-cyan); animation: sp 0.8s linear infinite; }
  @keyframes sp { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
  .home { min-height: 100svh; display: flex; flex-direction: column; }
  .hero { background: var(--brand-ink); color: var(--brand-cream); padding: max(28px, env(safe-area-inset-top, 0px)) 16px 22px; text-align: center; position: relative; }
  .gear { position: absolute; right: max(10px, env(safe-area-inset-right, 0px)); top: max(10px, env(safe-area-inset-top, 0px)); z-index: 2; width: 40px; height: 40px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 10px; background: none; color: var(--brand-cream); opacity: 0.8; }
  .gear.prof { right: calc(max(10px, env(safe-area-inset-right, 0px)) + 44px); }
  .gear:hover { background: rgb(239 229 211 / 0.1); opacity: 1; }
  .gear svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .hero::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 6px; background: var(--stripes); }
  .mark { width: min(560px, 92%); margin: 0 auto; }
  .payoff { margin: 14px auto 0; font-size: 14px; line-height: 1.4; letter-spacing: 0.01em; opacity: 0.82; text-wrap: balance; }
  /* Kommer etter at logoen er ferdig animert */
  .payoff.late { animation: payin 0.7s ease-out 2.6s both; }
  @keyframes payin { from { opacity: 0; transform: translateY(6px); } to { opacity: 0.82; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .payoff.late { animation: none; } }

  .form { width: min(520px, 100%); box-sizing: border-box; margin: 0 auto; padding: 26px 16px 32px; display: flex; flex-direction: column; gap: 12px; }
  .or { display: flex; align-items: center; gap: 10px; color: var(--text-secondary); font-size: 12px; margin: 4px 0; }
  .or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--grid); }
  .test { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 12px; border-radius: 10px; font-size: 15px; }
  .test small { color: var(--text-secondary); font-size: 12px; }
  .err { color: var(--status-critical); font-size: 13px; margin: 0; }
  .priv { text-align: center; font-size: 12px; color: var(--text-secondary); margin: 8px 0 0; }
  .ok { color: var(--status-good); font-size: 14px; margin: 0; }
  .sess-h { font-size: 15px; margin: 8px 0 0; }
  .pg { display: flex; align-items: center; justify-content: center; gap: 12px; margin: 10px 0 0; font-size: 13px; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .pg button { display: grid; place-items: center; box-sizing: border-box; width: 32px; height: 32px; padding: 0; border-radius: 50%; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-secondary); cursor: pointer; }
  .pg svg { display: block; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .pg button:hover:not(:disabled) { color: var(--text-primary); }
  .pg button:disabled { opacity: 0.35; cursor: default; }
  .sess .open b::first-letter { text-transform: uppercase; }
  .sess { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .sess li { display: flex; gap: 6px; align-items: stretch; }
  .sess .open { flex: 1; display: flex; flex-direction: column; align-items: flex-start; text-align: left; padding: 10px 12px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); }
  .sess .open small { color: var(--text-secondary); font-size: 12px; }
  .sess .del { flex: none; width: 40px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); font-size: 18px; color: var(--text-secondary); }
  .backup { display: flex; flex-wrap: wrap; gap: 6px 16px; align-items: baseline; }
  .backup small { flex-basis: 100%; color: var(--text-secondary); font-size: 12px; }
  .backup label.link { cursor: pointer; }
  .backup label.link input { display: none; }
  .link { background: none; border: none; padding: 0; color: var(--brand-cyan, var(--series-1)); text-decoration: underline; font-size: 14px; cursor: pointer; }
  .link:disabled { opacity: 0.45; cursor: default; }
</style>
