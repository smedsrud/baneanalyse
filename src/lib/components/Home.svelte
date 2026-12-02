<script lang="ts">
  import Logo from './Logo.svelte';
  import { isVinkFit } from '../parse/vinksite';
  import type { SessionInfo } from '../store';

  let { onanalyze, ontest, oncontinue = null, onsettings, error = '', notice = '', sessions = [], usage = null, onfiles, onopen, ondelete, onbackup, onrestore }: {
    onanalyze: (timing: File, ride: File | null) => void;
    ontest: () => void;
    /** Data er allerede lastet: vis snarvei tilbake til analysen. */
    oncontinue?: (() => void) | null;
    /** Åpne innstillingene (rytter og sykkel), også før filene er lastet inn. */
    onsettings?: () => void;
    error?: string;
    /** Melding etter lagring/import. */
    notice?: string;
    sessions?: SessionInfo[];
    usage?: { used: number; quota: number; persisted: boolean } | null;
    /** Mange filer på en gang: sorter etter dato og lagre som økter. */
    onfiles?: (files: File[]) => void;
    onopen?: (id: string) => void;
    ondelete?: (id: string) => void;
    onbackup?: () => void;
    onrestore?: (file: File) => void;
  } = $props();

  /** Introen spilles første gang logoen vises i denne treningen. */
  const intro = (() => { try { if (sessionStorage.getItem('tp.intro')) return false; sessionStorage.setItem('tp.intro', '1'); } catch { /* ingen lagring */ } return true; })();

  let timingFile = $state<File | null>(null);
  let rideFile = $state<File | null>(null);
  let note = $state('');
  let over = $state(false);

  /** Sorterer filene: CSV og VinkSite-FIT er tidtaking, annen FIT er sykkelcomputer. */
  async function take(files: FileList | File[] | null | undefined) {
    note = '';
    const list = [...(files ?? [])];
    // Flere enn to filer: sorter etter dato og lagre som økter
    if (list.length > 2 && onfiles) { onfiles(list); return; }
    for (const f of list) {
      const n = f.name.toLowerCase();
      if (n.endsWith('.csv')) timingFile = f;
      else if (n.endsWith('.fit')) {
        try { if (isVinkFit(await f.arrayBuffer())) timingFile = f; else rideFile = f; }
        catch { note = `Kunne ikke lese ${f.name}`; }
      } else note = `${f.name}: bruk .csv eller .fit`;
    }
  }
  const pick = (e: Event) => { take((e.currentTarget as HTMLInputElement).files); (e.currentTarget as HTMLInputElement).value = ''; };
  function drop(e: DragEvent) { e.preventDefault(); over = false; take(e.dataTransfer?.files); }
  const size = (f: File) => (f.size > 1e6 ? `${(f.size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1e3))} kB`);
</script>

