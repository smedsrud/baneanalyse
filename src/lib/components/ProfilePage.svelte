<script lang="ts">
  /**
   * Profilsiden: nøkkeltall, wattkurve og spider, terskel og W′, puls og RR (opptak, liste over opptak og LT1/LT2),
   * sittestilling og tester. Tallene som også brukes andre steder i appen (kurvene, CP, stillingene, testene)
   * regnes i App og sendes inn; det som bare vises her (spideren, LT1/LT2, sprintstillingen) regnes her.
   */
  import type { ProfileInput, bestCurve, stanceGroups } from '../profile';
  import { SHOW_DURS, durLabel } from '../profile';
  import type { TestDef, TestId } from '../tests';
  import { RHO, ETA, MODEL_VERSION } from '../constants';
  import { localDate, allSessions } from '../store';
  import { parseRideFit } from '../parse/fit';
  import { untrack } from 'svelte';
  import { deliver } from '../exporter';
  import { hrm, btSupported, connectHrm, disconnectHrm, clearHrm, rmssd, dfaA1, dfaSeries, thresholds, openRr, deleteShownRr, rrCsv, type PowerSample } from '../hrm.svelte';
  import PowerCurve from './PowerCurve.svelte';
  import ScoreSpider from './ScoreSpider.svelte';
  import RrChart from './RrChart.svelte';
  import AeroBadge from './AeroBadge.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';

  /** Status for én test: siste godkjente, siste som ikke ble godkjent, forslag og levetid. */
  export interface TestStatus {
    t: TestDef; last: { sid: string; ms: number } | null; failed: { sid: string; ms: number; why: string } | null; sug: { sid: string; ms: number } | null;
    until: number | null; state: 'mangler' | 'ute' | 'snart' | 'ok'; left: number | null;
  }
  type Curve = ReturnType<typeof bestCurve>;

  let {
    profIn, profMissing, curveTrack, curveIndoor, nmTrack, cpFit, ftpSet, wSizeSet, maxHrSet, profMaxHr, riderKgSet, bikeKg, cadOptSet,
    stanceGs, crrUse, crrSrc, aeroTip, testStatus, hasSessions, dayName, nav, openSession, inSession, fillProfile, setKind, onpick,
  }: {
    profIn: ProfileInput[];
    /** Lagrede treninger som ikke har sammendrag ennå. */
    profMissing: number;
    curveTrack: Curve; curveIndoor: Curve; nmTrack: Curve;
    /** CP og W′ i bruk. */
    cpFit: { cp: number; wPrime: number; kind: 'track' | 'indoor' } | null;
    ftpSet: number | null; wSizeSet: number | null; maxHrSet: number | null;
    profMaxHr: { v: number; from: ProfileInput } | null;
    riderKgSet: number; bikeKg: number; cadOptSet: number;
    stanceGs: ReturnType<typeof stanceGroups>;
    crrUse: number; crrSrc: { sid: string | null; day: string } | null; aeroTip: string;
    testStatus: TestStatus[];
    hasSessions: boolean;
    dayName: (ms: number) => string;
    nav: (href: string) => void;
    openSession: (sid: string) => void;
    /** Åpne en trening og kjør f når den er lastet. */
    inSession: (sid: string, f: () => void) => void;
    fillProfile: () => void;
    setKind: (sid: string, v: string) => Promise<void> | void;
    /** Koble en trening til testen (åpner valget i App). */
    onpick: (id: TestId) => void;
  } = $props();

  const nb2 = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
  const crrTxt = (c: number) => c.toFixed(4).replace('.', ',');

  const nTrack = $derived(profIn.filter((x) => x.summary.kind === 'track').length);
  const nIn = $derived(profIn.filter((x) => x.summary.kind === 'indoor').length);
  const latestFtp = $derived([...profIn].filter((x) => x.summary.ftpFile).sort((a, b) => b.summary.startMs - a.summary.startMs)[0]);
  const sprintCda = $derived(profIn.flatMap((x) => x.summary.f200.filter((f) => f.cdA).map((f) => ({ ...f, from: x }))).sort((a, b) => b.from.summary.startMs - a.from.summary.startMs));
  const ftpNow = $derived(ftpSet ?? latestFtp?.summary.ftpFile ?? cpFit?.cp ?? null);
  const wpNow = $derived(wSizeSet !== null ? wSizeSet : cpFit ? cpFit.wPrime / 1000 : null);
  const pt = (c: Curve) => Object.fromEntries(Object.entries(c).map(([d, x]) => [d, { w: x.w, day: x.from.day, sid: x.from.sid }]));

  /** Kraftprofil i W/kg mot referanseskala (menn): utrent til verdensklasse, som poeng 0–100 til spideren. */
  const profAxes = $derived.by(() => {
    const pick = (d: number) => curveTrack[d]?.w ?? curveIndoor[d]?.w ?? null;
    const ftp = ftpSet ?? (Math.max(0, ...profIn.map((x) => x.summary.ftpFile ?? 0)) || cpFit?.cp || null);
    // Én akse per varighet. Korte drag (≤ 30 s) er nesten alltid maks; lengre teller bare når watten
    // ligger så høyt over terskel at det må ha vært et maksdrag (ellers er det intervaller eller rolig kjøring).
    // lo/hi: W/kg for utrent (0) og verdensklasse (100).
    const def: [number, string, number, number, number][] = [
      // Skalaene for 20 s, 5 og 10 min er lagt mellom nabovarighetene i referanseskalaen (15/30 s, 3/7 og 7/12 min)
      [5, 'Sprint 5 s', 0, 10.2, 24.0],
      [10, '10 s', 0, 9.5, 21.5],
      [20, '20 s', 0, 8.0, 17.0],
      [60, 'Anaerob 1 min', 1.8, 6.6, 11.5],
      [300, 'VO₂ 5 min', 1.15, 2.9, 7.7],
      [600, '10 min', 1.0, 2.4, 7.0],
      [1200, '20 min', 0.93, 2.1, 6.7],
    ];
    const axes: { key: string; label: string; w: number | null; ok: boolean; lo: number; hi: number; what: string }[] = def.map(([d, label, k, lo, hi]) => {
      const w = pick(d);
      return { key: `d${d}`, label, w, ok: !k || (!!ftp && (w ?? 0) >= k * ftp), lo, hi, what: durLabel(d) };
    });
    axes.push({ key: 'terskel', label: 'Terskel', w: ftp, ok: true, lo: 2.0, hi: 6.4, what: 'FTP' });
    const skipped = axes.filter((a) => a.w && !a.ok).map((a) => a.what);
    const scores = axes.filter((a) => a.w).map((a) => {
      const wkg = a.w! / riderKgSet;
      return { key: a.key, label: a.label, value: Math.round(Math.max(0, Math.min(100, (100 * (wkg - a.lo)) / (a.hi - a.lo)))), actual: a.ok ? `${nb2(wkg, 1)} W/kg (${Math.round(a.w!)} W)` : `beste hittil ${Math.round(a.w!)} W, ikke maks`, perfect: `${nb2(a.hi, 1)} W/kg`, note: a.what, missing: !a.ok };
    });
    return { scores, skipped };
  });
  /** Spideren: bare akser med ekte maksdrag; resten står som «ikke med ennå». */
  const profScores = $derived(profAxes.scores);
  const profSkipped = $derived(profAxes.skipped);

  /** Spør før det viste RR-opptaket slettes. */
  let delRr = $state(false);
  /**
   * Watt til opptaket som vises: fra den lagrede treningen samme dag som dekker mest av opptaket på klokkeslett
   * (Zwift-fila på rulla, Karoo på banen). Leses på nytt når profilen lastes på nytt (etter opplasting), så en fil
   * lastet opp etter testen kobles på av seg selv.
   */
  let rrPower = $state.raw<{ name: string; zwift: boolean; samples: PowerSample[] } | null>(null);
  $effect(() => {
    const t0 = hrm.startMs;
    void profIn;
    if (t0 === null) { rrPower = null; return; }
    const t1 = untrack(() => hrm.beats.at(-1)?.ms ?? t0);
    let gone = false;
    void allSessions().then((all) => {
      let best: typeof rrPower = null, bo = 0;
      for (const x of all) {
        if (!x.ride || !(x.ride.data instanceof ArrayBuffer) || (x.date !== localDate(t0) && x.date !== localDate(t1))) continue;
        try {
          const r = parseRideFit(x.ride.data, x.ride.name);
          const samples = r.samples.filter((p) => p.power !== null).map((p) => ({ ms: p.ms, w: p.power! }));
          if (!samples.length) continue;
          const ov = Math.min(t1, samples.at(-1)!.ms) - Math.max(t0, samples[0].ms);
          if (ov > bo) { bo = ov; best = { name: x.ride.name, zwift: r.maker === 'zwift', samples }; }
        } catch { /* fila kan ikke leses */ }
      }
      if (!gone) rrPower = best;
    }).catch(() => { if (!gone) rrPower = null; });
    return () => { gone = true; };
  });
  /** α1 gjennom opptaket som vises, og LT1/LT2 i puls (og watt når treningen finnes) fra det. */
  const rrA1 = $derived(hrm.startMs !== null && hrm.beats.length ? dfaSeries(hrm.beats, hrm.startMs, rrPower?.samples) : []);
  /** Grafen skjult (under testen), tallene står. */
  let hideRr = $state(false);
  /** Klokka går hvert sekund mens beltet er koblet til, så et brudd i meldingene vises med en gang. */
  let now = $state(Date.now());
  $effect(() => {
    if (hrm.state === 'off') return;
    const id = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(id);
  });
  /** Mottar data: melding fra beltet siste 3 s. */
  const live = $derived(hrm.state === 'on' && hrm.lastMs !== null && now - hrm.lastMs < 3000);
  const rrLt = $derived(thresholds(rrA1));
