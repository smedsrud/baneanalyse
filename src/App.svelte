<script lang="ts">
  import { parseVinkCsv, parseVinkFit, isVinkFit } from './lib/parse/vinksite';
  import { parseRideFit } from './lib/parse/fit';
  import type { Ride, TimingSession } from './lib/types';
  import { ASKER, radius } from './lib/track';
  import { buildBlockView, fmtClock, fmtLap, fmtTime, valueAt } from './lib/model';
  import { fineAlign, offsetFromLapPresses, type AlignResult } from './lib/align';
  import { calibrateGears, withBlockCadenceSpeed, gearInches } from './lib/gear';
  import { withSimulatedHr } from './lib/fake';
  import { lapLaterals, dataLateralAt, preStartLateral, postFinishLateral, lateralToOffset, FENCE } from './lib/line';
  import { TrackGeometry, defaultParams, extraToLateral } from './lib/track3d';
  import { detect, segmentLabel, TYPE_LABEL, type Segment } from './lib/detect';
  import { f200Report, intervalReport } from './lib/analysis';
  import { fly } from 'svelte/transition';
  import { backOut } from 'svelte/easing';
  import { onMount, tick as settle, untrack } from 'svelte';
  import Logo from './lib/components/Logo.svelte';
  import Roll from './lib/components/Roll.svelte';
  import Wheel from './lib/components/Wheel.svelte';
  import { send, receive } from './lib/flip';
  import WeightDial from './lib/components/WeightDial.svelte';
  import Drawer from './lib/components/Drawer.svelte';
  import { Detent } from 'svelte-detent';
  import Home from './lib/components/Home.svelte';
  import Loader from './lib/components/Loader.svelte';
  import TrackView from './lib/components/TrackView.svelte';
  import Track3D from './lib/components/Track3D.svelte';
  import Chart from './lib/components/Chart.svelte';
  import F200Detail from './lib/components/F200Detail.svelte';
  import IntervalPanel from './lib/components/IntervalPanel.svelte';
  import Battery from './lib/components/Battery.svelte';
  import { wbal, minW0, wbalSeries } from './lib/wbal';
  import { idealUsedAt, f200Profile, meanMax, fitCadence } from './lib/ideal';
  import { buildReport } from './lib/report';
  import type { PowerMarks } from './lib/wattColor';

  const track = ASKER;

  let timing = $state.raw<TimingSession | null>(null);
  let rawRide = $state.raw<Ride | null>(null);
  let align = $state.raw<AlignResult | null>(null);
  let alignNote = $state('');
  let error = $state('');

  let blockIdx = $state(0);
  /** Sykkelcomputer-tid minus tidtakingstid (ms). */
  let offsetMs = $state(0);
  let cursor = $state(0);
  let playing = $state(false);
  let rate = $state(1);
  let mode3d = $state(true);
  const reduceMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dur = reduceMotion ? 0 : 220;

  /**
   * Skjermer, speilet i adressefeltet så tilbakeknappen og lenker virker:
   * #/ start · #/funnet · #/f200/<id> · #/intervall/<id> · #/spill/<bolk> · #/innstillinger
   */
  type Route =
    | { name: 'home' } | { name: 'found' } | { name: 'settings' }
    | { name: 'f200'; id: string } | { name: 'interval'; id: string } | { name: 'play'; block: number };
  function parseHash(h: string): Route {
    const p = h.replace(/^#\/?/, '').split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
    if (p[0] === 'funnet') return { name: 'found' };
    if (p[0] === 'innstillinger') return { name: 'settings' };
    if (p[0] === 'f200' && p[1]) return { name: 'f200', id: p[1] };
    if (p[0] === 'intervall' && p[1]) return { name: 'interval', id: p[1] };
    if (p[0] === 'spill') return { name: 'play', block: Number(p[1]) || 0 };
    return { name: 'home' };
  }
  let route = $state<Route>(typeof location !== 'undefined' ? parseHash(location.hash) : { name: 'home' });
  /** Skjermen som vises: uten data går alt til start. */
  const screen = $derived<Route>(timing ? route : { name: 'home' });
  const screenKey = $derived(screen.name + ('id' in screen ? screen.id : 'block' in screen ? screen.block : ''));
  /** Rulleposisjon per skjerm, så tilbake havner der du var. */
  const scrollAt = new Map<string, number>();
  function show(hash: string) {
    scrollAt.set(screenKey, window.scrollY);
    route = parseHash(hash);
    settle().then(() => window.scrollTo(0, scrollAt.get(screenKey) ?? 0));
  }
  function onHash() {
    if (JSON.stringify(parseHash(location.hash)) !== JSON.stringify(route)) show(location.hash);
  }
  onMount(() => { window.addEventListener('hashchange', onHash); return () => window.removeEventListener('hashchange', onHash); });
  function nav(hash: string) {
    if (location.hash === hash) return;
    location.hash = hash;
    show(hash);
  }
  /** Skjermen avspillingen ble åpnet fra, for tilbakeknappen. */
  let playFrom = $state('#/funnet');
  const parent = $derived(screen.name === 'play' ? playFrom : screen.name === 'found' ? '#/' : '#/funnet');
  // Fastnav-utveksling og hjulomkrets (brukes for rå fart når farten kommer fra kadens)
  let chainring = $state(60);
  let cog = $state(15);
  let circMm = $state(2095);
  /** Ekstra meter per runde → høyde i banen, fra 3D-modellen av banen (dosering og bredde). */
  const tg3 = new TrackGeometry(track, defaultParams(track));
  const toHeight = extraToLateral(tg3, lateralToOffset, FENCE);
  /** Høydeprofil for ideell innsats F200: høyden ved vantet der dykket starter, fra 3D-modellen av banen. */
  const profile = (() => {
    const pr = f200Profile(track, radius(track), 0);
    const d = tg3.dFromMeters(track.length - pr.diveFrom);
    return { ...pr, H: tg3.point(d, lateralToOffset(FENCE, tg3.blue(d), tg3.width(d))).y };
  })();
  // Rytter, sykkel og batteri (huskes på denne enheten)
  const saved = (() => { try { return JSON.parse(localStorage.getItem('baneanalyse.rider') ?? '{}'); } catch { return {}; } })();
  let riderKg = $state<number>(saved.riderKg ?? 85);
  let bikeKg = $state<number>(saved.bikeKg ?? 7.5);
  /** Batteriets størrelse (kJ) satt av brukeren, null = anslag fra økta. */
  let wSizeSet = $state<number | null>(saved.wSizeKj ?? null);
  /** FTP satt av brukeren, null = fra FIT-fila eller anslått fra økta. */
  let ftpSet = $state<number | null>(saved.ftp ?? null);
  /** Beste kadens for sprintwatt (rpm), satt av rytteren. */
  let cadOptSet = $state<number>(saved.cadOpt ?? 115);
  /** Maks puls (bpm), satt av rytteren. Finnes ikke i FIT-fila (der står bare høyeste puls i økta). */
  let maxHrSet = $state<number | null>(saved.maxHr ?? null);
  $effect(() => {
    const v = JSON.stringify({ riderKg, bikeKg, wSizeKj: wSizeSet, ftp: ftpSet, cadOpt: cadOptSet, maxHr: maxHrSet });
    try { localStorage.setItem('baneanalyse.rider', v); } catch { /* lagring ikke tilgjengelig */ }
  });
  /** Fastnav: utveksling per bolk (kan byttes mellom bolker), og fart fra kadens med den. */
  const gears = $derived(rawRide && timing && align?.useCadence ? calibrateGears(timing.blocks, rawRide, offsetMs, track.length) : null);
  const ride = $derived(rawRide && timing && gears ? withBlockCadenceSpeed(rawRide, timing.blocks, offsetMs, gears) : rawRide);
  /** Tannhjul anslått fra meter per omdreining, klinge og omkrets. */
  const cogOf = (mpr: number) => (chainring * circMm) / 1000 / mpr;
  /** Tidsforskyvning i telleverket: −60 til +60 s i steg på 0,1 s. */
  const OFFSETS = Array.from({ length: 1201 }, (_, i) => Math.round((i - 600)) / 10);
  /** Avspilleren i fullskjerm: størrelse, retning og stoppene til skuffen. */
  let pw = $state(0), ph = $state(0), drawerIdx = $state(0);
  const landscape = $derived(pw > 0 && ph > 0 && pw > ph * 1.15);
  /** Peek viser avspilling og tallene, midten grafene, helt ute alt. */
  const snaps = $derived(landscape ? [Math.min(ph < 500 ? 250 : 320, pw * 0.42), pw * 0.5, pw * 0.82] : [150, ph * 0.52, ph * 0.9]);
  /** Tips om å snu telefonen (én gang per økt, bare på smal skjerm i portrett). */
  let portraitHint = $state((() => { try { if (sessionStorage.getItem('tp.rot') || innerWidth > 700) return false; sessionStorage.setItem('tp.rot', '1'); return true; } catch { return false; } })());
  $effect(() => { if (landscape) portraitHint = false; });
  /** X-aksen i avspillergrafene: tid eller distanse. */
  let xMode = $state<'time' | 'dist'>('time');
  /** Meter kjørt i bolken ved tid t (0 ved første passering), langs svart strek. */
  const distOf = (t: number) => {
    if (!view) return t;
    const q = view.positionAt(t);
    const n = block ? block.lapTimes.length : 0;
    if (q.lap !== null) return (q.lap - 1) * track.length + q.meters;
    return t < 0 ? q.meters : n * track.length + q.meters;
  };
  /** Tid ved distanse (halvering, distansen øker med tiden). */
  const timeOf = (d: number) => {
    if (!view) return d;
    let a = view.t0, b = view.t1;
    for (let i = 0; i < 40; i++) { const mid = (a + b) / 2; if (distOf(mid) < d) a = mid; else b = mid; }
    return (a + b) / 2;
  };
  /** Antall runder som vises i grafene, 0 = alle. */
  let windowLaps = $state(5);
  /** Første rundeintervall i vinduet (indeks i lapBounds). */
  let winLap = $state(0);
  const LAP_CHOICES = [1, 3, 5, 10, 20, 40, 50];

  // Visning per bolk, og gjenkjenning over hele økta
  const views = $derived(timing ? timing.blocks.map((b) => buildBlockView(b, track.length, ride, offsetMs)) : []);
  const block = $derived(timing?.blocks[blockIdx] ?? null);
  const view = $derived(views[blockIdx] ?? null);
  const xAxis = $derived(xMode === 'dist' && view?.hasRide ? { xOf: distOf, tOf: timeOf } : {});
  const detection = $derived(views.length ? detect(views, track.length, ftpSet ?? ride?.ftp) : null);
  /** FTP fra fila eller anslaget, uten brukerens egen verdi (vises som utgangspunkt). */
  const ftpAuto = $derived(views.length ? detect(views, track.length, ride?.ftp).ftp : null);
  // Batteriet (W′bal) over hele økta, med terskel = FTP
  const cp = $derived(detection?.ftp ?? null);
  const wMinKj = $derived(rawRide && cp ? minW0(rawRide.samples, cp) / 1000 : null);
  const wSizeKj = $derived(wSizeSet ?? (wMinKj ? Math.max(20, Math.ceil(wMinKj)) : 20));
  const balAll = $derived(rawRide && cp ? wbal(rawRide.samples, cp, wSizeKj * 1000) : null);
  const wbalViews = $derived(
    views.map((v, i) => (balAll && rawRide && timing && v.hasRide ? wbalSeries(rawRide.samples, balAll, timing.blocks[i].startMs + offsetMs, v.t0, v.t1, 'var(--status-good)') : null)),
  );
  const wbalView = $derived(wbalViews[blockIdx] ?? null);
  /** Høyeste watt i økta. */
  /** Watt mot kadens: beste kadens for sprintwatt, tilpasset økta. */
  /** Høyeste puls i økta (hjelp til å sette maks puls). */
  const sessionMaxHr = $derived(rawRide ? Math.max(0, ...rawRide.samples.map((s) => s.hr ?? 0)) || null : null);
  const cadFit = $derived(rawRide && detection?.ftp ? fitCadence(rawRide.samples, detection.ftp, cadOptSet) : null);
  /** Beste wattsnitt (1–30 s) i økta, for sprintmodellen. */
  const rideMmp = $derived(rawRide ? meanMax(rawRide.samples.map((s) => s.power ?? 0)) : null);
  const ridePmax = $derived(rawRide ? Math.max(0, ...rawRide.samples.map((s) => s.power ?? 0)) : null);
  const balNow = $derived(wbalView ? valueAt(wbalView, cursor) : null);
  /** Seksjoner i batteriet: hver runde i draget som pågår (siden batteriet sist ladet). */
  const batSections = $derived.by(() => {
    if (!wbalView || !block) return [];
    const p = block.passings;
    const lv = (t: number) => valueAt(wbalView, t);
    // Runder (og rullestart) fram til markøren
    const laps: { label: string; a: number; b: number }[] = [];
    if (view?.moveStart != null && cursor > view.moveStart) laps.push({ label: 'R', a: view.moveStart, b: Math.min(p[0], cursor) });
    for (let k = 0; k < p.length - 1 && p[k] < cursor; k++) laps.push({ label: `${k + 1}`, a: p[k], b: Math.min(p[k + 1], cursor) });
    const secs = laps.map((l) => ({ label: l.label, from: lv(l.a) ?? 0, to: lv(l.b) ?? 0 }));
    // Bare draget som pågår: gå bakover så lenge rundene tappet
    let i = secs.length - 1;
    while (i > 0 && secs[i - 1].from - secs[i - 1].to > 0.05) i--;
    return secs.slice(Math.max(i, secs.length - 12));
  });
  const efforts = $derived(detection?.segments.filter((s) => ['interval', 'tempo', 'f200', 'sprint'].includes(s.type)) ?? []);

  /** Målt distanse for en runde på svart strek (de raske rundene), i samme enhet som view.lapDist. */
  const refDist = $derived(align ? (align.useCadence ? track.length : align.perLap) : null);
  /** Ekstra meter per runde i forhold til svart strek, per bolk. */
  const lapExtraAll = $derived(views.map((v) => (v.lapDist && refDist ? v.lapDist.map((d) => track.length * (d / refDist - 1)) : null)));
  const lapExtra = $derived(lapExtraAll[blockIdx] ?? null);

  /** Gjennomsnittlig blå strek og vant rundt runden (langs dekket). */
  const laneRef = (() => { let blue = 0, fence = 0; for (let k = 0; k < 40; k++) { const d = (k / 40) * track.length; blue += tg3.blue(d) / 40; fence += tg3.width(d) / 40; } return { blue, fence }; })();
  /** Snitthøyde per runde (meter fra svart langs dekket) i hver bolk, fra rundelengden. */
  const deckAll = $derived(views.map((v) => (v.lapDist && refDist ? lapLaterals(v.lapDist, refDist, track.length, toHeight).map((lat) => Math.max(0, lateralToOffset(lat, laneRef.blue, laneRef.fence))) : null)));
  /** Loddrett høyde i banen ved meter etter start/mål og meter fra svart, fra 3D-modellen (dosering). */
  const heightOf = (m: number, deck: number) => tg3.point(tg3.dFromMeters(m), deck).y;
  const f200s = $derived(
    detection ? detection.segments.filter((s) => s.type === 'f200').map((s) => f200Report(views[s.block], s, track, { ftp: detection.ftp, lapExtra: lapExtraAll[s.block], wbal: wbalViews[s.block], wbalSize: wSizeKj, massKg: riderKg + bikeKg, pmax: ridePmax, profile, mmp: rideMmp, mpr: gears?.[s.block]?.mpr ?? null, cadOpt: cadFit?.cadOpt ?? null, laneDeck: deckAll[s.block], heightOf })) : [],
  );
  /** Best utførte F200 (høyest poeng, ved likt: raskest) og raskeste, når det er flere. */
  const bestF200 = $derived.by(() => {
    const scored = f200s.filter((r) => r.scoreTotal !== null);
    if (f200s.length < 2 || !scored.length) return null;
    return scored.reduce((a, b) => (b.scoreTotal! > a.scoreTotal! || (b.scoreTotal === a.scoreTotal && b.lapTime < a.lapTime) ? b : a)).segment.id;
  });
  /**
   * Hvor i banen rytteren lå, per runde: snittet for hver hele runde, i meter fra svart strek langs dekket.
   * Regnet fra hvor lang runden var (kadens × utveksling) mot en runde på svart. Ingen verdi i rullestarten
   * før første passering, der rundelengden ikke finnes. x = meter før start/mål (start og slutt på runden).
   */
  function laneOf(r: (typeof f200s)[number]): { x0: number; x1: number; m: number }[] | null {
    const deck = deckAll[r.segment.block];
    if (!deck || r.segment.flyingLap == null) return null;
    const j = r.segment.flyingLap, L = track.length;
    const out: { x0: number; x1: number; m: number }[] = [];
    for (let k = 0; k < deck.length; k++) {
      const x0 = (j - k) * L, x1 = (j - k - 1) * L;
      if (x1 > r.metersAt(r.t0) || x0 < r.metersAt(r.t1)) continue;
      out.push({ x0, x1, m: deck[k] });
    }
    return out;
  }
  const lanes = $derived(new Map(f200s.map((r) => [r.segment.id, laneOf(r)])));
  /** Skjermen som forlates skjules straks og tar ikke plass, mens elementer som flyr til neste skjerm gjør ferdig turen. */
  function leave(node: HTMLElement) {
    return { duration: reduceMotion ? 0 : 700, tick: () => { node.style.position = 'absolute'; node.style.visibility = 'hidden'; node.style.pointerEvents = 'none'; } };
  }
  /** Bla mellom F200 på detaljsiden (sveip eller piler). Bytter uten ny historikk, og glir inn fra siden. */
  let slideDir = $state(0);
  function pager(id: string) {
    const i = f200s.findIndex((r) => r.segment.id === id);
    const go = (k: number) => () => {
      slideDir = k > i ? 1 : -1;
      const h = `#/f200/${encodeURIComponent(f200s[k].segment.id)}`;
      try { history.replaceState(null, '', h); } catch { /* ingen historikk */ }
      show(h);
    };
    return { onprev: i > 0 ? go(i - 1) : null, onnext: i >= 0 && i < f200s.length - 1 ? go(i + 1) : null, pos: f200s.length > 1 ? `${i + 1} av ${f200s.length}` : '' };
  }
  /** Mest potensial: der modellen finner mest tid å hente (ideell utførelse mot din tid), når det er flere. */
  const potF200 = $derived.by(() => {
    const g = f200s.filter((r) => r.ideal && r.ideal.gainS > 0.02);
    if (f200s.length < 2 || !g.length) return null;
    return g.reduce((a, b) => (b.ideal!.gainS > a.ideal!.gainS ? b : a)).segment.id;
  });
  const fastestF200 = $derived(f200s.length < 2 ? null : f200s.reduce((a, b) => (b.lapTime < a.lapTime ? b : a)).segment.id);
  const intervalSegs = $derived(detection?.segments.filter((s) => s.type === 'interval' || s.type === 'tempo') ?? []);
  const intervals = $derived(
    detection && intervalSegs.length ? intervalReport(views, intervalSegs, detection.segments, track.length, !!ride?.hrSimulated) : null,
  );

  const pos = $derived(view?.positionAt(cursor) ?? null);
  const speedNow = $derived(view ? valueAt(view.speed[0], cursor) : null);
  const powerNow = $derived(view?.power[0] ? valueAt(view.power[0], cursor) : null);
  const cadNow = $derived(view?.cadence[0] ? valueAt(view.cadence[0], cursor) : null);
  const hrNow = $derived(view?.hr[0] ? valueAt(view.hr[0], cursor) : null);
  const laterals = $derived(view?.lapDist && refDist ? lapLaterals(view.lapDist, refDist, track.length, toHeight) : null);
  /** Høyde i banen fra distanse per runde (0 uten data fra sykkelcomputeren). */
  const lineAt = (t: number) => (laterals && block ? dataLateralAt(block, laterals, t) : 0);
  /** Høyde i banen ved tid t, også i rullestarten og etter siste passering. */
  function latAt(t: number, p = view?.positionAt(t) ?? null): number {
    // Rullestart før første passering: sikkerhetssonen, så opp på banen og til linjen ved start/mål
    if (view?.moveStart != null && p && p.lap === null && t < 0) return preStartLateral(p.meters, lineAt(0));
    // Etter siste passering: ned i sikkerhetssonen på langsiden bak
    const lastPass = block ? block.passings[block.passings.length - 1] : Infinity;
    if (view?.hasRide && p && p.lap === null && t > lastPass) return postFinishLateral(p.meters, lineAt(lastPass));
    return lineAt(t);
  }
  const lateral = $derived(latAt(cursor, pos));

  /** Merker for F200 i bolken: beste 5 s og 10 s og toppwatt (den F200 markøren er i, ellers den første). */
  const marks = $derived.by((): PowerMarks | null => {
    if (!view) return null;
    const inBlock = f200s.filter((r) => r.segment.block === blockIdx);
    const r = inBlock.find((x) => cursor >= x.t0 - 5 && cursor <= x.t1 + 30) ?? inBlock[0];
    if (!r) return null;
    const m = (t: number) => view!.positionAt(t).meters;
    // Meter i runden (0–200): går strekningen over start/mål, legg til en runde på slutten så den tegnes framover
    const band = (b: typeof r.best5) => {
      if (!b) return null;
      const m0 = m(b.t0);
      let m1 = m(b.t1);
      while (m1 < m0) m1 += track.length;
      return { m0, m1, w: b.w };
    };
    return { best5: band(r.best5), best10: band(r.best10), peak: r.peakT !== null && r.peakW !== null ? { m: m(r.peakT), w: r.peakW } : null };
  });

  /** Ideell innsats under en F200: W′ ved samme sted i banen, og seksjoner per runde. */
  const idealBat = $derived.by(() => {
    if (!block) return null;
    const r = f200s.find((x) => x.segment.block === blockIdx && x.ideal && cursor >= x.t0 - 1 && cursor <= x.t1 + 25);
    if (!r || !r.ideal || r.balApproach === null) return null;
    const id = r.ideal, start = r.balApproach;
    const lvAt = (x: number) => start - idealUsedAt(id, x);
    const xNow = r.metersAt(Math.min(cursor, r.t1));
    const j = r.segment.flyingLap!;
    const sections: { label: string; from: number; to: number }[] = [];
    const p = block.passings;
    if (r.rollStart !== null && cursor > r.t0) sections.push({ label: 'R', from: lvAt(r.metersAt(r.t0)), to: lvAt(Math.max(xNow, j * track.length)) });
    for (let k = r.segment.lapFrom; k <= j && p[k] < cursor; k++) {
      const xa = (j - k) * track.length, xb = (j - k - 1) * track.length;
      sections.push({ label: `${k + 1}`, from: lvAt(xa), to: lvAt(Math.max(xNow, xb)) });
    }
    const cp0 = id.rider.cp;
    const pNow = id.pts.find((q) => q.x <= xNow)?.p ?? null;
    return { level: lvAt(xNow), sections, drainW: pNow === null ? null : pNow - cp0 };
  });
  const bands = $derived(
    efforts.filter((s) => s.block === blockIdx).map((s) => ({ t0: s.t0, t1: s.t1, kind: s.type === 'f200' ? 'f200' : s.type === 'sprint' ? 'sprint' : 'interval' })),
  );

  /** Kort rapport på banen: under og like etter en F200 eller et intervall. */
  const card = $derived.by(() => {
    if (!block) return null;
    for (const r of f200s) {
      const s = r.segment;
      if (s.block !== blockIdx) continue;
      const a = block.passings[s.flyingLap!], e = block.passings[s.flyingLap! + 1];
      if (cursor >= a && cursor < e) return { kind: 'live' as const, title: `${segmentLabel(s)} pågår`, time: cursor - a };
      if (cursor >= e && cursor <= e + 25) return { kind: 'f200' as const, title: segmentLabel(s), r };
    }
    for (const row of intervals?.rows ?? []) {
      const s = row.segment;
      if (s.block === blockIdx && cursor >= s.t1 && cursor <= s.t1 + 15) return { kind: 'interval' as const, title: segmentLabel(s), row };
    }
    return null;
  });

  /** Grenser for "runder" i grafene: rullestart før første passering, hver runde, og tiden etter siste passering. */
  const lapBounds = $derived.by(() => {
    if (!view || !block) return [0, 1];
    const b = [view.t0];
    for (const p of block.passings) if (p > b[b.length - 1] + 0.5) b.push(p);
    if (view.t1 > b[b.length - 1] + 0.5) b.push(view.t1);
    return b;
  });
  const nLapSegs = $derived(lapBounds.length - 1);
  const lapSegAt = (t: number) => {
    let i = 0;
    while (i + 1 < nLapSegs && lapBounds[i + 1] <= t) i++;
    return i;
  };
  const win = $derived.by(() => {
    if (!view) return { t0: 0, t1: 1 };
    if (!windowLaps || windowLaps >= nLapSegs) return { t0: view.t0, t1: view.t1 };
    const a = Math.min(Math.max(0, winLap), nLapSegs - windowLaps);
    return { t0: lapBounds[a], t1: lapBounds[a + windowLaps] };
  });
  // Flytt vinduet når markøren går ut av det (avspilling, piltaster, glidebryter)
  $effect(() => {
    if (!view || !windowLaps) return;
    const c = lapSegAt(cursor);
    const a = Math.min(Math.max(0, winLap), Math.max(0, nLapSegs - windowLaps));
    if (c < a || c >= a + windowLaps) winLap = Math.max(0, c - Math.floor((windowLaps - 1) * 0.2));
  });

  /** Kjør justering når både tidtaking og sykkelcomputer er lastet. */
  function runAlign() {
    align = null;
    alignNote = '';
    if (!timing || !rawRide) return;
    const presses = offsetFromLapPresses(timing.blocks, rawRide);
    const center = presses ?? 0;
    const a = fineAlign(timing.blocks, rawRide, center, presses !== null ? 5000 : 30000);
    if (!a) {
      offsetMs = center;
      alignNote = presses !== null ? 'Forskyvning fra lap-trykk' : 'Ingen fart eller kadens å justere mot';
      return;
    }
    align = a;
    offsetMs = a.offsetMs;
    alignNote = presses !== null ? 'lap-trykk + finjustering' : 'klokke + finjustering (ingen lap-trykk)';
    // Sensordata kan være logget senere enn lap-trykkene. Dataene styrer, men forskjellen er nyttig å vite.
    if (presses !== null && Math.abs(a.offsetMs - presses) >= 1000)
      alignNote += `. Lap-trykkene alene gir ${sign(presses)} s, så sensordataene er logget ca ${Math.abs((a.offsetMs - presses) / 1000).toFixed(1)} s ${a.offsetMs > presses ? 'etter' : 'før'} trykkene`;
  }

  /** Innlasting og analyse med fremdrift: «Laster inn», så «Analyserer», så oversikten. */
  let loading = $state<{ p: number; label: string; sub: string } | null>(null);
  const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  async function progressTo(p: number, ms: number) {
    if (!loading) return;
    const from = loading.p, t0 = performance.now(), d = reduceMotion ? 0 : ms;
    for (;;) {
      const k = d ? Math.min(1, (performance.now() - t0) / d) : 1;
      loading.p = from + (p - from) * (1 - (1 - k) ** 2);
      if (k >= 1) break;
      await new Promise((r) => requestAnimationFrame(r));
    }
  }
  interface Input { timing: { data: ArrayBuffer | string; name: string }; ride: { data: ArrayBuffer; name: string } | null; demo?: boolean }
  async function analyze(read: () => Promise<Input>) {
    error = '';
    loading = { p: 0, label: 'Laster inn', sub: 'Leser filene' };
    try {
      const [inp] = await Promise.all([read(), progressTo(0.3, 450)]);
      loading.sub = `Tidtaking: ${inp.timing.name}`;
      await nextFrame();
      const t = typeof inp.timing.data === 'string' ? parseVinkCsv(inp.timing.data, inp.timing.name) : parseVinkFit(inp.timing.data, inp.timing.name);
      await progressTo(0.42, 250);
      let r: Ride | null = null;
      if (inp.ride) {
        loading.sub = `Sykkelcomputer: ${inp.ride.name}`;
        await nextFrame();
        if (isVinkFit(inp.ride.data)) throw new Error('Fila fra sykkelcomputeren ser ut som en VinkSite-fil.');
        r = parseRideFit(inp.ride.data, inp.ride.name);
        if (inp.demo && !r.samples.some((s) => s.hr !== null)) r = withSimulatedHr(r);
      }
      await progressTo(0.5, 250);
      loading.label = 'Analyserer';
      loading.sub = r ? 'Synkroniserer med tidtakingen' : 'Rundetider';
      await nextFrame();
      timing = t;
      rawRide = r;
      align = null;
      selectBlock(0);
      runAlign();
      await progressTo(0.65, 300);
      loading.sub = 'Finner intervaller og F200';
      await nextFrame();
      void detection; void intervals;
      await progressTo(0.8, 300);
      if (r) {
        loading.sub = 'Sammenligner med ideell utførelse';
        await nextFrame();
        void f200s;
      }
      await progressTo(1, 350);
      loading.sub = 'Ferdig';
      await new Promise((res) => setTimeout(res, reduceMotion ? 0 : 250));
      loading = null;
      nav('#/funnet');
    } catch (err) {
      loading = null;
      error = String(err instanceof Error ? err.message : err);
      nav('#/');
    }
  }
  function analyzeFiles(tf: File, rf: File | null) {
    analyze(async () => ({
      timing: { data: tf.name.toLowerCase().endsWith('.csv') ? await tf.text() : await tf.arrayBuffer(), name: tf.name },
      ride: rf ? { data: await rf.arrayBuffer(), name: rf.name } : null,
    }));
  }
  function loadTestData() {
    // 29.11: 3 intervaller og 3 F200 (60/15, deretter 60/14 på de to siste), hjulsensor, puls og lap-trykk
    chainring = 60; cog = 15; circMm = 2095;
    analyze(async () => {
      const get = (u: string, what: string) => fetch(u).then((r) => { if (!r.ok) throw new Error(`Fant ikke eksempelfil fra ${what}`); return r.arrayBuffer(); });
      const [v, k] = await Promise.all([get('demo/2026-11-29_Asker.fit', 'tidtakingen'), get('demo/2026-11-29_ride.fit', 'sykkelcomputer')]);
      return { timing: { data: v, name: '2026-11-29_Asker.fit' }, ride: { data: k, name: 'Økt 2026-11-29 14:58.fit' }, demo: true };
    });
  }

  function selectBlock(i: number) {
    blockIdx = i;
    playing = false;
    cursor = 0;
    winLap = 0;
  }
  function jumpToLap(i: number) {
    if (!block) return;
    cursor = block.passings[i];
  }
  /** Gå til et segment: velg bolk, sett vindu og markør, vis riktig analyse. */
  function goTo(s: Segment) {
    if (blockIdx !== s.block) selectBlock(s.block);
    // Hele segmentet og maks to runder nedkjøring etter
    const first = lapSegAt(s.t0), last = lapSegAt(s.t1 - 0.01);
    windowLaps = last - first + 1 + Math.min(2, Math.max(0, nLapSegs - 1 - last));
    winLap = first;
    // Start avspillingen ved første passering på start/mål. Rullestarten før den kan du spole tilbake til.
    cursor = Math.max(s.t0, timing?.blocks[s.block]?.passings[0] ?? s.t0);
  }
  /** Spill av et segment på banen (starter avspillingen). */
  function play(s: Segment) {
    playFrom = location.hash || '#/funnet';
    goTo(s);
    nav(`#/spill/${s.block}`);
    settle().then(() => { if (!playing) togglePlay(); });
  }
  /** Åpne en hel bolk i avspilleren. */
  function playBlock(i: number) {
    playFrom = location.hash || '#/funnet';
    selectBlock(i);
    windowLaps = 5;
    nav(`#/spill/${i}`);
  }
  // Avspilleren åpnet fra en lenke: velg bolken i adressen. Stopp avspillingen når avspilleren lukkes.
  $effect(() => {
    if (screen.name === 'play' && timing?.blocks[screen.block] && screen.block !== untrack(() => blockIdx)) selectBlock(screen.block);
    if (screen.name !== 'play') untrack(() => { playing = false; });
  });

  // Avspilling
  let last = 0;
  function tick(now: number) {
    if (!playing || !view) return;
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    cursor = Math.min(view.t1, cursor + dt * rate);
    if (cursor >= view.t1) { playing = false; return; }
    requestAnimationFrame(tick);
  }
  function togglePlay() {
    if (!view) return;
    playing = !playing;
    if (playing) {
      if (cursor >= view.t1) cursor = block?.passings[0] ?? view.t0;
      last = 0;
      requestAnimationFrame(tick);
    }
  }
  function onKey(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'BUTTON' || !view || screen.name !== 'play') return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    const step = e.shiftKey ? 5 : 0.5;
    if (e.code === 'ArrowRight') { cursor = Math.min(view.t1, cursor + step); playing = false; }
    if (e.code === 'ArrowLeft') { cursor = Math.max(view.t0, cursor - step); playing = false; }
  }
  /** Lager rapporten og deler den (telefon) eller laster den ned (datamaskin). */
  let reportNote = $state('');
  async function downloadReport() {
    if (!timing || !detection) return;
    const md = buildReport({
      timing, rideName: rawRide?.name ?? null,
      speedSource: rawRide ? (align?.useCadence ? 'kadens × utveksling' : rawRide.speedSource === 'wheel' ? 'hjulsensor' : null) : null,
      hrSimulated: !!ride?.hrSimulated, views, detection, f200s, intervals, lapExtra: lapExtraAll, wbal: wbalViews,
      track: { name: 'Asker', length: track.length, straight: track.straight, bankingBend: track.bankingBend },
      settings: {
        riderKg, bikeKg, ftp: detection.ftp, ftpSource: ride?.ftp ? 'fra FIT-fila' : 'anslått fra beste 5 min',
        wPrimeKj: wSizeKj, wPrimeSource: wSizeSet === null ? 'anslått fra økta' : 'satt av rytteren',
        gear: gears ? gears.map((g) => `bolk ${g.index + 1}: ${g.mpr.toFixed(3)} m/omdr., ${gearInches(g.mpr).toFixed(1)} gear inches (ca ${chainring}/${Math.round(cogOf(g.mpr))}, fra ${g.source})`).join('; ') : null,
        offsetS: offsetMs / 1000, offsetRange: align ? [align.rangeMs[0] / 1000, align.rangeMs[1] / 1000] : null, alignNote,
      },
    });
    const day = timing.blocks[0] ? new Date(timing.blocks[0].startMs).toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' }) : 'okt';
    const name = `baneanalyse-${day}.md`;
    const file = new File([md], name, { type: 'text/markdown' });
    reportNote = '';
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    } catch (e) { if ((e as Error).name === 'AbortError') return; }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    reportNote = `Lagret ${name}`;
  }
  const scrub = () => (playing = false);
  const sign = (ms: number) => `${ms >= 0 ? '+' : '−'}${Math.abs(ms / 1000).toFixed(1)}`;
  const w = (x: number | null | undefined) => (x == null ? '–' : Math.round(x).toString());
  const blockTypes = (i: number) => [...new Set(efforts.filter((s) => s.block === i).map((s) => s.type))];
  const sprints = $derived(efforts.filter((s) => s.type === 'sprint'));
  /** Bolker uten F200 eller intervall (de ligger allerede under sine egne overskrifter). */
  const otherBlocks = $derived(timing ? timing.blocks.map((_, i) => i).filter((i) => !blockTypes(i).some((t) => t === 'f200' || t === 'interval' || t === 'tempo')) : []);
  const curF200 = $derived(screen.name === 'f200' ? f200s.find((x) => x.segment.id === screen.id) ?? null : null);
  const curInterval = $derived(screen.name === 'interval' ? intervals?.rows.find((x) => x.segment.id === screen.id) ?? null : null);
  const barTitle = $derived(
    screen.name === 'found' ? ''
    : screen.name === 'f200' ? (curF200 ? segmentLabel(curF200.segment) : 'F200')
    : screen.name === 'interval' ? (curInterval ? segmentLabel(curInterval.segment) : 'Intervall')
    : screen.name === 'play' ? `Avspilling · ${block ? fmtClock(block.startMs) : ''}`
    : screen.name === 'settings' ? 'Innstillinger' : '',
  );
  const barSub = $derived(
    screen.name === 'f200' && curF200 ? fmtClock(timing!.blocks[curF200.segment.block].startMs + curF200.segment.t0 * 1000)
    : '',
  );