<div class="home">
  <div class="hero">
    {#if onsettings}
      <button class="gear" onclick={onsettings} aria-label="Innstillinger" title="Rytter og sykkel">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
      </button>
    {/if}
    <div class="mark"><Logo animate={intro} /></div>
    <p class="payoff" class:late={intro}>Your <em>slightly</em> smarter-than-you analysis tool for individual track performances</p>
  </div>

  <div class="form">
    <div class="drop" class:over role="group" aria-label="Filer"
      ondragover={(e) => { e.preventDefault(); over = true; }} ondragleave={() => (over = false)} ondrop={drop}>
      <div class="slot" class:ok={timingFile}>
        <span class="ico" aria-hidden="true">{timingFile ? '✓' : '1'}</span>
        <div class="txt">
          <b>Banedata</b>
          <small>{timingFile ? `${timingFile.name} · ${size(timingFile)}` : 'CSV eller FIT'}</small>
        </div>
        <label class="pick">{timingFile ? 'Bytt' : 'Velg'}<input type="file" accept=".csv,.fit" onchange={pick} /></label>
      </div>
      <div class="plus" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M12 5v14M5 12h14" /></svg></div>
      <div class="slot" class:ok={rideFile}>
        <span class="ico" aria-hidden="true">{rideFile ? '✓' : '2'}</span>
        <div class="txt">
          <b>Sykkeldata</b>
          <small>{rideFile ? `${rideFile.name} · ${size(rideFile)}` : 'FIT inkl. watt, kadens, HR'}</small>
        </div>
        {#if rideFile}<button class="x" onclick={() => (rideFile = null)} aria-label="Fjern fila fra sykkelcomputeren">×</button>{/if}
        <label class="pick">{rideFile ? 'Bytt' : 'Velg'}<input type="file" accept=".fit" onchange={pick} /></label>
      </div>
      <label class="many">eller slipp flere økter her, så sorterer jeg etter dato, eller <u>velg flere på en gang</u><input type="file" accept=".csv,.fit" multiple onchange={pick} /></label>
    </div>

    <button class="btn-primary go" disabled={!timingFile || !rideFile} onclick={() => timingFile && rideFile && onanalyze(timingFile, rideFile)}>Analyser</button>
    {#if note}<p class="err">{note}</p>{/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}

    <div class="or"><span>eller</span></div>
    <button class="test" onclick={ontest}>Prøv med eksempeldata <small>29.11: 3 intervaller og 3 F200</small></button>
    {#if oncontinue}<button class="test" onclick={oncontinue}>Tilbake til analysen →</button>{/if}

    {#if notice}<p class="ok" role="status">{notice}</p>{/if}

    {#if sessions.length}
      <h2 class="sess-h">Lagrede økter</h2>
      <ul class="sess">
        {#each sessions as s (s.id)}
          <li>
            <button class="open" onclick={() => onopen?.(s.id)}>
              <b>{s.date}</b>
              <small>{s.nLaps} runder i {s.nBlocks} {s.nBlocks === 1 ? 'bolk' : 'bolker'} · {s.ride ? 'med sykkeldata' : 'bare tidtaking'}</small>
            </button>
            <button class="del" onclick={() => { if (confirm(`Slette økta ${s.date}?`)) ondelete?.(s.id); }} aria-label="Slett økta {s.date}" title="Slett">×</button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if onbackup || onrestore}
      <div class="backup">
        <button class="link" onclick={onbackup} disabled={!sessions.length}>Last ned backup</button>
        <label class="link">Importer backup<input type="file" accept=".json,application/json" onchange={(e) => { const f = (e.currentTarget as HTMLInputElement).files?.[0]; if (f) onrestore?.(f); (e.currentTarget as HTMLInputElement).value = ''; }} /></label>
        {#if usage}<small>{sessions.length} økter · {(usage.used / 1e6).toFixed(1)} MB brukt av ca {(usage.quota / 1e9).toFixed(1)} GB{usage.persisted ? '' : ' · nettleseren kan slette dem hvis plassen blir trang. Last ned backup av og til'}</small>{/if}
      </div>
    {/if}

    <p class="priv">Filene leses bare på denne enheten og sendes ikke noe sted. Øktene lagres i nettleseren din.</p>
  </div>
</div>

<style>
  .home { min-height: 100svh; display: flex; flex-direction: column; }
  .hero { background: var(--brand-ink); color: var(--brand-cream); padding: max(28px, env(safe-area-inset-top, 0px)) 16px 22px; text-align: center; position: relative; }
  .gear { position: absolute; right: max(10px, env(safe-area-inset-right, 0px)); top: max(10px, env(safe-area-inset-top, 0px)); z-index: 2; width: 40px; height: 40px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 10px; background: none; color: var(--brand-cream); opacity: 0.8; }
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
  .drop { display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 2px dashed var(--grid-strong); border-radius: 14px; transition: border-color 0.15s, background 0.15s; }
  .drop.over { border-color: var(--brand-cyan); background: var(--highlight); }
  .slot { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 10px; background: var(--surface-2); }
  .ico { flex: none; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; border: 2px solid var(--grid-strong); color: var(--text-secondary); }
  .slot.ok .ico { background: var(--status-good); border-color: var(--status-good); color: #fff; }
  .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .txt b { font-size: 15px; }
  .txt small { color: var(--text-secondary); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* «+» mellom feltene, i samme stil som 1 og 2 */
  .plus { align-self: center; width: 30px; height: 30px; margin: -4px 0; box-sizing: border-box; border-radius: 50%; border: 2px solid var(--grid-strong); display: grid; place-items: center; background: var(--surface-1); }
  .plus svg { display: block; fill: none; stroke: var(--text-secondary); stroke-width: 3; stroke-linecap: round; }
  .pick { flex: none; position: relative; overflow: hidden; padding: 7px 14px; border-radius: 8px; border: 1px solid var(--grid-strong); background: var(--surface-1); font-size: 14px; cursor: pointer; }
  .pick input, .many input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .pick:focus-within, .many:focus-within { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
  .x { border: 0; background: none; font-size: 20px; line-height: 1; padding: 4px 6px; color: var(--text-secondary); }
  .many { position: relative; text-align: center; font-size: 12px; color: var(--text-secondary); padding: 4px; cursor: pointer; }
  .go { width: 100%; padding: 14px; font-size: 16px; }
  .or { display: flex; align-items: center; gap: 10px; color: var(--text-secondary); font-size: 12px; margin: 4px 0; }
  .or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--grid); }
  .test { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 12px; border-radius: 10px; font-size: 15px; }
  .test small { color: var(--text-secondary); font-size: 12px; }
  .err { color: var(--status-critical); font-size: 13px; margin: 0; }
  .priv { text-align: center; font-size: 12px; color: var(--text-secondary); margin: 8px 0 0; }
  @media (prefers-reduced-motion: reduce) { .drop { transition: none; } }
  .ok { color: var(--status-good); font-size: 14px; margin: 0; }
  .sess-h { font-size: 15px; margin: 8px 0 0; }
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