</script>

{#snippet pcard(title: string, value: string, kind: 'data' | 'test' | 'user' | 'none', sub: string, sid: string | null = null)}
  <li class="fcard">
    {#if sid && !sid.startsWith('inne:')}
      <button class="fco" onclick={() => openSession(sid)}>
        <span class="fct"><b>{title}</b><span class="fcres">{value}</span></span>
        <small>{sub} ›</small>
      </button>
    {:else}
      <div class="fco">
        <span class="fct"><b>{title}</b><span class="fcres">{value}</span></span>
        <small>{sub}</small>
      </div>
    {/if}
  </li>
{/snippet}

<div class="insight wide profile">
  <p class="kicker">{nTrack} {nTrack === 1 ? 'banetrening' : 'banetreninger'}{nIn ? ` og ${nIn} ${nIn === 1 ? 'innetrening' : 'innetreninger'}` : ''} · <button class="cfgl" onclick={() => nav('#/modell')}>Modellen {MODEL_VERSION} ›</button></p>
  <div class="kpis ttk">
    <div><span>CP</span><b>{cpFit ? cpFit.cp : '–'}</b><small>W</small></div>
    <div><span>W′</span><b>{wpNow !== null ? nb2(wpNow, 1) : '–'}</b><small>kJ</small></div>
    <div><span>FTP i analysen</span><b>{ftpNow ?? '–'}</b><small>W{ftpNow ? ` · ${nb2(ftpNow / riderKgSet, 1)} W/kg` : ''}</small></div>
    <div><span>Beste 5 s</span><b>{curveTrack[5]?.w ?? '–'}</b><small>W{curveTrack[5] ? ` · ${nb2(curveTrack[5].w / riderKgSet, 1)} W/kg` : ''}</small></div>
    <div><span>Makspuls</span><b>{maxHrSet ?? profMaxHr?.v ?? '–'}</b><small>bpm</small></div>
    <div><span>Vekt</span><b>{nb2(riderKgSet, 1)}</b><small>kg · sykkel {nb2(bikeKg, 1)}</small></div>
    <div><span>Beste kadens</span><b>{cadOptSet}</b><small>rpm for sprintwatt</small></div>
    {#if stanceGs.length}<div><span>Beste CdA</span><b>{nb2(stanceGs[0].cda)}</b><small>m²</small></div>{/if}
  </div>
  {#if profMissing}
    <button class="pfill" onclick={fillProfile}>{profMissing} lagrede {profMissing === 1 ? 'trening er' : 'treninger er'} ikke med ennå. <b>Ta dem med ›</b></button>
  {/if}

  <h2 class="gh">Wattkurve <small>beste de siste 90 dagene</small></h2>
  {#if nTrack && !Object.keys(curveTrack).length}<p class="gnote">Ingen av de {nTrack} banetreningene har watt: sykkelfila mangler eller er ikke koblet til.</p>{/if}
  {#if Object.keys(curveTrack).length || Object.keys(curveIndoor).length}
    <PowerCurve track={pt(curveTrack)} indoor={pt(curveIndoor)} nm={pt(nmTrack)} cp={cpFit?.cp ?? null} wPrime={cpFit?.wPrime ?? null} kg={riderKgSet} onopen={(sid) => { if (!sid.startsWith('inne:')) openSession(sid); }} />
    <div class="pgrid">
      <div class="tablewrap ttt">
        <table>
          <thead><tr><th>Varighet</th><th>Bane</th><th>W/kg</th><th>Nm</th><th>Inne</th><th>Dag</th></tr></thead>
          <tbody>
            {#each SHOW_DURS as d (d)}
              {@const t = curveTrack[d]}
              {@const i = curveIndoor[d]}
              {#if t || i}<tr><td>{durLabel(d)}</td><td>{t ? `${t.w} W` : '–'}</td><td>{t ? nb2(t.w / riderKgSet, 1) : '–'}</td><td>{nmTrack[d]?.w ?? '–'}</td><td>{i ? `${i.w} W` : '–'}</td><td>{#if t}<button class="lnk" onclick={() => openSession(t.from.sid)}>{t.from.day}</button>{:else}–{/if}</td></tr>{/if}
            {/each}
          </tbody>
        </table>
      </div>
      {#if profScores.filter((s) => !s.missing).length >= 3}
        <div class="pspider">
          <ScoreSpider scores={profScores} refLabel="Verdensklasse (100)" />
          {#if profSkipped.length}<p class="gnote">Ikke maksdrag ennå: {profSkipped.join(', ')}.</p>{/if}
        </div>
      {/if}
    </div>
  {/if}

  <h2 class="gh">Terskel og W′</h2>
  <ul class="fcards">
    {#if cpFit}
      {@render pcard('CP (kritisk effekt)', `${cpFit.cp} W`, 'data', `Fra wattkurven 3–20 min${cpFit.kind === 'indoor' ? ', innetrening (ingen lange drag på banen ennå)' : ''}`)}
    {:else}
      {@render pcard('CP (kritisk effekt)', '–', 'none', curveTrack[180] && curveTrack[720] ? 'Ingen ekte maksdrag på 3 og 12 min ennå: 12-minutterswatten ligger under FTP, så den er ikke en test. Se CP-test under.' : 'Trenger maksdrag på 3 og 12 min. Se CP-test under.')}
    {/if}
    {@render pcard('FTP i analysen', `${ftpSet ?? latestFtp?.summary.ftpFile ?? cpFit?.cp ?? '–'} W`, ftpSet !== null ? 'user' : latestFtp || cpFit ? 'data' : 'none',
      ftpSet !== null ? 'Satt under Innstillinger' : latestFtp ? `Fra fila: ${latestFtp.day} (${latestFtp.file})` : cpFit ? 'CP fra wattkurven' : 'Hentes fra fila eller wattkurven', ftpSet === null ? latestFtp?.sid ?? null : null)}
    {@render pcard('W′', wSizeSet !== null ? `${nb2(wSizeSet, 1)} kJ` : cpFit ? `${nb2(cpFit.wPrime / 1000, 1)} kJ` : '–', wSizeSet !== null ? 'user' : cpFit ? 'data' : 'none',
      wSizeSet !== null ? 'Satt under Innstillinger' : cpFit ? 'Fra wattkurven 3–20 min, sammen med CP. Brukes i analysen når treningen krever mindre.' : 'Anslås fra hver trening til wattkurven har lange drag')}
  </ul>

  <h2 class="gh">Puls og RR {#if hrm.state !== 'off'}<small>{hrm.name}{hrm.battery !== null ? ` · batteri ${hrm.battery} %` : ''}{hrm.contact === false ? ' · ingen hudkontakt' : ''}</small>
    {#if hrm.state === 'connecting'}<small>kobler til</small>
    {:else if live}<small class="rx ok">mottar data</small>
    {:else}<small class="rx lost">mistet forbindelsen</small>{/if}{/if}</h2>
  {#if hrm.beats.length}
    {@const ok = hrm.beats.filter((b) => !b.bad).length}
    {@const rm = rmssd(hrm.beats, hrm.beats.at(-1)!.ms)}
    {@const a1 = dfaA1(hrm.beats, hrm.beats.at(-1)!.ms)}
    <div class="kpis ttk">
      <div><span>Puls</span><b>{hrm.state === 'on' ? hrm.hr ?? '–' : '–'}</b><small>bpm</small></div>
      <div><span>RR</span><b>{hrm.beats.at(-1)!.rr}</b><small>ms</small></div>
      <div><span>RMSSD</span><b>{rm !== null ? Math.round(rm) : '–'}</b><small>ms · siste min</small></div>
      <div><span>DFA-α1</span><b>{a1 !== null ? nb2(a1) : '–'}</b><small>siste 2 min</small></div>
      {#each [{ l: 'LT1', t: rrLt.lt1, a: '0,75' }, { l: 'LT2', t: rrLt.lt2, a: '0,5' }] as x (x.l)}
        {#if x.t?.w != null}<div><span>{x.l}</span><b>{Math.round(x.t.w)}</b><small>W · {Math.round(x.t.hr)} bpm · α1 {x.a}</small></div>
        {:else if x.t}<div><span>{x.l}</span><b>{Math.round(x.t.hr)}</b><small>bpm · α1 {x.a}</small></div>
        {:else if x.l === 'LT2' && rrLt.lt1}<div><span>LT2</span><b>–</b><small>α1 kom ikke ned til 0,5</small></div>{/if}
      {/each}
      <div><span>Feilslag</span><b>{nb2((100 * (hrm.beats.length - ok)) / hrm.beats.length, 1)}</b><small>% av {hrm.beats.length} slag</small></div>
    </div>
    {#if !hideRr}
      <RrChart beats={hrm.beats} startMs={hrm.startMs!} a1={rrA1} lt1={rrLt.lt1} lt2={rrLt.lt2} />
      {#if rrPower && rrLt.lt1}<p class="gnote">Watt fra {rrPower.zwift ? 'Zwift' : rrPower.name}.</p>{/if}
    {/if}
  {/if}
  {#if hrm.error}<p class="gnote">{hrm.error}</p>{/if}
  <p class="hrmb">
    {#if hrm.state !== 'off'}<button class="ptk" onclick={disconnectHrm}>Stopp</button>
    {:else}{#if btSupported}<button class="ptk" onclick={connectHrm}>Koble til pulsbelte</button>{/if}{/if}
    <a class="ptk dl" href="Trappetest_DFA_150-360.zwo" download><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10" /></svg>Trappetest for Zwift</a>
    {#if hrm.beats.length}
      <button class="ptk" onclick={() => (hideRr = !hideRr)}>{hideRr ? 'Vis graf' : 'Skjul graf'}</button>
      <button class="ptk" onclick={() => void deliver(new Blob([rrCsv()], { type: 'text/csv' }), `rr-${localDate(hrm.startMs!)}-${new Date(hrm.startMs!).toTimeString().slice(0, 5).replace(':', '')}.csv`, false)}>Last ned opptak</button>
      {#if hrm.state === 'off'}<button class="ptk" onclick={clearHrm}>Nytt opptak</button><button class="ptk" onclick={() => (delRr = true)}>Slett</button>{/if}
    {/if}
  </p>
  {#if hrm.list.length > 1 || (hrm.list.length === 1 && String(hrm.startMs) !== hrm.list[0].id)}
    <div class="tw">
      <table class="rrl">
        <thead><tr><th>Dag</th><th>Start</th><th>Varighet</th><th>Slag</th><th>Feilslag</th></tr></thead>
        <tbody>
          {#each hrm.list as m (m.id)}
            {@const min = Math.round((m.endMs - m.startMs) / 60000)}
            <tr class:cur={String(hrm.startMs) === m.id} class:lock={hrm.state !== 'off'} onclick={() => void openRr(m.id)}>
              <td>{dayName(m.startMs)}</td>
              <td>{new Date(m.startMs).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}</td>
              <td>{min < 60 ? `${min} min` : `${Math.floor(min / 60)} t ${min % 60} min`}</td>
              <td>{m.n}</td>
              <td>{nb2((100 * m.bad) / Math.max(1, m.n), 1)} %</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
  {#if delRr}<ConfirmDialog title="Slette opptaket fra {dayName(hrm.startMs!)}?" text="Dette kan ikke angres." ok="Slett" onok={() => { delRr = false; void deleteShownRr(); }} oncancel={() => (delRr = false)} />{/if}

  <h2 class="gh">Sittestilling<AeroBadge verified={!!crrSrc} text={aeroTip} /></h2>
  {#if stanceGs.length}
    <ul class="fcards">
      {#each stanceGs as g, k (k)}
        {@const test = g.items.some((x) => x.from.summary.stanceTest)}
        {@const days = [...new Set(g.items.map((x) => x.from.day))]}
        {@render pcard(`Stilling ${k + 1}${k === 0 ? ' · raskest' : ''}`, `CdA ${nb2(g.cda)}`, test ? 'test' : 'data',
          `${g.laps} rolige runder, ca ${nb2(g.kmh, 1)} km/t · ${g.confirmed ? 'bekreftet' : `sett ${g.days} dager`} · ${days.join(', ')}`, g.items[g.items.length - 1].from.sid)}
      {/each}
    </ul>
    {#if stanceGs.length > 1}
      {@const a = stanceGs[0]}
      {@const b = stanceGs[stanceGs.length - 1]}
      <p class="gnote">Fra stilling {stanceGs.length} til stilling 1 er luftmotstanden {Math.round((100 * (b.cda - a.cda)) / b.cda)} % lavere. Ved 50 km/t er det ca {Math.round(0.5 * RHO * (b.cda - a.cda) * (50 / 3.6) ** 3 / ETA)} W.</p>
    {/if}
  {:else}
    <ul class="fcards">{@render pcard('Ingen stillinger ennå', '–', 'none', 'Trenger rolige runder med jevn fart, for eksempel i oppvarmingen.')}</ul>
  {/if}
  <ul class="fcards">{@render pcard('Rullemotstand (Crr)', crrTxt(crrUse), crrSrc ? 'test' : 'none',
    crrSrc ? `CdA/Crr-test, ${crrSrc.day}. Brukes i stillingene og F200-modellen.` : 'Standard for tre med høyt dekktrykk. Kjør en CdA/Crr-test for ditt eget tall (se under).', crrSrc?.sid ?? null)}</ul>
  {#if sprintCda.length}
    <ul class="fcards">{@render pcard('Sprintstilling', `CdA ${nb2(sprintCda[0].cdA!)}`, 'data', `${sprintCda[0].label}, ${sprintCda[0].from.day}. Tilpasset så watten gir tiden på 200 m.`, sprintCda[0].from.sid)}</ul>
  {/if}

  <h2 class="gh">Tester</h2>
  <ul class="ptl">
    {#each testStatus as x (x.t.id)}
      {@const dshort = (ms: number) => new Date(ms).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' })}
      <li class="pt {x.state}">
        <span class="ptc" aria-hidden="true">{#if x.state === 'ok' || x.state === 'snart'}<svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{/if}</span>
        <div class="ptb">
          <p class="ptn"><b>{x.t.name}</b> <span>{x.t.gives}</span></p>
          <p class="pts">
            {#if x.state === 'mangler'}Ikke gjennomført.
            {:else}
              Gjennomført <button class="lnk" onclick={() => inSession(x.last!.sid, () => nav('#/funnet'))}>{dayName(x.last!.ms)}</button>.
              {#if x.state === 'ute'}<b class="ptw">Gikk ut {dshort(x.until!)}. Kjør en ny for å holde modellen sikker.</b>
              {:else if x.state === 'snart'}<b class="ptw">Går ut om {x.left} {x.left === 1 ? 'dag' : 'dager'}.</b>
              {:else}Gyldig til {dshort(x.until!)}.{/if}
            {/if}
          </p>
          {#if x.failed}<p class="pts">Koblet til <button class="lnk" onclick={() => inSession(x.failed!.sid, () => nav('#/funnet'))}>{dayName(x.failed.ms)}</button>, men ikke godkjent: {x.failed.why}</p>{/if}
          {#if x.sug}<p class="pts">Ser ut som en {x.t.noun}: <button class="lnk" onclick={() => inSession(x.sug!.sid, () => nav('#/funnet'))}>{dayName(x.sug.ms)}</button>. <button class="ptk ptok" onclick={() => void setKind(x.sug!.sid, `test:${x.t.id}`)}>Bekreft som test</button></p>{/if}
          <details class="ptr"><summary>Slik gjør du testen</summary><p>{x.t.rules}</p></details>
          {#if hasSessions}<button class="ptk" onclick={() => onpick(x.t.id)}>Koble til trening</button>{/if}
        </div>
      </li>
    {/each}
  </ul>
  <button class="tile next" onclick={() => nav('#/last-opp')}>
    <span class="tn">Last opp filer</span><span class="tc play" aria-hidden="true">+</span>
    <span class="ts">Banedata, sykkeldata eller innetrening</span>
    <span class="go" aria-hidden="true">›</span>
  </button>
</div>

<style>
  /* Flyttet fra App.svelte (bare profilsiden), og kopi av de felles sidestilene den bruker (kort, tabeller, overskrifter). */
  .insight { max-width: 680px; margin: 0 auto; }
  .insight.wide { max-width: none; }
  .kicker { margin: 4px 0 6px; font-size: 13px; color: var(--text-secondary); }
  .fcards { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .fcard { display: flex; gap: 6px; align-items: stretch; animation: tile-in 0.35s ease-out both; }
  .fco { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: stretch; gap: 3px; text-align: left; padding: 11px 13px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); }
  .fco:hover { border-color: var(--grid-strong); }
  .fct { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
  .fct b { font-size: 15px; }
  .fcres { margin-left: auto; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .fco small { font-size: 13px; line-height: 1.4; color: var(--text-secondary); }
  div.fco { cursor: default; }
  .pfill { width: 100%; margin: 10px 0 0; padding: 11px 13px; border-radius: 10px; text-align: left; font-size: 14px; background: color-mix(in srgb, var(--brand-yellow) 14%, var(--surface-2)); border: 1px solid var(--brand-yellow); }
  .pspider { margin: 14px 0 0; }
  .profile .tile.next { margin-top: 18px; }
  .pgrid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 360px); gap: 18px 28px; align-items: start; margin-top: 6px; }
  @media (max-width: 820px) { .pgrid { grid-template-columns: minmax(0, 1fr); } }
  .profile .ttt td:nth-child(6), .profile .ttt th:nth-child(6) { text-align: left; }
  .ttt { margin-top: 14px; max-width: 100%; overflow-x: auto; }
  .insight.wide { min-width: 0; }
  @media (max-width: 560px) { .ttt table { font-size: 13px; } .ttt th, .ttt td { padding: 6px 5px; white-space: nowrap; } }
  .ttt table { width: 100%; border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums; }
  .ttt th, .ttt td { text-align: right; padding: 6px 10px; border-bottom: 1px solid var(--grid); }
  .ttt th:first-child, .ttt td:first-child { text-align: left; }
  .cfgl { margin-top: 6px; padding: 2px 0; border: 0; background: none; font-size: 13px; font-weight: 600; color: var(--text-secondary); }
  .cfgl:hover { background: none; color: var(--text-primary); }
  .gh { display: flex; align-items: baseline; gap: 10px; margin: 22px 0 0; font-size: 17px; font-weight: 800; }
  .gh::first-letter { text-transform: uppercase; }
  .gh small { font-size: 12px; font-weight: 500; color: var(--text-secondary); }
  .gnote { margin: 8px 0 0; font-size: 13px; line-height: 1.45; color: var(--text-secondary); }
  .kpis.ttk { margin-top: 20px; }
  .hrmb { display: flex; gap: 16px; margin: 6px 0 0; }
  .dl { display: inline-flex; align-items: center; gap: 5px; }
  .dl svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .rx { font-weight: 600; }
  .rx::before { content: ''; display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; background: currentColor; vertical-align: 1px; }
  .rx.ok { color: var(--status-good); }
  .rx.lost { color: var(--status-critical); }
  .rrl tr { cursor: pointer; }
  .rrl tr.cur td { font-weight: 700; }
  .rrl tr.lock { cursor: default; }
  .tile { position: relative; display: grid; grid-template-columns: 1fr auto; grid-template-rows: auto auto; align-items: end; gap: 2px 10px; text-align: left;
    padding: 16px 44px 16px 18px; border-radius: 16px; border: 1px solid var(--grid-strong); background: var(--surface-1);
    animation: tile-in 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.15) both; animation-delay: calc(0.07s * var(--i)); transition: transform 0.15s ease; }
  .tile:hover { background: var(--surface-1); transform: translateY(-2px); }
  .tile:active { transform: scale(0.98); }
  @keyframes tile-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  .tile .tn { font-size: 15px; font-weight: 700; }
  .tile .tc { grid-row: span 2; font-size: 44px; font-weight: 800; font-style: italic; line-height: 1; font-variant-numeric: tabular-nums; }
  .tile .tc.play { font-size: 26px; font-style: normal; width: 52px; height: 52px; display: grid; place-items: center; border-radius: 50%; background: transparent; border: 1.5px solid var(--grid-strong); color: var(--text-primary); }
  .tile .ts { font-size: 13px; color: var(--text-secondary); }
  .tile .go { position: absolute; right: 16px; top: 50%; transform: translateY(-50%); font-size: 22px; color: var(--text-secondary); }
  @media (prefers-reduced-motion: reduce) { .tile { animation: none; transition: none; } }
  table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  th { position: sticky; top: 0; background: var(--surface-1); text-align: right; font-weight: 600; padding: 6px 10px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  td { text-align: right; padding: 4px 10px; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  tbody tr { cursor: pointer; }
  tbody tr:hover { background: var(--surface-2); }
  tr.cur { background: var(--highlight); }
  .ptl { list-style: none; margin: 0 0 16px; padding: 0; display: grid; gap: 0; }
  .pt { display: flex; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--grid); }
  .ptc { flex: none; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; border: 1.5px solid var(--grid-strong); margin-top: 1px; }
  .ptc svg { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  .pt.ok .ptc, .pt.snart .ptc { border-color: var(--text-primary); color: var(--text-primary); }
  .ptb { min-width: 0; flex: 1; }
  .ptn { margin: 0; font-size: 14px; }
  .ptn span { color: var(--text-secondary); font-size: 13px; }
  .pts { margin: 3px 0 0; font-size: 13px; color: var(--text-secondary); }
  .ptw { color: var(--status-warn); font-weight: 600; }
  .ptr { margin-top: 4px; font-size: 13px; color: var(--text-secondary); }
  .ptr summary { cursor: pointer; width: fit-content; }
  .ptr p { margin: 4px 0 0; line-height: 1.45; }
  .ptk { display: inline-flex; gap: 8px; align-items: center; margin-top: 6px; font-size: 12px; color: var(--text-secondary); }
  .ptk { all: unset; cursor: pointer; display: inline-block; margin-top: 6px; font-size: 13px; color: var(--text-secondary); text-decoration: underline; text-decoration-color: var(--grid-strong); text-underline-offset: 3px; }
  .ptk:hover { color: var(--text-primary); }
  .ptk.ptok { margin: 0 0 0 4px; color: var(--text-primary); font-weight: 600; }
</style>