</script>

<svelte:window onkeydown={onKey} />

{#if loading}
  <Loader progress={loading.p} label={loading.label} sub={loading.sub} />
{:else if screen.name === 'home'}
  <Home onanalyze={analyzeFiles} ontest={loadTestData} {error} oncontinue={timing ? () => nav('#/funnet') : null} />
{:else if timing && view && block && detection}
  <header class="bar">
    <button class="icon back" onclick={() => nav(parent)} aria-label="Tilbake">‹</button>
    <button class="brand" onclick={() => nav('#/funnet')} aria-label="Til oversikten"><span class="mk"><Logo /></span></button>
    <div class="title"><b>{barTitle}</b>{#if barSub}<small>{barSub}</small>{/if}</div>
    <button class="icon" onclick={downloadReport} aria-label="Last ned rapport" title="Rapport (Markdown) for å dele med Claude">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" /></svg>
    </button>
    <button class="icon" class:on={screen.name === 'settings'} onclick={() => nav('#/innstillinger')} aria-label="Innstillinger" title="Justering og utstyr">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
    </button>
  </header>
  {#if reportNote}<p class="toast" role="status">{reportNote}</p>{/if}

  {#key screenKey}
    <main class="screen {screen.name}" out:leave in:fly={{ x: slideDir * 70, y: slideDir ? 0 : 12, duration: slideDir ? dur * 1.6 : dur, easing: slideDir ? backOut : undefined }} onintroend={() => (slideDir = 0)}>
      {#if screen.name === 'found'}
        <p class="lead">{detection.summary}</p>
        <p class="meta">{timing.blocks.length} {timing.blocks.length === 1 ? 'bolk' : 'bolker'}, {timing.blocks.reduce((a, b) => a + b.lapTimes.length, 0)} runder{rawRide ? ` · ${rawRide.name}` : ' · uten sykkelcomputer'}</p>

        {#if f200s.length}
          <section class="group">
            <h2><i class="dot f200"></i>F200 <small>{f200s.length}</small></h2>
            <div class="cards">
              {#each f200s as r (r.segment.id)}
                <button class="card f200" class:best={r.segment.id === bestF200} onclick={() => nav(`#/f200/${encodeURIComponent(r.segment.id)}`)}>
                  <span class="ct">{segmentLabel(r.segment)}{#if r.segment.id === bestF200}<em class="star">★ Best utført</em>{/if}{#if r.segment.id === potF200}<em class="pot">Mest potensial</em>{/if}</span>
                  <span class="big" in:receive|global={{ key: `t-${r.segment.id}` }} out:send|global={{ key: `t-${r.segment.id}` }}><Roll value={r.lapTime} digits={3} ms={1300} /><small> s</small></span>
                  <span class="sub">{r.scoreTotal !== null ? `${r.scoreTotal} % av ideell innsats` : ''}{r.gearInches ? ` · ${r.gearInches.toFixed(0)} in` : ''}{r.segment.id === fastestF200 ? ' · raskest' : ''}</span>
                  {#if r.headline[0] ?? r.missing[0]}<small class="desc">{r.headline[0] ?? r.missing[0]}</small>{/if}
                  <span class="go" aria-hidden="true">›</span>
                </button>
              {/each}
            </div>
            {#if f200s.length > 1}
              <details class="cmp">
                <summary>Sammenlign F200</summary>
                <div class="tw">
                  <table>
                    <thead><tr><th>F200</th><th>Tid</th><th>Utførelse</th><th>W′ før start/mål</th><th>Full innsats før</th><th>Siste økning</th><th>Fart ved start/mål</th><th title="Fart fra start til mål på 200m">Fartsendring på 200</th><th title="W′ (anaerob kapasitet) igjen ved mål">W′ gjenstående</th></tr></thead>
                    <tbody>
                      {#each f200s as r (r.segment.id)}
                        <tr class:bestrow={r.segment.id === bestF200} onclick={() => nav(`#/f200/${encodeURIComponent(r.segment.id)}`)}>
                          <td>{r.segment.id === bestF200 ? '★ ' : ''}{segmentLabel(r.segment)}{r.segment.id === potF200 ? ' (mest potensial)' : ''}</td>
                          <td class:fast={r.segment.id === fastestF200}>{fmtLap(r.lapTime)}</td>
                          <td>{r.scoreTotal ?? '–'}{r.scoreTotal !== null ? ' %' : ''}</td>
                          <td>{r.wkjApproach?.toFixed(1) ?? '–'} kJ</td>
                          <td>{r.ideal ? `${r.ideal.actualJumpS.toFixed(1)} s` : '–'}</td>
                          <td>{r.accelMeters !== null ? `${Math.round(r.accelMeters)} m` : '–'}</td>
                          <td>{r.ideal ? r.ideal.targetKmh.toFixed(1) : r.entryKmh?.toFixed(1) ?? '–'}</td>
                          <td>{r.dropPct !== null ? `${r.dropPct > 0 ? '−' : '+'}${Math.abs(r.dropPct).toFixed(1)} %` : '–'}</td>
                          <td>{r.balFinish !== null ? `${r.balFinish.toFixed(1)} kJ${r.balSize ? ` (${Math.round((r.balFinish / r.balSize) * 100)} %)` : ''}` : '–'}</td>
                        </tr>
                      {/each}
                    </tbody>
                  </table>
                </div>
                <p class="muted">★ = best utført (høyest poeng mot ideell utførelse). Mest potensial = mest tid å hente. Raskeste tid er i fet skrift.</p>
              </details>
            {/if}
          </section>
        {/if}

        {#if intervals}
          <section class="group">
            <h2><i class="dot interval"></i>Intervaller <small>{intervals.rows.length}</small></h2>
            <div class="cards">
              {#each intervals.rows as x (x.segment.id)}
                <button class="card interval" onclick={() => nav(`#/intervall/${encodeURIComponent(x.segment.id)}`)}>
                  <span class="ct">{segmentLabel(x.segment)}</span>
                  <span class="big">{fmtTime(x.duration)}</span>
                  <span class="sub">{x.avgW !== null ? `${Math.round(x.avgW)} W · ` : ''}{x.kmh.toFixed(1)} km/t · {x.laps} runder</span>
                  <span class="go" aria-hidden="true">›</span>
                </button>
              {/each}
            </div>
          </section>
        {/if}

        {#if sprints.length || otherBlocks.length}
        <section class="group">
          <h2><i class="dot other"></i>Annet</h2>
          <div class="cards">
            {#each sprints as s (s.id)}
              <button class="card sprint" onclick={() => play(s)}>
                <span class="ct">{segmentLabel(s)}</span>
                <span class="big">{fmtTime(s.t1 - s.t0)}</span>
                <span class="sub">Spill av på banen</span>
                <span class="go" aria-hidden="true">▶</span>
              </button>
            {/each}
            {#each otherBlocks as i}
              {@const b = timing.blocks[i]}
              <button class="card block" onclick={() => playBlock(i)}>
                <span class="ct">Bolk {i + 1} · {fmtClock(b.startMs)}</span>
                <span class="big"><Roll value={b.lapTimes.length} /><small> runder</small></span>
                <span class="sub">{blockTypes(i).length ? blockTypes(i).map((t) => TYPE_LABEL[t]).join(', ') : 'Rolig kjøring'}{#each blockTypes(i) as t}<i class="dot {t}"></i>{/each}</span>
                <span class="go" aria-hidden="true">▶</span>
              </button>
            {/each}
          </div>
        </section>
        {/if}
        {#if !rawRide && efforts.length}<p class="muted">Last inn FIT fra sykkelcomputeren for watt, kadens og vurdering av utførelsen.</p>{/if}

      {:else if screen.name === 'f200'}
        {#if curF200}
          <F200Detail report={curF200} {...pager(curF200.segment.id)} potential={curF200.segment.id === potF200} lane={lanes.get(curF200.segment.id) ?? null} best={curF200.segment.id === bestF200} fastest={curF200.segment.id === fastestF200} onplay={() => play(curF200.segment)} />
        {:else}
          <p class="muted">Fant ikke denne F200 i økta.</p>
        {/if}

      {:else if screen.name === 'interval'}
        {#if curInterval && intervals}
          {@const x = curInterval}
          <div class="ihero">
            <div class="time"><b>{fmtTime(x.duration)}</b></div>
            <button class="btn-primary playbtn" onclick={() => play(x.segment)}><span aria-hidden="true">▶</span> Spill av på banen</button>
          </div>
          <div class="kpis">
            {#if x.avgW !== null}<div><span>Snittwatt</span><b><Roll value={x.avgW} /></b><small>W</small></div>{/if}
            <div><span>Snittfart</span><b><Roll value={x.kmh} digits={1} /></b><small>km/t</small></div>
            <div><span>Runder</span><b>{x.laps}</b></div>
            <div><span>Jevnhet</span><b>{x.lapCv.toFixed(1)}</b><small>% variasjon i rundetid</small></div>
            <div><span>Fall i draget</span><b>{x.fadeKmh >= 0 ? '+' : '−'}{Math.abs(x.fadeKmh).toFixed(1)}</b><small>% fart, siste mot første tredjedel</small></div>
            {#if x.avgHr !== null}<div><span>Puls</span><b>{Math.round(x.avgHr)}</b><small>bpm{maxHrSet ? `, ${Math.round((100 * x.avgHr) / maxHrSet)} % av maks` : ''}{ride?.hrSimulated ? ' (simulert)' : ''}</small></div>{/if}
            {#if x.restBefore !== null}<div><span>Pause før</span><b>{fmtTime(x.restBefore)}</b></div>{/if}
          </div>
          <IntervalPanel report={intervals} onjump={play} />
        {:else}
          <p class="muted">Fant ikke dette intervallet i økta.</p>
        {/if}

      {:else if screen.name === 'play'}
        <div class="player" class:land={landscape} bind:clientWidth={pw} bind:clientHeight={ph}>
          <div class="stagebox">
            {#if mode3d}
              <Track3D config={track} meters={pos?.meters ?? 0} active={pos?.lap != null} watt={powerNow} cadence={cadNow} hr={hrNow} {lateral} {marks} wattMax={ridePmax ?? 1000} fill />
            {:else}
              <TrackView config={track} meters={pos?.meters ?? 0} active={pos?.lap != null} watt={powerNow} {lateral} {marks} wattMax={ridePmax ?? 1000} fill />
            {/if}
            <div class="ptools" role="group" aria-label="Visning">
              <div class="seg">
                <button class:sel={!mode3d} aria-pressed={!mode3d} onclick={() => (mode3d = false)}>2D</button>
                <button class:sel={mode3d} aria-pressed={mode3d} onclick={() => (mode3d = true)}>3D</button>
              </div>
            </div>
            {#if card}
              <div class="tcard" aria-live="polite">
                {#if card.kind === 'live'}
                  <b>{card.title}</b><span class="big">{card.time.toFixed(1)} s</span>
                {:else if card.kind === 'f200'}
                  <b>{card.title}</b>
                  <div class="cardrow">
                    <div><span>Tid</span><strong>{fmtLap(card.r.lapTime)}</strong></div>
                    <div><span>Maks</span><strong>{w(card.r.maxW)} W</strong></div>
                    <div><span>Fart</span><strong>{card.r.kmh.toFixed(1)}</strong></div>
                  </div>
                {:else}
                  <b>{card.title}</b>
                  <div class="cardrow">
                    <div><span>Tid</span><strong>{fmtTime(card.row.duration)}</strong></div>
                    <div><span>Snitt</span><strong>{w(card.row.avgW)} W</strong></div>
                    <div><span>Fart</span><strong>{card.row.kmh.toFixed(1)}</strong></div>
                  </div>
                {/if}
              </div>
            {/if}
            {#if portraitHint}
              <button class="rotate" onclick={() => (portraitHint = false)} aria-label="Lukk tipset">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M2.5 9.5a8 8 0 0 1 4-5M21.5 14.5a8 8 0 0 1-4 5" /></svg>
                Snu telefonen for større bane
              </button>
            {/if}
          </div>

          <Drawer side={landscape ? 'right' : 'bottom'} snaps={snaps} bind:index={drawerIdx}>
            {#snippet header()}
              <div class="transport">
                <button class="pp" class:on={playing} onclick={togglePlay} aria-label={playing ? 'Pause' : 'Spill av'}>{playing ? '❚❚' : '▶'}</button>
                <input type="range" min={view.t0} max={view.t1} step="0.05" bind:value={cursor} oninput={scrub} aria-label="Tidspunkt" />
                <span class="t">{fmtTime(cursor)}</span>
              </div>
              <dl class="now">
                <div><dt>Runde</dt><dd>{#if pos?.lap != null}<Roll value={pos.lap} intro={false} ms={500} />{:else}–{/if}<small> / {block.lapTimes.length}</small></dd></div>
                <div><dt>Fart</dt><dd>{#if speedNow != null}<Roll value={Math.round(speedNow * 10) / 10} digits={1} intro={false} ms={260} />{:else}–{/if}<small> km/t</small></dd></div>
                <div><dt>Watt</dt><dd>{powerNow != null ? Math.round(powerNow) : '–'}</dd></div>
                <div><dt>Posisjon</dt><dd>{pos?.lap != null ? pos.meters.toFixed(0) : '–'}<small> m</small></dd></div>
              </dl>
            {/snippet}
            <div class="dopts">
              {#if timing.blocks.length > 1}
                <select value={blockIdx} onchange={(e) => { const i = Number((e.currentTarget as HTMLSelectElement).value); selectBlock(i); history.replaceState(null, '', `#/spill/${i}`); route = { name: 'play', block: i }; }} aria-label="Bolk">
                  {#each timing.blocks as b, i}<option value={i}>Bolk {i + 1} · {fmtClock(b.startMs)}</option>{/each}
                </select>
              {/if}
              <select bind:value={rate} aria-label="Avspillingsfart">
                {#each [0.25, 0.5, 1, 2, 4, 8] as r}<option value={r}>{r}×</option>{/each}
              </select>
              <div class="seg xm" role="group" aria-label="X-akse">
                <button class:sel={xMode === 'time'} aria-pressed={xMode === 'time'} onclick={() => (xMode = 'time')}>Tid</button>
                <button class:sel={xMode === 'dist'} aria-pressed={xMode === 'dist'} onclick={() => (xMode = 'dist')} disabled={!view.hasRide}>Distanse</button>
              </div>
              <select bind:value={windowLaps} aria-label="Runder i grafene">
                {#each [...new Set([...LAP_CHOICES, windowLaps])].filter((n) => n > 0).sort((a, b) => a - b) as n}<option value={n}>{n} {n === 1 ? 'runde' : 'runder'}</option>{/each}
                <option value={0}>Alle runder</option>
              </select>
            </div>
            {#if wbalView}
              <div class="battery">
                <Battery title={idealBat ? 'Deg' : 'W′'} size={wSizeKj} level={balNow} drainW={powerNow !== null && cp ? powerNow - cp : null} sections={batSections} />
                {#if idealBat}<Battery title="Ideell innsats" size={wSizeKj} level={idealBat.level} drainW={idealBat.drainW} sections={idealBat.sections} />{/if}
              </div>
            {/if}
            {#if marks}
              <div class="wlegend">
                <span class="mk"><i class="m5"></i>beste 5 s{marks.best5 ? ` ${Math.round(marks.best5.w)} W` : ''} (innenfor svart)</span>
                <span class="mk"><i class="m10"></i>beste 10 s{marks.best10 ? ` ${Math.round(marks.best10.w)} W` : ''} (utenfor)</span>
                <span class="mk"><b class="star">★</b>toppwatt{marks.peak ? ` ${Math.round(marks.peak.w)} W` : ''}</span>
              </div>
            {/if}
            <div class="charts">
              <Chart title="Fart" unit="km/t" digits={1} series={view.speed} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={140} />
              <Chart title="Watt" unit="W" series={view.power} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={130} />
              <Chart title="Kadens" unit="rpm" series={view.cadence} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={90} />
              {#if wbalView}<Chart title="W′ (anaerob kapasitet)" unit="kJ" digits={1} series={[wbalView]} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={80} />{/if}
              <Chart title={ride?.hrSimulated ? 'Puls (simulert)' : 'Puls'} unit="bpm" series={view.hr} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={95} showAxis />
            </div>
            <details class="laps">
              <summary>Rundetider i bolken ({block.lapTimes.length})</summary>
              <div class="lapscroll">
                <table>
                  <thead><tr><th>#</th><th>Rundetid</th><th>km/t</th>{#if lapExtra}<th title="Ekstra distanse i forhold til svart strek">+m</th>{/if}<th>Segment</th></tr></thead>
                  <tbody>
                    {#each block.lapTimes as lt, i}
                      {@const seg = detection.segments.find((s) => s.block === blockIdx && s.type !== 'sprint' && i >= s.lapFrom && i <= s.lapTo)}
                      <tr class:cur={pos?.lap === i + 1} class:slow={block.slowLaps[i]} onclick={() => jumpToLap(i)}>
                        <td>{i + 1}</td><td>{fmtLap(lt)}</td><td>{((track.length / lt) * 3.6).toFixed(1)}</td>
                        {#if lapExtra}<td class="extra">{lapExtra[i] >= 0 ? '+' : '−'}{Math.abs(lapExtra[i]).toFixed(1)}</td>{/if}
                        <td class="segc">{seg ? segmentLabel(seg) : ''}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            </details>
            {#if !laterals}<p class="muted">Last inn FIT fra sykkelcomputeren for høyde i banen.</p>{/if}
          </Drawer>
        </div>
      {:else if screen.name === 'settings'}
        <section class="settings">
          <div class="files">
            <span><b>Banedata</b> {timing.name}: {timing.blocks.length} bolker, {timing.blocks.reduce((a, b) => a + b.lapTimes.length, 0)} runder</span>
            {#if rawRide}
              <span><b>Sykkeldata</b> {rawRide.name}: {rawRide.speedSource === 'wheel' ? 'hjulfart' : rawRide.speedSource === 'cadence' ? 'fart fra kadens' : 'ingen fart'}, {rawRide.lapPresses.length} lap-trykk{ride?.hrSimulated ? ', puls simulert' : ''}</span>
            {/if}
            <div class="row">
              <button class="btn-primary" onclick={() => nav('#/')}>Ny analyse</button>
              <button onclick={downloadReport} title="Markdown-fil med analyse og rådata, for å dele med Claude">Last ned rapport</button>
            </div>
          </div>
          {#if rawRide}
            <fieldset>
              <legend>Rytter</legend>
              <div class="dials">
                <div class="dialbox"><span class="lab">Vekt</span><WeightDial bind:value={riderKg} min={40} max={150} step={0.5} digits={1} deg={2.5} major={2} labelEvery={10} label="Rytterens vekt" /></div>
                <div class="col">
                  <label><span class="lab">FTP (terskelwatt)</span><Wheel bind:value={() => detection.ftp ?? ftpAuto ?? 250, (v) => { if (v !== (detection.ftp ?? ftpAuto)) ftpSet = v; }} min={150} max={500} step={5} unit="W" label="FTP" /></label>
                  <p class="muted">{ftpSet !== null ? 'Satt av deg.' : ride?.ftp ? 'Fra FIT-fila.' : 'Anslått fra beste 5 min.'} Terskel for W′ og for å kjenne igjen sprinter og vurdere tilløpet.{#if ftpSet !== null} <button class="link" onclick={() => (ftpSet = null)}>Bruk {ride?.ftp ? 'fila' : 'anslaget'} ({ftpAuto ?? '–'} W)</button>{/if}</p>
                  <label><span class="lab">W′ (anaerob kapasitet)</span><Wheel bind:value={() => wSizeKj, (v) => { if (v !== wSizeKj) wSizeSet = v; }} min={5} max={60} step={0.5} digits={1} unit="kJ" label="W′ i kJ" /></label>
                  <p class="muted">{wSizeSet === null ? 'Anslått' : 'Satt av deg'}. Økta krever minst {wMinKj?.toFixed(1) ?? '–'} kJ for at W′ ikke skal gå tomt, anslaget bruker det, men aldri under 20 kJ. Typisk for sprintere: 15 til 30 kJ.{#if wSizeSet !== null} <button class="link" onclick={() => (wSizeSet = null)}>Anslå fra økta</button>{/if}</p>
                </div>
              </div>
              <div class="dials">
                <div class="col">
                  <label><span class="lab">Maks puls</span><Wheel bind:value={() => maxHrSet ?? sessionMaxHr ?? 190, (v) => (maxHrSet = v)} min={140} max={220} unit="bpm" label="Maks puls" /></label>
                  <p class="muted">{maxHrSet === null ? 'Ikke satt.' : 'Satt av deg.'} FIT-fila har bare høyeste puls i økta{sessionMaxHr ? ` (${sessionMaxHr} bpm)` : ''}, ikke din maks. Brukes til å vise puls som andel av maks.</p>
                </div>
                <div class="col">
                  <label><span class="lab">Beste kadens for sprintwatt</span><Wheel bind:value={cadOptSet} min={90} max={150} unit="rpm" label="Beste kadens" /></label>
                  <p class="muted">Kadensen der du har mest sprintwatt. Under den har du mindre kraft, så tungt gir krever en tidligere opptrapping. Kjenner du den ikke: høyeste kadens du når i en full spurt på ditt vanlige gir er et greit utgangspunkt, beste kadens ligger gjerne litt under den.</p>
                </div>
              </div>
              {#if cadFit}
                <p class="muted">Watt mot kadens: topp ca {Math.round(cadFit.peak)} W ved {cadFit.cadOpt} rpm, tilpasset høyeste watt per kadens i økta ({cadFit.points.map((q) => `${Math.round(q.c)}: ${Math.round(q.p)}`).join(', ')}).</p>
              {/if}
            </fieldset>

            <fieldset>
              <legend>Sykkel</legend>
              <div class="dials">
                <div class="dialbox"><span class="lab">Vekt</span><WeightDial bind:value={bikeKg} min={4} max={20} step={0.1} digits={1} deg={2.5} major={5} labelEvery={10} label="Sykkelens vekt" /></div>
                {#if gears}
                  <div class="col">
                    <label><span class="lab">Klinge</span><Wheel bind:value={chainring} min={40} max={70} unit="T" label="Klinge" /></label>
                    <label><span class="lab">Hjulomkrets</span><Wheel bind:value={circMm} min={2000} max={2200} unit="mm" label="Hjulomkrets" /></label>
                  </div>
                {/if}
              </div>
              <p class="muted">Rytter og sykkel til sammen {(riderKg + bikeKg).toFixed(1)} kg, brukt til bevegelsesenergi og fysikkmodellen.</p>
              {#if gears}
                <p class="muted">Fart regnes fra kadens med utvekslingen i hver bolk. Meter per omdreining kommer fra hjulsensoren (forholdet hjul/kadens) skalert med rundetidene, eller fra de raskeste rundene.</p>
                <div class="gears">
                  {#each gears as g}
                    {@const c = cogOf(g.mpr)}
                    <span><b>Bolk {g.index + 1}</b> {g.mpr.toFixed(3)} m/omdr., {gearInches(g.mpr).toFixed(1)} gear inches ≈ {chainring}/{Math.round(c)} <small class="muted">(effektiv omkrets {Math.round((g.mpr * Math.round(c) / chainring) * 1000)} mm, fra {g.source})</small></span>
                  {/each}
                </div>
              {/if}
            </fieldset>

            <fieldset>
              <legend>Synkronisering</legend>
              <div class="sync">
                <div class="drum">
                  <span class="lab">Tidsforskyvning sykkelcomputer</span>
                  <Detent items={OFFSETS} value={Math.round(offsetMs / 100) / 10} onChange={(v: number) => (offsetMs = Math.round(v * 1000))} visibleCount={3} itemHeight={34} width={150} label="Tidsforskyvning i sekunder" preset="snappy">
                    {#snippet item(v: number, { selected })}<span class="dn" class:sel={selected}>{v >= 0 ? '+' : '−'}{Math.abs(v).toFixed(1)} s</span>{/snippet}
                  </Detent>
                </div>
                <div class="col">
                  <button onclick={runAlign}>Auto</button>
                  {#if align}<p class="muted">{alignNote}. Sannsynlig {sign(align.rangeMs[0])} til {sign(align.rangeMs[1])} s.</p>
                  {:else if alignNote}<p class="muted">{alignNote}</p>{/if}
                </div>
              </div>
            </fieldset>
          {:else}
            <p class="muted">Last inn FIT fra sykkelcomputeren for å justere tid og utstyr.</p>
          {/if}
        </section>
      {/if}
    </main>
  {/key}
{/if}

<style>
  /* Appbar: svart med logoen og de tre stripene */
  .bar { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 6px; padding: calc(6px + env(safe-area-inset-top, 0px)) max(10px, env(safe-area-inset-right, 0px)) 8px max(6px, env(safe-area-inset-left, 0px));
    min-height: var(--bar-h); box-sizing: border-box; background: var(--brand-ink); color: var(--brand-cream); }
  .bar::after { content: ''; position: absolute; left: 0; right: 0; bottom: -4px; height: 4px; background: var(--stripes); }
  .bar .icon { flex: none; width: 40px; height: 40px; padding: 0; display: grid; place-items: center; font-size: 20px; border: 0; border-radius: 10px; background: transparent; color: var(--brand-cream); }
  .bar .icon:hover, .bar .icon.on { background: #222; }
  .bar .icon svg { fill: none; stroke: var(--brand-cream); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .bar .back { font-size: 30px; line-height: 1; padding-bottom: 4px; }
  .brand { flex: none; border: 0; background: none; padding: 0; display: flex; }
  .brand:hover { background: none; }
  .brand .mk { display: block; width: 108px; }
  .title { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; padding-left: 6px; }
  .title b { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .title small { font-size: 12px; opacity: 0.7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .toast { position: fixed; left: 50%; bottom: calc(16px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 20; margin: 0; padding: 8px 14px; border-radius: 10px; background: var(--brand-ink); color: var(--brand-cream); font-size: 13px; }

  .screen { max-width: 1400px; margin: 0 auto; padding: 20px 16px calc(32px + env(safe-area-inset-bottom, 0px)); box-sizing: border-box; }
  .screen.interval, .screen.settings { max-width: 1240px; }
  .screen.f200 { max-width: 1680px; }
  .muted { color: var(--text-secondary); font-size: 13px; }

  /* Funnet */
  .lead { font-size: 20px; font-weight: 700; margin: 0; }
  .meta { margin: 2px 0 6px; font-size: 13px; color: var(--text-secondary); }
  .group { margin-top: 22px; }
  .group h2 { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-secondary); margin: 0 0 10px; }
  .group h2 small { font-weight: 400; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: 10px; }
  .card { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; padding: 14px 40px 14px 16px; border-radius: 14px;
    border: 1px solid var(--grid); background: var(--surface-1); transition: transform 0.15s ease, box-shadow 0.15s ease; }
  .card:hover { background: var(--surface-1); transform: translateY(-2px); box-shadow: 0 6px 18px rgb(0 0 0 / 0.12); }
  .card.best { border-color: var(--text-secondary); }
  .card .ct { font-size: 13px; font-weight: 600; color: var(--text-secondary); display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .card .pot { font-style: normal; font-size: 11px; padding: 0 7px; border-radius: 8px; border: 1px solid var(--text-primary); color: var(--text-primary); }
  .card .star { font-style: normal; font-size: 11px; padding: 1px 7px; border-radius: 8px; background: var(--brand-yellow); color: var(--brand-ink); }
  .card .big { font-size: 30px; font-weight: 800; font-style: italic; font-variant-numeric: tabular-nums; line-height: 1.15; }
  .card .big small { font-size: 14px; font-weight: 400; font-style: normal; color: var(--text-secondary); }
  .card .sub { font-size: 13px; display: inline-flex; gap: 5px; align-items: center; flex-wrap: wrap; }
  .card .desc { color: var(--text-secondary); font-size: 12px; line-height: 1.35; margin-top: 4px; }
  .card .go { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); font-size: 22px; color: var(--text-secondary); }
  @media (prefers-reduced-motion: reduce) { .card { transition: none; } .card:hover { transform: none; } }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--series-1); }
  .dot.f200 { background: var(--brand-red); }
  .dot.interval, .dot.tempo { background: var(--brand-cyan); }
  .dot.sprint { background: var(--series-7); }
  .dot.other { background: var(--grid-strong); }
  .cmp { margin-top: 12px; border: 1px solid var(--grid); border-radius: 12px; padding: 10px 14px; }
  .cmp summary { cursor: pointer; font-weight: 600; font-size: 14px; }
  .tw { overflow-x: auto; margin-top: 8px; }
  .cmp tr.bestrow { background: var(--highlight); font-weight: 600; }
  .cmp td.fast { font-weight: 700; }

  /* Intervall */
  .ihero { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px; }
  .ihero .time b { font-size: 44px; font-weight: 800; font-style: italic; font-variant-numeric: tabular-nums; }
  .playbtn { display: inline-flex; gap: 8px; align-items: center; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; margin-bottom: 18px; }
  .kpis div { display: flex; flex-direction: column; }
  .kpis span { font-size: 12px; color: var(--text-secondary); }
  .kpis b { font-size: 22px; font-variant-numeric: tabular-nums; }
  .kpis small { color: var(--text-secondary); font-size: 12px; }

  /* Avspilling: banen i fullskjerm, alt annet i skuffen */
  .screen.play { padding: 0; max-width: none; }
  .player { position: fixed; left: 0; right: 0; top: calc(var(--bar-h) + 4px + env(safe-area-inset-top, 0px)); bottom: 0; overflow: hidden; background: var(--surface-2); }
  .stagebox { position: absolute; left: 0; top: 0; right: 0; bottom: 150px; }
  .player.land .stagebox { bottom: 0; right: min(320px, 42%); }
  @media (orientation: landscape) and (max-height: 500px) { .player.land .stagebox { right: min(250px, 42%); } }
  /* Smal skuff fra siden: tallene i to kolonner */
  .player.land .now { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 2px; }
  .ptools { position: absolute; left: 10px; top: 10px; display: flex; gap: 6px; align-items: center; z-index: 2; }
  .seg { display: flex; gap: 4px; }
  .seg button { padding: 3px 12px; }
  .seg button.sel { background: var(--brand-ink); color: var(--brand-cream); border-color: var(--brand-ink); }
  @media (prefers-color-scheme: dark) { .seg button.sel { background: var(--brand-cream); color: var(--brand-ink); border-color: var(--brand-cream); } }
  .rotate { position: absolute; left: 50%; top: 84px; transform: translateX(-50%); z-index: 3; display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 999px;
    border: 0; background: var(--brand-ink); color: var(--brand-cream); font-size: 13px; white-space: nowrap; animation: nudge 1.6s ease-in-out 0.4s 2; }
  .rotate svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
  @keyframes nudge { 0%, 100% { transform: translateX(-50%) rotate(0); } 40% { transform: translateX(-50%) rotate(-4deg); } 60% { transform: translateX(-50%) rotate(4deg); } }
  @media (prefers-reduced-motion: reduce) { .rotate { animation: none; } }
  .battery { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; padding: 8px 10px; border-radius: 10px; background: var(--surface-2); }
  .tcard { position: absolute; left: 10px; bottom: 10px; z-index: 2; max-width: min(320px, 80%); background: color-mix(in srgb, var(--surface-1) 92%, transparent);
    border: 1px solid var(--grid-strong); border-radius: 10px; padding: 8px 12px; font-size: 12px; box-shadow: 0 2px 10px rgba(0,0,0,.12); }
  .tcard b { display: block; font-size: 13px; }
  .tcard .big { font-size: 26px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .cardrow { display: flex; gap: 14px; margin: 4px 0; }
  .cardrow div { display: flex; flex-direction: column; }
  .cardrow span { color: var(--text-secondary); font-size: 11px; }
  .cardrow strong { font-size: 17px; font-variant-numeric: tabular-nums; }
  .wlegend { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 8px; font-size: 12px; color: var(--text-secondary); }
  .wlegend .mk { display: inline-flex; align-items: center; gap: 5px; }
  .wlegend .m5 { display: inline-block; width: 16px; height: 0; border-top: 3px solid var(--marker-5); }
  .wlegend .m10 { display: inline-block; width: 16px; height: 0; border-top: 3px dashed var(--marker-10); }
  .wlegend .star { color: var(--marker-star); font-size: 14px; }
  .now { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 8px 0 2px; }
  .now div { min-width: 0; }
  .now dt { font-size: 11px; color: var(--text-secondary); }
  .now dd { margin: 0; font-size: 19px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .now small { font-size: 12px; font-weight: 400; color: var(--text-secondary); }
  .transport { display: flex; align-items: center; gap: 10px; }
  .transport input[type='range'] { flex: 1 1 auto; min-width: 0; accent-color: var(--brand-red); }
  .pp { flex: none; width: 48px; height: 40px; border-radius: 10px; font-size: 16px; background: var(--brand-red); color: #fff; border-color: var(--brand-red); }
  .pp:hover { background: #d92a30; }
  .t { flex: none; font-variant-numeric: tabular-nums; font-size: 14px; font-weight: 600; min-width: 52px; text-align: right; }
  .dopts { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 4px 0 2px; }
  .charts { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin-top: 8px; }
  .laps { border: 1px solid var(--grid); border-radius: 12px; padding: 10px 14px; margin-top: 10px; }
  .laps summary { cursor: pointer; font-weight: 600; }
  .lapscroll { max-height: 420px; overflow-y: auto; margin-top: 6px; }

  table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  th { position: sticky; top: 0; background: var(--surface-1); text-align: right; font-weight: 600; padding: 6px 10px; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  td { text-align: right; padding: 4px 10px; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; }
  td.segc { text-align: left; color: var(--text-secondary); }
  tbody tr { cursor: pointer; }
  tbody tr:hover { background: var(--surface-2); }
  td.extra { color: var(--text-secondary); }
  tr.cur { background: var(--highlight); }
  tr.slow td { color: var(--text-secondary); font-style: italic; }

  /* Innstillinger */
  .settings { display: flex; flex-direction: column; gap: 6px; font-size: 14px; }
  .settings .files { display: flex; flex-direction: column; gap: 4px; }
  .settings .row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; font-variant-numeric: tabular-nums; margin-top: 6px; }
  .settings p.muted { margin: 0; font-size: 12px; max-width: 80ch; }
  .settings input { width: 64px; padding: 4px 6px; }
  .settings .gears { display: flex; flex-direction: column; gap: 4px; }
  fieldset { border: 1px solid var(--grid); border-radius: 14px; padding: 10px 16px 16px; margin: 14px 0 0; min-width: 0; }
  legend { padding: 0 6px; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-secondary); }
  .dials { display: flex; flex-wrap: wrap; gap: 14px 28px; align-items: flex-start; }
  .dialbox { display: flex; flex-direction: column; gap: 2px; flex: 0 1 280px; width: min(280px, 100%); }
  .dials .col, .sync .col { display: flex; flex-direction: column; gap: 6px; flex: 1 1 260px; min-width: 0; max-width: 420px; }
  .dials .col label { display: flex; flex-direction: column; gap: 4px; }
  .lab { font-size: 12px; font-weight: 600; color: var(--text-secondary); }
  .link { border: 0; background: none; padding: 0; color: var(--text-primary); text-decoration: underline; font-size: 12px; }
  .sync { display: flex; flex-wrap: wrap; gap: 14px 28px; align-items: center; }
  .drum { display: flex; flex-direction: column; gap: 4px; }
  .dn { font-variant-numeric: tabular-nums; font-size: 15px; color: var(--text-secondary); }
  .dn.sel { font-size: 19px; font-weight: 700; color: var(--text-primary); }
  .wheels { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px 22px; margin-top: 6px; }
  .wheels label { display: flex; flex-direction: column; gap: 4px; flex: 1 1 260px; max-width: 380px; }
  .wheels label > span { font-size: 12px; font-weight: 600; color: var(--text-secondary); }
  .wheels .est { margin-bottom: 8px; }

  @media (max-width: 600px) {
    .brand .mk { width: 84px; }
    .lead { font-size: 18px; }
    .playbtn { width: 100%; justify-content: center; }
  }
  @media (max-width: 380px) { .brand { display: none; } }
  /* Telefon liggende: kompakt toppfelt */
  @media (orientation: landscape) and (max-height: 500px) {
    .bar { padding-top: calc(2px + env(safe-area-inset-top, 0px)); padding-bottom: 2px; }
    .bar .icon { width: 34px; height: 34px; }
    .brand .mk { width: 80px; }
    .title small { display: none; }
  }
</style>
