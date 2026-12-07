<script lang="ts">
  import { parseVinkFit, isVinkFit } from './lib/parse/vinksite';
  import { parseTimingCsv } from './lib/parse/timing';
  import { parseRideFit, isIndoorFit } from './lib/parse/fit';
  import type { Ride, TimingSession } from './lib/types';
  import { ASKER, radius } from './lib/track';
  import { COLORS, buildBlockView, fmtClock, fmtLap, fmtTime, valueAt, type BlockView } from './lib/model';
  import { fineAlign, offsetFromLapPresses, type AlignResult } from './lib/align';
  import { calibrateGears, withBlockCadenceSpeed, gearInches } from './lib/gear';
  import { withSimulatedHr } from './lib/fake';
  import { lapLaterals, halfLaterals, dataLateralAt, preStartLateral, postFinishLateral, lateralToOffset, FENCE } from './lib/line';
  import { TrackGeometry, defaultParams, extraToLateral } from './lib/track3d';
  import { detect, segmentLabel, TYPE_LABEL, type Segment } from './lib/detect';
  import { f200Report, intervalReport, type Cause, type IntervalRow } from './lib/analysis';
  import CauseTag from './lib/components/CauseTag.svelte';
  import { fly, fade } from 'svelte/transition';
  import { backOut } from 'svelte/easing';
  import { onMount, tick as settle, untrack } from 'svelte';
  import Logo from './lib/components/Logo.svelte';
  import Roll from './lib/components/Roll.svelte';
  import GearCell from './lib/components/GearCell.svelte';
  import Wheel from './lib/components/Wheel.svelte';
  import { send, receive } from './lib/flip';
  import WeightDial from './lib/components/WeightDial.svelte';
  import Drawer from './lib/components/Drawer.svelte';
  import { mean, max as maxOf, energyKJ, aboveKJ } from './lib/stats';
  import { Detent } from 'svelte-detent';
  import { pair, type TimingItem, type RideItem } from './lib/group';
  import { makeSession, saveSession, getSession, deleteSession, listSessions, usage as storageUsage, requestPersist, exportAll, importAll, allSessions, addRide, localDate, setSummary, setIndoorSummary, setMeta, saveIndoor, listIndoor, deleteIndoor, hashOf, fileHashes, type SessionInfo, type StoredSession, type StoredFile, type IndoorSession } from './lib/store';
  /** Banen for treninger uten tidtaking (bare sykkeldata). */
  const NO_TRACK = 'Ingen bane';
  import { ttNotes, type TT, type TTSplit } from './lib/tt';
  import AeroBadge from './lib/components/AeroBadge.svelte';
  import { RHO, ETA, G, ROT, CAD_OPT_DEFAULT, MODEL_VERSION, MODEL_CHANGES } from './lib/constants';
  import PowerCurve from './lib/components/PowerCurve.svelte';
  import ScoreSpider from './lib/components/ScoreSpider.svelte';
  import { cdaLaps, stances, summarize, speedAt, fitCp, bestCurve, stanceGroups, STANCE_MIN_DAYS, SHOW_DURS, durLabel, powerCurve, torqueCurve, steadyLaps, dragTest, latestDragTest, cdaFrom, wattAt, CRR_DEFAULT, type ProfileInput, type Stance, type DragTest, type SessionSummary } from './lib/profile';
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
  import { keyFindings, reportFindings, type Finding } from './lib/findings';
  import { overviewRows } from './lib/overview';
  import { analyseSession, type SessionAnalysis } from './lib/session';
  import type { WorkJob, WorkResult, ReadJob, ReadResult } from './lib/analyse.worker';
  import ExportBar from './lib/components/ExportBar.svelte';
  import LapTable from './lib/components/LapTable.svelte';
  import TrackPlay from './lib/components/TrackPlay.svelte';
  import SegmentDialog, { type DaySel } from './lib/components/SegmentDialog.svelte';
  import ConfirmDialog from './lib/components/ConfirmDialog.svelte';
  import { rememberName } from './lib/segnames';
  import { refineInterval } from './lib/refine';
  import { powerEfforts, type PowerEffort } from './lib/powerEfforts';
  import { loadWhere, saveWhere, placeName, type Where } from './lib/where';
  import { loadFavs, saveFavs, favKey, curvesOf, loadFavSeries, saveFavSeries, favSeriesKey, loadFavAny, saveFavAny, type FavF200, type FavSeries, type FavAny } from './lib/favorites';
  import FavCompare from './lib/components/FavCompare.svelte';
  import CdaChart from './lib/components/CdaChart.svelte';
  import CdaScale from './lib/components/CdaScale.svelte';
  import PickDialog from './lib/components/PickDialog.svelte';
  import ModelPage, { type ModelCard, type ModelEvent } from './lib/components/ModelPage.svelte';
  import { TESTS, KIND_LABEL, testDef, checkTest, type TestId, type SessionMeta } from './lib/tests';
  import { loadWeights, saveWeights, weightAt, recordWeight, type WeightEntry } from './lib/weight';
  import Calendar, { type CalDay } from './lib/components/Calendar.svelte';
  import DayChart, { type DayBlock, type DayLine, type DaySeg, type DayGroup, type DayMark } from './lib/components/DayChart.svelte';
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
   * #/ innsikt (hovedsiden, alle dager) · #/last-opp (skjema og lagrede treninger) · #/funnet (dagen) · #/f200, #/intervaller, #/annet (lister) · #/f200/<id> · #/intervall/<id> · #/spill/<bolk> · #/innstillinger
   */
  type Cat = 'f200' | 'annet' | 'egne';
  type Route =
    | { name: 'home' } | { name: 'insight' } | { name: 'favs' } | { name: 'cal' } | { name: 'report' } | { name: 'profile' } | { name: 'found' } | { name: 'cda' } | { name: 'model' } | { name: 'settings' } | { name: 'cat'; cat: Cat }
    | { name: 'f200'; id: string } | { name: 'interval'; id: string } | { name: 'series'; id: string } | { name: 'tt'; id: string } | { name: 'play'; block: number }
    | { name: 'mark'; id: string };
  function parseHash(h: string): Route {
    const p = h.replace(/^#\/?/, '').split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
    if (p[0] === 'funnet') return { name: 'found' };
    if (p[0] === 'cda') return { name: 'cda' };
    if (p[0] === 'modell') return { name: 'model' };
    if (p[0] === 'innsikt' || p[0] === '') return { name: 'insight' };
    if (p[0] === 'favoritter') return { name: 'favs' };
    if (p[0] === 'kalender') return { name: 'cal' };
    if (p[0] === 'last-opp') return { name: 'home' };
    if (p[0] === 'rapport') return { name: 'report' };
    if (p[0] === 'profil') return { name: 'profile' };
    if (p[0] === 'innstillinger') return { name: 'settings' };
    if (p[0] === 'f200' && p[1]) return { name: 'f200', id: p[1] };
    if (p[0] === 'intervaller') return { name: 'found' };
    if (p[0] === 'f200' || p[0] === 'annet' || p[0] === 'egne') return { name: 'cat', cat: p[0] };
    if (p[0] === 'merket' && p[1]) return { name: 'mark', id: p[1] };
    if (p[0] === 'merk') return p[1] ? { name: 'mark', id: p[1] } : { name: 'found' };
    if (p[0] === 'intervall' && p[1]) return { name: 'interval', id: p[1] };
    if (p[0] === 'serie' && p[1]) return { name: 'series', id: p[1] };
    if (p[0] === 'tempo' && p[1]) return { name: 'tt', id: p[1] };
    if (p[0] === 'spill') return { name: 'play', block: Number(p[1]) || 0 };
    return { name: 'home' };
  }
  let route = $state<Route>(typeof location !== 'undefined' ? parseHash(location.hash) : { name: 'home' });
  /** Lagrede treninger er lest inn (så innsikten ikke blinker forbi skjemaet ved oppstart). */
  let sessionsReady = $state(false);
  /** Skjermen som vises: innsikten er hovedsiden når det finnes treninger; uten data går resten til skjemaet. */
  const screen = $derived.by<Route>(() =>
    timing || route.name === 'settings' || route.name === 'profile' || route.name === 'model' ? route
    : (route.name === 'insight' || route.name === 'favs' || route.name === 'cal') && sessions.length ? route
    : { name: 'home' },
  );
  const screenKey = $derived(screen.name + ('id' in screen ? screen.id ?? '' : 'block' in screen ? screen.block : 'cat' in screen ? screen.cat : ''));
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
  /** Egne drag (se under): start, slutt og hva det var, per bolk. */
  interface Mark { id: string; block: number; a: number; b: number; label: string }
  let ownMarks = $state<Mark[]>([]);
  /** Ett nivå opp i treet: treningen → type → drag → avspilling. */
  const parent = $derived.by(() =>
    screen.name === 'play' ? playFrom
    : screen.name === 'insight' ? '#/'
    : screen.name === 'home' ? '#/'
    : screen.name === 'favs' ? '#/'
    : screen.name === 'model' ? '#/profil'
    : screen.name === 'cal' ? '#/'
    : screen.name === 'settings' && !timing ? '#/'
    : screen.name === 'report' ? '#/funnet'
    : screen.name === 'profile' ? (timing ? '#/innsikt' : '#/')
    : screen.name === 'found' ? '#/'
    : screen.name === 'cda' ? '#/funnet'
    : screen.name === 'f200' ? '#/f200'
    : screen.name === 'interval' ? (curInterval && seriesOf(curInterval.segment.id) ? `#/serie/${encodeURIComponent(seriesOf(curInterval.segment.id)!.id)}` : '#/funnet')
    : screen.name === 'series' ? '#/funnet'
    : screen.name === 'tt' ? '#/funnet'
    : screen.name === 'mark' ? '#/funnet'
    : '#/funnet',
  );
  const CAT_TITLE: Record<Cat, string> = { f200: 'F200', annet: 'Annet', egne: 'Egne drag' };
  let menuOpen = $state(false);
  // Lukk menyen når skjermen byttes
  $effect(() => { void screenKey; menuOpen = false; });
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
  /** Vekten du har nå (hjulet i Innstillinger). En trening regnes med vekten som gjaldt den dagen (riderKg under). */
  let riderKgSet = $state<number>(saved.riderKg ?? 85);
  /** Vekthistorikk: ny vekt gjelder fra dagen den settes, så gamle dager beholder vekten de ble kjørt med. */
  let weightLog = $state<WeightEntry[]>((() => { const l = loadWeights(); return l.length ? l : [{ ms: 0, kg: saved.riderKg ?? 85 }]; })());
  $effect(() => {
    const kg = riderKgSet;
    const t = setTimeout(() => { const next = recordWeight(weightLog, kg); if (next !== weightLog) { weightLog = next; saveWeights(next); } }, 1200);
    return () => clearTimeout(t);
  });
  let bikeKg = $state<number>(saved.bikeKg ?? 7.5);
  /** Batteriets størrelse (kJ) satt av brukeren, null = anslag fra treningen. */
  let wSizeSet = $state<number | null>(saved.wSizeKj ?? null);
  /** FTP satt av brukeren, null = fra FIT-fila eller anslått fra treningen. */
  let ftpSet = $state<number | null>(saved.ftp ?? null);
  /** Beste kadens for sprintwatt (rpm), satt av rytteren. */
  let cadOptSet = $state<number>(saved.cadOpt ?? CAD_OPT_DEFAULT);
  /** Maks puls (bpm), satt av rytteren. Finnes ikke i FIT-fila (der står bare høyeste puls i treningen). */
  let maxHrSet = $state<number | null>(saved.maxHr ?? null);
  // Fastnav: klinge og hjulomkrets (målt med rulletest). Når du har satt dem, regnes farten fra den fysiske utviklingen.
  let chainring = $state<number>(saved.chainring ?? 60);
  let cog = $state(15);
  let circMm = $state<number>(saved.circMm ?? 2095);
  /** Har du satt klinge eller omkrets selv? Først da brukes oppsettet (standardverdiene kan være feil med flere prosent). */
  let gearSet = $state<boolean>(saved.gearSet ?? false);
  let gearSeen = false;
  $effect(() => { void chainring; void circMm; if (gearSeen) gearSet = true; gearSeen = true; });
  $effect(() => {
    const v = JSON.stringify({ riderKg: riderKgSet, bikeKg, wSizeKj: wSizeSet, ftp: ftpSet, cadOpt: cadOptSet, maxHr: maxHrSet, chainring, circMm, gearSet });
    try { localStorage.setItem('baneanalyse.rider', v); } catch { /* lagring ikke tilgjengelig */ }
  });
  /** Fastnav: utveksling per bolk (kan byttes mellom bolker), og fart fra kadens med den. */
  const gears = $derived(rawRide && timing && align?.useCadence ? calibrateGears(timing.blocks, rawRide, offsetMs, track.length, gearSet ? { chainring, circMm } : null) : null);
  const ride = $derived(rawRide && timing && gears ? withBlockCadenceSpeed(rawRide, timing.blocks, offsetMs, gears) : rawRide);
  /** Tannhjul anslått fra meter per omdreining, klinge og omkrets. */
  const cogOf = (mpr: number) => (chainring * circMm) / 1000 / mpr;
  /** Tenner foran/bak i bolken, f.eks. «60/15» (bak fra oppsettet eller anslått fra rundene). */
  const teethOf = (block: number) => { const g = gears?.[block]; return g && Number.isFinite(g.mpr) ? `${gearSet && g.source === 'oppsett' ? '' : 'ca '}${chainring}/${g.cog ?? Math.round(cogOf(g.mpr))}` : null; };
  /** Tenner og meter per tråkk i bolken, til gear inches-popupen (fysisk rollout bare når omkretsen er kjent). */
  const gearOf = (block: number) => { const g = gears?.[block]; if (!g || !Number.isFinite(g.mpr)) return null; const rear = g.cog ?? Math.round(cogOf(g.mpr)); return { front: chainring, rear, mpr: g.mpr, phys: circMm > 0 ? (chainring / rear) * circMm / 1000 : null, estimated: !(gearSet && g.source === 'oppsett') }; };
  /** Tidsforskyvning i telleverket: −60 til +60 s i steg på 0,1 s. */
  const OFFSETS = Array.from({ length: 1201 }, (_, i) => Math.round((i - 600)) / 10);
  /** Avspilleren i fullskjerm: størrelse, retning og stoppene til skuffen. */
  let pw = $state(0), ph = $state(0), drawerIdx = $state(0);
  const landscape = $derived(pw > 0 && ph > 0 && pw > ph * 1.15);
  /** Hvor panelet ligger (nederst / venstre / høyre), husket hver for seg for liggende og stående skjerm. */
  type Dock = 'bottom' | 'left' | 'right';
  const readDock = (k: string): Dock | null => { try { const v = localStorage.getItem(k); return v === 'bottom' || v === 'left' || v === 'right' ? v : null; } catch { return null; } };
  let dockLand = $state<Dock | null>(readDock('tp.dock.land')), dockPort = $state<Dock | null>(readDock('tp.dock.port'));
  const dock = $derived<Dock>(landscape ? (dockLand ?? 'right') : (dockPort ?? 'bottom'));
  function setDock(d: Dock) {
    if (landscape) dockLand = d; else dockPort = d;
    try { localStorage.setItem(landscape ? 'tp.dock.land' : 'tp.dock.port', d); } catch { /* ingen lagring */ }
  }
  /** Panelet minimert til bare avspillingen. */
  let dmin = $state(false);
  /** Peek viser avspilling og tallene, midten grafene, helt ute alt. */
  const snaps = $derived(dock !== 'bottom' ? [Math.min(ph < 500 ? 250 : 320, pw * 0.42), pw * 0.5, pw * 0.82] : [150, ph * 0.52, ph * 0.9]);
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

  // Visning per bolk, og gjenkjenning over hele treningen
  const views = $derived(timing ? timing.blocks.map((b) => buildBlockView(b, track.length, ride, offsetMs)) : []);
  const block = $derived(timing?.blocks[blockIdx] ?? null);
  const view = $derived(views[blockIdx] ?? null);
  const xAxis = $derived(xMode === 'dist' && view?.hasRide ? { xOf: distOf, tOf: timeOf } : {});
  /** FTP fra siste banedag (lagret i sammendraget), til treninger uten bane når profilen ikke har CP. */
  const trackFtp = $derived.by(() => sessions.filter((x) => x.timing.name !== NO_TRACK && x.summary?.feed?.ftp).sort((a, b) => b.startMs - a.startMs)[0]?.summary?.feed?.ftp ?? null);
  const detection = $derived.by(() => (views.length || (timing && !timing.blocks.length) ? detect(views, track.length, ftpSet ?? (timing && !timing.blocks.length ? cpDay?.cp ?? trackFtp ?? ride?.ftp : ride?.ftp ?? cpDay?.cp), new Set(Object.entries(ttMarks).filter(([, v]) => v === 'no').map(([k]) => k))) : null));
  /** FTP fra fila eller anslaget, uten brukerens egen verdi (vises som utgangspunkt). */
  const ftpAuto = $derived(views.length ? detect(views, track.length, ride?.ftp).ftp : null);
  // Batteriet (W′bal) over hele treningen, med terskel = FTP
  const cp = $derived(detection?.ftp ?? null);
  const wMinKj = $derived(rawRide && cp ? minW0(rawRide.samples, cp) / 1000 : null);
  const wSizeKj = $derived.by(() => wSizeSet ?? (cpDay ? Math.max(cpDay.wPrime / 1000, wMinKj ?? 0) : wMinKj ? Math.max(20, Math.ceil(wMinKj)) : 20));
  const balAll = $derived(rawRide && cp ? wbal(rawRide.samples, cp, wSizeKj * 1000) : null);
  const wbalViews = $derived(
    views.map((v, i) => (balAll && rawRide && timing && v.hasRide ? wbalSeries(rawRide.samples, balAll, timing.blocks[i].startMs + offsetMs, v.t0, v.t1, 'var(--status-good)') : null)),
  );
  const wbalView = $derived(wbalViews[blockIdx] ?? null);
  /** Høyeste watt i treningen. */
  /** Watt mot kadens: beste kadens for sprintwatt, tilpasset treningen. */
  /** Høyeste puls i treningen (hjelp til å sette maks puls). */
  const sessionMaxHr = $derived(rawRide ? Math.max(0, ...rawRide.samples.map((s) => s.hr ?? 0)) || null : null);
  const cadFit = $derived(rawRide && detection?.ftp ? fitCadence(rawRide.samples, detection.ftp, cadOptSet) : null);
  /** Beste wattsnitt (1–30 s) i treningen, for sprintmodellen. */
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
  /**
   * Dragene fra gjenkjenningen, med start og slutt du har rettet på intervaller og harde drag (lagres per trening).
   * Rundene i draget (lapFrom–lapTo) regnes på nytt: hele runder som ligger innenfor.
   */
  let segFix = $state<Record<string, { t0: number; t1: number }>>({});
  /** Treningen uten bane har ingen bolker: start og nøkkel fra sykkelfila. */
  const dayStartMs = $derived(timing?.blocks[0]?.startMs ?? rawRide?.samples[0]?.ms ?? null);
  /** Vekten som gjaldt dagen som er lastet (eller nå, uten trening). */
  const riderKg = $derived(weightAt(weightLog, dayStartMs ?? Date.now(), riderKgSet));
  const sessKey = $derived(timing ? `${timing.name}|${timing.blocks[0]?.startMs ?? rawRide?.samples[0]?.ms ?? ''}` : '');
  const segFixKey = $derived(timing ? `tp.segFix.${sessKey}` : '');
  $effect(() => { if (!segFixKey) return; try { segFix = JSON.parse(localStorage.getItem(segFixKey) ?? '{}'); } catch { segFix = {}; } });
  function saveSegFix(next: Record<string, { t0: number; t1: number }>) { segFix = next; try { localStorage.setItem(segFixKey, JSON.stringify(next)); } catch { /* ingen lagring */ } void settle().then(updateSummary); }
  const segsAll = $derived.by((): Segment[] => {
    if (!detection || !timing) return [];
    return detection.segments.map((s) => {
      // Rettet av deg, ellers start og slutt fra watten (intervaller og harde drag), ellers rundene
      const f = segFix[s.id] ?? ((s.type === 'interval' || s.type === 'tempo') && views[s.block] ? refineInterval(views[s.block], s) : null);
      if (!f) return s;
      const p = timing!.blocks[s.block].passings;
      let lapFrom = p.findIndex((x) => x >= f.t0 - 0.5);
      let lapTo = -1;
      for (let k = 0; k + 1 < p.length; k++) if (p[k + 1] <= f.t1 + 0.5) lapTo = k;
      if (lapFrom < 0) lapFrom = s.lapFrom;
      if (lapTo < lapFrom) lapTo = lapFrom;
      return { ...s, t0: f.t0, t1: f.t1, lapFrom, lapTo };
    });
  });
  const efforts = $derived(segsAll.filter((s) => ['interval', 'tempo', 'f200', 'sprint'].includes(s.type)));

  /** Distanse for en runde på svart strek, i samme enhet som view.lapDist: 200 m når farten kommer fra kadens (fysisk utvikling, eller kalibrert mot de raskeste rundene), ellers målt fra hjulsensoren. */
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
    detection ? detection.segments.filter((s) => s.type === 'f200').map((s) => f200Report(views[s.block], s, track, { ftp: detection.ftp, lapExtra: lapExtraAll[s.block], wbal: wbalViews[s.block], wbalSize: wSizeKj, massKg: riderKg + bikeKg, crr: crrDay, hrSimulated: !!ride?.hrSimulated, pmax: ridePmax, profile, mmp: rideMmp, mpr: gears?.[s.block]?.mpr ?? null, cadOpt: cadFit?.cadOpt ?? null, laneDeck: deckAll[s.block], heightOf })) : [],
  );
  /**
   * Hvor sikkert er hovedfunnet? Synken mellom sykkel og tidtaking er usikker med ca ±1 s, og en forskyvning flytter
   * tap mellom fasene. Hver F200 regnes også med synken flyttet ±0,5 s; årsakene til det største tapet samles per F200.
   * Mer enn én årsak = funnet avhenger av synken.
   */
  const causeAlt = $derived.by((): Record<string, Cause[]> => {
    if (!detection || !timing || !ride || !f200s.length) return {};
    // Sjekken er gjort ved opplastingen og lagret i sammendraget (samme analyseversjon): bruk den i stedet for å regne
    // hver F200 to ganger til
    const sum = untrack(() => sessions.find((x) => x.id === curSid)?.summary);
    const rows = sum && (sum.mv ?? '1.0') === MODEL_VERSION ? ((sum.feed?.rows ?? []) as MultiRow[]).filter((r) => r.kind === 'f200') : [];
    if (rows.length && f200s.every((r) => rows.some((x) => x.id === r.segment.id))) {
      return Object.fromEntries(rows.map((r) => [r.id, r.causeAlt ?? (r.cause ? [r.cause] : [])]));
    }
    const topCause = (r: (typeof f200s)[number]) => [...r.phases].filter((p) => (p.lossS ?? 0) > 0.04 && p.cause).sort((a, b) => (b.lossS ?? 0) - (a.lossS ?? 0))[0]?.cause ?? null;
    const out: Record<string, Cause[]> = {};
    for (const r of f200s) { const c = topCause(r); out[r.segment.id] = c ? [c] : []; }
    for (const d of [-500, 500]) {
      const segs = detection.segments.filter((s) => s.type === 'f200');
      const vs = new Map(segs.map((s) => [s.block, buildBlockView(timing!.blocks[s.block], track.length, ride, offsetMs + d)]));
      for (const s of segs) {
        const c = topCause(f200Report(vs.get(s.block)!, s, track, { ftp: detection.ftp, lapExtra: lapExtraAll[s.block], wbal: wbalViews[s.block], wbalSize: wSizeKj, massKg: riderKg + bikeKg, crr: crrDay, hrSimulated: !!ride.hrSimulated, pmax: ridePmax, profile, mmp: rideMmp, mpr: gears?.[s.block]?.mpr ?? null, cadOpt: cadFit?.cadOpt ?? null, laneDeck: deckAll[s.block], heightOf }));
        if (c && out[s.id] && !out[s.id].includes(c)) out[s.id].push(c);
      }
    }
    return out;
  });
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
  /** Nøkkelfunn: de største tidstapene og det som var best utført. */
  const findings = $derived(keyFindings(f200s, bestF200));
  /** Hva funnet handler om, til overskriften («Jobb med: …») og lenketeksten. */
  const FOCUS: Record<string, string> = { height: 'rolig opp i banen', speed: 'opptrappingen', sprint: 'fart over toppen', hold: 'trykket gjennom 200' };
  const nb2 = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
  const sessionDay = $derived(dayStartMs ? new Date(dayStartMs).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long' }) : '');
  /** Delene av rapportsiden, for PDF. */
  let rsecs = $state<HTMLElement[]>([]);
  /** Funnet som vises i avspilleren («Vis meg hvor»): da vises bare banen, funnet og avspillingen. */
  let focus = $state<Finding | null>(null);
  let focusOpen = $state(false), focusPrevMin = false;
  /** Funnboksens plass i banevinduet (null = automatisk, over stedet). */
  let boxXY = $state<{ x: number; y: number } | null>(null);
  let boxEl = $state<HTMLElement | null>(null), stageEl = $state<HTMLElement | null>(null);
  function closeFocus() { focus = null; dmin = focusPrevMin; }
  // Dra funnboksen fritt
  let bdrag = $state<{ dx: number; dy: number } | null>(null);
  function boxDown(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button, a')) return;
    const r = boxEl!.getBoundingClientRect();
    bdrag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    e.preventDefault();
    document.body.style.userSelect = 'none';
    window.getSelection()?.removeAllRanges();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function boxMove(e: PointerEvent) {
    if (!bdrag || !stageEl || !boxEl) return;
    const s = stageEl.getBoundingClientRect();
    boxXY = {
      x: Math.min(s.width - boxEl.offsetWidth - 4, Math.max(4, e.clientX - s.left - bdrag.dx)),
      y: Math.min(s.height - boxEl.offsetHeight - 4, Math.max(4, e.clientY - s.top - bdrag.dy)),
    };
  }
  /** Flytter en nedtrekksmeny inn hvis den havner utenfor skjermkanten. */
  function inView(node: HTMLElement) {
    const r = node.getBoundingClientRect(), w = document.documentElement.clientWidth;
    const dx = r.right > w - 8 ? w - 8 - r.right : r.left < 8 ? 8 - r.left : 0;
    if (dx) node.style.translate = `${dx}px 0`;
  }
  function boxUp() { bdrag = null; document.body.style.userSelect = ''; }
  /** Automatisk plass: øverst, sentrert over stedet, og alltid inne i vinduet. */
  let stageW = $state(0), stageH = $state(0), boxW = $state(320), boxH = $state(80);
  /** Knapperaden oppe til venstre (kamera, 2D/3D, I banen): høyre kant og bunn, så boksen ikke legger seg over den. */
  let toolsBox = $state({ r: 0, b: 0 });
  $effect(() => {
    void stageW; void stageH; void mode3d; void focus;
    const id = requestAnimationFrame(() => {
      const t = stageEl?.querySelector('.tools, .ptools'), s = stageEl?.getBoundingClientRect();
      if (!t || !s) return;
      // Raden går over hele bredden; det er knappene som teller
      const kids = [...t.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0);
      if (!kids.length) return;
      toolsBox = { r: Math.max(...kids.map((r) => r.right)) - s.left, b: Math.max(...kids.map((r) => r.bottom)) - s.top };
    });
    return () => cancelAnimationFrame(id);
  });
  const boxPos = $derived.by(() => {
    if (boxXY) return boxXY;
    const px = pinXY?.x ?? stageW / 2;
    const x = Math.min(stageW - boxW - 12, Math.max(12, px - boxW / 2));
    const y = x < toolsBox.r + 8 ? toolsBox.b + 10 : 14;
    // Ligger stedet der boksen ville stått, legges boksen under stedet i stedet, så prikken synes
    if (pinXY && pinXY.y < y + boxH + 24) return { x, y: Math.min(stageH - boxH - 12, pinXY.y + 40) };
    return { x, y };
  });
  /** Streken fra boksen til stedet: fra nærmeste punkt på boksens kant. */
  const leader = $derived.by(() => {
    if (!pinXY) return null;
    const b = boxPos, x = Math.min(b.x + boxW, Math.max(b.x, pinXY.x)), y = Math.min(b.y + boxH, Math.max(b.y, pinXY.y));
    if (Math.hypot(pinXY.x - x, pinXY.y - y) < 14) return null;
    // Litt bue, som en strikk
    const mx = (x + pinXY.x) / 2, my = (y + pinXY.y) / 2 - Math.min(40, Math.abs(pinXY.x - x) * 0.15);
    return { x0: x, y0: y, d: `M${x} ${y} Q${mx} ${my} ${pinXY.x} ${pinXY.y}` };
  });
  /** Spill av fra to sekunder før funnet, med stedet markert i banen. */
  function showMe(f: Finding) {
    playFrom = location.hash || '#/innsikt';
    goTo(f.report.segment);
    cursor = Math.max(view?.t0 ?? 0, f.at - 2);
    focus = f;
    focusOpen = false;
    boxXY = null;
    focusPrevMin = dmin;
    dmin = true;
    nav(`#/spill/${f.report.segment.block}`);
    settle().then(() => { if (!playing) togglePlay(); });
  }
  /** Mer om funnet: F200-en, med fasen i fokus. */
  function readMore(f: Finding) {
    nav(`#/f200/${encodeURIComponent(f.report.segment.id)}`);
    if (f.phase) setTimeout(() => { const el = document.getElementById(`fase-${f.phase}`); if (el) { el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 4000); } }, 450);
  }
  const fastestF200 = $derived(f200s.length < 2 ? null : f200s.reduce((a, b) => (b.lapTime < a.lapTime ? b : a)).segment.id);
  const intervalSegs = $derived(segsAll.filter((s) => s.type === 'interval' || s.type === 'tempo'));
  const intervals = $derived(
    detection && intervalSegs.length ? intervalReport(views, intervalSegs, segsAll, track.length, !!ride?.hrSimulated) : null,
  );

  /**
   * Serier: intervaller (og harde drag) som henger sammen, det vil si samme type, etter hverandre med under 10 min
   * mellom slutt og neste start. Minst to i hver. Navnet er antall × typisk varighet, for eksempel «5 × 2:10».
   */
  /** Navnet på en serie: typisk lengde rundet av (hele minutter, under 1 min hele 5 s), eller eksakt. Huskes. */
  let roundSeries = $state((() => { try { return localStorage.getItem('tp.roundSeries') !== '0'; } catch { return true; } })());
  function setRoundSeries(v: boolean) { roundSeries = v; try { localStorage.setItem('tp.roundSeries', v ? '1' : '0'); } catch { /* ingen lagring */ } }
  const series = $derived.by(() => {
    if (!allIntervalRows.length || !timing) return [];
    const abs = (b: number, t: number) => (dayBlocks[b]?.startMs ?? 0) / 1000 + t;
    const rows = [...allIntervalRows].sort((a, b) => abs(a.segment.block, a.segment.t0) - abs(b.segment.block, b.segment.t0));
    const out: { id: string; label: string; rows: IntervalRow[] }[] = [];
    let cur: IntervalRow[] = [];
    const flush = () => {
      if (cur.length >= 2) {
        const d = [...cur.map((x) => x.duration)].sort((a, b) => a - b)[Math.floor(cur.length / 2)];
        const r = roundSeries ? (d >= 60 ? Math.round(d / 60) * 60 : Math.round(d / 5) * 5) : Math.round(d);
        const mmss = r >= 60 ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` : `${r} s`;
        out.push({ id: cur[0].segment.id, label: `${cur.length} × ${mmss}`, rows: cur });
      }
      cur = [];
    };
    for (const x of rows) {
      const prev = cur[cur.length - 1];
      if (prev && (prev.segment.type !== x.segment.type || abs(x.segment.block, x.segment.t0) - abs(prev.segment.block, prev.segment.t1) > 600)) flush();
      cur.push(x);
    }
    flush();
    return out;
  });
  /** Favoritt-F200 på tvers av dager. */
  let favs = $state<FavF200[]>(loadFavs());
  /** Notater per drag eller serie («sid|id» → tekst), på enheten. */
  let notes = $state<Record<string, string>>((() => { try { return JSON.parse(localStorage.getItem('tp.notes') ?? '{}'); } catch { return {}; } })());
  function setNote(id: string, text: string) {
    if (!curSid) return;
    const k = `${curSid}|${id}`, next = { ...notes };
    if (text.trim()) next[k] = text; else delete next[k];
    notes = next;
    try { localStorage.setItem('tp.notes', JSON.stringify(next)); } catch { /* ingen lagring */ }
  }
  /** Favoritter av alle andre typer (tempoløp, drag, egne drag, ritt). */
  let favAny = $state<FavAny[]>(loadFavAny());
  const isFavAny = (id: string, sid = curSid) => !!sid && favAny.some((f) => f.sid === sid && f.id === id);
  function toggleFavAny(f: Omit<FavAny, 'sid' | 'dayMs'>) {
    if (!curSid) return;
    const next = isFavAny(f.id) ? favAny.filter((x) => !(x.sid === curSid && x.id === f.id)) : [...favAny, { ...f, sid: curSid, dayMs: dayStartMs ?? 0 }];
    favAny = next; saveFavAny(next);
  }
  const isFav = (segId: string) => !!curSid && favs.some((f) => f.sid === curSid && f.segId === segId);
  function toggleFav(r: (typeof f200s)[number]) {
    if (!curSid || !timing) return;
    const k = favKey({ sid: curSid, segId: r.segment.id });
    const next = favs.some((f) => favKey(f) === k) ? favs.filter((f) => favKey(f) !== k)
      : [...favs, { sid: curSid, segId: r.segment.id, dayMs: dayStartMs ?? 0, label: segmentLabel(r.segment), lapTime: r.lapTime, kmh: r.kmh, score: r.scoreTotal, gearInches: r.gearInches, teeth: teethOf(r.segment.block), peakW: r.peakW, topKmh: r.topKmh, ...curvesOf(r) }];
    favs = next; saveFavs(next);
  }
  // Favoritter lagret før kurvene fantes: fyll dem inn når treningen er åpen
  $effect(() => {
    if (!curSid || !f200s.length) return;
    let changed = false;
    const next = favs.map((f) => {
      if (f.sid !== curSid || (f.wattAlong && f.kmhAlong)) return f;
      const r = f200s.find((x) => x.segment.id === f.segId);
      if (!r || !r.wattCurve) return f;
      changed = true;
      return { ...f, ...curvesOf(r) };
    });
    if (changed) { favs = next; saveFavs(next); }
  });
  /** Favoritt-intervallserier på tvers av dager. */
  let favSeries = $state<FavSeries[]>(loadFavSeries());
  const isFavSeries = (id: string) => !!curSid && favSeries.some((f) => f.sid === curSid && f.seriesId === id);
  function toggleFavSeries(sr: (typeof series)[number]) {
    if (!curSid) return;
    const k = favSeriesKey({ sid: curSid, seriesId: sr.id });
    if (favSeries.some((f) => favSeriesKey(f) === k)) { favSeries = favSeries.filter((f) => favSeriesKey(f) !== k); saveFavSeries(favSeries); return; }
    const ws = sr.rows.map((x) => x.avgW).filter((w): w is number => w !== null);
    const f0 = sr.rows[0], l = sr.rows[sr.rows.length - 1];
    favSeries = [...favSeries, { sid: curSid, seriesId: sr.id, dayMs: dayStartMs ?? 0, label: sr.label, noTrack: isTrackless(f0.segment),
      avgW: ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : null, dropW: f0.avgW && l.avgW ? ((l.avgW - f0.avgW) / f0.avgW) * 100 : null,
      rows: sr.rows.map((x) => ({ dur: x.duration, avgW: x.avgW, wIn: x.wIn, wOut: x.wOut, hrIn: x.hrStart, hrOut: x.hrEnd })) }];
    saveFavSeries(favSeries);
  }
  let favSerDel = $state<FavSeries | null>(null);
  /** Favoritt som venter på bekreftet fjerning (fra tabellen). */
  let favDel = $state<FavF200 | null>(null);
  /** Grupperaden for F200 på dagssiden: fra første til siste F200, til siden for dagens F200. */
  const f200Group = $derived.by((): DayGroup[] => {
    if (f200s.length < 2) return [];
    const f = f200s[0].segment, l = f200s[f200s.length - 1].segment;
    return [{ id: 'f200-dag', label: `${f200s.length} × F200`, b0: f.block, t0: f.t0, b1: l.block, t1: l.t1, kind: 'f200', go: () => nav('#/f200') }];
  });
  /** «Vis bare drag» på seriesiden: pausene mellom intervallene tas ut. */
  let seriesOnly = $state(false);
  /** Watt inn → ut for et intervall, til grafen. */
  const inOut = (x: IntervalRow) => (x.wIn !== null && x.wOut !== null ? `${Math.round(x.wIn)} → ${Math.round(x.wOut)} W` : undefined);
  /** Puls inn → ut for et intervall, til grafen. */
  const hrInOut = (x: IntervalRow) => (x.hrStart !== null && x.hrEnd !== null ? `${Math.round(x.hrStart)} → ${Math.round(x.hrEnd)} bpm` : undefined);
  const seriesOf = (id: string) => series.find((sr) => sr.rows.some((x) => x.segment.id === id)) ?? null;
  const curSeries = $derived(screen.name === 'series' ? series.find((sr) => sr.id === screen.id) ?? null : null);
  const seriesReport = $derived(!curSeries || !detection ? null
    : curSeries.rows.some((x) => isTrackless(x.segment)) ? tracklessReport(curSeries.rows)
    : intervalReport(views, curSeries.rows.map((x) => x.segment), segsAll, track.length, !!ride?.hrSimulated));
  /** Grafen for et utsnitt av dagen (én bolk eller flere): bolkene klippet til fra–til, og linjene for de bolkene. */
  function partChart(parts: { block: number; a: number; b: number }[]) {
    return {
      blocks: parts.map((p) => ({ ...dayBlocks[p.block], a: p.a, b: p.b })),
      lines: dayLines.map((l) => ({ ...l, data: parts.map((p) => l.data[p.block]) })),
      posAt: (i: number, t: number) => { const ps = views[parts[i]?.block]?.positionAt(t); return ps && ps.lap !== null ? ps.meters : null; },
    };
  }
  /** Fra–til per bolk for en liste med drag. */
  function partsOf(segs: { block: number; t0: number; t1: number }[]) {
    const m = new Map<number, { block: number; a: number; b: number }>();
    for (const s of segs) { const p = m.get(s.block); if (p) { p.a = Math.min(p.a, s.t0); p.b = Math.max(p.b, s.t1); } else m.set(s.block, { block: s.block, a: s.t0, b: s.t1 }); }
    return [...m.values()].sort((x, y) => x.block - y.block);
  }
  const dayGroups = $derived(series.map((sr): DayGroup => {
    const f = sr.rows[0].segment, l = sr.rows[sr.rows.length - 1].segment;
    return { id: sr.id, label: sr.label, b0: f.block, t0: f.t0, b1: l.block, t1: l.t1, go: () => nav(`#/serie/${encodeURIComponent(sr.id)}`) };
  }));
  const ovRows = $derived(overviewRows(f200s, intervals, findings));
  const hasOverview = $derived(ovRows.length > 0 || (detection?.tts.length ?? 0) > 0);
  /** Tempoløp: bekreftet ('yes') eller avvist ('no') av brukeren, per trening. Avviste regnes som vanlige drag. */
  let ttMarks = $state<Record<string, 'yes' | 'no'>>({});
  const ttKey = $derived(timing ? `tp.tt.${sessKey}` : '');
  $effect(() => { if (!ttKey) return; try { ttMarks = JSON.parse(localStorage.getItem(ttKey) ?? '{}'); } catch { ttMarks = {}; } });
  function markTT(id: string, v: 'yes' | 'no' | null) {
    const next = { ...ttMarks };
    if (v) next[id] = v; else delete next[id];
    ttMarks = next;
    try { localStorage.setItem(ttKey, JSON.stringify(next)); } catch { /* ingen lagring */ }
    // Valget endrer funnene: sammendraget (feeden) oppdateres
    void settle().then(updateSummary);
  }
  /** Grafen på tempoløpssiden: bare løpet, med snittwatt (stiplet), beste 5 og 10 s (tykke streker) og delene under. */
  const ttChart = $derived.by(() => {
    const t = curTT;
    if (!t) return null;
    const pc = partChart([{ block: t.block, a: t.ts, b: t.tf }]);
    const bar = (a: number, len: number, v: number) => [{ t: [a, a + len], v: [v, null] as (number | null)[] }];
    // Tempoløp: kraft (Nm) til venstre der farten ellers står, W′bal og puls til høyre. Farten er av (slås på under grafen,
    // og tar da plassen til kraften: én enhet per akse).
    const lines: DayLine[] = pc.lines.map((l) => (l.key === 'wb' ? { ...l, startOff: false } : l.axis === 'right' ? { ...l, startOff: true } : l));
    // Kraft på pedalen: watt / vinkelfart, snitt per omdreining (pedalene sender ett tall per omdreining). Under 20 rpm er kadensen for usikker.
    const v = views[t.block], pwS = v?.power[0], cadS = v?.cadence[0];
    if (pwS && cadS) {
      const tt: number[] = [], vv: (number | null)[] = [];
      for (let i = 0; i < pwS.t.length; i++) {
        const x = pwS.t[i];
        if (x < t.ts - 1 || x > t.tf + 1) continue;
        const w = pwS.v[i], c = valueAt(cadS, x);
        tt.push(x); vv.push(w != null && c != null && c >= 20 ? w / ((2 * Math.PI * c) / 60) : null);
      }
      lines.push({ key: 'nm', label: 'Kraft (Nm, snitt per omdreining)', axis: 'right', unit: 'Nm', color: 'var(--series-2)', data: [{ t: tt, v: vv }] });
    }
    if (t.avgW !== null) lines.push({ key: 'tavg', label: 'Snittwatt', axis: 'left', unit: 'W', color: COLORS.power, step: true, dashed: true, data: bar(t.ts, t.time, t.avgW) });
    const marks: DayMark[] = [];
    if (t.w.best10 !== null && t.w.best10At !== null) marks.push({ block: 0, t0: t.w.best10At, t1: t.w.best10At + 10, label: `Beste 10 s · ${t.w.best10} W`, color: COLORS.power, strength: 0.12 });
    if (t.w.best5 !== null && t.w.best5At !== null) marks.push({ block: 0, t0: t.w.best5At, t1: t.w.best5At + 5, label: `Beste 5 s · ${t.w.best5} W`, color: COLORS.power, strength: 0.3 });
    const segs: DaySeg[] = t.parts.map((x, k) => ({ id: `tp${k}`, block: 0, t0: x.a, t1: x.b, label: x.label, kind: 'part', go: () => {}, note: x.w === null ? undefined : `${Math.round(x.w)} W` }));
    return { ...pc, lines, segs, marks };
  });
  /** Rundeboksene på tempoløpssiden: rundetid og snittwatt for hele runder i løpet. */
  const ttLapLabel = (_bi: number, k: number): string | null => {
    const t = curTT, b = t ? timing?.blocks[t.block] : null;
    if (!t || !b) return null;
    const a = b.passings[k], z = b.passings[k + 1];
    if (a === undefined || z === undefined || a < t.ts - 0.01 || z > t.tf + 0.01) return null;
    const w = mean(views[t.block]?.power[0], a, z);
    return `${nb2(z - a)} s${w !== null ? ` · ${Math.round(w)} W` : ''}`;
  };
  /** Utvekslingen i bolken med tempoløpet. */
  const ttGear = $derived.by(() => (curTT ? gearOf(curTT.block) : null));
  /** Vurdering av delene: hvor toppfarten kom, om den holdt, og hvor watten falt. Bare målte tall. */
  const ttRead = $derived.by((): string[] => {
    const t = curTT;
    if (!t) return [];
    const out: string[] = [];
    const sp = t.parts.filter((x) => x.kmh !== null);
    if (sp.length >= 2) {
      const top = sp.reduce((m, x) => (x.kmh! > m.kmh! ? x : m)), last = sp[sp.length - 1];
      out.push(top === last ? `Toppfarten kom på siste del, ${last.label} (${nb2(last.kmh!, 1)} km/t).`
        : `Toppfart ${nb2(top.kmh!, 1)} km/t på ${top.label}. ${last.kmh! >= top.kmh! - 0.5 ? 'Holdt den til mål.' : `Siste del ${nb2(top.kmh! - last.kmh!, 1)} km/t lavere.`}`);
    }
    const lastW = t.parts[t.parts.length - 1]?.w;
    if (lastW != null && t.avgW && lastW < 0.85 * t.avgW) out.push(`Watten på siste del var ${Math.round((100 * lastW) / t.avgW)} % av snittet.`);
    const st = t.parts[0], f = t.start;
    if (st?.label === 'Første 5 s' && t.w.peak !== null) out.push(`Starten: ${st.w === null ? '–' : Math.round(st.w)} W de første 5 s, toppwatt ${t.w.peak} W${t.peakCad ? ` ved ${Math.round(t.peakCad)} rpm` : ''}.`);
    if (f.torque !== null && f.torqueAt !== null) out.push(`Største kraft ${f.torque} Nm (snitt over en omdreining) ved ${f.torqueRpm} rpm, ${nb2(f.torqueAt, 1)} s etter start.`);
    // Lav kadens i starten: watt = kraft × tråkkfart, så watten er lav selv med full kraft
    if (f.cad5 !== null && f.cad5 < 60 && st?.label === 'Første 5 s') out.push(`Første 5 s er begrenset av kadensen (snitt ${f.cad5} rpm), ikke av kraften.`);
    // Platå: beste 5 og 10 s nesten like
    if (t.w.best5 !== null && t.w.best10 !== null && t.w.best10At !== null && t.w.best10 >= 0.97 * t.w.best5) {
      const cad = views[t.block]?.cadence[0];
      const c0 = cad ? valueAt(cad, t.w.best10At) : null, c1 = cad ? valueAt(cad, t.w.best10At + 10) : null;
      const top5 = curveTrack[5]?.w;
      out.push(`Beste 5 s og 10 s er nesten like: et platå på ca ${t.w.best10} W${c0 !== null && c1 !== null ? ` mens kadensen gikk fra ${Math.round(c0)} til ${Math.round(c1)} rpm` : ''}.${top5 && t.w.best5 < 0.9 * top5 ? ` Din beste 5 s er ${Math.round(top5)} W.` : ''}`);
    }
    return out;
  });
  /** Er tempoløpet bekreftet? For den åpne treningen fra tilstanden, ellers fra lagringen (samme nøkkel som ttKey). */
  function ttYes(sid: string | undefined, id: string): boolean {
    if (!sid || sid === curSid) return ttMarks[id] === 'yes';
    const x = sessions.find((y) => y.id === sid);
    if (!x) return false;
    try { return JSON.parse(localStorage.getItem(`tp.tt.${x.timing.name}|${x.startMs}`) ?? '{}')[id] === 'yes'; } catch { return false; }
  }
  /** Angre «Det var ikke et tempoløp»: tilbake til slik analysen fant det. */
  function unrejectTT(id: string) { markTT(id, null); nav(`#/tempo/${encodeURIComponent(id)}`); }
  /** «3:34,876» eller «1:05,123» eller «34,210» */
  const fmtTT = (x: number) => { const m = Math.floor(x / 60), r = x - 60 * m; return (m ? `${m}:${r.toFixed(3).padStart(6, '0')}` : r.toFixed(3)).replace('.', ','); };
  /** Tempoløp som rader i funnoversikten. */
  const ttRows = $derived((detection?.tts ?? []).map((t) => ({
    id: t.id, kind: 'tt' as const, type: t.event, label: t.event, now: `${fmtTT(t.time)} s`, potential: null, gainText: null,
    finding: ttNotes(t, detection?.ftp ?? null).slice(1, 3).join(' '), href: `#/tempo/${encodeURIComponent(t.id)}`, focusId: null, best: false, sid: curSid ?? '',
  })));
  /** Funnoversikten for treningen som er lastet, i samme form som for flere treninger. */
  /** Intervallserier (minst to like drag): sammenlignet side om side, som én rad i funnene. */
  const seriesRows = $derived.by(() => sessionA.series.filter((x) => x.rows.length >= 2).map((x) => {
    const ws = x.rows.map((r) => r.avgW).filter((w): w is number => w !== null);
    const t = x.trendPct;
    const restAvg = ws.length >= 3 ? ws.slice(1).reduce((a, b) => a + b, 0) / (ws.length - 1) : null;
    const hardStart = restAvg !== null && ws[0] > restAvg * 1.03;
    const verdict = t === null ? '' : Math.abs(t) < 2 ? 'Likt gjennomført.' : t < 0 ? `Siste ${nb2(-t, 0)} % lavere enn første${hardStart ? ': startet for hardt?' : '.'}` : `Sterkere mot slutten (+${nb2(t, 0)} %).`;
    const minW = Math.min(...ws);
    const sub: SubRow[] = x.rows.map((r, i) => {
      // Fall i fart innad i draget (første runde, akselerasjonen, regnes ikke med)
      const L = r.lapRows;
      let lost = 0;
      if (L.length >= 5) { const th = Math.max(1, Math.floor((L.length - 1) / 3)); const ref = L.slice(1, 1 + th).reduce((a, l) => a + l.time, 0) / th; lost = L.slice(-th).reduce((a, l) => a + Math.max(0, l.time - ref), 0); }
      const note0 = r.fadeKmh <= -2 && lost >= 0.3 ? `farten falt mot slutten, ca ${nb2(lost, 1)} s` : r.fadeKmh >= 1 ? 'raskere mot slutten' : 'jevnt';
      // I en serie med korte pauser er høy puls før start normalt: varsle bare over 80 % av makspuls, eller 10 slag over
      // det laveste før et drag i samme serie
      const sMin = Math.min(...x.rows.map((q) => q.hrStart ?? Infinity));
      const note = hrWarn(r.hrStart, undefined, Number.isFinite(sMin) ? sMin : null, { pct: 80, over: 10 }) ? `${note0} · puls ${Math.round(r.hrStart!)} før start` : note0;
      return { id: r.segment.id, n: i + 1, w: r.avgW, kmh: r.kmh, hr: r.avgHr, note, href: `#/intervall/${encodeURIComponent(r.segment.id)}`, low: r.avgW !== null && r.avgW === minW && ws.length >= 2 && Math.abs(t ?? 0) >= 2 };
    });
    return {
      id: x.id, kind: 'interval' as const, type: 'Intervaller', label: `Intervaller ${x.title}`,
      now: x.avgW !== null ? `snitt ${Math.round(x.avgW)} W` : '', potential: null, gainText: null,
      finding: verdict, href: (() => { const sr = seriesOf(x.rows[0].segment.id); return sr ? `#/serie/${encodeURIComponent(sr.id)}` : '#/funnet'; })(), focusId: null, best: false, sid: curSid ?? '', reps: x.rows.map((r) => r.segment.id), sub,
    };
  }));
  /** F200 samlet: tider, faser som tapte tid og felles mønster, som et samlekort rett under F200-ene. */
  const f200SumRow = $derived.by((): MultiRow[] => sessionA.f200 && sessionA.f200.n >= 2 ? [{ id: 'f200-samlet', kind: 'f200sum' as const, type: 'F200', label: 'F200 samlet', now: `${sessionA.f200.n} løp`, potential: null, gainText: null, finding: '', href: '#/f200', focusId: null, best: false, sid: curSid ?? '', group: sessionA.f200 }] : []);
  /**
   * Drag uten bane i feeden: serier (eller enkle intervaller) med watt, puls og fall fra første til siste, og spurter
   * med beste 5, 10 og 20 s.
   */
  const tracklessFeed = $derived.by((): MultiRow[] => {
    const out: MultiRow[] = [];
    const base = { potential: null, gainText: null, focusId: null, best: false, sid: curSid ?? '' };
    const pct = (x: number) => `${x >= 0 ? '+' : '−'}${nb2(Math.abs(x), 0)} %`;
    const tr = series.filter((sr) => sr.rows.some((x) => isTrackless(x.segment)));
    for (const sr of tr) {
      const ws = sr.rows.map((x) => x.avgW).filter((w): w is number => w !== null);
      const avg = ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : null;
      const f = sr.rows[0], l = sr.rows[sr.rows.length - 1];
      const drop = f.avgW && l.avgW ? ((l.avgW - f.avgW) / f.avgW) * 100 : null;
      out.push({ ...base, id: sr.id, kind: 'interval', type: 'Intervaller', label: `Intervaller ${sr.label}`, now: avg !== null ? `snitt ${Math.round(avg)} W` : '',
        finding: drop === null ? '' : Math.abs(drop) < 2 ? 'Likt gjennomført.' : `Siste mot første: ${pct(drop)} watt.`, href: `#/serie/${encodeURIComponent(sr.id)}`,
        sub: sr.rows.map((x, i) => ({ id: x.segment.id, n: i + 1, w: x.avgW, kmh: x.kmh, hr: x.avgHr, note: x.wIn !== null && x.wOut !== null ? `inn ${Math.round(x.wIn)} → ut ${Math.round(x.wOut)} W` : '', href: `#/intervall/${encodeURIComponent(x.segment.id)}`, low: false })) });
    }
    for (const x of tracklessRows) if (!tr.some((sr) => sr.rows.includes(x)))
      out.push({ ...base, id: x.segment.id, kind: 'interval', type: 'Intervall', label: segmentLabel(x.segment), now: x.avgW !== null ? `${Math.round(x.avgW)} W` : '', finding: fmtTime(x.duration), href: `#/intervall/${encodeURIComponent(x.segment.id)}` });
    for (const x of tracklessEfforts.filter((y) => y.e.kind === 'sprint'))
      out.push({ ...base, id: x.seg.id, kind: 'interval', type: 'Sprint', label: segmentLabel(x.seg), now: x.e.best.s5 ? `5 s ${x.e.best.s5} W` : `${x.e.avgW} W`,
        finding: [x.e.best.s10 ? `10 s ${x.e.best.s10} W` : '', x.e.best.s20 ? `20 s ${x.e.best.s20} W` : '', `${Math.round(x.seg.t1 - x.seg.t0)} s over terskel`].filter(Boolean).join(' · '), href: '#/funnet' });
    return out;
  });
  const singleRows = $derived.by(() => [...ttRows, ...ovRows.filter((r) => r.kind === 'f200').map(toRow), ...f200SumRow, ...seriesRows, ...ovRows.filter((r) => r.kind === 'interval' && !seriesRows.some((x) => x.reps.includes(r.id))).map(toRow), ...tracklessFeed]);
  /** Makspuls til pulsvarselet: satt av deg, ellers høyeste i profilen, ellers høyeste i treningen. */
  const hrMaxUse = $derived.by(() => maxHrSet ?? dayModel.maxHr ?? profMaxHr?.v ?? (rawRide && !ride?.hrSimulated ? Math.max(0, ...rawRide.samples.map((s) => s.hr ?? 0)) || null : null));
  /** Best restituert i treningen: laveste puls før et drag (F200 og intervaller). */
  const hrBase = $derived.by(() => {
    const xs = [...f200s.map((r) => r.hrStart), ...(intervals?.rows ?? []).map((r) => r.hrStart)].filter((x): x is number => x !== null);
    return xs.length >= 2 ? Math.min(...xs) : null;
  });
  /**
   * Varsel når pulsen er høy rett før draget: over 72 % av makspuls, eller minst 15 slag over der du var best
   * restituert i treningen. Pulsen ligger etter wattene, så den sier noe om pausen før, ikke om selve draget.
   */
  function hrWarn(hr: number | null, cause?: Cause, base: number | null = hrBase, lim = { pct: 72, over: 15 }): string | null {
    if (hr === null) return null;
    const pct = hrMaxUse ? (100 * hr) / hrMaxUse : null, over = base !== null ? hr - base : null;
    if (!((pct !== null && pct >= lim.pct) || (over !== null && over >= lim.over))) return null;
    const why = [pct !== null ? `${Math.round(pct)} % av makspuls` : null, over !== null && over >= 5 ? `${Math.round(over)} over best restituert` : null].filter(Boolean).join(', ');
    return `Puls ${Math.round(hr)} før start${why ? ` (${why})` : ''}. Kort pause?${cause === 'krefter' ? ' Kan forklare krefter som ikke ble tatt ut.' : ''}`;
  }
  function toRow(r: (typeof ovRows)[number]): MultiRow {
    const aero = r.kind === 'interval' ? intervalAero.get(r.id) : undefined;
    const finding = aero && bestStance ? `${r.finding} Kjørt med CdA ${nb2(aero.cda)}; i din raskeste stilling (${nb2(bestStance.cda)}) ca ${nb2(aero.savedS, 1)} s raskere på samme watt.` : r.finding;
    return { id: r.id, kind: r.kind as MultiRow['kind'], type: r.type, label: r.label, now: r.now, potential: r.potential, gainText: r.gainText, finding, href: r.href, focusId: r.focus?.kind === 'loss' ? r.focus.id : null, best: r.id === bestF200, sid: curSid ?? '', cause: r.cause, causeAlt: r.kind === 'f200' && (causeAlt[r.id]?.length ?? 0) > 1 ? causeAlt[r.id] : undefined, hrNote: r.kind === 'f200' ? hrWarn(f200s.find((x) => x.segment.id === r.id)?.hrStart ?? null, r.cause) : hrWarn(intervals?.rows.find((x) => x.segment.id === r.id)?.hrStart ?? null, undefined, hrBase, { pct: 80, over: 15 }) };
  }
  const sessionA = $derived(analyseSession(f200s, intervals));
  const pos = $derived(view?.positionAt(cursor) ?? null);
  const speedNow = $derived(view ? valueAt(view.speed[0], cursor) : null);
  const powerNow = $derived(view?.power[0] ? valueAt(view.power[0], cursor) : null);
  const cadNow = $derived(view?.cadence[0] ? valueAt(view.cadence[0], cursor) : null);
  const hrNow = $derived(view?.hr[0] ? valueAt(view.hr[0], cursor) : null);
  const laterals = $derived(view?.lapDist && refDist ? lapLaterals(view.lapDist, refDist, track.length, toHeight) : null);
  const halfLats = $derived(view?.halfDist && refDist ? halfLaterals(view.halfDist, refDist, track.length, toHeight) : null);
  /** Høyde i banen fra distanse per runde, eller per halvrunde med 100 m-passering (0 uten data fra sykkelcomputeren). */
  const lineAt = (t: number) => (laterals && block ? dataLateralAt(block, laterals, t, halfLats) : 0);
  /** Høyde i banen ved tid t, også i rullestarten og etter siste passering. */
  function latAt(t: number, p = view?.positionAt(t) ?? null): number {
    // Rullestart før første passering: sikkerhetssonen, så opp på banen og til linjen ved start/mål
    if (view?.moveStart != null && p && p.lap === null && t < 0) return preStartLateral(p.meters, lineAt(0));
    // Etter siste passering: ned i sikkerhetssonen på langsiden bak
    const lastPass = block ? block.passings[block.passings.length - 1] : Infinity;
    if (view?.hasRide && p && p.lap === null && t > lastPass) return postFinishLateral(p.meters, lineAt(lastPass));
    // Runden før en F200: høyden per runde er et snitt, men vi vet at du går opp til vantet før dykket.
    // Samme linje som spøkelset: opp fra midt på langsiden bak, langs vantet inn i sving 3, dykk ned til svart før start/mål.
    if (p && block && view?.hasRide) {
      const r = f200s.find((x) => x.segment.block === blockIdx && x.segment.flyingLap != null && t >= block.passings[x.segment.flyingLap - 1] && t < block.passings[x.segment.flyingLap]);
      if (r) {
        const pr = r.ideal?.profile ?? profile, x = track.length - p.meters, h0 = lineAt(t);
        if (x <= pr.upFrom) {
          const ss = (f: number) => { const q = Math.min(1, Math.max(0, f)); return q * q * (3 - 2 * q); };
          if (x > pr.upTo) return h0 + (FENCE - h0) * ss((pr.upFrom - x) / (pr.upFrom - pr.upTo));
          if (x > pr.diveFrom) return FENCE;
          if (x > pr.diveTo) return FENCE * ss((x - pr.diveTo) / (pr.diveFrom - pr.diveTo));
          return 0;
        }
      }
      // Første del av den flygende runden: dykket endte på svart ved streken, så gli derfra opp til snitthøyden for runden
      // (ellers hopper syklisten ved start/mål)
      const fly = f200s.find((x) => x.segment.block === blockIdx && x.segment.flyingLap != null && t >= block.passings[x.segment.flyingLap] && t < block.passings[x.segment.flyingLap + 1]);
      if (fly && p.meters < 25) {
        const q = Math.min(1, Math.max(0, p.meters / 25));
        return lineAt(t) * q * q * (3 - 2 * q);
      }
    }
    return lineAt(t);
  }
  const lateral = $derived(latAt(cursor, pos));
  /** Rundebrikken i banevinduet: hvilken runde (av hvor mange) og hva den er i en F200 (tilløp, 200 m, utrulling). */
  const lapInfo = $derived.by(() => {
    if (!block || !view) return null;
    const n = block.lapTimes.length, last = block.passings[n];
    // Siste F200 i bolken som har startet (rundene etter 200-en er utrulling resten av bolken, til neste F200 starter)
    const r = f200s.filter((x) => x.segment.block === blockIdx && x.segment.flyingLap != null && cursor >= x.t0 - 1).at(-1)
      ?? (cursor < 0 ? f200s.find((x) => x.segment.block === blockIdx && x.segment.flyingLap != null) : undefined);
    const fly = r?.segment.flyingLap ?? null;
    if (pos?.lap == null) return cursor < 0 ? { lap: 'Rullestart', role: r ? 'F200' : '' } : cursor > last ? { lap: 'Utrulling', role: '' } : null;
    const k = pos.lap - 1;
    // I en F200 telles rundene i tilløpet (rundene etter 200-en er utrulling, ikke en del av løpet)
    if (r && fly !== null && k >= r.segment.lapFrom) {
      const nUp = fly - r.segment.lapFrom;
      if (k < fly) return { lap: `Tilløp ${k - r.segment.lapFrom + 1} av ${nUp}`, role: k === fly - 1 ? 'siste før 200 m' : '' };
      if (k === fly) return { lap: '200 m', role: 'tidtatt' };
      return { lap: 'Utrulling', role: '' };
    }
    return { lap: `Runde ${pos.lap} av ${n}`, role: '' };
  });


  /**
   * Hva merkene i banen gjelder: F200-en markøren er i, ellers draget markøren er i (intervall, sprint, tempoløp,
   * egne drag), ellers hele bolken.
   */
  const marksCtx = $derived.by((): { label: string; t0: number; t1: number } | null => {
    if (!view || !block) return null;
    const p = block.passings;
    const own = ownMarks.filter((m) => m.block === blockIdx).map((m) => ({ label: m.label || 'Drag', t0: m.a, t1: m.b }));
    const segs = [...efforts.filter((x) => x.block === blockIdx && x.type !== 'f200').map((x) => ({ label: segmentLabel(x), t0: x.t0, t1: x.t1 })), ...own];
    const at = segs.find((x) => cursor >= x.t0 - 5 && cursor <= x.t1 + 10);
    return at ?? { label: `Bolk ${blockIdx + 1}`, t0: p[0], t1: p[p.length - 1] };
  });
  /** Beste snittwatt over d sekunder mellom t0 og t1, fra sykkelcomputerens watt. */
  function bestPow(t0: number, t1: number, d: number): { t0: number; t1: number; w: number } | null {
    const pw = view?.power[0];
    if (!pw) return null;
    let best: { t0: number; t1: number; w: number } | null = null, j = 0, sum = 0, n = 0;
    for (let i = 0; i < pw.t.length; i++) {
      if (pw.t[i] < t0) continue;
      if (pw.t[i] + d > t1) break;
      if (j < i) { j = i; sum = 0; n = 0; }
      while (j < pw.t.length && pw.t[j] < pw.t[i] + d) { const v = pw.v[j]; if (v !== null) { sum += v; n++; } j++; }
      if (n >= d * 0.8 && (!best || sum / n > best.w)) best = { t0: pw.t[i], t1: pw.t[i] + d, w: sum / n };
      const v0 = pw.v[i]; if (v0 !== null) { sum -= v0; n--; }
    }
    return best;
  }
  /** Største verdi i en serie mellom t0 og t1. */
  function peakOf(sr: { t: number[]; v: (number | null)[] } | undefined, t0: number, t1: number): { t: number; v: number } | null {
    if (!sr) return null;
    let best: { t: number; v: number } | null = null;
    for (let i = 0; i < sr.t.length; i++) { const v = sr.v[i]; if (sr.t[i] >= t0 && sr.t[i] <= t1 && v !== null && (!best || v > best.v)) best = { t: sr.t[i], v }; }
    return best;
  }
  /** F200-en merkene gjelder: den markøren er i, eller den første i bolken når markøren ikke er i noe annet drag. */
  const marksF200 = $derived.by(() => {
    const inBlock = f200s.filter((r) => r.segment.block === blockIdx);
    return inBlock.find((x) => cursor >= x.t0 - 5 && cursor <= x.t1 + 30) ?? (marksCtx?.label.startsWith('Bolk') ? inBlock[0] : undefined) ?? null;
  });
  /** Merker i banen: beste 5 s og 10 s, toppwatt og toppfart. For F200 fra analysen, ellers regnet for draget eller bolken. */
  const marksAll = $derived.by((): PowerMarks | null => {
    if (!view) return null;
    const m = (t: number) => view!.positionAt(t).meters;
    const r = marksF200;
    if (!r) {
      const c = marksCtx;
      if (!c) return null;
      const band = (b: { t0: number; t1: number; w: number } | null) => {
        if (!b) return null;
        const m0 = m(b.t0);
        let m1 = m(b.t1);
        while (m1 < m0) m1 += track.length;
        return { m0, m1, w: b.w, t0: b.t0, t1: b.t1 };
      };
      const pk = peakOf(view.power[0], c.t0, c.t1);
      const sp = peakOf(view.speed.length > 1 ? view.speed[0] : undefined, c.t0, c.t1);
      const out: PowerMarks = { best5: band(bestPow(c.t0, c.t1, 5)), best10: band(bestPow(c.t0, c.t1, 10)), peak: pk ? { m: m(pk.t), w: pk.v } : null, top: sp ? { m: m(sp.t), kmh: sp.v } : null };
      return out.best5 || out.best10 || out.peak || out.top ? out : null;
    }
    // Meter i runden (0–200): går strekningen over start/mål, legg til en runde på slutten så den tegnes framover
    const band = (b: typeof r.best5) => {
      if (!b) return null;
      const m0 = m(b.t0);
      let m1 = m(b.t1);
      while (m1 < m0) m1 += track.length;
      return { m0, m1, w: b.w, t0: b.t0, t1: b.t1 };
    };
    const s200 = r.segment.flyingLap != null ? view.block.passings[r.segment.flyingLap] : null;
    const top = s200 !== null && r.topAt !== null && r.topKmh !== null ? { m: m(s200 + r.topAt), kmh: r.topKmh } : null;
    return { best5: band(r.best5), best10: band(r.best10), peak: r.peakT !== null && r.peakW !== null ? { m: m(r.peakT), w: r.peakW } : null, top };
  });
  /** Hvilke merker som vises i banen (slås på i avspillingskontrollen). */
  let showMk = $state({ s5: false, s10: false, peak: false, top: false });
  const marks = $derived.by((): PowerMarks | null => {
    const a = marksAll;
    if (!a) return null;
    return { best5: showMk.s5 ? a.best5 : null, best10: showMk.s10 ? a.best10 : null, peak: showMk.peak ? a.peak : null, top: showMk.top ? a.top : null };
  });
  /**
   * Alle funn i F200-en som vises, i rekkefølge: det åpne er en boks, de andre små nummererte merker med svak strek
   * til sitt sted. Avspillingen åpner hvert funn når den passerer det; trykk på et merke åpner det også.
   */
  const focusList = $derived.by((): Finding[] => {
    if (!focus) return [];
    if (focus.kind !== 'loss') return [focus];
    const l = reportFindings(focus.report);
    return l.some((x) => x.id === focus!.id) ? l : [focus, ...l].sort((a, b) => a.at - b.at);
  });
  const focusIdx = $derived(focusList.findIndex((f) => f.id === focus?.id));
  /** Stedene i banen (meter etter start/mål) og hvor de havner på skjermen. */
  const focusPins = $derived(focus && focus.report.segment.block === blockIdx && view ? focusList.map((f) => view!.positionAt(f.at).meters) : []);
  /** Høyden i banen der du var i øyeblikket, så punktet står der syklisten er (også i rullestarten, før du er oppe på banen). */
  const focusLats = $derived(focusPins.length && view ? focusList.map((f) => latAt(f.at)) : []);
  let pinsRaw = $state<({ x: number; y: number } | null)[]>([]);
  const setPins = (ps: ({ x: number; y: number } | null)[]) => (pinsRaw = ps);
  /** Stedene på skjermen, holdt inne i banevinduet. Er et sted utenfor, står prikken i kanten (out = true). */
  const pinsXY = $derived(pinsRaw.map((p) => {
    if (!p || !stageW) return null;
    const m = 10, x = Math.min(stageW - m, Math.max(m, p.x)), y = Math.min(stageH - m, Math.max(m, p.y));
    return { x, y, out: x !== p.x || y !== p.y };
  }));
  const pinXY = $derived(pinsXY[focusIdx] ?? null);
  /** Merkene for de lukkede funnene: litt over stedet, vekselvis til siden, inne i vinduet. */
  const markers = $derived(focusList.map((f, i) => {
    const p = pinsXY[i];
    if (!p || i === focusIdx) return null;
    const x = Math.min(stageW - 16, Math.max(16, p.x + (i % 2 ? 30 : -30))), y = Math.min(stageH - 16, Math.max(16, p.y - 40));
    return { f, i, x, y, p };
  }).filter((m) => m !== null));
  /** Åpne et funn: boksen flytter seg dit, og avspillingen går fra to sekunder før. */
  function openFinding(f: Finding) {
    focus = f; focusOpen = false; boxXY = null;
    cursor = Math.max(view?.t0 ?? 0, f.at - 2);
    if (!playing) togglePlay();
  }
  // Når avspillingen passerer stedet for et lukket funn, åpnes det
  let prevCursor = 0;
  $effect(() => {
    const c = cursor, p = prevCursor;
    prevCursor = c;
    if (!focus || focusList.length < 2 || !playing || c < p || c - p > 3) return;
    const hit = focusList.find((f) => p < f.at - 0.3 && c >= f.at - 0.3);
    if (hit && hit.id !== focus.id) { focus = hit; focusOpen = false; boxXY = null; }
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
  /**
   * F200 på gulvet: tiden som teller gjennom 200m, og tid tapt mot din ideelle F200 (+ = bak, − = foran).
   * Tapt tid måles fra start/mål og ender på det samme som analysen («X s fra din ideelle F200»).
   */
  const idealClock = $derived(new Map(f200s.map((r) => {
    const pts = r.ideal?.pts ?? [];
    const st = r.ideal?.rider.stretchAt;
    const xs: number[] = [], ts: number[] = [];
    let t = 0;
    // Tid langs modellens vei: høyt i banen er veien lengre (samme strekk som modellen brukte)
    for (let i = 0; i < pts.length; i++) { if (i) t += (0.5 * (pts[i].x > 0 && st ? st(pts[i].x) : 1)) / Math.max(0.5, pts[i].v); xs.push(pts[i].x); ts.push(t); }
    const at = (x: number) => {
      if (!xs.length) return 0;
      let lo = 0, hi = xs.length - 1;
      if (x >= xs[0]) return ts[0];
      if (x <= xs[hi]) return ts[hi];
      while (hi - lo > 1) { const mm = (lo + hi) >> 1; if (xs[mm] > x) lo = mm; else hi = mm; }
      return ts[lo] + ((ts[hi] - ts[lo]) * (xs[lo] - x)) / (xs[lo] - xs[hi] || 1);
    };
    /** Meter før start/mål etter tid τ fra modellens start (første passering i tilløpet). */
    const xAt = (tau: number) => {
      if (!xs.length) return null;
      if (tau <= 0) return xs[0];
      let lo = 0, hi = ts.length - 1;
      if (tau >= ts[hi]) return xs[hi];
      while (hi - lo > 1) { const mm = (lo + hi) >> 1; if (ts[mm] < tau) lo = mm; else hi = mm; }
      return xs[lo] + ((xs[hi] - xs[lo]) * (tau - ts[lo])) / (ts[hi] - ts[lo] || 1);
    };
    return [r.segment.id, Object.assign(at, { xAt, end: ts[ts.length - 1] ?? 0 })] as const;
  })));
  /** Spøkelsesrytteren: din ideelle F200 på banen, synkronisert så den krysser start/mål samtidig med deg. */
  let ghostOn = $state(true);
  /** Fart i panelet: farten (normalisert til runden) og rundesnittet fra tidtakingen, med korte navn. */
  const speedSeries = $derived(view ? view.speed.filter((x) => x.key !== 'raw').map((x) => ({ ...x, label: x.key === 'norm' ? 'Fart' : 'Rundesnitt' })) : []);
  /** «I banen»-menyen: merker som tegnes i banen (spøkelset, beste 5 s og 10 s, toppwatt). */
  let layersOpen = $state(false);
  const hasGhost = $derived(f200s.some((r) => r.segment.block === blockIdx && r.ideal));
  /** Hvor spøkelset står på skjermen i 3D, til merkelappen «Ideell» med strek. */
  let ghostXY = $state<{ x: number; y: number } | null>(null);
  const ghost = $derived.by((): { meters: number; lateral: number } | null => {
    if (!ghostOn || !block || !view) return null;
    for (const r of f200s) {
      const sg = r.segment, id = r.ideal, clk = idealClock.get(sg.id);
      if (sg.block !== blockIdx || sg.flyingLap == null || !id || !clk) continue;
      // Synkronisert ved start/mål: spøkelset krysser streken samtidig med deg, så avstanden i 200m er tid tapt der
      const s200 = block.passings[sg.flyingLap], e200 = block.passings[sg.flyingLap + 1];
      const tau = clk(0) + (cursor - s200);
      if (tau < 0 || cursor > Math.max(e200, s200 + clk.end - clk(0)) + 3) continue;
      const x = clk.xAt(tau);
      if (x === null) return null;
      const L = track.length, j = sg.flyingLap, pr = id.profile;
      // Høyde: din snitthøyde per runde i tilløpet, så modellens linje: opp til vantet, rundt toppen, dykk ned til svart
      const v = views[sg.block];
      const lats = v.lapDist && refDist ? lapLaterals(v.lapDist, refDist, L, toHeight) : null;
      const hk = lats ? lats[Math.max(sg.lapFrom, Math.min(j - 1, j - Math.ceil(x / L)))] ?? 0 : 0;
      const h = x > pr.upFrom ? hk
        : x > pr.upTo ? hk + ((FENCE - hk) * (pr.upFrom - x)) / (pr.upFrom - pr.upTo)
        : x > pr.diveFrom ? FENCE
        : x > pr.diveTo ? (FENCE * (x - pr.diveTo)) / (pr.diveFrom - pr.diveTo)
        : 0;
      return { meters: (((-x) % L) + L) % L, lateral: h };
    }
    return null;
  });
  const floorF200 = $derived.by((): { timer: number; delta: number | null; done: boolean } | null => {
    if (!block) return null;
    for (const r of f200s) {
      const sg = r.segment;
      if (sg.block !== blockIdx || sg.flyingLap == null) continue;
      const s200 = block.passings[sg.flyingLap], e200 = block.passings[sg.flyingLap + 1];
      if (cursor < s200 || cursor > e200 + 25) continue;
      const t = Math.min(cursor, e200);
      const at = idealClock.get(sg.id);
      let delta: number | null = null;
      if (at && r.ideal) {
        const x = r.metersAt(t), frac = Math.min(1, Math.max(0, -x / track.length));
        const raw = (t - s200) - (at(x) - at(0));
        const gap = r.losses ? r.lapTime - r.losses.fromP2 : r.lapTime - r.ideal.time200;
        // Modellens tid for 200m er ikke din målte tid: fordel forskjellen jevnt, så tallet ender på analysens tapte tid
        const bias = (r.lapTime - r.ideal.time200) - gap;
        delta = raw - bias * frac;
      }
      return { timer: cursor > e200 ? r.lapTime : cursor - s200, delta, done: cursor > e200 };
    }
    return null;
  });
  /** Meter fra start i et tempoløp ved tid t (fra passeringene og 100 m-sløyfa, ikke sykkelens fart). */
  function ttCovered(tt: TT, p: number[], v: BlockView, L: number, t: number): number {
    const firstT = tt.ts + tt.firstPassS;
    const iFirst = p.findIndex((x) => Math.abs(x - firstT) < 0.01);
    const m = v.positionAt(t).meters;
    if (t < firstT || iFirst < 0) return Math.min(tt.firstPassM, (((m - tt.startAt) % L) + L) % L);
    let i = iFirst;
    while (i + 1 < p.length && p[i + 1] <= t) i++;
    return tt.firstPassM + (i - iFirst) * L + m;
  }
  /** Tempoløp i avspillingen: klokke fra start og meter igjen til mål (regnet fra passeringene, ikke sykkelens fart). */
  const floorTT = $derived.by((): { timer: number; done: boolean; remain: number } | null => {
    if (!block || !view) return null;
    for (const tt of detection?.tts ?? []) {
      if (tt.block !== blockIdx || cursor < tt.ts || cursor > tt.tf + 25) continue;
      const p = block.passings, L = track.length;
      if (cursor >= tt.tf) return { timer: tt.time, done: true, remain: 0 };
      const covered = ttCovered(tt, p, view, L, cursor);
      return { timer: cursor - tt.ts, done: false, remain: Math.max(0, Math.round(tt.dist - covered)) };
    }
    return null;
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
    if (!timing.blocks.length) { offsetMs = 0; return; }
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

  /** Animasjonen under analysen (lag over siden): a gjennomsiktig, b 10 % mørkt, c mørkt og uskarpt. Velges i Innstillinger. */
  let loaderVar = $state<'a' | 'b' | 'c'>((() => { try { const v = localStorage.getItem('tp.loader'); return v === 'a' || v === 'c' ? v : 'b'; } catch { return 'b'; } })());
  function setLoaderVar(v: 'a' | 'b' | 'c') { loaderVar = v; try { localStorage.setItem('tp.loader', v); } catch { /* ingen lagring */ } tryLoader(); }
  function tryLoader() { const t0 = performance.now(); loading = { label: 'Analyserer', sub: 'Prøvevisning', mode: 'overlay', finalMs: null }; setTimeout(() => void stopLoader(t0), 2400); }
  /** Stopp klokka på den målte tiden og vis den et øyeblikk. then: det som skal skje før laget forsvinner (ny side). */
  async function stopLoader(t0: number, then?: () => void) {
    if (!loading) { then?.(); return; }
    loading.finalMs = performance.now() - t0; loading.sub = 'Ferdig';
    await new Promise((r) => setTimeout(r, 500));
    // Ny side tegnes under mellomsiden før den tas bort, så den aldri skimtes bak et lag som tones ut
    if (then) { then(); await nextFrame(); }
    loading = null;
  }
  /**
   * Stoppeklokka under analysen. overlay: over siden du står på (du blir der). page: mellomside, når analysen
   * fører til en ny side.
   */
  let loading = $state<{ label: string; sub: string; mode: 'overlay' | 'page'; finalMs: number | null } | null>(null);
  const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  interface Input { timing: { data: ArrayBuffer | string; name: string }; ride: { data: ArrayBuffer; name: string } | null; demo?: boolean }
  async function analyze(read: () => Promise<Input>, opts: { go?: boolean; label?: string; quiet?: boolean; stay?: boolean; after?: () => void } = {}) {
    error = '';
    // Klokka vises med en gang (aldri i køen), og tegnes ferdig før utregningen holder tråden opptatt
    const quiet = !!opts.quiet, t0 = performance.now();
    if (!quiet) { loading = { label: opts.label ?? 'Laster inn', sub: 'Leser filene', mode: opts.stay ? 'overlay' : 'page', finalMs: null }; await nextFrame(); await nextFrame(); }
    const show = 0;
    const step = (_p: number, sub: string, label?: string) => { if (loading) { loading.sub = sub; if (label) loading.label = label; } return nextFrame(); };
    try {
      const inp = await read();
      await step(0.3, `Tidtaking: ${inp.timing.name}`);
      // Trening uten bane: ingen tidtaking, bare sykkeldata
      const t: TimingSession = inp.timing.name === NO_TRACK && inp.timing.data === '' ? { name: NO_TRACK, blocks: [], source: 'none' }
        : typeof inp.timing.data === 'string' ? parseTimingCsv(inp.timing.data, inp.timing.name) : parseVinkFit(inp.timing.data, inp.timing.name);
      let r: Ride | null = null;
      if (inp.ride) {
        await step(0.42, `Sykkelcomputer: ${inp.ride.name}`);
        if (isVinkFit(inp.ride.data)) throw new Error('Fila fra sykkelcomputeren ser ut som en tidtakingsfil.');
        r = parseRideFit(inp.ride.data, inp.ride.name);
        if (inp.demo && !r.samples.some((s) => s.hr !== null)) r = withSimulatedHr(r);
      }
      await step(0.5, r ? 'Synkroniserer med tidtakingen' : 'Rundetider', opts.label ?? 'Analyserer');
      timing = t;
      rawRide = r;
      // Hvor treningen var (bane, ute med by og land, inne), for feeden
      if (curSid) resolveWhere(curSid, t.name, r);
      align = null;
      selectBlock(0);
      runAlign();
      await step(0.65, 'Finner intervaller og F200');
      void detection; void intervals;
      if (r) { await step(0.8, 'Sammenligner med ideell utførelse'); void f200s; }
      clearTimeout(show);
      // Lagres bare når treningen ikke har et sammendrag fra før. Et eldre sammendrag (eldre analyseversjon) står
      // til du velger å oppdatere det, så feeden ikke endrer seg i det stille.
      const had = sessions.find((x) => x.id === curSid)?.summary;
      if (!had) { await storeSummary(); void loadProfile(); void refreshSessions(); }
      await stopLoader(t0, () => { opts.after?.(); if (opts.go !== false) nav(hasOverview ? '#/innsikt' : '#/funnet'); });
    } catch (err) {
      clearTimeout(show);
      loading = null;
      error = String(err instanceof Error ? err.message : err);
      if (quiet) throw err;
      nav('#/last-opp');
    }
  }
  /** Modellversjonen sammendraget for treningen som er åpen ble laget med (feeden viser det). */
  const storedMv = $derived.by(() => { const x = sessions.find((y) => y.id === curSid); return x?.summary ? x.summary.mv ?? '1.0' : null; });
  async function updateSummary() { await storeSummary(); await refreshSessions(); void loadProfile(); }
  // ---- Lagrede treninger ----
  let sessions = $state<SessionInfo[]>([]);
  let usageInfo = $state<{ used: number; quota: number; persisted: boolean } | null>(null);
  let notice = $state('');
  /** Type per trening som én verdi for nedtrekkslisten: trening, ritt eller test:<id>. */
  const KIND_OPTIONS: [string, string][] = [['trening', 'Trening'], ['ritt', 'Ritt'], ...TESTS.map((t): [string, string] => [`test:${t.id}`, `Test: ${t.name}`])];
  const kindValue = (m: SessionMeta | undefined) => (m?.kind === 'test' && m.tests?.length ? `test:${m.tests[0]}` : m?.kind ?? 'trening');
  const kindText = (m: SessionMeta | undefined) => (m?.kind === 'test' && m.tests?.length ? `Test: ${testDef(m.tests[0]).name}` : m?.kind && m.kind !== 'trening' ? KIND_LABEL[m.kind] : '');
  /** Valget som er åpent: type for én trening, eller hvilken trening en test skal kobles til. */
  let kindPick = $state<{ sid: string } | null>(null);
  let testPick = $state<TestId | null>(null);
  /** Type i feeden: «Ritt», «Test: Sprint», eller «Test: Sprint, ikke godkjent» når sjekken ikke består. */
  function feedKind(sid: string) {
    const m = sessions.find((x) => x.id === sid)?.meta, t = kindText(m);
    return m?.kind === 'test' && m.tests?.length && !testCheck(sid, m.tests[0]).ok ? `${t}, ikke godkjent` : t;
  }
  async function setKind(sid: string, v: string) {
    const meta: SessionMeta = v.startsWith('test:') ? { kind: 'test', tests: [v.slice(5) as TestId] } : { kind: v as SessionMeta['kind'] };
    try {
      await setMeta(sid, meta);
      // Merket som test: analyser treningen på nytt, så sjekken har alt den trenger (spurter, gjenkjent CdA/Crr-test)
      if (meta.kind === 'test') {
        const rec = await getSession(sid);
        if (rec?.ride) { const r = await analyseInWorker(rec); if (r.ok) await setSummary(sid, r.summary as SessionSummary); }
      }
      await refreshSessions(); await loadProfile();
    } catch { /* lagring utilgjengelig */ }
  }
  async function refreshSessions() {
    try { sessions = await listSessions(); usageInfo = await storageUsage(); } catch (e) { sessions = []; notice = `Lagringen virker ikke her: ${e instanceof Error ? e.message : e}`; }
    sessionsReady = true;
  }
  /** Åpnes appen på en adresse inne i en trening (#/funnet, #/f200/… osv.), lastes treningen inn igjen i stedet for å vise skjemaet. */
  let restoring = $state(false);
  const SID_KEY = 'baneanalyse.sid';
  $effect(() => { if (curSid) try { localStorage.setItem(SID_KEY, curSid); } catch { /* ingen lagring */ } });
  async function restoreOnStart() {
    if (timing || !sessions.length || ['home', 'insight', 'settings', 'profile'].includes(route.name)) return;
    let sid: string | null = null;
    try { sid = localStorage.getItem(SID_KEY); } catch { /* ingen lagring */ }
    if (!sid || !sessions.some((x) => x.id === sid)) sid = [...sessions].sort((a, b) => b.startMs - a.startMs)[0].id;
    restoring = true;
    try {
      const st = await getSession(sid);
      if (st) { curSid = sid; await openStored(st.timing, st.ride, { go: false }); }
    } finally { restoring = false; }
  }
  refreshSessions().then(async () => {
    // Treninger som ble lastet opp hver for seg (bane og sykkel): slå dem sammen og analyser på nytt i workeren
    const merged = await mergeOrphans().catch(() => [] as StoredSession[]);
    if (merged.length) void analyzeMany(merged);
    // Hasher for hver fil i eldre treninger (én gang), så duplikatsjekken ved opplasting er klar
    void fileHashes().catch(() => {});
    await restoreOnStart();
  });
  /** Filer fra opplasting: sorter etter dato, lagre hver økt, og åpne den hvis det er én. */
  /** Hvor hver trening var (bane, ute med by og land, inne), per trening. */
  let whereMap = $state<Record<string, Where>>(loadWhere());
  /** Finn og lagre hvor en trening var. By og land slås opp fra GPS-startpunktet (bare ute). */
  function resolveWhere(sid: string, timingName: string, r: Ride | null) {
    const set = (w: Where) => { saveWhere(sid, w); whereMap = { ...whereMap, [sid]: w }; };
    if (timingName !== NO_TRACK) { if (whereMap[sid]?.kind !== 'track') set({ kind: 'track', label: 'Asker' }); return; }
    if (r?.indoor) { set({ kind: 'indoor', label: r.maker === 'zwift' ? 'Zwift' : 'Innendørs' }); return; }
    if (whereMap[sid]?.kind === 'outdoor' && whereMap[sid].label !== 'Ute') return;
    set({ kind: 'outdoor', label: 'Ute' });
    if (r?.start) void placeName(r.start.lat, r.start.lon).then((name) => { if (name) set({ kind: 'outdoor', label: name }); });
  }
  /** Lagre en sykkelfil som trening uten bane (ingen tidtaking). Gir den lagrede treningen, også om den fantes fra før. */
  async function saveNoTrack(r: { stored: StoredFile; t0: number }): Promise<StoredSession | null> {
    try {
      const id = await hashOf([r.stored.data]);
      const rec: StoredSession = { id, date: localDate(r.t0), startMs: r.t0, nBlocks: 0, nLaps: 0, timing: { name: NO_TRACK, kind: 'csv', data: '', size: 0 }, ride: r.stored, created: Date.now(), rideHash: id };
      await saveSession(rec);
      return (await getSession(id)) ?? rec;
    } catch { return null; }
  }
  /**
   * Lagre filene fra én dag (allerede lest): innetrening i profilen og som trening uten bane, banedata paret med
   * sykkeldata, sykkeldata alene koblet til lagret banetrening fra samme tid (ellers trening uten bane).
   * Gir treningene som skal analyseres, og hvor mange som fantes fra før. Ingen skjermeffekter.
   */
  async function ingest(timingsIn: TimingItem[], allRidesIn: RideItem[]): Promise<{ recs: StoredSession[]; dup: number; dupSids: string[]; notes: string[] }> {
    const notes: string[] = [], recs: StoredSession[] = [];
    let dup = 0;
    // Filer som allerede ligger i en lagret trening (alene eller sammen med en annen fil) hoppes over. En kjent
    // banefil sammen med ny sykkelfil går videre som sykkeldata alene, og kobles da på treningen den hører til.
    const known = await fileHashes();
    /** Treningene filene fantes i fra før, til lenken i køen. */
    const dupSids: string[] = [];
    const knownSid = async (d: string | ArrayBuffer) => known.get(await hashOf([d])) ?? null;
    const timings: TimingItem[] = [], allRides: RideItem[] = [];
    for (const t of timingsIn) { const k = await knownSid(t.stored.data); if (k) { dup++; if (!dupSids.includes(k)) dupSids.push(k); } else timings.push(t); }
    for (const r of allRidesIn) { const k = await knownSid(r.stored.data); if (k) { dup++; if (!dupSids.includes(k)) dupSids.push(k); } else allRides.push(r); }
    const isIn = (r: RideItem) => rideInfo.get(r)?.indoor ?? (r.stored.data instanceof ArrayBuffer && isIndoorFit(r.stored.data));
    const indoor = allRides.filter(isIn);
    const rides = allRides.filter((r) => !indoor.includes(r));
    for (const r of indoor) {
      try {
        const sum = rideInfo.get(r)?.summary ?? summarize('indoor', parseRideFit(r.stored.data as ArrayBuffer, r.file.name), r.t0);
        const id = await hashOf([r.stored.data]);
        await saveIndoor({ id, date: localDate(r.t0), startMs: r.t0, ride: r.stored, summary: sum, created: Date.now() });
      } catch (e) { notes.push(`${r.file.name}: kunne ikke lagres i profilen (${e instanceof Error ? e.message : e})`); }
      const known = (await getSession(await hashOf([r.stored.data]))) !== undefined;
      const rec = await saveNoTrack(r);
      if (rec) { if (known && rec.summary) dup++; else recs.push(rec); }
    }
    if (indoor.length) void loadProfile();
    if (!timings.length) {
      const waiting = (await allSessions()).filter((x) => !x.ride);
      for (const r of rides) {
        let best: StoredSession | null = null, bd = Infinity;
        for (const x of waiting) {
          if (x.ride) continue;
          const inside = x.startMs >= r.t0 - 3600e3 && x.startMs <= r.t1;
          if (!inside && localDate(x.startMs) !== localDate(r.t0)) continue;
          const d = Math.abs(x.startMs - r.t0);
          if (d < bd) { bd = d; best = x; }
        }
        if (best) { const rec = await addRide(best, r.stored); best.ride = r.stored; recs.push(rec); }
        else {
          const known = (await getSession(await hashOf([r.stored.data]))) !== undefined;
          const rec = await saveNoTrack(r);
          if (rec) { if (known && rec.summary) dup++; else recs.push(rec); }
        }
      }
      return { recs, dup, dupSids, notes };
    }
    const g = pair(timings, rides);
    notes.push(...g.notes);
    for (const grp of g.groups) {
      try {
        const rec = await makeSession(grp.timing.t, grp.timing.stored, grp.ride?.stored ?? null);
        if (await saveSession(rec)) recs.push(rec);
        else { const old = await getSession(rec.id); if (old?.summary) dup++; else recs.push(rec); }
      } catch (e) { notes.push(`Kunne ikke lagres: ${e instanceof Error ? e.message : e}`); }
    }
    // Sykkelfiler som ikke fant sin tidtaking i denne dagen: som over
    if (g.looseRides.length) { const more = await ingest([], g.looseRides); recs.push(...more.recs); dup += more.dup; dupSids.push(...more.dupSids.filter((x) => !dupSids.includes(x))); notes.push(...more.notes); }
    void requestPersist();
    return { recs, dup, dupSids, notes };
  }

  /**
   * Opplastingskøen: filene leses og grupperes per dag så snart de slippes, og hver dag analyseres for seg, én om
   * gangen, mens du slipper flere. En dag med bare banedata eller bare sykkeldata venter 5 s på resten, med mindre resten allerede er lagret.
   */
  type QKind = 'Banedata' | 'Sykkeldata' | 'Innetrening';
  interface QItem { key: string; date: string; files: { name: string; kind: QKind }[]; status: 'venter' | 'analyserer' | 'ferdig' | 'fantes' | 'feil'; waitUntil: number; sids: string[]; msg: string }
  let queue = $state<QItem[]>([]);
  /** Filene per kø-rad (utenfor tilstanden, så de ikke gjøres reaktive). */
  const qData = new Map<string, { timings: TimingItem[]; rides: RideItem[] }>();
  const WAIT = 5000;
  async function enqueue(files: File[]) {
    error = ''; notice = '';
    // Lesingen skjer i workeren, så siden ikke hakker mens store FIT-filer dekodes
    const read: { timings: TimingItem[]; rides: RideItem[]; notes: string[] } = { timings: [], rides: [], notes: [] };
    await Promise.all(files.map(async (f) => {
      const r = await readInWorker(f);
      if (!r.ok) { read.notes.push(r.error); return; }
      const lower = f.name.toLowerCase();
      if (r.kind === 'timing') {
        const data = lower.endsWith('.csv') ? await f.text() : await f.arrayBuffer();
        read.timings.push({ file: f, stored: { name: f.name, kind: lower.endsWith('.csv') ? 'csv' : 'fit', data, size: f.size }, t: r.t, t0: r.t0, t1: r.t1 });
      } else {
        const item: RideItem = { file: f, stored: { name: f.name, kind: 'fit', data: await f.arrayBuffer(), size: f.size }, t0: r.t0, t1: r.t1 };
        rideInfo.set(item, { indoor: r.indoor, summary: r.indoorSummary });
        read.rides.push(item);
      }
    }));
    for (const n of read.notes) queue.push({ key: `e${Date.now()}${Math.random()}`, date: '', files: [], status: 'feil', waitUntil: 0, sids: [], msg: n });
    // Duplikater med en gang: filer som allerede ligger i en trening får sin egen rad med lenke, og går ikke i køen
    const known = await fileHashes().catch(() => new Map<string, string>());
    const mine = new Set<string>();
    const dupRow = (date: string, name: string, kind: QKind, sid: string) => {
      const it = queue.find((x) => mine.has(x.key) && x.date === date && x.sids.includes(sid));
      if (it) { if (!it.files.some((f) => f.name === name)) it.files.push({ name, kind }); return; }
      const key = `d${Date.now()}${Math.random()}`;
      mine.add(key);
      queue.push({ key, date, files: [{ name, kind }], status: 'fantes', waitUntil: 0, sids: [sid], msg: '' });
    };
    for (const t of [...read.timings]) {
      const sid = known.get(await hashOf([t.stored.data]));
      if (sid) { dupRow(localDate(t.t0), t.file.name, 'Banedata', sid); read.timings.splice(read.timings.indexOf(t), 1); }
    }
    for (const r of [...read.rides]) {
      const sid = known.get(await hashOf([r.stored.data]));
      if (sid) { dupRow(localDate(r.t0), r.file.name, rideInfo.get(r)?.indoor ? 'Innetrening' : 'Sykkeldata', sid); read.rides.splice(read.rides.indexOf(r), 1); }
    }
    const add = (date: string, f: { name: string; kind: QKind }, put: (d: { timings: TimingItem[]; rides: RideItem[] }) => void) => {
      let it = queue.find((x) => x.date === date && x.status === 'venter');
      if (!it) { queue.push({ key: `${date}-${Date.now()}-${Math.random()}`, date, files: [], status: 'venter', waitUntil: 0, sids: [], msg: '' }); it = queue[queue.length - 1]; qData.set(it.key, { timings: [], rides: [] }); }
      if (!it.files.some((x) => x.name === f.name)) { it.files.push(f); put(qData.get(it.key)!); }
      const d = qData.get(it.key)!;
      // Komplett når dagen har både bane og sykkel, bare innetrening, eller når makkeren allerede ligger lagret
      // (banetrening uten sykkeldata, eller sykkeldata uten bane, samme dag): da trengs ingen venting
      const storedTrackNoRide = sessions.some((x) => x.date === date && x.timing.name !== NO_TRACK && !x.ride);
      const storedLooseRide = sessions.some((x) => x.date === date && x.timing.name === NO_TRACK && whereMap[x.id]?.kind !== 'indoor');
      const complete = d.timings.length > 0 ? d.rides.length > 0 || storedLooseRide : d.rides.every((r) => rideInfo.get(r)?.indoor) || storedTrackNoRide;
      it.waitUntil = complete ? 0 : Date.now() + WAIT;
    };
    for (const t of read.timings) add(localDate(t.t0), { name: t.file.name, kind: 'Banedata' }, (d) => d.timings.push(t));
    for (const r of read.rides) {
      const ind = rideInfo.get(r)?.indoor ?? false;
      add(localDate(r.t0), { name: r.file.name, kind: ind ? 'Innetrening' : 'Sykkeldata' }, (d) => d.rides.push(r));
    }
    void pump();
  }
  /** Analysen i egen tråd (Web Worker), så siden ikke hakker mens køen går. Startes ved første bruk. */
  let worker: Worker | null = null;
  let workSeq = 0;
  const workWait = new Map<number, (r: WorkResult | ReadResult) => void>();
  function getWorker(): Worker {
    if (!worker) {
      worker = new Worker(new URL('./lib/analyse.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<WorkResult | ReadResult>) => { workWait.get(e.data.id)?.(e.data); workWait.delete(e.data.id); };
    }
    return worker;
  }
  /** Les en fil i workeren (dekoding av FIT er tungt): banedata eller sykkeldata, tidsrom og om det er innetrening. */
  async function readInWorker(f: File): Promise<ReadResult> {
    const w = getWorker(), id = ++workSeq;
    const data = f.name.toLowerCase().endsWith('.csv') ? await f.text() : await f.arrayBuffer();
    return new Promise((res) => { workWait.set(id, res as (r: WorkResult | ReadResult) => void); w.postMessage({ type: 'read', id, name: f.name, data } satisfies ReadJob); });
  }
  /** Innetrening og sammendraget til profilen, fra lesingen i workeren. */
  const rideInfo = new WeakMap<RideItem, { indoor: boolean; summary: SessionSummary | null }>();
  function analyseInWorker(rec: StoredSession): Promise<WorkResult> {
    const w = getWorker();
    const id = ++workSeq;
    // Valg du har gjort på treningen tidligere (tempoløp, rettede drag), med samme nøkkel som når den er åpen
    const key = `${rec.timing.name}|${rec.startMs}`;
    const read = <T,>(k: string): T => { try { return JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { return {} as T; } };
    const job: WorkJob = {
      type: 'analyse', id, sid: rec.id,
      timing: { name: rec.timing.name, data: rec.timing.data },
      ride: rec.ride ? { name: rec.ride.name, data: rec.ride.data as ArrayBuffer } : null,
      settings: { riderKg: weightAt(weightLog, rec.startMs, riderKgSet), bikeKg, wSizeSet, ftpSet, cadOptSet, maxHrSet, chainring, circMm, gearSet, roundSeries },
      profile: (() => { const md = modelAt(rec.startMs); return { cpFit: md.cp != null ? { cp: md.cp, wPrime: md.wp ?? cpFit?.wPrime ?? 20000 } : cpFit ? { cp: cpFit.cp, wPrime: cpFit.wPrime } : null, trackFtp, profDragCrr: md.crr ?? profDrag?.test.crr ?? null, profBestCda: md.cda ?? cdaUse, profMaxHr: md.maxHr ?? profMaxHr?.v ?? null }; })(),
      ttMarks: read(`tp.tt.${key}`), segFix: read(`tp.segFix.${key}`),
    };
    return new Promise((res) => { workWait.set(id, res as (r: WorkResult | ReadResult) => void); w.postMessage(job); });
  }
  /**
   * Slå sammen treninger som hører sammen men ble lastet opp hver for seg: en banetrening uten sykkeldata og en
   * trening uten bane (sykkeldata alene) fra samme dag, med start innen 4 timer. Den nærmeste i tid kobles på
   * banetreningen, og treningen uten bane fjernes. Innetrening (Zwift, rulle) kobles aldri på banen.
   */
  async function mergeOrphans(): Promise<StoredSession[]> {
    const all = await allSessions();
    const tracks = all.filter((x) => x.timing.name !== NO_TRACK && !x.ride);
    const loose = all.filter((x) => x.timing.name === NO_TRACK && x.ride && whereMap[x.id]?.kind !== 'indoor');
    const merged: StoredSession[] = [];
    for (const t of tracks.sort((a, b) => a.startMs - b.startMs)) {
      const c = loose.filter((x) => localDate(x.startMs) === localDate(t.startMs) && Math.abs(x.startMs - t.startMs) < 4 * 3600e3)
        .sort((a, b) => Math.abs(a.startMs - t.startMs) - Math.abs(b.startMs - t.startMs))[0];
      if (!c || !c.ride) continue;
      const rec = await addRide(t, c.ride);
      await deleteSession(c.id);
      loose.splice(loose.indexOf(c), 1);
      merged.push(rec);
    }
    if (merged.length) await refreshSessions();
    return merged;
  }
  let pumping = false;
  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      for (;;) {
        const now = Date.now();
        const it = queue.find((x) => x.status === 'venter' && x.waitUntil <= now);
        if (!it) {
          const w = queue.filter((x) => x.status === 'venter');
          if (!w.length) break;
          await new Promise((r) => setTimeout(r, Math.max(100, Math.min(...w.map((x) => x.waitUntil)) - now + 50)));
          continue;
        }
        it.status = 'analyserer';
        try {
          const d = qData.get(it.key) ?? { timings: [], rides: [] };
          const res = await ingest(d.timings, d.rides);
          await refreshSessions();
          for (const rec of [...res.recs].sort((a, b) => a.startMs - b.startMs)) {
            const r = await analyseInWorker(rec);
            if (!r.ok) throw new Error(r.error);
            await setSummary(rec.id, r.summary as SessionSummary);
            resolveWhere(rec.id, rec.timing.name, r.ride ? ({ indoor: r.ride.indoor, maker: r.ride.maker, start: r.ride.start } as Ride) : null);
            it.sids.push(rec.id);
            void refreshSessions();
          }
          if (res.recs.length) void loadProfile();
          // Hører noe sammen med det som allerede er lagret (lastet opp hver for seg)? Koble og analyser på nytt
          const merged = await mergeOrphans();
          for (const rec of merged) {
            const r = await analyseInWorker(rec);
            if (r.ok) { await setSummary(rec.id, r.summary as SessionSummary); resolveWhere(rec.id, rec.timing.name, null); }
            it.sids.push(rec.id);
          }
          // Duplikat: lenke til treningen fila allerede ligger i (finnes den fortsatt)
          if (!res.recs.length && !merged.length) for (const id of res.dupSids) if (sessions.some((x) => x.id === id)) it.sids.push(id);
          it.status = res.recs.length || merged.length ? 'ferdig' : res.dup ? 'fantes' : 'feil';
          it.msg = [merged.length ? `Koblet sammen med ${merged.length === 1 ? 'sykkeldata' : 'sykkeldata og banedata'} lastet opp tidligere.` : '', ...res.notes.filter((n) => !(merged.length && /ingen sykkelcomputer-fil/.test(n)))].filter(Boolean).join(' ');
          qData.delete(it.key);
        } catch (e) { it.status = 'feil'; it.msg = String(e instanceof Error ? e.message : e); }
        await refreshSessions();
      }
    } finally { pumping = false; }
  }
  function openStored(t: { name: string; data: string | ArrayBuffer }, r: { name: string; data: string | ArrayBuffer } | null, opts: { go?: boolean; label?: string; quiet?: boolean; stay?: boolean; after?: () => void } = {}) {
    return analyze(async () => ({ timing: { data: t.data, name: t.name }, ride: r ? { data: r.data as ArrayBuffer, name: r.name } : null }), opts);
  }
  /** Profilen: sammendrag fra alle lagrede treninger (bane) og innetreninger. */
  let profIn = $state<ProfileInput[]>([]);
  /** Profilen er lest inn minst én gang (så modellloggen ikke ser en tom profil som en endring). */
  let profReady = $state(false);
  let profMissing = $state(0);
  async function loadProfile() {
    try {
      const [tr, ind] = await Promise.all([allSessions(), listIndoor()]);
      // Kraftkurven fikk nye varigheter (6.12): regn den om fra sykkelfila der den mangler (én gang per trening)
      // og en kraftkurve (Nm)
      const recurve = (r: { data: string | ArrayBuffer; name: string }) => { const ride = parseRideFit(r.data as ArrayBuffer, r.name); return { curve: powerCurve(ride), nm: torqueCurve(ride) }; };
      // Eldre sammendrag kan mangle kurven helt: da regnes den også ut (før stoppet en slik trening hele profilen)
      // Sammendrag fra eldre versjoner kan mangle felt; tomme verdier i stedet, så én gammel trening ikke stopper profilen
      const full = (x: SessionSummary): SessionSummary => ({ ...x, curve: x.curve ?? {}, stances: x.stances ?? [], f200: x.f200 ?? [], sprints: x.sprints ?? [] });
      const stale = (x: SessionSummary) => !x.curve || x.curve[20] === undefined || x.nm === undefined;
      for (const x of tr) if (x.summary && x.ride?.data instanceof ArrayBuffer && stale(x.summary)) { try { x.summary = { ...x.summary, ...recurve(x.ride) }; await setSummary(x.id, x.summary); } catch { /* beholder den gamle */ } }
      for (const x of ind) if (x.ride.data instanceof ArrayBuffer && stale(x.summary)) { try { x.summary = { ...x.summary, ...recurve(x.ride) }; await setIndoorSummary(x.id, x.summary); } catch { /* beholder den gamle */ } }
      profMissing = tr.filter((x) => !x.summary && x.ride).length;
      profReady = true;
      profIn = [
        // En innetrening lagres også som trening uten bane (samme fil, samme id): den telles bare som innetrening
        ...tr.filter((x) => x.summary && !ind.some((i) => i.id === x.id)).map((x) => ({ sid: x.id, day: dayName(x.startMs), file: x.ride?.name ?? x.timing.name, summary: { ...full(x.summary!), startMs: Number.isFinite(x.summary!.startMs) ? x.summary!.startMs : x.startMs }, meta: x.meta, testOk: (x.meta?.kind === 'test' ? x.meta.tests ?? [] : []).filter((id) => checkTest(id, x.summary, null).ok) })),
        ...ind.map((x) => ({ sid: `inne:${x.id}`, day: dayName(x.startMs), file: x.ride.name, summary: full(x.summary) })),
      ];
    } catch (e) { console.warn('Profilen kunne ikke lastes', e); }
  }
  loadProfile();
  const curveTrack = $derived(bestCurve(profIn, 'track'));
  const curveIndoor = $derived(bestCurve(profIn, 'indoor'));
  const nmTrack = $derived(bestCurve(profIn, 'track', 90, 'nm'));
  /** Anslag for CP og W′ fra kraftkurven (bane; inne bare hvis banen mangler). Modellen bruker cpFit (verdien i bruk). */
  const cpEst = $derived.by(() => {
    const ftpRef = Math.max(0, ...profIn.map((x) => x.summary.ftpFile ?? 0)) || null;
    const t = fitCp(Object.fromEntries(Object.entries(curveTrack).map(([d, x]) => [d, x.w])), ftpRef);
    if (t) return { ...t, kind: 'track' as const };
    const i = fitCp(Object.fromEntries(Object.entries(curveIndoor).map(([d, x]) => [d, x.w])), ftpRef);
    return i ? { ...i, kind: 'indoor' as const } : null;
  });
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
  const stanceGs = $derived.by(() => stanceGroups(profIn.filter((x) => x.summary.kind === 'track'), crrUse, riderKg + bikeKg));
  const profMaxHr = $derived.by(() => { let best: { v: number; from: ProfileInput } | null = null; for (const x of profIn) if (x.summary.maxHr && (!best || x.summary.maxHr > best.v)) best = { v: x.summary.maxHr, from: x }; return best; });
  /** Analyser lagrede treninger som mangler sammendrag (eldre økter), så profilen blir komplett. */
  async function fillProfile() {
    const tr = (await allSessions()).filter((x) => !x.summary && x.ride);
    await analyzeMany(tr);
    await loadProfile();
  }
  /** Stillingene i treningen som er lastet nå (rolige runder med jevn fart, utenfor F200 og sprinter). */
  const steadyNow = $derived.by(() => {
    if (!detection?.ftp || !rawRide) return [];
    const hard = detection.segments.filter((x) => x.type === 'f200' || x.type === 'sprint');
    return steadyLaps(views, riderKg + bikeKg, (b, l) => hard.some((x) => x.block === b && l >= x.lapFrom && l <= x.lapTo), track.length);
  });
  /** CdA/Crr-test i treningen som er lastet (gjenkjent), og om du har bekreftet den (samme bryter-lagring som tempoløp). */
  const dragNow = $derived(steadyNow.length ? dragTest(steadyNow, riderKg + bikeKg) : null);
  const dragHere = $derived(dragNow && ttMarks[dragNow.id] === 'yes' ? dragNow : null);
  /** Siste bekreftede test i andre treninger. */
  const profDrag = $derived.by(() => latestDragTest(profIn.filter((x) => x.sid !== curSid)));
  /** Rullemotstanden i alle beregninger: test i denne treningen, ellers siste test i profilen, ellers standard for tre. */
  const crrUse = $derived(dragHere?.crr ?? profDrag?.test.crr ?? CRR_DEFAULT);
  const crrSrcAny = $derived(!!(dragHere || profDrag));
  const crrSrc = $derived.by(() => dragHere ? { sid: curSid, day: sessionDay } : profDrag ? { sid: profDrag.from.sid, day: profDrag.from.day } : null);
  const crrTxt = (c: number) => c.toFixed(4).replace('.', ',');
  /** Fartene i CdA/Crr-testen, tilpasset deg: høyeste rundt 110 % av FTP i beste kjente stilling, laveste minst 30 km/t. */
  const testKmh = $derived.by(() => {
    const ftp = ftpSet ?? ride?.ftp ?? cpFit?.cp ?? 300, cda = cdaUse ?? 0.28;
    const hi = Math.round(speedAt(1.1 * ftp, cda, riderKg + bikeKg, crrUse) * 3.6), lo = Math.max(30, hi - 16);
    return [lo, Math.round((lo + hi) / 2), hi];
  });
  /** Teksten i merket ved CdA og Crr: oppskrift når testen gjenstår, kilde når den er bekreftet. */
  const aeroTip = $derived(crrSrc
    ? `CdA og Crr er bekreftet med test ${crrSrc.day}: Crr ${crrTxt(crrUse)}. Kjør testen på nytt hvis du bytter dekk, trykk eller stilling.`
    : `Kjør 8 runder på ${testKmh[0]}, ${testKmh[1]} og ${testKmh[2]} km/t i samme stilling, med 3–5 min pause mellom, for å bekrefte CdA og Crr. Til da brukes standard Crr ${crrTxt(CRR_DEFAULT)}.`);
  /** CdA-målingene i treningen inngår i profilen og modellen først når brukeren bekrefter det. */
  function markCda(yes: boolean) {
    markTT('cda', yes ? 'yes' : null);
    void storeSummary().then(loadProfile);
  }
  function markDrag(t: DragTest, yes: boolean) {
    markTT(t.id, yes ? 'yes' : null);
    void storeSummary().then(loadProfile);
  }
  const lapsCda = $derived.by(() => (detection?.ftp ? cdaLaps(steadyNow, riderKg + bikeKg, detection.ftp, crrDay) : []));
  const stancesNow = $derived(stances(lapsCda));
  /** Stillingen som er uthevet i CdA-grafen (rad i tabellen under pekeren). */
  let cdaSel = $state<number | null>(null);
  /** Stillingen regnestykket vises for (trykk på en rad); ellers den raskeste. */
  let cdaPick = $state<number | null>(null);
  /** Stillinger fra andre dager (også de som ikke er med i modellen ennå), for å se om dagens stillinger er gjentatt. */
  const otherGroups = $derived(stanceGroups(profIn.filter((x) => x.summary.kind === 'track' && x.sid !== curSid), crrUse, riderKg + bikeKg, true));
  /** Beste stilling i modellen uten dagen som er lastet, så dagen sammenlignes med noe annet enn seg selv. */
  const bestOther = $derived(otherGroups.find((g) => g.inModel)?.cda ?? null);
  /** Status for en stilling i dag: bekreftet, gjentatt (sett andre dager), eller bare sett én gang. */
  function stanceStatus(st: Stance): { inModel: boolean; text: string } {
    if (ttMarks.cda === 'yes') return { inModel: true, text: 'Bekreftet' };
    const g = otherGroups.find((x) => Math.abs(x.cda - st.cda) <= 0.014);
    if (g && g.days + 1 >= STANCE_MIN_DAYS) return { inModel: true, text: `Gjentatt, sett ${g.days + 1} dager` };
    return { inModel: false, text: 'Sett én gang' };
  }
  /** Dager der beste stilling ligger mer enn 15 % over beste stilling i modellen (mange slike kan bety at den beste er for god). */
  const highDays = $derived.by(() => {
    const best = cdaUse;
    if (!best) return { n: 0, of: 0 };
    const days = profIn.filter((x) => x.summary.kind === 'track' && x.summary.stances.length);
    return { n: days.filter((x) => Math.min(...x.summary.stances.map((s) => s.cda)) > best * 1.15).length, of: days.length };
  });
  /**
   * Modellloggen: et øyeblikksbilde av de personlige tallene i modellen, sammenlignet med forrige. Endringer lagres som
   * hendelser med gammel og ny verdi, kilde og tidspunkt. Vekt har egen historikk (weightLog) og hentes derfra.
   */
  type ModelKey = 'cda' | 'crr' | 'cp' | 'wp' | 'ftp' | 'maxHr';
  interface ModelLogEntry { ms: number; /** Når verdien gjaldt fra (datoen i dataene som ga den), ellers ms. */ at?: number; key: ModelKey; from: number | null; to: number | null; src: string; sid?: string; day?: string; user?: boolean }
  /**
   * Verdiene modellen regner med (lagret). Anslagene under oppdateres med hver trening, men verdien i bruk byttes først
   * når forskjellen betyr noe (modelMatters). Små endringer i samme retning samler seg, fordi anslaget sammenlignes med
   * verdien i bruk og ikke med forrige anslag.
   */
  let modelUse = $state<Partial<Record<ModelKey, number | null>>>((() => { try { return JSON.parse(localStorage.getItem('tp.modelSnap') ?? '{}'); } catch { return {}; } })());
  /** CP og W′ i bruk. */
  const cpFit = $derived(modelUse.cp != null && cpEst ? { cp: modelUse.cp, wPrime: modelUse.wp ?? cpEst.wPrime, kind: cpEst.kind } : cpEst);
  /** Beste stilling (CdA) i bruk. */
  const cdaUse = $derived(modelUse.cda ?? stanceGs[0]?.cda ?? null);
  /**
   * Terskler: en endring tas i bruk når den gir minst 5 W på 50 km/t (CdA, Crr; ca 0,02 s på F200), 5 W (CP, FTP),
   * 1 kJ (W′) eller 2 bpm (makspuls). Tall du setter selv, og bekreftede tester, tas alltid i bruk.
   */
  function modelMatters(k: ModelKey, a: number, b: number, user: boolean): boolean {
    if (user) return Math.abs(a - b) > 1e-9;
    const m = riderKgSet + bikeKg;
    if (k === 'cda') return Math.abs(wattAt(50, a, m, crrUse) - wattAt(50, b, m, crrUse)) >= 5;
    if (k === 'crr') return Math.abs(wattAt(50, cdaUse ?? 0.28, m, a) - wattAt(50, cdaUse ?? 0.28, m, b)) >= 5;
    if (k === 'wp') return Math.abs(a - b) >= 1000;
    if (k === 'maxHr') return Math.abs(a - b) >= 2;
    return Math.abs(a - b) >= 5;
  }
  let modelLog = $state<ModelLogEntry[]>((() => { try { return JSON.parse(localStorage.getItem('tp.modelLog') ?? '[]'); } catch { return []; } })());
  /**
   * Modellen slik den var på en dato, fra loggen: siste verdi som gjaldt på datoen. Eldre enn loggen: første kjente
   * verdi (det tidligste vi vet), ikke dagens. Treninger analyseres med modellen for sin dato, så en ny modell ikke
   * endrer gamle treninger i det stille. Tall du setter selv (FTP, makspuls, W′ i Innstillinger) gjelder som før.
   */
  function modelAt(ms: number): Partial<Record<ModelKey, number | null>> {
    const out: Partial<Record<ModelKey, number | null>> = {};
    const when = (e: ModelLogEntry) => e.at ?? e.ms;
    const log = [...modelLog].sort((a, b) => when(a) - when(b));
    for (const k of ['cda', 'crr', 'cp', 'wp', 'ftp', 'maxHr'] as ModelKey[]) {
      const es = log.filter((e) => e.key === k);
      if (es.length) out[k] = (es.filter((e) => when(e) <= ms).at(-1) ?? es[0]).to;
    }
    return out;
  }
  /** Modellen for treningen som er åpen (dens dato), og verdiene analysen av den bruker. */
  const dayModel = $derived(dayStartMs ? modelAt(dayStartMs) : {});
  const cpDay = $derived(dayModel.cp != null ? { cp: dayModel.cp, wPrime: dayModel.wp ?? cpFit?.wPrime ?? 20000, kind: cpFit?.kind ?? ('track' as const) } : cpFit);
  const crrDay = $derived(dragHere?.crr ?? dayModel.crr ?? crrUse);
  const cdaDay = $derived(dayModel.cda ?? cdaUse);
  const profDragAll = $derived(latestDragTest(profIn.filter((x) => x.summary.kind === 'track')));
  /**
   * Siste trening som bekrefter en toppverdi: innen 3 % av beste på varigheten (i kraftkurven). Lave verdier fra
   * vanlige treninger bekrefter ikke, men trekker heller ikke ned.
   */
  function renewedAt(durs: number[]): ProfileInput | null {
    let best: ProfileInput | null = null;
    for (const d of durs) {
      const top = curveTrack[d]?.w;
      if (!top) continue;
      for (const x of profIn) if (x.summary.kind === 'track' && (x.summary.curve?.[d] ?? 0) >= 0.97 * top && (!best || x.summary.startMs > best.summary.startMs)) best = x;
    }
    return best;
  }
  const cpRenewMs = $derived(cpEst?.kind === 'track' ? renewedAt([180, 720])?.summary.startMs ?? null : null);
  const modelNow = $derived.by(() => {
    const g = stanceGs[0];
    const gd = g ? [...g.items].sort((a, b) => b.from.summary.startMs - a.from.summary.startMs)[0].from : null;
    return {
      cda: { v: g?.cda ?? null, src: g ? (g.confirmed ? 'Bekreftet sittestilling' : `Sittestilling sett på ${g.days} dager`) : 'Ingen stilling ennå', sid: gd?.sid, day: gd?.day, user: !!g?.confirmed, se: g?.se ?? null, ms: gd?.summary.startMs ?? null },
      crr: { v: profDragAll?.test.crr ?? CRR_DEFAULT, src: profDragAll ? 'Bekreftet CdA/Crr-test' : 'Standard for tre', sid: profDragAll?.from.sid, day: profDragAll?.from.day, user: !!profDragAll, se: null, ms: null },
      cp: { v: cpEst?.cp ?? null, src: 'Wattkurven', sid: undefined, day: undefined, user: false, se: cpEst?.cpSe ?? null, ms: cpRenewMs },
      wp: { v: cpEst?.wPrime ?? null, src: 'Wattkurven', sid: undefined, day: undefined, user: false, se: cpEst?.wSe ?? null, ms: cpRenewMs },
      ftp: { v: ftpSet ?? trackFtp, src: ftpSet !== null ? 'Satt i Innstillinger' : 'Fra fila', sid: undefined, day: undefined, user: ftpSet !== null, se: null, ms: null },
      maxHr: { v: maxHrSet ?? profMaxHr?.v ?? null, src: maxHrSet ? 'Satt i Innstillinger' : 'Høyeste målt', sid: maxHrSet ? undefined : profMaxHr?.from.sid, day: maxHrSet ? undefined : profMaxHr?.from.day, user: !!maxHrSet, se: null, ms: null },
    } satisfies Record<ModelKey, { v: number | null; src: string; sid?: string; day?: string; user: boolean; se: number | null; ms: number | null }>;
  });
  $effect(() => {
    if (!profReady || !sessionsReady) return;
    const now = modelNow;
    const snap = { ...untrack(() => modelUse) };
    const add: ModelLogEntry[] = [];
    for (const k of Object.keys(now) as ModelKey[]) {
      const a = snap[k] ?? null, b = now[k].v;
      // Byttes når forskjellen betyr noe og (for anslag med usikkerhet) ligger utenfor båndet (±1,96 standardfeil)
      const se = now[k].se;
      if (b === null || (a !== null && (!untrack(() => modelMatters(k, a, b, now[k].user)) || (!now[k].user && se !== null && Math.abs(a - b) <= 1.96 * se)))) continue;
      add.push({ ms: Date.now(), at: now[k].ms ?? undefined, key: k, from: a, to: b, src: now[k].src, sid: now[k].sid, day: now[k].day, user: now[k].user });
      snap[k] = b;
    }
    if (!add.length) return;
    const next = [...untrack(() => modelLog), ...add];
    modelLog = next;
    modelUse = snap;
    try { localStorage.setItem('tp.modelLog', JSON.stringify(next)); localStorage.setItem('tp.modelSnap', JSON.stringify(snap)); } catch { /* ingen lagring */ }
  });
  const MODEL_META: Record<ModelKey | 'kg', { label: string; color: string; uses: string; fmt: (v: number) => string; unit: string }> = {
    kg: { label: 'Vekt', color: 'var(--series-3)', uses: 'CdA, Crr, fartsendring, F200-modellen og W/kg', fmt: (v) => nb2(v, 1), unit: 'kg' },
    cda: { label: 'CdA', color: 'var(--series-1)', uses: '«Kunne spart» i intervaller og tempoløp, fartene i CdA/Crr-testen', fmt: (v) => nb2(v, 3), unit: '' },
    crr: { label: 'Crr', color: 'var(--series-2)', uses: 'All CdA, F200-modellen og watt for en gitt fart', fmt: (v) => crrTxt(v), unit: '' },
    cp: { label: 'CP', color: 'var(--series-7)', uses: 'W′bal, intervaller og F200 (W′ brukt)', fmt: (v) => String(Math.round(v)), unit: 'W' },
    wp: { label: 'W′', color: 'var(--series-7)', uses: 'W′bal, intervaller og F200 (W′ brukt)', fmt: (v) => nb2(v / 1000, 1), unit: 'kJ' },
    ftp: { label: 'FTP', color: 'var(--brand-cyan)', uses: 'Hva som regnes som drag, og hvilke runder som gir CdA', fmt: (v) => String(Math.round(v)), unit: 'W' },
    maxHr: { label: 'Makspuls', color: 'var(--series-8)', uses: 'Pulsaksen i grafene', fmt: (v) => String(Math.round(v)), unit: 'bpm' },
  };
  /** Utslag av en endring på faste referanser (alt annet som nå). */
  function modelImpact(key: ModelKey | 'kg', a: number | null, b: number): string[] {
    if (a === null) return [];
    const m = riderKgSet + bikeKg, crr = modelNow.crr.v ?? CRR_DEFAULT, cda = modelNow.cda.v ?? 0.28;
    const w50 = (c: number, cr: number, mm: number) => Math.round(wattAt(50, c, mm, cr));
    const v300 = (c: number, cr: number, mm: number) => nb2(speedAt(300, c, mm, cr) * 3.6, 1);
    if (key === 'cda') return [`50 km/t: ${w50(a, crr, m)} → ${w50(b, crr, m)} W`, `300 W: ${v300(a, crr, m)} → ${v300(b, crr, m)} km/t`];
    if (key === 'crr') return [`50 km/t: ${w50(cda, a, m)} → ${w50(cda, b, m)} W`, `300 W: ${v300(cda, a, m)} → ${v300(cda, b, m)} km/t`];
    if (key === 'kg') {
      const cp = modelNow.cp.v, ke = (kg: number) => nb2((0.5 * (kg + bikeKg) * ROT * (60 / 3.6) ** 2) / 1000, 1);
      return [`Energi til 60 km/t: ${ke(a)} → ${ke(b)} kJ`, `50 km/t: ${nb2(wattAt(50, cda, a + bikeKg, crr), 1)} → ${nb2(wattAt(50, cda, b + bikeKg, crr), 1)} W`, ...(cp ? [`CP: ${nb2(cp / a, 2)} → ${nb2(cp / b, 2)} W/kg`] : [])];
    }
    const wp = modelNow.wp.v, cp = modelNow.cp.v;
    const empty = (c: number, w: number) => Math.round(w / (0.2 * c));
    if (key === 'cp' && wp) return [`Tom på 120 % av CP: ${empty(a, wp)} → ${empty(b, wp)} s`];
    if (key === 'wp' && cp) return [`Tom på 120 % av CP: ${empty(cp, a)} → ${empty(cp, b)} s`];
    return [];
  }
  const modelEvents = $derived<ModelEvent[]>([
    ...modelLog.map((e) => {
      const mt = MODEL_META[e.key];
      const f = (v: number | null) => (v === null ? '–' : `${mt.fmt(v)}${mt.unit ? ` ${mt.unit}` : ''}`);
      return { ms: e.ms, key: e.key, label: mt.label, from: e.from === null ? null : f(e.from), to: f(e.to), src: e.from === null ? `${e.src}, første verdi` : e.src, sid: e.sid, day: e.day, impact: e.to === null ? [] : modelImpact(e.key, e.from, e.to), color: mt.color, user: !!e.user };
    }),
    ...weightLog.map((e, i) => ({ user: true, ms: e.ms || (modelLog[0]?.ms ?? Date.now()), key: 'kg', label: 'Vekt', from: i ? `${nb2(weightLog[i - 1].kg, 1)} kg` : null, to: `${nb2(e.kg, 1)} kg`, src: i ? 'Satt i Innstillinger, gjelder fra denne dagen' : 'Satt i Innstillinger, første verdi', impact: i ? modelImpact('kg', weightLog[i - 1].kg, e.kg) : [], color: MODEL_META.kg.color })),
  ]);
  const modelCards = $derived<ModelCard[]>([
    { key: 'kg', label: 'Vekt', value: nb2(riderKgSet, 1), unit: 'kg', src: 'Innstillinger', own: true, uses: MODEL_META.kg.uses, hist: weightLog.map((e) => e.kg), color: MODEL_META.kg.color },
    ...(['cda', 'crr', 'cp', 'wp', 'ftp', 'maxHr'] as ModelKey[]).map((k) => {
      const mt = MODEL_META[k], n = modelNow[k], v = modelUse[k] ?? n.v;
      const own = v !== null && !(k === 'crr' && !profDragAll);
      const band = modelBand(k, n.v, n.se, n.ms);
      return { band: band ? `${band.text} · ${band.sure ? 'sikker' : 'trolig'}` : undefined, key: k, label: mt.label, value: v === null ? '–' : mt.fmt(v), unit: v === null ? '' : mt.unit, src: n.src, own, uses: mt.uses, hist: modelLog.filter((e) => e.key === k && e.to !== null).map((e) => e.to!), color: mt.color };
    }),
  ]);
  /** Usikkerheten i et anslag som tekst (± halve båndet) og om det er sikkert nok til å bety lite for utregningene. */
  /**
   * Alder i båndet: usikkerheten vokser med tiden siden forrige bekreftende måling, lineært til en antatt endring ved
   * levetiden (CdA 0,01 på 6 mnd, CP 5 % og W′ 10 % på 8 uker). Brukes i visningen og i «sikker/trolig», ikke i byttet.
   */
  function agedSe(k: ModelKey, v: number, se: number, ms: number | null): number {
    if (ms === null) return se;
    const age = Math.max(0, (Date.now() - ms) / 864e5);
    const drift = k === 'cda' ? (0.01 * age) / 182 : k === 'cp' ? (0.05 * v * age) / 56 : k === 'wp' ? (0.1 * v * age) / 56 : 0;
    return Math.sqrt(se * se + (drift / 1.96) ** 2);
  }
  function modelBand(k: ModelKey, v: number | null, se0: number | null, ms: number | null = null): { text: string; sure: boolean } | null {
    if (v === null || se0 === null) return null;
    const se = agedSe(k, v, se0, ms);
    const h = 1.96 * se, m = riderKgSet + bikeKg;
    if (k === 'cda') return { text: `± ${nb2(h, 3)}`, sure: wattAt(50, v + h, m, crrUse) - wattAt(50, v, m, crrUse) < 5 };
    if (k === 'cp') return { text: `± ${Math.round(h)} W`, sure: h < 5 };
    if (k === 'wp') return { text: `± ${nb2(h / 1000, 1)} kJ`, sure: h < 1000 };
    return null;
  }
  /**
   * Status per test: siste gjennomføring (koblet av deg, eller funnet i dataene), og om den er innenfor levetiden.
   * Funnet: CdA/Crr-test som er bekreftet, posisjonstest (tre tydelige stillinger), CP fra wattkurven og beste 5 s.
   */
  /** Sjekken for én trening mot én test (med din beste 5 s fra før til sprinttesten). */
  const testCheck = (sid: string, id: TestId) => checkTest(id, sessions.find((x) => x.id === sid)?.summary, curveTrack[5]?.w ?? null);
  const testStatus = $derived.by(() => TESTS.map((t) => {
    const byNew = [...sessions].sort((a, b) => b.startMs - a.startMs);
    const tagged = byNew.filter((x) => x.meta?.kind === 'test' && x.meta.tests?.includes(t.id));
    const okTag = tagged.find((x) => testCheck(x.id, t.id).ok);
    const last = okTag ? { sid: okTag.id, ms: okTag.startMs } : null;
    // Merket, men består ikke sjekken (nyere enn siste godkjente): vis hvorfor
    const failed = tagged.filter((x) => !last || x.startMs > last.ms).map((x) => ({ sid: x.id, ms: x.startMs, why: testCheck(x.id, t.id).why }))[0] ?? null;
    // Forslag: en trening som ikke er merket, men består sjekken (nyere enn siste godkjente)
    const sug = byNew.find((x) => (!last || x.startMs > last.ms) && x.meta?.kind !== 'test' && x.meta?.kind !== 'ritt' && x.summary && testCheck(x.id, t.id).ok);
    const until = last ? last.ms + t.lifeDays * 864e5 : null;
    const left = until !== null ? Math.ceil((until - Date.now()) / 864e5) : null;
    return { t, last, failed, sug: sug ? { sid: sug.id, ms: sug.startMs } : null, until, state: !last ? 'mangler' as const : left! <= 0 ? 'ute' as const : left! <= 14 ? 'snart' as const : 'ok' as const, left };
  }));
  /** Tester som har gått ut eller går ut snart (vises dempet i feeden). */
  const testsDue = $derived(testStatus.filter((x) => x.state === 'ute' || x.state === 'snart'));
  const modelVersions = MODEL_CHANGES.map((c) => ({ v: c.v, ms: new Date(c.date + 'T12:00:00').getTime(), title: c.title, text: c.text }));
  /** Regnestykket for én runde: medianrunden i stillingen, med alle leddene i watt. */
  function cdaCalc(st: Stance) {
    const ls = lapsCda.filter((l) => l.block === st.block && l.lap >= st.from && l.lap <= st.to).sort((a, b) => a.cda - b.cda);
    const l = ls[Math.floor((ls.length - 1) / 2)];
    const sl = l && steadyNow.find((x) => x.block === l.block && x.lap === l.lap);
    if (!l || !sl) return null;
    const m = riderKg + bikeKg, v = sl.kmh / 3.6;
    const P = sl.w, wheel = ETA * P, loss = P - wheel, roll = crrDay * m * G * v, acc = sl.acc, air = wheel - acc - roll;
    return { lap: l.lap, block: l.block, P, wheel, loss, roll, acc, air, v, m, cda: air / (0.5 * RHO * v ** 3) };
  }
  /**
   * CdA i et intervall: median av de jevne rundene etter akselerasjonen (første runde regnes ikke med), med farten du
   * faktisk kjørte (distanse fra sykkelen, ikke svart strek) og watt til fartsendring trukket fra. Minst to runder.
   */
  function intervalCda(sg: Segment): { cda: number; n: number } | null {
    const m = riderKg + bikeKg;
    const xs = steadyNow.filter((l) => l.block === sg.block && l.lap - 1 >= sg.lapFrom + 1 && l.lap - 1 <= sg.lapTo)
      .map((l) => { const v = l.kmh / 3.6; return (ETA * l.w - l.acc - crrDay * m * G * v) / (0.5 * RHO * v ** 3); })
      .filter((c) => c > 0.12 && c < 0.6).sort((a, b) => a - b);
    return xs.length >= 2 ? { cda: xs[Math.floor(xs.length / 2)], n: xs.length } : null;
  }
  const cdaBySeg = $derived(Object.fromEntries((intervals?.rows ?? []).map((x) => [x.segment.id, intervalCda(x.segment)?.cda ?? null])));
  /**
   * Bolker uten sensordata: inne i opptaket uten watt, kadens og puls (Karoo var ikke med, eller mistet sensorene),
   * eller utenfor opptaket (før start eller etter stopp på Karoo). Samlet i sammenhengende strekk med klokkeslett.
   */
  const sensorGaps = $derived.by(() => {
    if (!rawRide || !timing) return [] as { kind: 'tom' | 'utenfor'; from: number; to: number; t0: number; t1: number }[];
    const has = (s: { v: (number | null)[] } | undefined, a: number, b: number, t: number[]) => !!s && s.v.some((x, i) => x !== null && x > 0 && t[i] >= a && t[i] <= b);
    const kinds = views.map((v) => {
      const last = v.block.passings[v.block.passings.length - 1];
      if (!v.hasRide) return 'utenfor' as const;
      const t = v.power[0]?.t ?? [];
      return has(v.power[0], 0, last, t) || has(v.cadence[0], 0, last, t) || has(v.hr[0], 0, last, t) ? null : ('tom' as const);
    });
    const out: { kind: 'tom' | 'utenfor'; from: number; to: number; t0: number; t1: number }[] = [];
    kinds.forEach((k, i) => {
      if (!k) return;
      const b = timing!.blocks[i], end = b.startMs + b.passings[b.passings.length - 1] * 1000, prev = out[out.length - 1];
      if (prev && prev.kind === k && prev.to === i) { prev.to = i + 1; prev.t1 = end; } else out.push({ kind: k, from: i + 1, to: i + 1, t0: b.startMs, t1: end });
    });
    return out;
  });
  const clock = (ms: number) => new Date(ms).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });



  /** Laveste stilling i profilen (eller i denne treningen), til «hadde du ligget i …». */
  const bestStance = $derived.by(() => {
    const g = cdaDay;
    const here = [...stancesNow].sort((a, b) => a.cda - b.cda)[0];
    if (g !== null && (!here || g <= here.cda)) return { cda: g, where: 'profilen' };
    return here ? { cda: here.cda, where: 'denne treningen' } : null;
  });
  /** Intervallene: CdA i draget og hva laveste stilling hadde gitt med samme watt. */
  const intervalAero = $derived.by(() => {
    const out = new Map<string, { cda: number; savedS: number }>();
    if (!intervals || !bestStance) return out;
    const m = riderKg + bikeKg;
    for (const x of intervals.rows) {
      const cs: number[] = [];
      let saved = 0;
      for (const l of x.lapRows) {
        if (l.avgW === null) continue;
        const v = l.kmh / 3.6;
        const cda = cdaFrom(l.avgW, l.kmh, m, crrDay);
        if (cda > 0.12 && cda < 0.6) cs.push(cda);
        const vNew = speedAt(l.avgW, bestStance.cda, m, crrDay);
        if (vNew > v) saved += l.time - (track.length / vNew);
      }
      if (!cs.length) continue;
      const med = [...cs].sort((a, b) => a - b)[Math.floor(cs.length / 2)];
      if (med - bestStance.cda > 0.012 && saved > 0.3) out.set(x.segment.id, { cda: med, savedS: saved });
    }
    return out;
  });
  /** Lagrer sammendraget av treningen som er lastet, på økta i lagringen. */
  async function storeSummary() {
    if (!curSid || !timing) return;
    try {
      // Funnradene lagres som rene data (ingen proxyer), så feeden kan vise dagen uten ny analyse
      const feed = { kicker: detection?.summary ?? '', ftp: detection?.ftp ?? null, nF200: f200s.length, rows: JSON.parse(JSON.stringify(singleRows)) };
      const sum = summarize('track', rawRide, timing.blocks.length ? Math.min(...timing.blocks.map((b) => b.startMs)) : rawRide?.samples[0]?.ms ?? 0, stancesNow,
        f200s.map((r) => ({ id: r.segment.id, label: segmentLabel(r.segment), time: r.lapTime, cdA: r.ideal?.rider.cdA ?? null, peak: r.peakW })),
        { crr: crrDay, massKg: riderKg + bikeKg, dragTest: dragHere, feed, cdaOk: ttMarks.cda === 'yes', dragFound: dragNow, mv: MODEL_VERSION });
      await setSummary(curSid, sum);
    } catch { /* lagring utilgjengelig */ }
  }
  /** Flere treninger: hver analyseres for seg (egen FTP, W′ og utveksling), funnene samles på én side. */
  /** Ett intervall inni en serie (rad i det samlede kortet). */
  interface SubRow { id: string; n: number; w: number | null; kmh: number; hr: number | null; note: string; href: string; low: boolean }
  interface MultiRow { hrNote?: string | null; cause?: Cause; causeAlt?: Cause[]; sub?: SubRow[]; group?: SessionAnalysis['f200']; id: string; kind: 'f200' | 'interval' | 'tt' | 'f200sum'; type: string; label: string; now: string; potential: string | null; gainText: string | null; finding: string; href: string; focusId: string | null; best: boolean; sid: string }
  /**
   * Feeden på funnsiden: alle lagrede treninger, nyeste først, med funnene som ble lagret da de ble analysert.
   * Treningen som er åpen vises live (med stillinger, CdA/Crr-test og synk-varsel). Dager uten lagrede funn kan analyseres.
   */
  interface FeedDay { sid: string; startMs: number; day: string; kicker: string; ftp: number | null; rows: MultiRow[] | null; stances: Stance[]; live: boolean; nLaps: number; hasRide: boolean; noTrack: boolean }
  const feedRows = $derived.by(() => feed.filter((d) => d.rows));
  const feed = $derived.by((): FeedDay[] => {
    const out: FeedDay[] = sessions.map((x) => {
      const live = x.id === curSid && !!timing;
      const f = x.summary?.feed;
      return {
        sid: x.id, startMs: x.startMs, day: dayName(x.startMs), live, nLaps: x.nLaps, hasRide: !!x.ride, noTrack: x.timing.name === NO_TRACK,
        kicker: live ? detection?.summary ?? '' : f?.kicker ?? '', ftp: live ? detection?.ftp ?? null : f?.ftp ?? null,
        rows: live ? singleRows : f ? (f.rows as MultiRow[]) : null, stances: live ? stancesNow : x.summary?.stances ?? [],
      };
    });
    // Åpen trening som ikke er lagret (eksempeldata, eller lagringen feilet)
    if (timing && !out.some((d) => d.live)) {
      const ms = dayStartMs ?? 0;
      out.push({ sid: curSid ?? '', startMs: ms, day: dayName(ms), kicker: detection?.summary ?? '', ftp: detection?.ftp ?? null, rows: singleRows, stances: stancesNow, live: true, nLaps: timing.blocks.reduce((a, b) => a + b.lapTimes.length, 0), hasRide: !!rawRide, noTrack: !timing.blocks.length });
    }
    return out.sort((a, b) => b.startMs - a.startMs);
  });
  /** Økta som er lastet inn nå (id i lagringen). */
  let curSid = $state<string | null>(null);
  let groupBy = $state<'day' | 'type' | 'fav'>('day');
  /**
   * Kalenderen: hver trening med sted og et kort sammendrag. Banedager bruker sammendraget fra gjenkjenningen
   * («3 intervaller · 3 F200»), dager uten bane telles fra funnene (serier, intervaller, spurter).
   */
  const calDays = $derived(feed.map((d): CalDay => {
    const w = whereMap[d.sid] ?? (d.noTrack ? { kind: 'outdoor' as const, label: NO_TRACK } : { kind: 'track' as const, label: 'Asker' });
    const rows = d.rows ?? [];
    const lines: string[] = [];
    if (!d.rows) lines.push('ikke analysert');
    else if (!d.noTrack && d.kicker && !/^For få/.test(d.kicker)) lines.push(...d.kicker.split(' · '));
    else {
      const f2 = rows.filter((r) => r.kind === 'f200').length;
      if (f2) lines.push(`${f2} F200`);
      for (const r of rows.filter((x) => x.type === 'Intervaller')) lines.push(r.label.replace(/^Intervaller /, ''));
      const one = rows.filter((x) => x.type === 'Intervall').length, sp = rows.filter((x) => x.type === 'Sprint').length;
      if (one) lines.push(`${one} ${one === 1 ? 'intervall' : 'intervaller'}`);
      if (sp) lines.push(`${sp} ${sp === 1 ? 'spurt' : 'spurter'}`);
    }
    return { sid: d.sid, startMs: d.startMs, kind: w.kind, place: w.label, lines };
  }));
  /** Bare banetreninger i feeden (huskes). */
  let onlyTrack = $state((() => { try { return localStorage.getItem('tp.onlyTrack') === '1'; } catch { return false; } })());
  function setOnlyTrack(v: boolean) { onlyTrack = v; try { localStorage.setItem('tp.onlyTrack', v ? '1' : '0'); } catch { /* ingen lagring */ } }
  const feedShown = $derived(onlyTrack ? feed.filter((d) => !d.noTrack) : feed);
  /** Flere treninger: hver analyseres for seg (egen FTP, W′ og utveksling), og funnene lagres så feeden viser alle. */
  /** Analyser flere lagrede treninger i workeren (eldste først), uten å røre treningen som er åpen. */
  let analyzingN = $state(0);
  async function analyzeMany(recs: StoredSession[]) {
    const sorted = [...recs].sort((a, b) => a.startMs - b.startMs);
    analyzingN = sorted.length;
    for (const rec of sorted) {
      const r = await analyseInWorker(rec);
      if (r.ok) {
        await setSummary(rec.id, r.summary as SessionSummary);
        resolveWhere(rec.id, rec.timing.name, r.ride ? ({ indoor: r.ride.indoor, maker: r.ride.maker, start: r.ride.start } as Ride) : null);
      }
      analyzingN--;
      void refreshSessions();
    }
    await refreshSessions();
    void loadProfile();
  }
  /** Lagrede treninger uten lagrede funn: analyser dem (eldste først), og åpne så den som var åpen. */
  async function analyzeMissing() {
    const ids = new Set(feed.filter((d) => !d.rows).map((d) => d.sid));
    const recs = (await allSessions()).filter((x) => ids.has(x.id));
    if (!recs.length) return;
    await analyzeMany(recs);
  }
  /** Åpner riktig trening (om den ikke er lastet) og gjør så noe i den. */
  async function inSession(sid: string, then: () => void, stay = false) {
    if (sid && curSid !== sid) {
      const s = await getSession(sid);
      if (!s) { error = 'Fant ikke treningen lenger.'; return; }
      curSid = sid;
      await openStored(s.timing, s.ride, { go: false, label: 'Åpner treningen', stay, after: then });
      return;
    }
    then();
  }
  /** «onsdag 2. des 2026» */
  const dayName = (ms: number) => new Date(ms).toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }).replace(/\.(?= \d{4})/, '');
  async function openSession(id: string) {
    curSid = id;
    const s = await getSession(id);
    if (!s) { error = 'Fant ikke treningen lenger.'; await refreshSessions(); return; }
    notice = '';
    await openStored(s.timing, s.ride);
  }
  async function removeSession(id: string) { await deleteSession(id); await refreshSessions(); }
  async function backup() {
    try {
      const { blob, name, count } = await exportAll();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      notice = `Backup med ${count} ${count === 1 ? 'trening' : 'treninger'} lastet ned (${name}).`;
    } catch (e) { error = `Kunne ikke lage backup: ${e instanceof Error ? e.message : e}`; }
  }
  async function restore(f: File) {
    error = ''; notice = '';
    try {
      const r = await importAll(f);
      await refreshSessions();
      notice = `${r.added} ${r.added === 1 ? 'trening' : 'treninger'} importert${r.skipped ? `, ${r.skipped} fantes fra før` : ''}${r.settings ? ', innstillinger hentet' : ''}. ${r.settings ? 'Last siden på nytt for å bruke innstillingene.' : ''}`;
    } catch (e) { error = String(e instanceof Error ? e.message : e); }
  }
  function loadTestData() {
    // 29.11: 3 intervaller og 3 F200 (60/15, deretter 60/14 på de to siste), puls og lap-trykk.
    // Tidtaking fra Sporthive (MyLaps) med 100 m-passeringer; bolkene etter treningen (kurs) har ingen sykkeldata.
    analyze(async () => {
      const get = (u: string, what: string) => fetch(u).then((r) => { if (!r.ok) throw new Error(`Fant ikke eksempelfil fra ${what}`); return r; });
      const [v, k] = await Promise.all([get('demo/2026-11-29_sporthive.csv', 'tidtakingen').then((r) => r.text()), get('demo/2026-11-29_ride.fit', 'sykkelcomputer').then((r) => r.arrayBuffer())]);
      return { timing: { data: v, name: '2026-11-29_sporthive.csv' }, ride: { data: k, name: 'Trening 2026-11-29 14:58.fit' }, demo: true };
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
    if (focus) closeFocus();
    playFrom = location.hash || '#/funnet';
    goTo(s);
    nav(`#/spill/${s.block}`);
    settle().then(() => { if (!playing) togglePlay(); });
  }
  /** Åpne en hel bolk i avspilleren. */
  function playBlock(i: number) {
    if (focus) closeFocus();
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
        wPrimeKj: wSizeKj, wPrimeSource: wSizeSet === null ? 'anslått fra treningen' : 'satt av rytteren',
        gear: gears ? gears.map((g) => `bolk ${g.index + 1}: ${g.mpr.toFixed(3)} m/omdr., ${gearInches(g.mpr).toFixed(1)} gear inches (ca ${chainring}/${Math.round(cogOf(g.mpr))}, fra ${g.source})`).join('; ') : null,
        offsetS: offsetMs / 1000, offsetRange: align ? [align.rangeMs[0] / 1000, align.rangeMs[1] / 1000] : null, alignNote,
      },
    });
    const day = dayStartMs ? new Date(dayStartMs).toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' }) : 'trening';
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
  /** Strukturerte drag analysen fant: F200, intervaller og sprinter. */
  const nDrag = $derived.by(() => f200s.length + (intervals?.rows.length ?? 0) + sprints.length + (detection?.tts.length ?? 0) + tracklessEfforts.length);

  /** Egne drag: felt rytteren har merket selv (start, slutt og hva det var), lagret på enheten per trening. */
  const marksKey = $derived(timing ? `tp.ownMarks.${sessKey}` : '');
  $effect(() => { if (!marksKey) return; try { ownMarks = JSON.parse(localStorage.getItem(marksKey) ?? '[]'); } catch { ownMarks = []; } });
  /** Drag som er skjult i dagsgrafen, og «vis bare drag», per trening (lagres i nettleseren). */
  let dayHidden = $state<string[]>([]);
  let dayOnly = $state(false);
  const hideKey = $derived(marksKey ? marksKey.replace('tp.ownMarks.', 'tp.dayHidden.') : '');
  $effect(() => {
    if (!hideKey) return;
    try { const v = JSON.parse(localStorage.getItem(hideKey) ?? '{}'); dayHidden = Array.isArray(v.ids) ? v.ids : []; dayOnly = !!v.only; } catch { dayHidden = []; dayOnly = false; }
  });
  function saveHidden(ids: string[], only: boolean) {
    dayHidden = ids; dayOnly = only;
    try { localStorage.setItem(hideKey, JSON.stringify({ ids, only })); } catch { /* ingen lagring */ }
  }
  /** Eget drag som venter på bekreftet sletting. */
  let delMark = $state<Mark | null>(null);
  function saveMarks(m: Mark[]) { ownMarks = m; try { localStorage.setItem(marksKey, JSON.stringify(m)); } catch { /* ingen lagring */ } }
  /** Tall for et felt i en bolk. */
  function markStats(bi: number, a: number, b: number) {
    const v = views[bi], blk = timing?.blocks[bi];
    if (!v || !blk) return null;
    const pw = v.power[0], sp = v.speed.find((x) => x.key === 'raw') ?? v.speed[0], hr = v.hr[0];
    const kmh = sp && sp.key !== 'lap' ? mean(sp, a, b) : null;
    return {
      dur: b - a, laps: blk.passings.filter((p) => p >= a && p <= b).length,
      avgW: pw ? mean(pw, a, b) : null, maxW: pw ? maxOf(pw, a, b)?.v ?? null : null,
      kj: pw ? energyKJ(pw, a, b) : null, wkj: pw && detection?.ftp ? aboveKJ(pw, a, b, detection.ftp) : null,
      kmh, km: kmh !== null ? (kmh / 3.6) * (b - a) / 1000 : null, hr: hr ? mean(hr, a, b) : null,
    };
  }
  /** Redigering av et drag: bolk, start, slutt og navn. */
  /** Utsnittet fra dagsgrafen som er i ferd med å lagres som segment. */
  let segSel = $state<DaySel | null>(null);
  /** Lagre utsnittet som eget drag (ett per bolk det dekker), og husk navnet. */
  function saveSel(name: string) {
    if (!segSel) return;
    const base = Date.now().toString(36);
    const add: Mark[] = segSel.parts.map((p, i) => ({ id: `m${base}${i ? `-${i}` : ''}`, block: p.block, a: p.t0, b: p.t1, label: name }));
    saveMarks([...ownMarks, ...add].sort((x, y) => x.block - y.block || x.a - y.a));
    rememberName(name);
    reportNote = `Lagret «${name}» som segment`;
    setTimeout(() => { if (reportNote.startsWith('Lagret «')) reportNote = ''; }, 3000);
    segSel = null;
  }
  /** Rundene et eget drag dekker (mest innenfor), som «runde 18–22». */
  function markLaps(m: Mark): string | null {
    const bl = timing?.blocks[m.block], db = dayBlocks[m.block];
    if (!bl || !db) return null;
    const p = bl.passings, ks: number[] = [];
    for (let k = 0; k + 1 < p.length; k++) if (Math.min(m.b, p[k + 1]) - Math.max(m.a, p[k]) > 0.5 * (p[k + 1] - p[k])) ks.push(db.lap0 + k);
    return !ks.length ? null : ks.length === 1 ? `runde ${ks[0]}` : `runde ${ks[0]}–${ks[ks.length - 1]}`;
  }
  /** Flytt start (a) eller slutt (b) på et eget drag: ett sekund, eller til forrige/neste passering på start/mål. */
  function adjMark(m: Mark, edge: 'a' | 'b', kind: 'lap' | 'sec', dir: -1 | 1) {
    const p = timing?.blocks[m.block]?.passings;
    if (!p?.length) return;
    const lo = p[0], hi = p[p.length - 1];
    let v = m[edge];
    if (kind === 'sec') v += dir;
    else v = dir < 0 ? [...p].reverse().find((x) => x < v - 0.05) ?? lo : p.find((x) => x > v + 0.05) ?? hi;
    v = Math.max(lo, Math.min(hi, v));
    const a = edge === 'a' ? v : m.a, b = edge === 'b' ? v : m.b;
    if (b - a < 1) return;
    saveMarks(ownMarks.map((x) => (x.id === m.id ? { ...x, a, b } : x)));
  }
  /** Flytt start eller slutt på et gjenkjent drag (intervall): ett sekund, eller til forrige/neste passering. */
  function adjSeg(sg: Segment, edge: 'a' | 'b', kind: 'lap' | 'sec', dir: -1 | 1) {
    const p = timing?.blocks[sg.block]?.passings;
    if (!p?.length) return;
    const lo = p[0], hi = p[p.length - 1];
    let v = edge === 'a' ? sg.t0 : sg.t1;
    if (kind === 'sec') v += dir;
    else v = dir < 0 ? [...p].reverse().find((x) => x < v - 0.05) ?? lo : p.find((x) => x > v + 0.05) ?? hi;
    v = Math.max(lo, Math.min(hi, v));
    const t0 = edge === 'a' ? v : sg.t0, t1 = edge === 'b' ? v : sg.t1;
    if (t1 - t0 < 1) return;
    saveSegFix({ ...segFix, [sg.id]: { t0, t1 } });
  }
  /** Knappene for å endre lengden på et drag vises (segmentsiden og intervallsiden). Lukkes når du bytter side. */
  let editLen = $state(false);
  $effect(() => { void screenKey; editLen = false; });
  /** Eget drag som får nytt navn. */
  let renameMark = $state<Mark | null>(null);
  /** Spill av et eget drag på banen. */
  function playMark(m: Mark) { play({ id: m.id, type: 'interval', block: m.block, lapFrom: 0, lapTo: 0, t0: m.a, t1: m.b } as unknown as Segment); }
  /** Bolker uten F200 eller intervall (de ligger allerede under sine egne overskrifter). */
  /** Hele dagen til grafen på dagsiden: watt (når det finnes), fart fra sensor og fart per runde fra banen, per bolk. */
  type RawSample = NonNullable<typeof ride>['samples'][number];
  /**
   * Sykkeldata uten bane: perioder i sykkelfila utenfor bolkene på banen der du var i bevegelse (watt over 30 W eller
   * fart over 8 km/t), for eksempel oppvarming på rulla eller ute. Hull over 15 s deler periodene; kortere enn 60 s
   * tas ikke med. Klokketid i sykkelcomputerens tid (ms).
   */
  const rideOnly = $derived.by((): { startMs: number; endMs: number; samples: RawSample[] }[] => {
    if (!timing || !ride?.samples?.length) return [];
    const cov = timing.blocks.map((b, i) => {
      const st = b.startMs + offsetMs, v = views[i];
      return [st + (v?.moveStart ?? b.passings[0]) * 1000 - 5000, st + b.passings[b.passings.length - 1] * 1000 + 30000];
    });
    const runs: { startMs: number; endMs: number; samples: RawSample[] }[] = [];
    let cur: RawSample[] = [];
    const flush = () => { if (cur.length && cur[cur.length - 1].ms - cur[0].ms >= 60000) runs.push({ startMs: cur[0].ms, endMs: cur[cur.length - 1].ms, samples: cur }); cur = []; };
    for (const smp of ride.samples) {
      const moving = (smp.power ?? 0) > 30 || (smp.speed ?? 0) * 3.6 > 8;
      const covered = cov.some(([a, b]) => smp.ms >= a && smp.ms <= b);
      if (!moving || covered) { if (cur.length && smp.ms - cur[cur.length - 1].ms > 15000) flush(); if (covered) flush(); continue; }
      if (cur.length && smp.ms - cur[cur.length - 1].ms > 15000) flush();
      cur.push(smp);
    }
    flush();
    return runs;
  });
  const dayBlocks = $derived.by((): DayBlock[] => {
    if (!timing) return [];
    let n = 1;
    const track = timing.blocks.map((bl) => { const lap0 = n; n += bl.passings.length - 1; return { startMs: bl.startMs, a: bl.passings[0], b: bl.passings[bl.passings.length - 1], passings: bl.passings, lap0 }; });
    // Perioder uten bane etter bolkene (i tidtakingens klokke, så de sorteres riktig i tid)
    return [...track, ...rideOnly.map((r) => ({ startMs: r.startMs - offsetMs, a: 0, b: (r.endMs - r.startMs) / 1000, passings: [], lap0: 0, noTrack: true }))];
  });
  /** Serier for en periode uten bane: tid (s) fra periodens start. */
  const rideOnlySeries = (r: (typeof rideOnly)[number], f: (x: RawSample) => number | null) => ({ t: r.samples.map((x) => (x.ms - r.startMs) / 1000), v: r.samples.map(f) });
  /** Et drag som ligger i en periode uten bane (blokkindeksen er etter bolkene på banen). */
  const isTrackless = (sg: { block: number }) => !!timing && sg.block >= timing.blocks.length;
  /** Drag funnet i watten der det ikke er bane: intervaller og spurter, nummerert per type over hele dagen. */
  const tracklessEfforts = $derived.by((): { seg: Segment; e: PowerEffort }[] => {
    if (!timing) return [];
    const nb = timing.blocks.length, out: { seg: Segment; e: PowerEffort }[] = [];
    rideOnly.forEach((r, k) => {
      const sr = rideOnlySeries(r, (x) => x.power);
      powerEfforts(sr.t, sr.v, detection?.ftp ?? null).forEach((e, i) => out.push({ e, seg: { id: `p${k}-${i}`, type: e.kind, block: nb + k, lapFrom: 0, lapTo: -1, t0: e.t0, t1: e.t1, n: 0 } as Segment }));
    });
    let ni = 0, ns = 0;
    for (const x of out) x.seg.n = x.seg.type === 'sprint' ? ++ns : ++ni;
    return out;
  });
  /** Snitt av en serie mellom a og b (s). */
  const meanSr = (sr: { t: number[]; v: (number | null)[] }, a: number, b: number) => { let s = 0, n = 0; for (let i = 0; i < sr.t.length; i++) if (sr.t[i] >= a && sr.t[i] < b && sr.v[i] !== null) { s += sr.v[i]!; n++; } return n ? s / n : null; };
  /**
   * Intervaller uten bane i samme form som baneintervallene, med det som ikke trenger banen: watt, puls, fart fra
   * sensoren, jevnhet i watt (variasjon i 10 s-snitt) og fall fra første til siste tredjedel. Watt inn er 30–60 s inn
   * (etter akselerasjonen), ut er de siste 30 s. Ingen runder, 100 m eller CdA.
   */
  const tracklessRows = $derived.by((): IntervalRow[] => {
    if (!timing) return [];
    const nb = timing.blocks.length;
    const ints = tracklessEfforts.filter((x) => x.e.kind === 'interval');
    return ints.map((x, i) => {
      const run = rideOnly[x.seg.block - nb], a = x.seg.t0, b = x.seg.t1, d = b - a;
      const pw = rideOnlySeries(run, (q) => q.power), hr = rideOnlySeries(run, (q) => (ride?.hrSimulated ? null : q.hr)), sp = rideOnlySeries(run, (q) => (q.speed === null ? null : q.speed * 3.6));
      const tens: number[] = [];
      for (let t = a + 15; t + 10 <= b; t += 10) { const m = meanSr(pw, t, t + 10); if (m !== null) tens.push(m); }
      const avgT = tens.length ? tens.reduce((s, v) => s + v, 0) / tens.length : 0;
      const cvW = tens.length > 1 && avgT ? Math.sqrt(tens.reduce((s, v) => s + (v - avgT) ** 2, 0) / tens.length) / avgT * 100 : 0;
      const third = d / 3, w1 = meanSr(pw, a + Math.min(15, third / 2), a + third), w3 = meanSr(pw, b - third, b);
      const v1 = meanSr(sp, a + Math.min(15, third / 2), a + third), v3 = meanSr(sp, b - third, b);
      const prev = ints[i - 1];
      return {
        segment: x.seg, duration: d, laps: 0, avgW: meanSr(pw, a, b), kmh: meanSr(sp, a, b) ?? 0, lapCv: cvW,
        fadeKmh: v1 && v3 ? ((v3 - v1) / v1) * 100 : 0, fadeW: w1 && w3 ? ((w3 - w1) / w1) * 100 : null,
        avgHr: meanSr(hr, a, b), hrStart: meanSr(hr, a - 10, a), hrEnd: meanSr(hr, b - 10, b),
        wIn: meanSr(pw, a + 30, a + 60), wOut: meanSr(pw, b - 30, b),
        restBefore: prev && prev.seg.block === x.seg.block ? a - prev.seg.t1 : null,
        split100: null, measured100: false, best100: null, lapRows: [],
      };
    });
  });
  const allIntervalRows = $derived([...(intervals?.rows ?? []), ...tracklessRows]);
  /** W′bal (kJ) på et tidspunkt i en bolk (eller periode uten bane), fra beregningen over hele sykkelfila. */
  function wbalAt(block: number, t: number): number | null {
    if (!balAll || !rawRide || !timing) return null;
    const nb = timing.blocks.length;
    const ms = block < nb ? timing.blocks[block].startMs + offsetMs + t * 1000 : (rideOnly[block - nb]?.startMs ?? NaN) + t * 1000;
    const sm = rawRide.samples;
    if (!Number.isFinite(ms) || !sm.length || ms < sm[0].ms - 2000 || ms > sm[sm.length - 1].ms + 2000) return null;
    let lo = 0, hi = sm.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sm[m].ms <= ms) lo = m; else hi = m; }
    return balAll[Math.abs(sm[hi].ms - ms) < Math.abs(sm[lo].ms - ms) ? hi : lo] / 1000;
  }
  /** W′bal inn og ut for hvert intervall (kJ). */
  const wbalBySeg = $derived(Object.fromEntries(allIntervalRows.map((x) => [x.segment.id, [wbalAt(x.segment.block, x.segment.t0), wbalAt(x.segment.block, x.segment.t1)] as [number | null, number | null]])));
  /** Sammenligning for en serie uten bane: fall fra første til siste drag, uten banevurderingene. */
  function tracklessReport(rows: IntervalRow[]) {
    const f = rows[0], l = rows[rows.length - 1];
    return { rows, dropW: f?.avgW && l?.avgW ? ((l.avgW - f.avgW) / f.avgW) * 100 : null, dropKmh: f?.kmh && l?.kmh ? ((l.kmh - f.kmh) / f.kmh) * 100 : 0, checks: [] };
  }
  const dayLines = $derived.by((): DayLine[] => {
    if (!timing) return [];
    const has = (sr: { v: (number | null)[] } | undefined) => !!sr && sr.v.some((x) => x !== null);
    const none = { t: [] as number[], v: [] as (number | null)[] };
    const out: DayLine[] = [];
    const ro = rideOnly;
    if (views.some((v) => has(v.power[0])) || ro.some((r) => r.samples.some((x) => x.power !== null))) out.push({ key: 'w', label: 'Watt', axis: 'left', unit: 'W', color: COLORS.power, data: [...views.map((v) => v.power[0] ?? none), ...ro.map((r) => rideOnlySeries(r, (x) => x.power))] });
    // Fart fra sykkelcomputeren (hjul eller kadens), når den finnes; siste fartsserie er alltid rundesnittet fra tidtakingen
    if (views.some((v) => v.speed.length > 1 && has(v.speed[0])) || ro.some((r) => r.samples.some((x) => x.speed !== null && x.speed > 0))) out.push({ key: 'vs', label: 'Fart, sensor', axis: 'right', unit: 'km/t', color: COLORS.speed, data: [...views.map((v) => (v.speed.length > 1 ? v.speed[0] : none)), ...ro.map((r) => rideOnlySeries(r, (x) => (x.speed === null ? null : x.speed * 3.6)))] });
    // Fart fra banen: snitt per 100 m når tidtakingen har 100 m-passeringer (Sporthive/MyLaps), ellers per runde
    const any100 = timing.blocks.some((bl) => bl.mids?.some((m) => m !== null));
    if (timing.blocks.length) out.push({ key: 'vb', label: `Fart, bane (snitt per ${any100 ? '100 m' : 'runde'})`, axis: 'right', unit: 'km/t', color: COLORS.speed, step: true, dashed: true,
      data: timing.blocks.map((bl) => {
        const p = bl.passings, t: number[] = [], vv: (number | null)[] = [];
        const half = track.length / 2;
        for (let k = 0; k + 1 < p.length; k++) {
          const m = bl.mids?.[k] ?? null;
          if (m !== null && m > p[k] && m < p[k + 1]) {
            t.push(p[k], m); vv.push((half / (m - p[k])) * 3.6, (half / (p[k + 1] - m)) * 3.6);
          } else { t.push(p[k]); vv.push((track.length / (p[k + 1] - p[k])) * 3.6); }
        }
        t.push(p[p.length - 1]); vv.push(null);
        return { t, v: vv };
      }).concat(ro.map(() => none)) });
    // W′bal (kJ), av når grafen åpnes: bolkene på banen fra W′bal-seriene, periodene uten bane fra samme beregning
    if (balAll && rawRide) {
      const idx = new Map(rawRide.samples.map((x, i) => [x, i] as const));
      const bal = balAll;
      out.push({ key: 'wb', label: 'W′bal', axis: 'kj', unit: 'kJ', color: 'var(--status-good)', startOff: true,
        data: [...views.map((_, i) => wbalViews[i] ?? none), ...ro.map((r) => ({ t: r.samples.map((x) => (x.ms - r.startMs) / 1000), v: r.samples.map((x) => { const k = idx.get(x); return k === undefined ? null : bal[k] / 1000; }) }))] });
    }
    // Puls (ikke simulert) som egen linje med egen akse ytterst til høyre
    if (!ride?.hrSimulated && (views.some((v) => has(v.hr[0])) || ro.some((r) => r.samples.some((x) => x.hr !== null && x.hr > 0)))) out.push({ key: 'hr', label: 'Puls', axis: 'hr', unit: 'bpm', color: COLORS.hr, data: [...views.map((v) => v.hr[0] ?? none), ...ro.map((r) => rideOnlySeries(r, (x) => x.hr))] });
    return out;
  });
  const daySegs = $derived.by((): DaySeg[] => {
    const out: DaySeg[] = [];
    for (const s of efforts) {
      const kind = s.type === 'f200' ? 'f200' : s.type === 'sprint' ? 'sprint' : 'interval';
      const go = s.type === 'f200' ? () => nav(`#/f200/${encodeURIComponent(s.id)}`)
        : s.type === 'sprint' ? () => play(s)
        : () => nav(`#/intervall/${encodeURIComponent(s.id)}`);
      const lab = segmentLabel(s);
      const row = kind === 'interval' ? intervals?.rows.find((x) => x.segment.id === s.id) : undefined;
      out.push({ id: s.id, block: s.block, t0: s.t0, t1: s.t1, label: lab, kind, go, note: row ? inOut(row) : undefined, noteTop: row ? hrInOut(row) : undefined });
    }
    for (const x of tracklessEfforts) {
      const row = x.e.kind === 'interval' ? tracklessRows.find((y) => y.segment.id === x.seg.id) : undefined;
      if (row) out.push({ id: x.seg.id, block: x.seg.block, t0: x.seg.t0, t1: x.seg.t1, label: segmentLabel(x.seg), kind: 'interval', note: inOut(row), noteTop: hrInOut(row), go: () => nav(`#/intervall/${encodeURIComponent(x.seg.id)}`) });
      else if (x.e.kind === 'sprint') out.push({ id: x.seg.id, block: x.seg.block, t0: x.seg.t0, t1: x.seg.t1, label: segmentLabel(x.seg), kind: 'sprint', note: x.e.best.s5 ? `5 s ${x.e.best.s5} W` : undefined, noteTop: [x.e.best.s10 ? `10 s ${x.e.best.s10}` : '', x.e.best.s20 ? `20 s ${x.e.best.s20} W` : ''].filter(Boolean).join(' · ') || undefined, go: () => {} });
    }
    for (const t of detection?.tts ?? []) out.push({ id: t.id, block: t.block, t0: t.ts, t1: t.tf, label: t.event, kind: 'tt', go: () => nav(`#/tempo/${encodeURIComponent(t.id)}`) });
    for (const i of otherBlocks) {
      const p = timing!.blocks[i].passings;
      out.push({ id: `rolig${i}`, block: i, t0: p[0], t1: p[p.length - 1], label: 'Rolig', kind: 'other', go: () => playBlock(i) });
    }
    for (const m of ownMarks) out.push({ id: m.id, block: m.block, t0: m.a, t1: m.b, label: m.label || 'Drag', kind: 'own', go: () => nav(`#/merket/${encodeURIComponent(m.id)}`) });
    return out;
  });
  const otherBlocks = $derived(timing ? timing.blocks.map((_, i) => i).filter((i) => !blockTypes(i).some((t) => t === 'f200' || t === 'interval' || t === 'tempo') && !detection?.tts.some((t) => t.block === i)) : []);
  const curF200 = $derived(screen.name === 'f200' ? f200s.find((x) => x.segment.id === screen.id) ?? null : null);
  const curTT = $derived(screen.name === 'tt' ? detection?.tts.find((x) => x.id === screen.id) ?? null : null);
  const curInterval = $derived(screen.name === 'interval' ? allIntervalRows.find((x) => x.segment.id === screen.id) ?? null : null);
  const barTitle = $derived(
    screen.name === 'found' || screen.name === 'cda' ? (dayStartMs ? dayName(dayStartMs) : '')
    : screen.name === 'cat' && screen.cat === 'f200' ? (dayStartMs ? dayName(dayStartMs) : 'F200')
    : screen.name === 'cat' ? CAT_TITLE[screen.cat]
    : screen.name === 'mark' ? (dayStartMs ? dayName(dayStartMs) : 'Drag')
    : screen.name === 'f200' ? (dayStartMs ? dayName(dayStartMs) : 'F200')
    : screen.name === 'interval' || screen.name === 'series' ? (dayStartMs ? dayName(dayStartMs) : 'Intervall')
    : screen.name === 'tt' ? (curTT?.event ?? 'Tempoløp')
    : screen.name === 'play' ? `Avspilling · ${block ? fmtClock(block.startMs) : ''}`
    : screen.name === 'settings' ? 'Innstillinger'
    : screen.name === 'favs' ? 'Favoritter'
    : screen.name === 'cal' ? 'Kalender'
    : screen.name === 'report' ? 'Rapport'
    : screen.name === 'profile' ? 'Din profil'
    : screen.name === 'model' ? 'Modellen' : '',
  );
  const curMark = $derived(screen.name === 'mark' ? ownMarks.find((x) => x.id === screen.id) ?? null : null);
  const barSub = $derived(
    screen.name === 'f200' && curF200 ? fmtClock(timing!.blocks[curF200.segment.block].startMs + curF200.segment.t0 * 1000)
    : screen.name === 'interval' && curInterval && dayBlocks[curInterval.segment.block] ? `${fmtClock(dayBlocks[curInterval.segment.block].startMs + curInterval.segment.t0 * 1000)}–${fmtClock(dayBlocks[curInterval.segment.block].startMs + curInterval.segment.t1 * 1000)}`
    : screen.name === 'series' && curSeries ? (() => { const f = curSeries.rows[0].segment, l = curSeries.rows[curSeries.rows.length - 1].segment; return `${fmtClock((dayBlocks[f.block]?.startMs ?? 0) + f.t0 * 1000)}–${fmtClock((dayBlocks[l.block]?.startMs ?? 0) + l.t1 * 1000)}`; })()
    : screen.name === 'mark' && curMark && timing ? `${fmtClock(timing.blocks[curMark.block].startMs + curMark.a * 1000)}–${fmtClock(timing.blocks[curMark.block].startMs + curMark.b * 1000)}`
    : '',
  );
</script>

{#snippet findIcon(kind: 'loss' | 'good')}
  <span class="ficon {kind}" aria-hidden="true">
    {#if kind === 'good'}
      <svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 3.2l2.6 5.5 6 .7-4.4 4.1 1.1 6-5.3-3-5.3 3 1.1-6-4.4-4.1 6-.7z" /></svg>
    {:else}
      <svg viewBox="0 0 24 24" width="20" height="20"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z" /></svg>
    {/if}
  </span>
{/snippet}

{#snippet stanceNote(list: Stance[], sid: string | null, ok: boolean)}
  {@const open = () => (sid ? inSession(sid, () => nav('#/cda')) : nav('#/cda'))}
  {@const multi = new Set(list.map((x) => x.block)).size > 1}
  <aside class="cfg" aria-label="Godt grunnlag for CdA-utregning">
    <span class="cfgi" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg></span>
    <div class="cfgb">
      <p class="cfgh"><b>Godt grunnlag for CdA-utregning</b><AeroBadge verified={!!crrSrc} text={aeroTip} /></p>
      <ul class="cfgc">
        {#each list as st, k (k)}
          <li><button class="lnk" onclick={open}>CdA {nb2(st.cda)} · {multi ? `bolk ${st.block + 1}, ` : ''}{st.from === st.to ? `runde ${st.from}` : `runde ${st.from}–${st.to}`}</button></li>
        {/each}
      </ul>
      {#if ok}<button class="cfgl" onclick={() => nav('#/profil')}>Brukes i profilen ›</button>{/if}
    </div>
  </aside>
{/snippet}

{#snippet viewTools()}
  <div class="seg">
    <button class:sel={!mode3d} aria-pressed={!mode3d} onclick={() => (mode3d = false)}>2D</button>
    <button class:sel={mode3d} aria-pressed={mode3d} onclick={() => (mode3d = true)}>3D</button>
  </div>
  <div class="layers">
    <button class="layerbtn" class:sel={layersOpen} aria-expanded={layersOpen} onclick={() => (layersOpen = !layersOpen)}>I banen <span aria-hidden="true">▾</span></button>
    {#if layersOpen}
      <button class="lscrim" aria-label="Lukk" onclick={() => (layersOpen = false)}></button>
      <div class="lmenu" role="group" aria-label="Vis i banen" use:inView>
        {#if marksAll}<p class="lctx">Gjelder {marksF200 ? segmentLabel(marksF200.segment) : marksCtx?.label ?? ''}</p>{/if}
        {#if hasGhost}<label><input type="checkbox" bind:checked={ghostOn} /><span class="lk ghostk"></span>Ideell (spøkelse)<small></small></label>{/if}
        {#if marksAll?.best5}<label><input type="checkbox" bind:checked={showMk.s5} /><span class="lk m5"></span>Beste 5 s<small>{Math.round(marksAll.best5.w)} W</small></label>{/if}
        {#if marksAll?.best10}<label><input type="checkbox" bind:checked={showMk.s10} /><span class="lk m10"></span>Beste 10 s<small>{Math.round(marksAll.best10.w)} W</small></label>{/if}
        {#if !hasGhost && !marksAll}<p class="lnone">Ingen watt eller fart fra sykkelcomputeren her, så det er ingenting å merke i banen.</p>{/if}
        {#if marksAll?.peak}<label><input type="checkbox" bind:checked={showMk.peak} /><span class="lk bolt">⚡</span>Toppwatt<small>{Math.round(marksAll.peak.w)} W</small></label>{/if}
        {#if marksAll?.top}<label><input type="checkbox" bind:checked={showMk.top} /><span class="lk topk">»</span>Toppfart<small>{nb2(marksAll.top.kmh, 1)} km/t</small></label>{/if}
      </div>
    {/if}
  </div>
{/snippet}

{#snippet dragNote(t: DragTest)}
  {@const yes = ttMarks[t.id] === 'yes'}
  <aside class="cfg" aria-label="CdA- og rullemotstandstest oppdaget">
    <span class="cfgi" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><circle cx="6" cy="17" r="3.5" /><circle cx="18" cy="17" r="3.5" /><path d="M3 8h7M5 5h7M7 11h5" /></svg></span>
    <div class="cfgb">
      <p class="cfgh"><b>CdA- og rullemotstandstest oppdaget.</b> {t.blocks.length} jevne drag i ulik fart. Var stillingen den samme i alle, kan luftmotstand og rullemotstand skilles.</p>
      <ul>
        {#each t.blocks as b, k (k)}
          <li><span class="cfgr">Runde {b.from}–{b.to}</span><b>{nb2(b.kmh, 1)} km/t</b><span class="cfgs">{b.w} W · {b.laps} runder</span></li>
        {/each}
      </ul>
      <p class="cfgh">Resultat: <b>CdA {nb2(t.cda, 3)}</b> og <b>Crr {crrTxt(t.crr)}</b>. Dragene passer innen {Math.max(1, Math.round(t.maxErrW))} W.</p>
      <label class="ttsw inl">
        <input type="checkbox" role="switch" checked={yes} onchange={(e) => markDrag(t, (e.currentTarget as HTMLInputElement).checked)} />
        <span class="sw" aria-hidden="true"><i></i></span><span class="swl">{yes ? 'Bekreftet: Crr fra testen brukes i alle beregninger' : 'Bekreft: samme stilling i alle dragene'}</span>
      </label>
    </div>
  </aside>
{/snippet}

{#snippet insightBody()}
  <div class="insight">
    <button class="upl" onclick={() => nav('#/last-opp')}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" /></svg>
      <span>Last opp treningsdata</span>
    </button>
    {#if testsDue.length}
      <p class="tdue">{testsDue.map((x) => x.state === 'ute' ? `${x.t.name.split(' (')[0]} gikk ut ${new Date(x.until!).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })}` : `${x.t.name.split(' (')[0]} går ut om ${x.left} ${x.left === 1 ? 'dag' : 'dager'}`).join(' · ')} · <button class="lnk" onclick={() => { void loadProfile(); nav('#/profil'); }}>Tester ›</button></p>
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
      {#if favs.length}{@render favTable()}{/if}
      {#if favSeries.length}<h2 class="favh">Intervallserier</h2>{@render favSeriesTable()}{/if}
      {#if favAny.length}{@render favAnyList()}{/if}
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
        {#if d.rows}
          {#if d.rows.length}
            <ul class="fcards">{#each d.rows as r (r.sid + r.id)}{@render fcard(r, '')}{/each}</ul>
          {:else}<p class="gnone">Ingen F200 eller intervaller med noe å si.</p>{/if}
          {#if d.live}
            {#if dragNow}{@render dragNote(dragNow)}{/if}
            {#if stancesNow.length}{@render stanceNote(stancesNow, null, ttMarks.cda === 'yes')}{/if}
            {#if sensorGaps.length}
              <aside class="cfg" aria-label="Bolker uten sensordata">
                <span class="cfgi" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M2 12h4l3-7 4 14 3-7h6" /><path d="M3 3l18 18" /></svg></span>
                <div class="cfgb">
                  {#each sensorGaps as g, k (k)}
                    {@const which = g.from === g.to ? `Bolk ${g.from}` : `Bolk ${g.from}–${g.to}`}
                    <p class="cfgh">{#if g.kind === 'tom'}<b>Ingen sensordata i {which.toLowerCase()} ({clock(g.t0)}–{clock(g.t1)}).</b> Verken watt, kadens eller puls, selv om sykkelcomputeren logget. Var den med på sykkelen, eller mistet den sensorene? Bolkene får bare rundetider.{:else}<b>{which} ({clock(g.t0)}–{clock(g.t1)}) har ikke korresponderende sykkeldata.</b> Viser kun rundetider fra banen.{/if}</p>
                  {/each}
                </div>
              </aside>
            {/if}
            {#if rawRide && !rawRide.lapPresses.length && timing?.blocks.length}
              <aside class="cfg" aria-label="Synkronisering uten lap-trykk">
                <span class="cfgi" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 2h6" /></svg></span>
                <div class="cfgb">
                  <p class="cfgh"><b>Ingen lap-trykk i sykkeldataene.</b> Tiden er i stedet justert mot klokka og farten{align ? ` (forskyvning ${sign(align.offsetMs)} s, sannsynlig ${sign(align.rangeMs[0])} til ${sign(align.rangeMs[1])} s)`.replace(/(\d)\.(\d)/g, '$1,$2') : ''}. Det er vanligvis bra nok, men trykk lap ved passering av start/mål neste gang for sikrere synkronisering.</p>
                  <button class="cfgl" onclick={() => nav('#/innstillinger')}>Sjekk synkroniseringen ›</button>
                </div>
              </aside>
            {/if}
          {:else if d.stances.length}{@render stanceNote(d.stances, d.sid, !!sessions.find((x) => x.id === d.sid)?.summary?.cdaOk)}{/if}
        {:else}
          <button class="fco fpend" disabled={analyzingN > 0} onclick={() => analyzeMissing()}><small>{d.noTrack ? 'Sykkeldata uten bane' : `${d.nLaps} runder, ${d.hasRide ? 'banedata og sykkeldata' : 'banedata med kun rundetider'}`}. Ikke analysert med denne versjonen ennå.</small><span class="fpgo">{analyzingN > 0 ? `Analyserer (${analyzingN} igjen)` : 'Analyser ›'}</span></button>
        {/if}
      {/each}
    {/if}

    <p class="ifoot">Resultat → mulig: for F200 er det tiden minus det modellen mener kunne vært spart. For intervaller er tapet tiden som gikk da farten falt mot slutten, mot farten i første del (første runde, akselerasjonen, regnes ikke med). Tidene er anslag fra en modell av deg, sykkelen og banen. Bruk dem til å se hva som betyr mest, ikke som fasit.</p>
  </div>
{/snippet}

{#snippet favAnyList()}
  {#each [['tt', 'Tempoløp'], ['drag', 'Drag'], ['own', 'Egne drag'], ['ritt', 'Ritt']] as [k, title] (k)}
    {@const list = favAny.filter((f) => f.kind === k).sort((a, b) => b.dayMs - a.dayMs)}
    {#if list.length}
      <h2 class="favh">{title}</h2>
      <ul class="favany">
        {#each list as f (f.sid + f.id)}<li><button class="lnk" onclick={() => inSession(f.sid, () => nav(f.href))}>{f.label}</button><span>{f.now}</span><small>{dayName(f.dayMs)}</small></li>{/each}
      </ul>
    {/if}
  {/each}
{/snippet}

{#snippet favPage()}
  <div class="hub own">
    <div class="hubtop"><h1 class="hubh">Favoritter</h1></div>
    {#if favSeries.length}
      <h2 class="favh">Intervallserier</h2>
      {@render favSeriesTable()}
    {/if}
    {#if favAny.length}{@render favAnyList()}{/if}
    {#if favs.length}
      <h2 class="favh">F200</h2>
      <div class="kpis">
        <div><span>F200</span><b>{favs.length}</b><small>{new Set(favs.map((f) => f.sid)).size} {new Set(favs.map((f) => f.sid)).size === 1 ? 'dag' : 'dager'}</small></div>
        <div><span>Beste tid</span><b>{fmtLap(Math.min(...favs.map((f) => f.lapTime)))}</b><small>s</small></div>
        {#if favs.some((f) => f.score !== null)}<div><span>Beste utførelse</span><b>{Math.max(...favs.map((f) => f.score ?? 0))}</b><small>% av ideell innsats</small></div>{/if}
      </div>
      <FavCompare {favs} dayLabel={dayName} />
      {@render favTable()}
    {/if}
  </div>
{/snippet}

{#snippet note(id: string)}
  <label class="notes"><span>Notater</span><textarea rows="2" value={notes[`${curSid}|${id}`] ?? ''} oninput={(e) => setNote(id, (e.currentTarget as HTMLTextAreaElement).value)}></textarea></label>
{/snippet}

{#snippet star(on: boolean, toggle: () => void)}
  <button class="hubbtn fav" class:on={on} onclick={toggle} aria-pressed={on} aria-label="Favoritt" title={on ? 'Fjern som favoritt' : 'Marker som favoritt'}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg></button>
{/snippet}

{#snippet whereTag(w: Where)}
  <span class="wtag" title={w.kind === 'track' ? 'Bane' : w.kind === 'indoor' ? 'Inne' : 'Ute'}>
    {#if w.kind === 'track'}
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="6" /><rect x="5" y="8.8" width="14" height="6.4" rx="3.2" class="in" /></svg>
    {:else if w.kind === 'indoor'}
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="10" r="6.5" /><circle cx="12" cy="10" r="1.6" class="dot" /><path d="M6 21h12M8.5 21l2-4.5M15.5 21l-2-4.5" /></svg>
    {:else}
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 21s-6.5-6.1-6.5-11A6.5 6.5 0 0 1 18.5 10c0 4.9-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></svg>
    {/if}
    {w.label}
  </span>
{/snippet}

{#snippet calPage()}
  <div class="hub own">
    <Calendar days={onlyTrack ? calDays.filter((x) => x.kind === 'track') : calDays} onopen={(sid) => inSession(sid, () => nav('#/funnet'))} />
  </div>
{/snippet}

{#snippet favSeriesTable()}
  <div class="tw">
    <table>
      <thead><tr><th>Dag</th><th>Serie</th><th>Bane</th><th>Snittwatt</th><th>Siste mot første</th><th>Watt inn → ut</th><th>Puls inn → ut</th><th></th></tr></thead>
      <tbody>
        {#each [...favSeries].sort((a, b) => b.dayMs - a.dayMs) as f (favSeriesKey(f))}
          {@const wi = f.rows.map((x) => x.wIn).filter((x): x is number => x !== null)}
          {@const wo = f.rows.map((x) => x.wOut).filter((x): x is number => x !== null)}
          {@const hi = f.rows.map((x) => x.hrIn).filter((x): x is number => x !== null)}
          {@const ho = f.rows.map((x) => x.hrOut).filter((x): x is number => x !== null)}
          {@const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)}
          <tr onclick={() => inSession(f.sid, () => nav(`#/serie/${encodeURIComponent(f.seriesId)}`))}>
            <td>{dayName(f.dayMs)}</td><td>{f.label}</td><td>{whereMap[f.sid]?.label ?? (f.noTrack ? NO_TRACK : 'Asker')}</td>
            <td>{f.avgW !== null ? Math.round(f.avgW) : '–'}</td>
            <td>{f.dropW !== null ? `${f.dropW >= 0 ? '+' : '−'}${Math.abs(f.dropW).toFixed(1)} %` : '–'}</td>
            <td>{avg(wi) ?? '–'} → {avg(wo) ?? '–'}</td><td>{avg(hi) ?? '–'} → {avg(ho) ?? '–'}</td>
            <td class="favc"><button class="favb on" onclick={(e) => { e.stopPropagation(); favSerDel = f; }} aria-label="Fjern som favoritt" title="Fjern som favoritt"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg></button></td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

{#snippet favTable()}
<div class="tw">
  <table>
    <thead><tr><th>Dag</th><th>F200</th><th>Tid</th><th>km/t</th><th>Utførelse</th><th>Toppfart</th><th>Toppwatt</th><th>Gir</th><th></th></tr></thead>
    <tbody>
      {#each [...favs].sort((a, b) => a.lapTime - b.lapTime) as f (favKey(f))}
        <tr class:cur={f.sid === curSid} onclick={() => inSession(f.sid, () => nav(`#/f200/${encodeURIComponent(f.segId)}`))}>
          <td>{dayName(f.dayMs)}</td><td>{f.label}</td><td>{fmtLap(f.lapTime)}</td><td>{f.kmh.toFixed(1)}</td>
          <td>{f.score ?? '–'}{f.score !== null ? ' %' : ''}</td><td>{f.topKmh?.toFixed(1) ?? '–'}</td><td>{f.peakW !== null ? Math.round(f.peakW) : '–'}</td>
          <td>{f.teeth ?? (f.gearInches ? `${f.gearInches.toFixed(1)} in` : '–')}</td>
          <td class="favc"><button class="favb on" onclick={(e) => { e.stopPropagation(); favDel = f; }} aria-label="Fjern som favoritt" title="Fjern som favoritt"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg></button></td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
{/snippet}

{#snippet fcard(r: MultiRow, sub: string)}
  {#if r.group}
  <li class="fcard">
    <div class="fco fser">
      <button class="fserh" onclick={() => inSession(r.sid, () => nav(r.href))}>
        <span class="fct"><b>{r.label}</b><span class="fcres">{r.now}</span></span>
        <small>{sub ? `${sub} · ` : ''}{r.group.texts.join(' ')}</small>
      </button>
      {#if r.group.tally.length}
        <ul class="ftally">
          {#each r.group.tally as ph (ph.key)}
            <li><span class="tl">{ph.label}</span><span class="tb"><i style:width="{(100 * ph.count) / r.group.n}%"></i></span><span class="tc">{ph.count} av {r.group.n} · {nb2(ph.meanLoss)} s</span></li>
          {/each}
        </ul>
      {/if}
    </div>
  </li>
  {:else if r.sub?.length}
  <li class="fcard">
    <div class="fco fser">
      <button class="fserh" onclick={() => inSession(r.sid, () => nav(r.href))}>
        <span class="fct"><b>{r.label}</b>{#if r.href.startsWith('#/serie/') && favSeries.some((f) => f.sid === r.sid && `#/serie/${encodeURIComponent(f.seriesId)}` === r.href)}<svg class="fstar" viewBox="0 0 24 24" width="15" height="15" aria-label="Favoritt"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>{/if}<span class="fcres">{r.now}</span></span>
        <small>{sub ? `${sub} · ` : ''}{r.finding}</small>
      </button>
      <ol class="freps">
        {#each r.sub as x (x.id)}
          <li><button class:low={x.low} onclick={() => inSession(r.sid, () => nav(x.href))}>
            <span class="rn">{x.n}</span><span class="rw">{x.w === null ? '–' : Math.round(x.w)} W</span><span class="rk">{nb2(x.kmh, 1)} km/t</span>{#if x.hr !== null}<span class="rh">{Math.round(x.hr)} bpm</span>{/if}<span class="rnote">{x.note}</span><span class="rgo" aria-hidden="true">›</span>
          </button></li>
        {/each}
      </ol>
    </div>
  </li>
  {:else}
  <li class="fcard">
    <button class="fco" onclick={() => inSession(r.sid, () => nav(r.href))}>
      <span class="fct"><b>{r.label.startsWith(r.type) ? r.label : `${r.type} · ${r.label}`}</b>{#if (r.kind === 'f200' && favs.some((f) => f.sid === r.sid && f.segId === r.id)) || isFavAny(r.id, r.sid)}<svg class="fstar" viewBox="0 0 24 24" width="15" height="15" aria-label="Favoritt"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>{/if}{#if notes[`${r.sid}|${r.id}`]}<svg class="fnote" viewBox="0 0 24 24" width="14" height="14" role="img" aria-label="Notat"><title>{notes[`${r.sid}|${r.id}`]}</title><path d="M6 3.5h9l3.5 3.5v13.5H6z M15 3.5V7h3.5 M8.5 11h7 M8.5 14.5h7 M8.5 18h4" /></svg>{/if}{#if r.best}<i class="sbest">Best</i>{/if}<span class="fcres">{r.now}{#if r.potential}<i>&nbsp;→ {r.potential}</i>{/if}</span></span>
      <small>{sub ? `${sub} · ` : ''}{r.finding}</small>
      {#if r.cause}
        {@const alts = (r.causeAlt ?? []).filter((c) => c !== r.cause && (c === 'krefter') !== (r.cause === 'krefter'))}
        <span class="fccause"><CauseTag cause={r.cause} />{#if alts.length}<span class="fcor">eller</span><CauseTag cause={alts[0]} /><span class="fcunc" title="Synken mellom sykkelcomputer og tidtaking er usikker med ca ±1 s. Med synken flyttet ±0,5 s havner det største tapet i en annen fase.">avhenger av synken</span>{/if}</span>
      {/if}
      {#if r.hrNote}<span class="fchr"><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M8 13.5s-5.5-3.3-5.5-7.2A3 3 0 0 1 8 4.6a3 3 0 0 1 5.5 1.7C13.5 10.2 8 13.5 8 13.5z" /></svg>{r.hrNote}</span>{/if}
    </button>
    {#if r.kind === 'tt'}
      {@const yes = ttYes(r.sid, r.id)}
      <label class="ttsw" title={yes ? 'Bekreftet' : 'Bekreft at dette var et tempoløp'}>
        <input type="checkbox" role="switch" checked={yes} onchange={(e) => { const on = (e.currentTarget as HTMLInputElement).checked; void inSession(r.sid, () => markTT(r.id, on ? 'yes' : null), true); }} />
        <span class="sw" aria-hidden="true"><i></i></span><span class="swl">{yes ? 'Bekreftet' : 'Bekreft'}</span>
      </label>
    {/if}
    {#if r.focusId}
      <button class="fcs" onclick={() => inSession(r.sid, () => { const f = findings.find((x) => x.id === r.focusId) ?? f200s.flatMap(reportFindings).find((x) => x.id === r.focusId); if (f) showMe(f); })} aria-label="Vis meg hvor på banen" title="Vis meg hvor"><span class="pc"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8.5 5.2v13.6L19 12z" /></svg></span></button>
    {/if}
  </li>
  {/if}
{/snippet}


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

{#snippet modelBody()}
  <div class="hub own">
    <ModelPage cards={modelCards} events={modelEvents} versions={modelVersions} current={MODEL_VERSION} onopen={(sid) => inSession(sid, () => nav('#/funnet'))} />
  </div>
{/snippet}

{#snippet profileBody()}
  {@const nTrack = profIn.filter((x) => x.summary.kind === 'track').length}
  {@const nIn = profIn.filter((x) => x.summary.kind === 'indoor').length}
  {@const latestFtp = [...profIn].filter((x) => x.summary.ftpFile).sort((a, b) => b.summary.startMs - a.summary.startMs)[0]}
  {@const sprintCda = profIn.flatMap((x) => x.summary.f200.filter((f) => f.cdA).map((f) => ({ ...f, from: x }))).sort((a, b) => b.from.summary.startMs - a.from.summary.startMs)}
  {@const ftpNow = ftpSet ?? latestFtp?.summary.ftpFile ?? cpFit?.cp ?? null}
  {@const wpNow = wSizeSet !== null ? wSizeSet : cpFit ? cpFit.wPrime / 1000 : null}
  {@const pt = (c: typeof curveTrack) => Object.fromEntries(Object.entries(c).map(([d, x]) => [d, { w: x.w, day: x.from.day, sid: x.from.sid }]))}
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
      <ul class="fcards">{@render pcard('Sprintstilling (F200)', `CdA ${nb2(sprintCda[0].cdA!)}`, 'data', `${sprintCda[0].label}, ${sprintCda[0].from.day}. Tilpasset så watten gir tiden på 200 m.`, sprintCda[0].from.sid)}</ul>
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
            {#if sessions.length}<button class="ptk" onclick={() => (testPick = x.t.id)}>Koble til trening</button>{/if}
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
{/snippet}

{#snippet settingsBody()}
  <section class="settings">
    {#if timing}
      <div class="sfiles">
        <div>
          <p><b>Banedata</b> {timing.name} · {timing.blocks.length} bolker, {timing.blocks.reduce((a, b) => a + b.lapTimes.length, 0)} runder</p>
          {#if rawRide}<p><b>Sykkeldata</b> {rawRide.name} · {rawRide.speedSource === 'wheel' ? 'hjulfart' : rawRide.speedSource === 'cadence' ? 'fart fra kadens' : 'ingen fart'}{ride?.hrSimulated ? ', puls simulert' : ''}</p>{/if}
        </div>
        <div class="sbtns">
          <button class="btn-primary" onclick={() => nav('#/last-opp')}>Last opp treningsdata</button>
          <button onclick={downloadReport} title="Markdown-fil med analyse og rådata, for å dele med Claude">Last ned rapport</button>
        </div>
      </div>
    {:else}
      <p class="sintro">Rytter og sykkel huskes på denne enheten og brukes i alle analyser. Det som hentes fra treningen (FTP fra fila, W′-anslag, utveksling og synkronisering) kommer når filene er lastet inn.</p>
    {/if}

    <h2 class="sh">Rytter</h2>
    <div class="srow2">
      <div class="sdesc"><h3>Vekt</h3><p>Sammen med sykkelen {(riderKgSet + bikeKg).toFixed(1).replace('.', ',')} kg i fysikkmodellen. Ny vekt gjelder fra i dag; tidligere treninger beholder vekten de ble kjørt med.</p>
        {#if weightLog.length > 1}
          <ul class="wlog">
            {#each weightLog as e, k (k)}
              <li><b>{nb2(e.kg, 1)} kg</b><span>{e.ms ? `fra ${new Date(e.ms).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'før det'}</span>{#if k > 0}<button class="wdel" aria-label="Fjern" title="Fjern denne endringen" onclick={() => { const next = weightLog.filter((_, i) => i !== k); weightLog = next; saveWeights(next); riderKgSet = next[next.length - 1].kg; }}>×</button>{/if}</li>
            {/each}
          </ul>
        {/if}
      </div>
      <div class="sctl"><WeightDial bind:value={riderKgSet} min={40} max={150} step={0.5} digits={1} deg={2.5} major={2} labelEvery={10} label="Rytterens vekt" /></div>
    </div>
    <div class="srow2">
      <div class="sdesc">
        <h3>FTP</h3>
        <p>{ftpSet !== null ? 'Satt av deg.' : !rawRide ? 'Hentes fra FIT-fila eller anslås fra treningen.' : ride?.ftp ? 'Fra FIT-fila.' : 'Anslått fra beste 5 min.'} Terskelen for W′ og for vurderingen av tilløpet.</p>
        {#if ftpSet !== null}<button class="link" onclick={() => (ftpSet = null)}>Bruk {ride?.ftp ? 'fila' : 'anslaget'} ({ftpAuto ?? '–'} W)</button>{/if}
      </div>
      <div class="sctl"><Wheel bind:value={() => detection?.ftp ?? ftpAuto ?? ftpSet ?? 250, (v) => { if (v !== (detection?.ftp ?? ftpAuto)) ftpSet = v; }} min={150} max={500} step={5} unit="W" label="FTP" /></div>
    </div>
    <div class="srow2">
      <div class="sdesc">
        <h3>W′ (anaerob kapasitet)</h3>
        <p>{wSizeSet === null ? 'Anslått fra treningen og FTP' : 'Satt av deg'}. Henger sammen med FTP: lavere FTP gir større W′.{#if rawRide && wSizeSet === null}{' '}Treningen krever minst {wMinKj?.toFixed(1).replace('.', ',') ?? '–'} kJ, aldri under 20.{/if} Typisk 15–30 kJ for sprintere.</p>
        {#if wSizeSet !== null}<button class="link" onclick={() => (wSizeSet = null)}>Anslå fra treningen</button>{/if}
      </div>
      <div class="sctl"><Wheel bind:value={() => wSizeKj, (v) => { if (v !== wSizeKj) wSizeSet = v; }} min={5} max={60} step={0.5} digits={1} unit="kJ" label="W′ i kJ" /></div>
    </div>
    <div class="srow2">
      <div class="sdesc"><h3>Maks puls</h3><p>{maxHrSet === null ? 'Ikke satt.' : 'Satt av deg.'} Fila har bare høyeste puls i treningen{sessionMaxHr ? ` (${sessionMaxHr})` : ''}. Brukes til puls i prosent av maks.</p></div>
      <div class="sctl"><Wheel bind:value={() => maxHrSet ?? sessionMaxHr ?? 190, (v) => (maxHrSet = v)} min={140} max={220} unit="bpm" label="Maks puls" /></div>
    </div>
    <div class="srow2">
      <div class="sdesc">
        <h3>Beste kadens for sprintwatt</h3>
        <p>Der du har mest sprintwatt. Høyeste kadens i en full spurt på vanlig gir er et greit utgangspunkt; beste ligger gjerne litt under.</p>
        {#if cadFit}<p class="sfine">Treningen: topp ca {Math.round(cadFit.peak)} W ved {cadFit.cadOpt} rpm.</p>{/if}
      </div>
      <div class="sctl"><Wheel bind:value={cadOptSet} min={90} max={150} unit="rpm" label="Beste kadens" /></div>
    </div>

    <h2 class="sh">Sykkel</h2>
    <div class="srow2">
      <div class="sdesc"><h3>Vekt</h3><p>Sykkelen alene.</p></div>
      <div class="sctl"><WeightDial bind:value={bikeKg} min={4} max={20} step={0.1} digits={1} deg={2.5} major={5} labelEvery={10} label="Sykkelens vekt" /></div>
    </div>
    <div class="srow2">
      <div class="sdesc"><h3>Klinge</h3><p>Antall tenner foran. Tannhjulet bak finner appen selv i hver bolk.</p></div>
      <div class="sctl"><Wheel bind:value={chainring} min={40} max={77} unit="T" label="Klinge" /></div>
    </div>
    <div class="srow2">
      <div class="sdesc"><h3>Hjulomkrets</h3><p>Mål den med en rulletest: sett et merke på dekket og gulvet, sitt på sykkelen med vanlig trykk i dekket, og trill nøyaktig én omdreining rett fram. Avstanden mellom merkene er omkretsen. Typisk 2070–2136 mm. 1 % feil gir ca 2 m feil per runde.</p></div>
      <div class="sctl"><Wheel bind:value={circMm} min={2000} max={2200} unit="mm" label="Hjulomkrets" /></div>
    </div>
    {#if gears}
      <div class="sgears">
        <h3>Utveksling i treningen</h3>
        <p class="sfine">{gearSet ? 'Fart regnes fra kadens × klinge/tannhjul × hjulomkrets. Rundetidene brukes bare til å finne tannhjulet i hver bolk, så farten og distansen per runde er det du faktisk kjørte, uansett linje i banen.' : 'Sett klinge og målt hjulomkrets over. Til da regnes utvekslingen fra de raskeste rundene, som om de ble kjørt på svart strek. Ligger du på rød i dem, blir fart og distanse ca 2 % for lave.'}</p>
        {#if gears.some((g) => g.mismatch)}<p class="swarn">Klinge og omkrets passer ikke med rundene i {gears.filter((g) => g.mismatch).map((g) => `bolk ${g.index + 1}`).join(', ')}: de raskeste rundene ville blitt kortere enn svart strek eller urimelig lange. Sjekk klinge og omkrets. Rundene brukes der i stedet.</p>{/if}
        <table>
          <tbody>
            {#each gears as g}
              {@const c = g.cog ?? Math.round(cogOf(g.mpr))}
              <tr><td>Bolk {g.index + 1}</td><td>{chainring}/{c}</td><td>{gearInches(g.mpr).toFixed(1).replace('.', ',')} in</td><td>{g.mpr.toFixed(3).replace('.', ',')} m/tråkk</td><td class="sfine">{g.source === 'oppsett' ? 'fra oppsettet' : g.source === 'nærmeste' ? 'fra nærmeste bolk' : `fra ${g.source === 'hjul' ? 'hjulsensoren' : 'de raskeste rundene'}`}</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}

    <h2 class="sh">Visning</h2>
    <div class="srow2">
      <div class="sdesc"><h3>Animasjon under analysen</h3></div>
      <div class="sctl ldv">
        {#each [['a', 'Gjennomsiktig'], ['b', 'Litt mørkere'], ['c', 'Mørkere og uskarp']] as [v, t] (v)}<button class:on={loaderVar === v} onclick={() => setLoaderVar(v as 'a' | 'b' | 'c')}>{t}</button>{/each}
      </div>
    </div>

    {#if rawRide}
      <h2 class="sh">Synkronisering</h2>
      <div class="srow2">
        <div class="sdesc">
          <h3>Tidsforskyvning, sykkelcomputer</h3>
          <p>{align ? `${alignNote}. Sannsynlig ${sign(align.rangeMs[0])} til ${sign(align.rangeMs[1])} s.` : alignNote || 'Hvor mye sykkeldataene skal flyttes for å stemme med tidtakingen.'}</p>
          <button class="link" onclick={runAlign}>Finn automatisk</button>
        </div>
        <div class="sctl">
          <Detent items={OFFSETS} value={Math.round(offsetMs / 100) / 10} onChange={(v: number) => (offsetMs = Math.round(v * 1000))} visibleCount={3} itemHeight={34} width={150} label="Tidsforskyvning i sekunder" preset="snappy">
            {#snippet item(v: number, { selected })}<span class="dn" class:sel={selected}>{v >= 0 ? '+' : '−'}{Math.abs(v).toFixed(1)} s</span>{/snippet}
          </Detent>
        </div>
      </div>
    {/if}
  </section>
{/snippet}

<svelte:window onkeydown={onKey} />
{#if loading}<Loader label={loading?.label ?? ''} sub={loading?.sub ?? 'Ferdig'} mode={loading?.mode ?? 'overlay'} variant={loaderVar} finalMs={loading ? loading.finalMs : 0} />{/if}

{#if screen.name === 'home' && !timing && route.name !== 'home' && (!sessionsReady || restoring)}
  <main class="screen"></main>
{:else if screen.name === 'home'}
  <Home onanalyze={enqueue} {queue} kindCheck={(sid) => { const m = sessions.find((x) => x.id === sid)?.meta; if (m?.kind !== 'test' || !m.tests?.length) return null; const c = testCheck(sid, m.tests[0]); return { ok: c.ok, text: c.ok ? `Godkjent som ${testDef(m.tests[0]).noun}. ${c.why}` : `Ikke godkjent som ${testDef(m.tests[0]).noun}: ${c.why}` }; }} kindOf={(sid) => kindText(sessions.find((x) => x.id === sid)?.meta) || 'Trening'} onkind={(sid) => (kindPick = { sid })} onqueueopen={(sid) => inSession(sid, () => nav('#/funnet'))} ontest={() => { curSid = null; loadTestData(); }} {error} {notice} {sessions} usage={usageInfo} onopen={(id) => openSession(id)} ondelete={removeSession} onbackup={backup} onrestore={restore} oncontinue={timing || sessions.length ? () => nav('#/') : null} onsettings={() => nav('#/innstillinger')} onprofile={() => { void loadProfile(); nav('#/profil'); }} />
{:else if !timing && (screen.name === 'settings' || screen.name === 'profile' || screen.name === 'model' || screen.name === 'insight' || screen.name === 'favs' || screen.name === 'cal')}
  <header class="bar">
    {#if screen.name !== 'insight'}<button class="icon back" onclick={() => nav('#/')} aria-label="Tilbake">‹</button>{/if}
    <button class="brand" onclick={() => nav('#/')} aria-label="Til innsikt"><span class="mk"><Logo /></span></button>
    <div class="title"><b>{screen.name === 'model' ? 'Modellen' : screen.name === 'profile' ? 'Din profil' : screen.name === 'settings' ? 'Innstillinger' : screen.name === 'favs' ? 'Favoritter' : screen.name === 'cal' ? 'Kalender' : 'Innsikt'}</b></div>
    {#if screen.name === 'insight'}
      <button class="icon" onclick={() => { void loadProfile(); nav('#/profil'); }} aria-label="Din profil" title="Din profil: wattkurve, CP, W′ og sittestilling">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.2 3.6-7 8-7s8 2.8 8 7" /></svg>
      </button>
    {/if}
  </header>
  <main class="screen {screen.name}">{#if screen.name === 'model'}{@render modelBody()}{:else if screen.name === 'profile'}{@render profileBody()}{:else if screen.name === 'insight'}{@render insightBody()}{:else if screen.name === 'favs'}{@render favPage()}{:else if screen.name === 'cal'}{@render calPage()}{:else}{@render settingsBody()}{/if}</main>
{:else if timing && detection && ((view && block) || !timing.blocks.length)}
  <header class="bar">
    <button class="icon back" onclick={() => nav(parent)} aria-label="Tilbake">‹</button>
    <button class="brand" onclick={() => nav('#/')} aria-label="Til innsikt"><span class="mk"><Logo /></span></button>
    <div class="title"><b>{barTitle}</b>{#if barSub}<small>{barSub}</small>{/if}</div>
    <button class="icon burger" class:open={menuOpen} onclick={() => (menuOpen = !menuOpen)} aria-label={menuOpen ? 'Lukk menyen' : 'Meny'} aria-expanded={menuOpen}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path class="l1" d="M4 7h16" /><path class="l2" d="M4 12h16" /><path class="l3" d="M4 17h16" /></svg>
    </button>
    <button class="icon" class:on={screen.name === 'profile'} onclick={() => nav('#/profil')} aria-label="Din profil" title="Din profil: wattkurve, CP, W′ og sittestilling">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.2 3.6-7 8-7s8 2.8 8 7" /></svg>
    </button>
    <button class="icon" class:on={screen.name === 'report'} onclick={() => nav('#/rapport')} aria-label="Rapport" title="Hele rapporten, med nedlasting og deling">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></svg>
    </button>
    <button class="icon" class:on={screen.name === 'settings'} onclick={() => nav('#/innstillinger')} aria-label="Innstillinger" title="Justering og utstyr">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
    </button>
  </header>
  {#if menuOpen}
    <button class="scrim" aria-label="Lukk menyen" onclick={() => (menuOpen = false)} transition:fade={{ duration: dur }}></button>
    <nav class="menu" aria-label="Meny" transition:fly={{ x: 320, duration: reduceMotion ? 0 : 320, easing: backOut }}>
      {#each [
        { h: '#/', t: 'Innsikt', n: ovRows.length, show: true },
        { h: '#/funnet', t: dayStartMs ? dayName(dayStartMs) : 'Dagen', n: nDrag, show: true },
        { h: '#/cda', t: 'CdA', n: lapsCda.length, show: lapsCda.length > 0 },
        { h: '#/f200', t: 'F200', n: f200s.length, show: f200s.length > 0 },
        { h: '#/annet', t: 'Annet', n: sprints.length + otherBlocks.length, show: sprints.length + otherBlocks.length > 0 },
        { h: '#/egne', t: 'Egne drag', n: ownMarks.length, show: ownMarks.length > 0 },
      ].filter((m) => m.show) as m, i (m.h)}
        <button class="mi" class:cur={location.hash === m.h} style:--i={i} onclick={() => { menuOpen = false; nav(m.h); }}><span>{m.t}</span><small>{m.n}</small></button>
      {/each}
      <hr />
      <button class="mi" style:--i={4} onclick={() => { menuOpen = false; playBlock(0); }}><span class="mip"><TrackPlay size={20} />Spill av hele treningen</span></button>
      <button class="mi" style:--i={5} onclick={() => { menuOpen = false; nav('#/innstillinger'); }}><span>Innstillinger</span></button>
      <button class="mi" style:--i={6} onclick={() => { menuOpen = false; nav('#/rapport'); }}><span>Hele rapporten</span></button>
      <button class="mi" style:--i={7} onclick={() => { menuOpen = false; nav('#/last-opp'); }}><span>Last opp treningsdata</span></button>
    </nav>
  {/if}
  {#if reportNote}<p class="toast" role="status">{reportNote}</p>{/if}
  {#if delMark}
    {@const m = delMark}
    <ConfirmDialog title="Slette «{m.label}»?" text="Segmentet fjernes fra treningen. Dette kan ikke angres." ok="Slett"
      onok={() => { saveMarks(ownMarks.filter((x) => x.id !== m.id)); saveHidden(dayHidden.filter((x) => x !== m.id), dayOnly); delMark = null; if (screen.name === 'mark') nav('#/funnet'); }}
      oncancel={() => (delMark = null)} />
  {/if}
  {#if renameMark}
    {@const m = renameMark}
    {@const bl = timing.blocks[m.block]}
    <SegmentDialog title="Endre navn" ok="Lagre" initial={m.label}
      sel={{ parts: [{ block: m.block, t0: m.a, t1: m.b }], startMs: bl.startMs + m.a * 1000, endMs: bl.startMs + m.b * 1000, dur: m.b - m.a, lapFrom: null, lapTo: null }}
      onsave={(name) => { saveMarks(ownMarks.map((x) => (x.id === m.id ? { ...x, label: name } : x))); rememberName(name); renameMark = null; }}
      oncancel={() => (renameMark = null)} />
  {/if}
  {#if segSel}<SegmentDialog sel={segSel} onsave={saveSel} oncancel={() => (segSel = null)} />{/if}

  {#key screenKey}
    <main class="screen {screen.name}" out:leave in:fly={{ x: slideDir * 70, y: slideDir ? 0 : 12, duration: slideDir ? dur * 1.6 : dur, easing: slideDir ? backOut : undefined }} onintroend={() => (slideDir = 0)}>
      {#if screen.name === 'insight'}
        {@render insightBody()}

      {:else if screen.name === 'favs'}
        {@render favPage()}

      {:else if screen.name === 'cal'}
        {@render calPage()}

      {:else if screen.name === 'model'}
        {@render modelBody()}

      {:else if screen.name === 'profile'}
        {@render profileBody()}

      {:else if screen.name === 'report'}
        {@const day = dayStartMs ? new Date(dayStartMs).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}
        <div class="report">
          <section class="rsec rhead" bind:this={rsecs[0]}>
            <h1 class="hubh">Rapport</h1>
            <p class="meta">{day} · {timing.name}{ride ? ` · ${ride.name}` : ''}</p>
            <p class="meta">{detection.summary}</p>
            <ExportBar kind="pdf" label="Hele rapporten" target={() => rsecs.filter(Boolean)} name="Rapport {day}" />
          </section>
          {#if findings.length}
            <section class="rsec" bind:this={rsecs[1]}>
              <div class="rtop"><h2>Nøkkelfunn</h2><ExportBar kind="pdf" target={() => [rsecs[1]]} name="Nøkkelfunn {day}" /></div>
              <ol class="rfinds">
                {#each findings as f (f.id)}
                  <li class:good={f.kind === 'good'}><b>{segmentLabel(f.report.segment)}{f.phaseLabel ? ` · ${f.phaseLabel}` : ''}:</b> {f.kind === 'good' ? 'Best utført. ' : ''}{f.text}{f.lossS !== null ? ` Kostet ca ${f.lossS.toFixed(2).replace('.', ',')} s.` : ''}</li>
                {/each}
              </ol>
            </section>
          {/if}
          {#each f200s as r, i (r.segment.id)}
            <section class="rsec" bind:this={rsecs[2 + i]}>
              <div class="rtop"><h2>{segmentLabel(r.segment)}</h2><ExportBar kind="pdf" target={() => [rsecs[2 + i]]} name="{segmentLabel(r.segment)} {day}" /></div>
              <F200Detail report={r} teeth={teethOf(r.segment.block)} full title={segmentLabel(r.segment)} potential={r.segment.id === potF200} lane={lanes.get(r.segment.id) ?? null} best={r.segment.id === bestF200} fastest={r.segment.id === fastestF200} />
            </section>
          {/each}
          {#if intervals}
            <section class="rsec" bind:this={rsecs[2 + f200s.length]}>
              <div class="rtop"><h2>Intervaller</h2><ExportBar kind="pdf" target={() => [rsecs[2 + f200s.length]]} name="Intervaller {day}" /></div>
              <IntervalPanel report={intervals} />
            </section>
          {/if}
        </div>

      {:else if screen.name === 'found'}
        <div class="hub">
          <div class="hubtop">
            {#if nDrag}<h1 class="hubh">Analysen fant <b><Roll value={nDrag} /></b> drag</h1>{:else}<h1 class="hubh">Analysen fant ingen strukturerte drag</h1>{/if}
            {#if storedMv !== null && storedMv !== MODEL_VERSION}<button class="lnk avup" onclick={updateSummary} title="Feeden viser funnene fra modell {storedMv}">Analysert med modell {storedMv} · oppdater til {MODEL_VERSION}</button>{/if}
            {#if sessions.find((x) => x.id === curSid)?.meta?.kind === 'ritt'}{@render star(isFavAny('ritt'), () => toggleFavAny({ id: 'ritt', kind: 'ritt', label: 'Ritt', now: dayStartMs ? dayName(dayStartMs) : '', href: '#/funnet' }))}{/if}
            {#if timing.blocks.length}<button class="hubbtn play" onclick={() => playBlock(0)} aria-label="Spill av hele treningen" title="Spill av hele treningen på banen"><TrackPlay size={26} /></button>{/if}
          </div>
          <DayChart blocks={dayBlocks} lines={dayLines} segs={daySegs} hrMax={hrMaxUse} onsegment={(x) => (segSel = x)} {track} groups={[...dayGroups, ...f200Group]}
            posAt={(bi, t) => { const ps = views[bi]?.positionAt(t); return ps && ps.lap !== null ? ps.meters : null; }}
            hidden={dayHidden} onlyDrag={dayOnly} ononly={(v) => saveHidden(dayHidden, v)}
            onhide={(id, h) => saveHidden(h ? [...new Set([...dayHidden, id])] : dayHidden.filter((x) => x !== id), dayOnly)}
            ondelete={(id) => (delMark = ownMarks.find((m) => m.id === id) ?? null)} />
        {#if detection?.ttsRejected.length}<p class="serie">{#each detection.ttsRejected as r (r.id)}<button class="lnk" onclick={() => unrejectTT(r.id)}>Vis originalen: {r.event}</button>{/each}</p>{/if}
        {#if !rawRide && efforts.length}<p class="muted">Last inn FIT fra sykkelcomputeren for watt, kadens og vurdering av utførelsen.</p>{/if}

        </div>

      {:else if screen.name === 'cda'}
        {@const m = riderKg + bikeKg}
        {@const multi = new Set(lapsCda.map((x) => x.block)).size > 1}
        {@const rl = (s: { block: number; from: number; to: number }) => `${multi ? `bolk ${s.block + 1}, ` : ''}${s.from === s.to ? `runde ${s.from}` : `runde ${s.from}–${s.to}`}`}
        {@const byCda = [...stancesNow].sort((a, b) => a.cda - b.cda)}
        {@const pick = (cdaPick !== null ? stancesNow[cdaPick] : null) ?? byCda[0] ?? null}
        {@const calc = pick ? cdaCalc(pick) : null}
        {@const ivs = (intervals?.rows ?? []).map((x) => ({ x, c: intervalCda(x.segment) })).filter((y) => y.c)}
        <div class="hub own">
          <div class="hubtop"><h1 class="hubh">CdA</h1></div>
          {#if lapsCda.length}
            <div class="kpis">
              {#if byCda.length}<div><span>Beste stilling</span><b>{nb2(byCda[0].cda)}</b><small>{rl(byCda[0])}</small></div>{/if}
              <div><span>Jevne runder</span><b>{lapsCda.length}</b><small>median CdA {nb2([...lapsCda].sort((a, b) => a.cda - b.cda)[Math.floor(lapsCda.length / 2)].cda)}</small></div>
              <div><span>Rullemotstand<AeroBadge verified={!!crrSrc} text={aeroTip} /></span><b>{crrTxt(crrDay)}</b><small>{crrSrc ? `test ${crrSrc.day}` : 'standard, ikke testet'}</small></div>
            </div>
            {#if stancesNow.length}
              {@const ok = ttMarks.cda === 'yes'}
              <section class="cdaok" class:on={ok} aria-label="Bekreft målinger">
                <label class="ttsw inl">
                  <input type="checkbox" role="switch" checked={ok} onchange={(e) => markCda((e.currentTarget as HTMLInputElement).checked)} />
                  <span class="sw" aria-hidden="true"><i></i></span><span class="swl"><b>{ok ? 'Bekreftet for fremtidige utregninger' : 'Bekreft målinger for fremtidige utregninger'}</b></span>
                </label>
                <ul>
                  {#each stancesNow as st, k (k)}
                    {@const stat = stanceStatus(st)}
                    <li><b>CdA {nb2(st.cda)}</b><span>{rl(st)}</span><span class="cst" class:in={stat.inModel}>{ok ? 'Med i modellen, bekreftet' : stat.inModel ? `Med i modellen, ${stat.text.replace('Gjentatt, ', '')}` : 'Ikke med i modellen, sett én gang'}</span></li>
                  {/each}
                </ul>
                <p>{ok ? 'Alle stillingene over brukes i profilen og i utregningene for andre dager. Slå av for å ta dem ut igjen.' : `Bekrefter du, brukes alle stillingene over i profilen og i utregningene for andre dager. Uten bekreftelse blir en stilling med først når den er sett på ${STANCE_MIN_DAYS} dager. Kan slås av igjen.`}</p>
              </section>
            {/if}
            <CdaChart laps={lapsCda} stances={stancesNow} lapCount={timing.blocks.map((b) => b.lapTimes.length)} sel={cdaSel} />
            {#if byCda.length > 1}
              {@const best = byCda[0]}
              {@const worst = byCda[byCda.length - 1]}
              <p class="cdav">Raskest i {rl(best)}: CdA {nb2(best.cda)} mot {nb2(worst.cda)} i {rl(worst)}. Det er {Math.round(wattAt(50, worst.cda, m, crrDay) - wattAt(50, best.cda, m, crrDay))} W mindre for å holde 50 km/t.</p>
            {:else if byCda.length}
              <p class="cdav">Én stilling gjennom dagen: CdA {nb2(byCda[0].cda)}, {Math.round(wattAt(50, byCda[0].cda, m, crrDay))} W for å holde 50 km/t.</p>
            {/if}
            {#if stancesNow.length}
              <div class="tw">
                <table>
                  <thead><tr><th>Stilling</th><th>CdA</th><th>Runder</th><th>Fart</th><th>Watt</th><th title="Watt for å holde 50 km/t med denne CdA-en">W for 50 km/t</th><th title="Farten du får på 300 W med denne CdA-en">km/t på 300 W</th></tr></thead>
                  <tbody>
                    {#each stancesNow as st, k (k)}
                      <tr class:bestrow={st === byCda[0] && byCda.length > 1} class:picked={st === pick} onpointerenter={() => (cdaSel = k)} onpointerleave={() => (cdaSel = null)} onclick={() => (cdaPick = k)}>
                        <td>{rl(st)}</td>
                        <td>{nb2(st.cda, 3)}</td>
                        <td>{st.laps}</td>
                        <td>{nb2(st.kmh, 1)} km/t</td>
                        <td>{Math.round(st.w)} W</td>
                        <td>{Math.round(wattAt(50, st.cda, m, crrDay))} W</td>
                        <td>{nb2(speedAt(300, st.cda, m, crrDay) * 3.6, 1)}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}
            {#if byCda.length && bestOther !== null && byCda[0].cda > bestOther * 1.15}
              <p class="cdav warn">Ingen stilling i dag er nær din beste i modellen ({nb2(bestOther)}). Kjørte du bare oppreist, eller er {nb2(bestOther)} for god?</p>
            {/if}
            {#if highDays.n >= 3 && highDays.n * 2 >= highDays.of}
              <p class="cdav warn">{highDays.n} av {highDays.of} dager ligger mer enn 15 % over din beste stilling. Den beste kan være målt på hjul.</p>
            {/if}

            <h2 class="favh">Mot typiske verdier</h2>
            <CdaScale marks={stancesNow.map((x) => ({ cda: x.cda, label: rl(x) }))} best={cdaDay} />
            <p class="cdaf">Omtrentlige verdier fra vindtunnel- og banemålinger. Under 0,15 er ikke mulig for et menneske på sykkel; da er det nesten alltid hjulkjøring eller feil i dataene. Stiplet strek er din beste stilling i modellen.</p>

            {#if calc && pick}
              <h2 class="favh">Regnestykket</h2>
              <p class="cdaf">{multi ? `Bolk ${calc.block + 1}, runde ${calc.lap}` : `Runde ${calc.lap}`}, medianrunden i {rl(pick)}. Hver runde regnes slik, og stillingen er medianen av rundene.</p>
              <div class="cbar" aria-hidden="true">
                <i class="air" style:flex={Math.max(0, calc.air)}></i><i class="roll" style:flex={Math.max(0, calc.roll)}></i><i class="loss" style:flex={calc.loss}></i>{#if calc.acc > 0}<i class="acc" style:flex={calc.acc}></i>{/if}
              </div>
              <div class="tw">
                <table class="calc">
                  <tbody>
                    <tr><td>Watt fra wattmåleren</td><td class="num">{Math.round(calc.P)} W</td><td class="sym">P</td><td></td></tr>
                    <tr><td><i class="ck loss"></i>Tap i drivverket</td><td class="num">− {nb2(calc.loss, 1)} W</td><td class="sym">(1 − η) · P</td><td class="how">η = {nb2(ETA)}</td></tr>
                    <tr><td><i class="ck acc"></i>Til fartsendring</td><td class="num">{calc.acc >= 0 ? '−' : '+'} {nb2(Math.abs(calc.acc), 1)} W</td><td class="sym">½ · {nb2(ROT)} · m · (v₂² − v₁²) / (2t)</td><td class="how">v₁ runden før, v₂ runden etter, t rundetid · {nb2(ROT)} for hjulene som roterer</td></tr>
                    <tr><td><i class="ck roll"></i>Rullemotstand</td><td class="num">− {nb2(calc.roll, 1)} W</td><td class="sym">Crr · m · g · v</td><td class="how">{crrTxt(crrDay)} · {nb2(calc.m, 1)} kg · {nb2(G)} · {nb2(calc.v, 2)} m/s</td></tr>
                    <tr class="sum"><td><i class="ck air"></i>Igjen til luftmotstand</td><td class="num">{nb2(calc.air, 1)} W</td><td class="sym">P<sub>luft</sub></td><td></td></tr>
                    <tr class="sum"><td>CdA</td><td class="num">{nb2(calc.cda, 3)} m²</td><td class="sym">P<sub>luft</sub> / (½ · ρ · v³)</td><td class="how">{nb2(calc.air, 1)} / (0,5 · {nb2(RHO, 1)} · {nb2(calc.v, 2)}³)</td></tr>
                  </tbody>
                </table>
              </div>
              <ul class="cdadef">
                <li><b>P</b> watt fra wattmåleren, snitt over runden.</li>
                <li><b>v</b> fart: {rawRide?.speedSource === 'cadence' ? 'distanse fra kadens og utveksling' : 'distanse fra fartssensoren'} delt på rundetiden fra banen ({nb2(calc.v * 3.6, 1)} km/t).</li>
                <li><b>m</b> rytter og sykkel fra innstillingene ({nb2(calc.m, 1)} kg).</li>
                <li><b>Crr</b> rullemotstand: {crrSrc ? `fra CdA/Crr-testen ${crrSrc.day}` : 'standard for tre med høyt dekktrykk, ikke testet'}.</li>
                <li><b>ρ</b> lufttetthet: {nb2(RHO, 1)} kg/m³, standard. Ikke målt; varierer med temperatur og trykk.</li>
                <li><b>η</b> virkningsgrad i drivverket: {nb2(ETA)}, standard.</li>
                <li><b>g</b> tyngdeakselerasjon: {nb2(G)} m/s².</li>
              </ul>
            {/if}

            {#if ivs.length}
              <h2 class="favh">Intervaller</h2>
              <div class="tw">
                <table>
                  <thead><tr><th>Intervall</th><th>CdA</th><th>Jevne runder</th><th>Watt</th></tr></thead>
                  <tbody>
                    {#each ivs as y (y.x.segment.id)}
                      <tr onclick={() => nav(`#/intervall/${encodeURIComponent(y.x.segment.id)}`)}>
                        <td>{segmentLabel(y.x.segment)}</td>
                        <td>{nb2(y.c!.cda, 3)}</td>
                        <td>{y.c!.n}</td>
                        <td>{y.x.avgW !== null ? `${Math.round(y.x.avgW)} W` : '–'}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}
            {#if dragNow}{@render dragNote(dragNow)}{/if}
{#if !calc}<p class="cdaf">Regnet med {nb2(m, 1)} kg og rullemotstand {crrTxt(crrDay)}. {rawRide?.speedSource === 'cadence' ? 'Fart regnes fra kadens og utveksling' : 'Fart måles fra sykkelens fartssensor'}, delt på rundetid fra banen.</p>{/if}
            {#if ttMarks.cda === 'yes'}<p><button class="cfgl" onclick={() => nav('#/profil')}>Se profilen ›</button></p>{/if}
          {:else}
            <p class="gnone">Ingen jevne runder med watt å regne CdA fra.</p>
          {/if}
        </div>

      {:else if screen.name === 'cat'}
        {#if screen.cat === 'f200'}
        {#if f200s.length}
          {@const parts = partsOf(f200s.map((r) => r.segment))}
          {@const pc = partChart(parts)}
          <div class="hub own">
            <div class="hubtop">
              <h1 class="hubh">{f200s.length} × F200</h1>
              <button class="hubbtn" onclick={() => play(f200s[0].segment)} aria-label="Spill av på banen" title="Spill av på banen"><TrackPlay size={26} /></button>
            </div>
            <div class="kpis">
              <div><span>Beste tid</span><b>{fmtLap(Math.min(...f200s.map((r) => r.lapTime)))}</b><small>s</small></div>
              {#if f200s.some((r) => r.scoreTotal !== null)}<div><span>Beste utførelse</span><b>{Math.max(...f200s.map((r) => r.scoreTotal ?? 0))}</b><small>% av ideell innsats</small></div>{/if}
              <div><span>Snitt</span><b>{fmtLap(f200s.reduce((a, r) => a + r.lapTime, 0) / f200s.length)}</b><small>s</small></div>
            </div>
            <DayChart blocks={pc.blocks} lines={pc.lines} posAt={pc.posAt} {track} hrMax={hrMaxUse} wholeLabel="Vis alle F200" onlyDrag={seriesOnly} ononly={(v) => (seriesOnly = v)}
              segs={f200s.map((r): DaySeg => ({ id: r.segment.id, block: parts.findIndex((p) => p.block === r.segment.block), t0: r.segment.t0, t1: r.segment.t1, label: segmentLabel(r.segment), kind: 'f200', note: `${fmtLap(r.lapTime)} s`, noteRight: true, noteTop: r.peakW !== null ? `Peak ${Math.round(r.peakW)} W` : undefined, go: () => nav(`#/f200/${encodeURIComponent(r.segment.id)}`) }))} />
            <div class="tw">
                  <table>
                    <thead><tr><th aria-label="Favoritt"></th><th>F200</th><th>Tid</th><th title="Tenner foran/bak">Gir (T/T)</th><th title="Gear inches: meter per tråkk / π / 0,0254">Gear inches</th><th>Utførelse</th><th>W′ brukt før start/mål</th><th>Full innsats før</th><th>Siste økning</th><th>Fart ved start/mål</th><th title="Fart fra start til mål på 200m">Fartsendring på 200</th><th title="W′ (anaerob kapasitet) igjen ved mål">W′ gjenstående</th></tr></thead>
                    <tbody>
                      {#each f200s as r (r.segment.id)}
                        <tr class:bestrow={r.segment.id === bestF200} onclick={() => nav(`#/f200/${encodeURIComponent(r.segment.id)}`)}>
                          <td class="favc"><button class="favb" class:on={isFav(r.segment.id)} onclick={(e) => { e.stopPropagation(); toggleFav(r); }} aria-pressed={isFav(r.segment.id)} aria-label="Favoritt" title={isFav(r.segment.id) ? 'Fjern som favoritt' : 'Marker som favoritt'}><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg></button></td>
                          <td>{segmentLabel(r.segment)}{r.segment.id === bestF200 ? ' (best utført)' : ''}{r.segment.id === potF200 ? ' (mest potensial)' : ''}</td>
                          <td class:fast={r.segment.id === fastestF200}>{fmtLap(r.lapTime)}</td>
                          <td>{teethOf(r.segment.block) ?? '–'}</td>
                          <td>{#if r.gearInches && gearOf(r.segment.block)}{@const gi = gearOf(r.segment.block)!}<GearCell front={gi.front} rear={gi.rear} mpr={r.mpr ?? gi.mpr} phys={gi.phys} estimated={gi.estimated} />{:else if r.gearInches}{r.gearInches.toFixed(1).replace('.', ',')} in{:else}–{/if}</td>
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
            {#if favs.length}
              <h2 class="favh"><button class="lnk favhl" onclick={() => nav('#/favoritter')}>Favoritter</button></h2>
              {@render favTable()}
            {/if}
          </div>
        {/if}

        {:else if screen.cat === 'egne'}
          <section class="group">
            <div class="cards">
              {#each ownMarks as m (m.id)}
                {@const st = markStats(m.block, m.a, m.b)}
                <button class="card" onclick={() => nav(`#/merket/${encodeURIComponent(m.id)}`)}>
                  <span class="ct">{m.label}</span>
                  <span class="big">{fmtTime(m.b - m.a)}</span>
                  <span class="sub">{st?.avgW != null ? `${Math.round(st.avgW)} W · ` : ''}{st?.kmh != null ? `${st.kmh.toFixed(1)} km/t · ` : ''}Bolk {m.block + 1}</span>
                  <span class="go" aria-hidden="true">›</span>
                </button>
              {/each}
            </div>
          </section>
        {:else}
        {#if sprints.length || otherBlocks.length}
        <section class="group">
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
        {/if}
      {:else if screen.name === 'f200'}
        {#if curF200}
          {@const r = curF200}
          {@const fi = f200s.indexOf(r)}
          {@const pc = partChart([{ block: r.segment.block, a: r.segment.t0, b: r.segment.t1 }])}
          <div class="hub own">
            <div class="hubtop">
              <h1 class="hubh">{segmentLabel(r.segment)}</h1>
              <button class="hubbtn" onclick={() => play(r.segment)} aria-label="Spill av på banen" title="Spill av på banen"><TrackPlay size={26} /></button>
              <button class="hubbtn fav" class:on={isFav(r.segment.id)} onclick={() => toggleFav(r)} aria-pressed={isFav(r.segment.id)} aria-label="Favoritt" title={isFav(r.segment.id) ? 'Fjern som favoritt' : 'Marker som favoritt'}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>
              </button>
            </div>
            {@render note(r.segment.id)}
            {#if f200s.length > 1}
              <p class="serie">
                <button class="lnk" onclick={() => nav('#/f200')}>{f200s.length} × F200</button>
                <span class="sernav">
                  <button class="sp" disabled={fi <= 0} onclick={() => nav(`#/f200/${encodeURIComponent(f200s[fi - 1].segment.id)}`)} aria-label="Forrige">‹</button>
                  {fi + 1} av {f200s.length}
                  <button class="sp" disabled={fi >= f200s.length - 1} onclick={() => nav(`#/f200/${encodeURIComponent(f200s[fi + 1].segment.id)}`)} aria-label="Neste">›</button>
                </span>
              </p>
            {/if}
            <div class="kpis">
              <div><span>Tid</span><b>{fmtLap(r.lapTime)}</b><small>s, {r.kmh.toFixed(1)} km/t{r.segment.id === fastestF200 && f200s.length > 1 ? ', raskest i dag' : ''}</small></div>
              {#if r.scoreTotal !== null}<div><span>Utførelse</span><b>{r.scoreTotal}</b><small>% av ideell innsats{r.ideal && r.ideal.gainS > 0.02 ? `, ca ${fmtLap(r.lapTime - r.ideal.gainS)} s mulig` : ''}{r.segment.id === bestF200 && f200s.length > 1 ? ', best i dag' : ''}</small></div>{/if}
              {#if r.topKmh !== null}<div><span>Toppfart</span><b>{r.topKmh.toFixed(1)}</b><small>km/t</small></div>{/if}
              {#if r.peakW !== null}<div><span>Toppwatt</span><b>{Math.round(r.peakW)}</b><small>W</small></div>{/if}
              {#if teethOf(r.segment.block) || r.gearInches}<div><span>Gir</span><b>{teethOf(r.segment.block) ?? `${r.gearInches?.toFixed(1)} in`}</b>{#if teethOf(r.segment.block) && r.gearInches}<small>{r.gearInches.toFixed(1)} in</small>{/if}</div>{/if}
            </div>
            <DayChart blocks={pc.blocks} lines={pc.lines} posAt={pc.posAt} {track} segs={[]} hrMax={hrMaxUse} wholeLabel="Vis hele F200" />
            <F200Detail report={r} bare teeth={teethOf(r.segment.block)} potential={r.segment.id === potF200} lane={lanes.get(r.segment.id) ?? null} best={r.segment.id === bestF200} fastest={r.segment.id === fastestF200} />
          </div>
        {:else}
          <p class="muted">Fant ikke denne F200 i treningen.</p>
        {/if}

      {:else if screen.name === 'tt'}
        {#if curTT}
          {@const t = curTT}
          {@const wb = wbalViews[t.block] ? valueAt(wbalViews[t.block]!, t.tf) : null}
          {@const lapC = lapsCda.filter((x) => x.block === t.block && x.lap - 1 >= t.lapFrom && x.lap - 1 <= t.lapTo)}
          {@const bestLap = t.splits.filter((x) => x.label.startsWith('Runde') && x.w !== null).reduce<TTSplit | null>((m, x) => (!m || x.w! > m.w! ? x : m), null)}
          {@const wv = (x: number | null) => (x === null ? '–' : x)}
          <div class="insight wide">
            <p class="kicker">{t.event} · start på {t.startAt === 0 ? 'start/mål' : t.startAt === 100 ? '100 m-merket' : `pursuit ${t.startAt > 100 ? 'front' : 'back'} (${t.startAt} m)`}</p>
            <div class="hubtop"><h1 class="ih"><em>{fmtTT(t.time)}</em> s</h1>{@render star(isFavAny(t.id), () => toggleFavAny({ id: t.id, kind: 'tt', label: t.event, now: `${fmtTT(t.time)} s`, href: `#/tempo/${encodeURIComponent(t.id)}` }))}</div>
            {#if ttGear}<p class="ttgear"><b>{nb2(gearInches(ttGear.mpr), 1)} in</b> · {ttGear.estimated ? 'ca ' : ''}{ttGear.front}/{ttGear.rear} · {nb2(ttGear.mpr)} m per tråkk</p>{/if}
            {@render note(t.id)}
            <div class="ttconf">
              <label class="ttsw big">
                <input type="checkbox" role="switch" checked={ttMarks[t.id] === 'yes'} onchange={(e) => markTT(t.id, (e.currentTarget as HTMLInputElement).checked ? 'yes' : null)} />
                <span class="sw" aria-hidden="true"><i></i></span><span class="swl">{ttMarks[t.id] === 'yes' ? `Bekreftet: ${t.event}` : `Bekreft at dette var ${t.event}`}</span>
              </label>
              <button class="linkbtn" onclick={() => { markTT(t.id, 'no'); nav('#/funnet'); }}>Det var ikke et tempoløp</button>
            </div>
            <p class="gnote">Gjenkjent fra {t.reasons.join(', ')}.</p>
            <div class="kpis ttk">
              <div><span>Snitt</span><b>{t.avgW === null ? '–' : Math.round(t.avgW)}</b><small>W</small></div>
              <div><span>Toppwatt</span><b>{wv(t.w.peak)}</b><small>W</small></div>
              <div><span>Første 5 s</span><b>{wv(t.w.first5)}</b><small>W</small></div>
              <div><span>Beste 5 s</span><b>{wv(t.w.best5)}</b><small>W</small></div>
              <div><span>Beste 10 s</span><b>{wv(t.w.best10)}</b><small>W</small></div>
              {#if bestLap}<div><span>Beste runde</span><b>{Math.round(bestLap.w!)}</b><small>W · {bestLap.label.toLowerCase()}</small></div>{/if}
              {#if wb !== null && wSizeKj}<div><span>W′bal ved mål</span><b>{Math.round((100 * wb) / wSizeKj)}</b><small>% · {nb2(wb, 1)} kJ</small></div>{/if}
            </div>
            {#if ttChart}<DayChart blocks={ttChart.blocks} lines={ttChart.lines} posAt={ttChart.posAt} {track} segs={ttChart.segs} marks={ttChart.marks} lapLabel={ttLapLabel} distAt={(_bi, x) => { const b = timing?.blocks[t.block], v = views[t.block]; return b && v && x >= t.ts && x <= t.tf ? Math.min(t.dist, Math.round(ttCovered(t, b.passings, v, track.length, x))) : null; }} hrMax={hrMaxUse} wholeLabel="Vis hele løpet" />{/if}
            <div class="tablewrap ttt">
              <table>
                <thead><tr><th>Del</th><th>Tid</th><th>km/t</th><th>Watt</th><th>Av snitt</th><th>Endring</th><th>Fra start</th></tr></thead>
                <tbody>
                  {#each t.parts as x, k (k)}
                    {@const prev = t.parts.slice(0, k).reverse().find((y) => y.kmh !== null)}
                    <tr class="ttkm"><td>{x.label}</td><td>{nb2(x.time)}</td><td>{x.kmh === null ? '–' : nb2(x.kmh, 1)}</td>
                      <td>{x.w === null ? '–' : Math.round(x.w)}</td><td>{x.w !== null && t.avgW ? `${Math.round((100 * x.w) / t.avgW)} %` : '–'}</td>
                      <td>{x.kmh !== null && prev?.kmh != null ? `${Math.abs(x.kmh - prev.kmh) < 0.05 ? '±' : x.kmh > prev.kmh ? '+' : '−'}${nb2(Math.abs(x.kmh - prev.kmh), 1)}` : '–'}</td><td>{nb2(x.at)}</td></tr>
                  {/each}
                  {#if t.km.length}{#each t.splits.filter((x) => x.label.startsWith('Runde')) as x (x.label)}<tr><td>{x.label}</td><td>{nb2(x.time)}</td><td>{nb2(x.kmh, 1)}</td><td>{x.w === null ? '–' : Math.round(x.w)}</td><td>{x.w !== null && t.avgW ? `${Math.round((100 * x.w) / t.avgW)} %` : '–'}</td><td></td><td></td></tr>{/each}{/if}
                </tbody>
              </table>
            </div>
            {#if ttRead.length || lapC.length >= 3}
              <ul class="ttan">
                {#each ttRead as n, k (k)}<li>{n}</li>{/each}
                {#if lapC.length >= 3}
                  {@const cda = [...lapC.map((x) => x.cda)].sort((a, b) => a - b)[Math.floor(lapC.length / 2)]}
                  <li>CdA i de jevne rundene ca {nb2(cda)}.{bestStance && cda - bestStance.cda > 0.012 ? ` I din raskeste stilling (${nb2(bestStance.cda)}) ville samme watt gitt ca ${nb2((speedAt(t.avgW ?? 0, bestStance.cda, riderKg + bikeKg, crrDay) * 3.6 - (t.dist / t.time) * 3.6), 1)} km/t mer.` : ''}</li>
                {/if}
              </ul>
            {/if}
            <button class="btn-primary playbtn" onclick={() => { focus = null; cursor = Math.max(0, t.ts - 5); blockIdx === t.block || selectBlock(t.block); cursor = Math.max(0, t.ts - 5); nav(`#/spill/${t.block}`); }}><span aria-hidden="true">▶</span> Spill av på banen</button>
          </div>
        {:else}
          <p class="muted">Fant ikke tempoløpet i treningen.</p>
        {/if}

      {:else if screen.name === 'interval'}
        {#if curInterval}
          {@const x = curInterval}
          {@const sr = seriesOf(x.segment.id)}
          {@const si = sr ? sr.rows.findIndex((y) => y.segment.id === x.segment.id) : -1}
          {@const pc = partChart([{ block: x.segment.block, a: x.segment.t0, b: x.segment.t1 }])}
          <div class="hub own">
            <div class="hubtop">
              <h1 class="hubh">{segmentLabel(x.segment)}</h1>
              {#if !isTrackless(x.segment)}<button class="hubbtn" onclick={() => play(x.segment)} aria-label="Spill av på banen" title="Spill av på banen"><TrackPlay size={26} /></button>{/if}
              {@render star(isFavAny(x.segment.id), () => toggleFavAny({ id: x.segment.id, kind: 'drag', label: segmentLabel(x.segment), now: `${fmtTime(x.duration)}${x.avgW !== null ? ` · ${Math.round(x.avgW)} W` : ''}`, href: `#/intervall/${encodeURIComponent(x.segment.id)}` }))}
            </div>
            {@render note(x.segment.id)}
            {#if x.segment.fromTT}{@const orig = detection?.ttsRejected.find((y) => y.id === x.segment.fromTT)}{#if orig}<p class="serie"><button class="lnk" onclick={() => unrejectTT(orig.id)}>Vis originalen: {orig.event}</button></p>{/if}{/if}
            {#if sr}
              <p class="serie">
                <button class="lnk" onclick={() => nav(`#/serie/${encodeURIComponent(sr.id)}`)}>{sr.label}</button>
                <span class="sernav">
                  <button class="sp" disabled={si <= 0} onclick={() => nav(`#/intervall/${encodeURIComponent(sr.rows[si - 1].segment.id)}`)} aria-label="Forrige">‹</button>
                  {si + 1} av {sr.rows.length}
                  <button class="sp" disabled={si >= sr.rows.length - 1} onclick={() => nav(`#/intervall/${encodeURIComponent(sr.rows[si + 1].segment.id)}`)} aria-label="Neste">›</button>
                </span>
              </p>
            {/if}
            <div class="kpis">
              <div><span>Tid</span><b>{fmtTime(x.duration)}</b>{#if x.laps}<small>{x.laps} runder</small>{:else}<small>{NO_TRACK.toLowerCase()}</small>{/if}</div>
              {#if x.avgW !== null}<div><span>Snittwatt</span><b><Roll value={x.avgW} /></b><small>W{x.wIn !== null && x.wOut !== null ? `, inn ${Math.round(x.wIn)} → ut ${Math.round(x.wOut)}` : ''}</small></div>{/if}
              {#if x.kmh}<div><span>Snittfart</span><b><Roll value={x.kmh} digits={1} /></b><small>km/t</small></div>{/if}
              <div><span>Jevnhet</span><b>{x.lapCv.toFixed(1)}</b><small>{isTrackless(x.segment) ? '% variasjon i watt (10 s)' : '% variasjon i rundetid'}</small></div>
              {#if isTrackless(x.segment)}{#if x.fadeW !== null}<div><span>Fall i draget</span><b>{x.fadeW >= 0 ? '+' : '−'}{Math.abs(x.fadeW).toFixed(1)}</b><small>% watt, siste mot første tredjedel</small></div>{/if}{:else}<div><span>Fall i draget</span><b>{x.fadeKmh >= 0 ? '+' : '−'}{Math.abs(x.fadeKmh).toFixed(1)}</b><small>% fart, siste mot første tredjedel</small></div>{/if}
              {#if x.avgHr !== null}<div><span>Puls</span><b>{Math.round(x.avgHr)}</b><small>bpm{x.hrStart !== null && x.hrEnd !== null ? `, inn ${Math.round(x.hrStart)} → ut ${Math.round(x.hrEnd)}` : ''}{ride?.hrSimulated ? ' (simulert)' : ''}</small></div>{/if}
              {#if x.restBefore !== null}<div><span>Pause før</span><b>{fmtTime(x.restBefore)}</b></div>{/if}
              {#if wbalBySeg[x.segment.id]?.[0] != null && wbalBySeg[x.segment.id]?.[1] != null}<div><span>W′bal</span><b>{nb2(wbalBySeg[x.segment.id][1]!, 1)}</b><small>kJ ut, inn {nb2(wbalBySeg[x.segment.id][0]!, 1)} kJ</small></div>{/if}
              {#if intervalCda(x.segment)}{@const c = intervalCda(x.segment)!}<div><span>CdA</span><b>{nb2(c.cda, 3)}</b><small>median av {c.n} jevne runder</small></div>{/if}
            </div>
            <div class="segwrap">
              {#if editLen}
                <div class="lenb">
                  <button onclick={() => adjSeg(x.segment, 'a', 'lap', -1)}>Legg til runde</button>
                  <button onclick={() => adjSeg(x.segment, 'a', 'sec', -1)}>Legg til 1 s</button>
                  <button onclick={() => adjSeg(x.segment, 'a', 'sec', 1)}>Fjern 1 s</button>
                  <button onclick={() => adjSeg(x.segment, 'a', 'lap', 1)}>Fjern runde</button>
                </div>
              {/if}
              <div class="segchart">
                <DayChart blocks={pc.blocks} lines={pc.lines} posAt={pc.posAt} {track} segs={[]} hrMax={hrMaxUse} wholeLabel="Vis hele intervallet">
                  {#snippet links()}
                    {#if !isTrackless(x.segment)}<button type="button" class="lnk" onclick={() => (editLen = !editLen)}>{editLen ? 'Ferdig' : 'Rediger lengde på intervall'}</button>{/if}
                    {#if segFix[x.segment.id]}<button type="button" class="lnk" onclick={() => { const { [x.segment.id]: _, ...rest } = segFix; saveSegFix(rest); }}>Tilbakestill</button>{/if}
                  {/snippet}
                </DayChart>
              </div>
              {#if editLen}
                <div class="lenb">
                  <button onclick={() => adjSeg(x.segment, 'b', 'lap', 1)}>Legg til runde</button>
                  <button onclick={() => adjSeg(x.segment, 'b', 'sec', 1)}>Legg til 1 s</button>
                  <button onclick={() => adjSeg(x.segment, 'b', 'sec', -1)}>Fjern 1 s</button>
                  <button onclick={() => adjSeg(x.segment, 'b', 'lap', -1)}>Fjern runde</button>
                </div>
              {/if}
            </div>
            {#if x.laps}<LapTable row={x} />{/if}
          </div>
        {:else}
          <p class="muted">Fant ikke dette intervallet i treningen.</p>
        {/if}

      {:else if screen.name === 'series'}
        {#if curSeries && seriesReport}
          {@const sr = curSeries}
          {@const parts = partsOf(sr.rows.map((x) => x.segment))}
          {@const pc = partChart(parts)}
          {@const wAvg = sr.rows.some((x) => x.avgW !== null) ? sr.rows.reduce((a, x) => a + (x.avgW ?? 0) * x.duration, 0) / sr.rows.reduce((a, x) => a + (x.avgW !== null ? x.duration : 0), 0) : null}
          {@const kAvg = sr.rows.reduce((a, x) => a + x.kmh * x.duration, 0) / sr.rows.reduce((a, x) => a + x.duration, 0)}
          <div class="hub own">
            <div class="hubtop">
              <h1 class="hubh">{sr.label}</h1>
              {#if !isTrackless(sr.rows[0].segment)}<button class="hubbtn" onclick={() => play(sr.rows[0].segment)} aria-label="Spill av på banen" title="Spill av på banen"><TrackPlay size={26} /></button>{/if}
              <button class="hubbtn fav" class:on={isFavSeries(sr.id)} onclick={() => toggleFavSeries(sr)} aria-pressed={isFavSeries(sr.id)} aria-label="Favoritt" title={isFavSeries(sr.id) ? 'Fjern som favoritt' : 'Marker som favoritt'}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg></button>
              <button class="lnk rnd" onclick={() => setRoundSeries(!roundSeries)}>{roundSeries ? 'Avrundet – vis eksakt' : 'Rund av'}</button>
            </div>
            {@render note(sr.id)}
            <div class="kpis">
              <div><span>Drag</span><b>{sr.rows.length}</b><small>{fmtTime(sr.rows.reduce((a, x) => a + x.duration, 0))} til sammen</small></div>
              {#if wAvg !== null}<div><span>Snittwatt</span><b><Roll value={wAvg} /></b><small>W</small></div>{/if}
              {#if kAvg}<div><span>Snittfart</span><b><Roll value={kAvg} digits={1} /></b><small>km/t</small></div>{/if}
              {#if seriesReport.dropW !== null}<div><span>Siste mot første</span><b>{seriesReport.dropW >= 0 ? '+' : '−'}{Math.abs(seriesReport.dropW).toFixed(1)}</b><small>% watt</small></div>{/if}
              {#if kAvg && !isTrackless(sr.rows[0].segment)}<div><span>Fart, siste mot første</span><b>{seriesReport.dropKmh >= 0 ? '+' : '−'}{Math.abs(seriesReport.dropKmh).toFixed(1)}</b><small>%</small></div>{/if}
            </div>
            <DayChart blocks={pc.blocks} lines={pc.lines} posAt={pc.posAt} {track} hrMax={hrMaxUse} wholeLabel="Vis hele serien" onlyDrag={seriesOnly} ononly={(v) => (seriesOnly = v)}
              segs={sr.rows.map((x): DaySeg => ({ id: x.segment.id, block: parts.findIndex((p) => p.block === x.segment.block), t0: x.segment.t0, t1: x.segment.t1, label: segmentLabel(x.segment), kind: 'interval', note: inOut(x), noteTop: hrInOut(x), go: () => nav(`#/intervall/${encodeURIComponent(x.segment.id)}`) }))} />
            <IntervalPanel report={seriesReport} onjump={play} cda={cdaBySeg} wbal={wbalBySeg} />
          </div>
        {:else}
          <p class="muted">Fant ikke denne serien i treningen.</p>
        {/if}

      {:else if screen.name === 'play' && block && view}
        <div class="player" class:land={dock !== 'bottom'} bind:clientWidth={pw} bind:clientHeight={ph}>
          <div class="stagebox" class:lopen={layersOpen} bind:this={stageEl} bind:clientWidth={stageW} bind:clientHeight={stageH} style:left="{dock === 'left' && !dmin ? snaps[0] : 0}px" style:right="{dock === 'right' && !dmin ? snaps[0] : 0}px" style:bottom="{dock === 'bottom' ? (dmin ? 64 : snaps[0]) : 0}px">
            {#if mode3d}
              <Track3D extra={viewTools} config={track} meters={pos?.meters ?? 0} active={pos?.lap != null} watt={powerNow} cadence={cadNow} hr={hrNow} time={cursor} timer={floorF200?.timer ?? floorTT?.timer ?? null} timerDone={floorF200?.done ?? floorTT?.done ?? false} delta={floorF200?.delta ?? null} remain={floorF200 ? null : floorTT?.remain ?? null} {ghost} {lateral} {marks} wattMax={ridePmax ?? 1000} fill pins={focusPins} pinLats={focusLats} onpins={setPins} onghost={(p) => (ghostXY = p)} minimal={!!focus} />
            {:else}
              <TrackView config={track} meters={pos?.meters ?? 0} active={pos?.lap != null} watt={powerNow} time={cursor} timer={floorF200?.timer ?? floorTT?.timer ?? null} delta={floorF200?.delta ?? null} remain={floorF200 ? null : floorTT?.remain ?? null} {ghost} {lateral} {marks} wattMax={ridePmax ?? 1000} fill pins={focusPins} pinLats={focusLats} onpins={setPins} />
            {/if}
            {#if !mode3d}
            <div class="ptools" role="group" aria-label="Visning">
              {@render viewTools()}
            </div>
            {/if}
            {#if mode3d && ghost && ghostXY}
              <svg class="ghosttag" aria-hidden="true">
                <path d="M{ghostXY.x} {ghostXY.y} Q{ghostXY.x + 10} {ghostXY.y - 30} {ghostXY.x + 34} {ghostXY.y - 38}" />
                <circle cx={ghostXY.x} cy={ghostXY.y} r="2.2" />
                <text x={ghostXY.x + 38} y={ghostXY.y - 35}>Ideell</text>
              </svg>
            {/if}
            {#if lapInfo}
              <div class="lapchip" aria-live="polite"><b>{lapInfo.lap}</b>{#if lapInfo.role}<span>{lapInfo.role}</span>{/if}</div>
            {/if}
            {#if focus && focus.report.segment.block === blockIdx}
              {@const ph = focus.report.phases.find((p) => p.key === focus!.phase)}
              <svg class="leader" aria-hidden="true">
                {#if leader}<path d={leader.d} /><circle cx={leader.x0} cy={leader.y0} r="3.5" class="anchor" />{/if}
                {#if pinXY}{#if !pinXY.out}<circle cx={pinXY.x} cy={pinXY.y} r="9" class="ring" />{/if}<circle cx={pinXY.x} cy={pinXY.y} r="4.5" class="dot" />{/if}
                {#each markers as m (m.f.id)}<path class="mline" d="M{m.x} {m.y} L{m.p.x} {m.p.y}" /><circle cx={m.p.x} cy={m.p.y} r="3" class="mdot" />{/each}
              </svg>
              {#each markers as m (m.f.id)}
                <button class="fmark" style:left="{m.x}px" style:top="{m.y}px" onclick={() => openFinding(m.f)} aria-label="Funn {m.i + 1}: {m.f.phaseLabel ?? ''}" title="{m.f.phaseLabel ?? ''}{m.f.lossS !== null ? ` · −${m.f.lossS.toFixed(2).replace('.', ',')} s` : ''}">{m.i + 1}</button>
              {/each}
              <div class="fbox {focus.kind}" class:dragging={!!bdrag} bind:this={boxEl} bind:offsetWidth={boxW} bind:offsetHeight={boxH}
                style:left="{boxPos.x}px" style:top="{boxPos.y}px" role="group" aria-label="Funnet, dra for å flytte"
                onpointerdown={boxDown} onpointermove={boxMove} onpointerup={boxUp} onpointercancel={boxUp}>
                <div class="fbhead">
                  {#if focusList.length > 1}<span class="fbnum" title="Funn {focusIdx + 1} av {focusList.length}">{focusIdx + 1}</span>{:else}{@render findIcon(focus.kind)}{/if}
                  <span class="fbwhere">{segmentLabel(focus.report.segment)}{focus.phaseLabel ? ` · ${focus.phaseLabel}` : ''}</span>
                  {#if focus.lossS !== null}<span class="fbcost">−{focus.lossS.toFixed(2).replace('.', ',')} s{#if focus.totalS}<small>av {focus.totalS.toFixed(2).replace('.', ',')} s</small>{/if}</span>{/if}
                  <button class="fbx" onclick={closeFocus} aria-label="Lukk funnet og vis hele avspilleren">×</button>
                </div>
                <p class="fbtext">{focus.text}</p>
                {#if focus.cause}<div class="fbcause"><CauseTag cause={focus.cause} dark /></div>{/if}
                {#if focusOpen}
                  <div class="fbmore">
                    {#if focus.detail}<p>{focus.detail}</p>{/if}
                    {#if ph}<p class="fbnums">Snitt {ph.avgW !== null ? Math.round(ph.avgW) : '–'} W{ph.maxW !== null ? ` · topp ${Math.round(ph.maxW)} W` : ''}{ph.kmhOut !== null ? ` · ${ph.kmhOut.toFixed(1)} km/t ut` : ''}</p>{/if}
                    <button class="fblink" onclick={() => readMore(focus!)}>Alle funn i dette draget ›</button>
                  </div>
                {/if}
                <button class="fbtoggle" onclick={() => (focusOpen = !focusOpen)} aria-expanded={focusOpen}>{focusOpen ? 'Mindre' : 'Mer om funnet'}</button>
              </div>
            {/if}
            {#if portraitHint}
              <button class="rotate" onclick={() => (portraitHint = false)} aria-label="Lukk tipset">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M2.5 9.5a8 8 0 0 1 4-5M21.5 14.5a8 8 0 0 1-4 5" /></svg>
                Snu telefonen for større bane
              </button>
            {/if}
          </div>

          <Drawer side={dock} snaps={snaps} bind:index={drawerIdx} bind:min={dmin} onside={setDock}>
            {#snippet header()}
              <div class="transport">
                <button class="pp" class:on={playing} onclick={togglePlay} aria-label={playing ? 'Pause' : 'Spill av'}>
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">{#if playing}<path d="M7 5h3.2v14H7zM13.8 5H17v14h-3.2z" />{:else}<path d="M8 4.8 19.5 12 8 19.2z" />{/if}</svg>
                </button>
                <input type="range" min={view.t0} max={view.t1} step="0.05" bind:value={cursor} oninput={scrub} aria-label="Tidspunkt" />
                <span class="t">{fmtTime(cursor)}</span>
                <button class="rate" onclick={() => { const r = [0.5, 1, 2, 4]; rate = r[(r.indexOf(rate) + 1) % r.length] ?? 1; }} title="Avspillingsfart" aria-label="Avspillingsfart {rate}×">{rate}×</button>
              </div>
              {#if !dmin}<dl class="now">
                <div><dt>Runde</dt><dd>{#if pos?.lap != null}<Roll value={pos.lap} intro={false} ms={500} />{:else}–{/if}<small> / {block.lapTimes.length}</small></dd></div>
                <div><dt>Fart</dt><dd>{#if speedNow != null}<Roll value={Math.round(speedNow * 10) / 10} digits={1} intro={false} ms={260} />{:else}–{/if}<small> km/t</small></dd></div>
                <div><dt>Watt</dt><dd>{powerNow != null ? Math.round(powerNow) : '–'}</dd></div>
                <div><dt>Posisjon</dt><dd>{pos?.lap != null ? pos.meters.toFixed(0) : '–'}<small> m</small></dd></div>
              </dl>{/if}
            {/snippet}
            {#if wbalView}
              <section class="psec">
                <h4>Energi</h4>
                <div class="battery">
                  <Battery title={idealBat ? 'Deg' : 'W′bal'} size={wSizeKj} level={balNow} drainW={powerNow !== null && cp ? powerNow - cp : null} sections={batSections} />
                  {#if idealBat}<Battery title="Ideell" size={wSizeKj} level={idealBat.level} drainW={idealBat.drainW} sections={idealBat.sections} />{/if}
                </div>
              </section>
            {/if}
            <section class="psec">
              <h4>Grafer</h4>
              <div class="dopts">
                {#if timing.blocks.length > 1}
                  <select value={blockIdx} onchange={(e) => { const i = Number((e.currentTarget as HTMLSelectElement).value); selectBlock(i); history.replaceState(null, '', `#/spill/${i}`); route = { name: 'play', block: i }; }} aria-label="Bolk">
                    {#each timing.blocks as b, i}<option value={i}>Bolk {i + 1} · {fmtClock(b.startMs)}</option>{/each}
                  </select>
                {/if}
                <select bind:value={windowLaps} aria-label="Runder i grafene">
                  {#each [...new Set([...LAP_CHOICES, windowLaps])].filter((n) => n > 0).sort((a, b) => a - b) as n}<option value={n}>{n} {n === 1 ? 'runde' : 'runder'}</option>{/each}
                  <option value={0}>Alle runder</option>
                </select>
                <div class="seg xm" role="group" aria-label="X-akse">
                  <button class:sel={xMode === 'time'} aria-pressed={xMode === 'time'} onclick={() => (xMode = 'time')}>Tid</button>
                  <button class:sel={xMode === 'dist'} aria-pressed={xMode === 'dist'} onclick={() => (xMode = 'dist')} disabled={!view.hasRide}>Distanse</button>
                </div>
              </div>
            <div class="charts">
              <Chart title="Fart" unit="km/t" digits={1} series={speedSeries} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={140} />
              <Chart title="Watt" unit="W" series={view.power} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={130} />
              <Chart title="Kadens" unit="rpm" series={view.cadence} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={90} />
              {#if wbalView}<Chart title="W′bal" unit="kJ" digits={1} series={[wbalView]} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={80} />{/if}
              <Chart title={ride?.hrSimulated ? 'Puls (simulert)' : 'Puls'} unit="bpm" series={view.hr} t0={win.t0} t1={win.t1} passings={block.passings} {bands} {...xAxis} bind:cursor onscrub={scrub} height={95} showAxis />
            </div>
            </section>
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
      {:else if screen.name === 'mark'}
        {@const m = ownMarks.find((x) => x.id === screen.id)}
        {#if m}
          {@const st = markStats(m.block, m.a, m.b)}
          {@const lr = markLaps(m)}
          <div class="hub own">
            <div class="hubtop">
              <h1 class="hubh"><button class="hubname" onclick={() => (renameMark = m)} title="Endre navn">{m.label}</button></h1>
              <button class="hubbtn" onclick={() => playMark(m)} aria-label="Spill av på banen" title="Spill av på banen"><TrackPlay size={26} /></button>
              {@render star(isFavAny(m.id), () => toggleFavAny({ id: m.id, kind: 'own', label: m.label, now: fmtTime(m.b - m.a), href: `#/merket/${encodeURIComponent(m.id)}` }))}
              <button class="hubbtn" onclick={() => (delMark = m)} aria-label="Slett" title="Slett">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
              </button>
            </div>
            {@render note(m.id)}
            <div class="kpis">
              <div><span>Tid</span><b>{fmtTime(m.b - m.a)}</b>{#if lr}<small>{lr}</small>{/if}</div>
              {#if st?.avgW != null}<div><span>Snittwatt</span><b><Roll value={st.avgW} /></b><small>W, topp {Math.round(st.maxW ?? 0)}</small></div>{/if}
              {#if st?.kmh != null}<div><span>Snittfart</span><b><Roll value={st.kmh} digits={1} /></b><small>km/t, {st.km?.toFixed(2)} km</small></div>{/if}
              {#if st?.kj != null}<div><span>Energi</span><b>{st.kj.toFixed(1)}</b><small>kJ, {st.wkj?.toFixed(1) ?? '–'} over terskel</small></div>{/if}
              {#if st?.hr != null}<div><span>Puls</span><b>{Math.round(st.hr)}</b><small>bpm{hrMaxUse ? `, ${Math.round((100 * st.hr) / hrMaxUse)} % av maks` : ''}</small></div>{/if}
            </div>
            <div class="segwrap" class:editing={editLen}>
              {#if editLen}
                <div class="lenb">
                  <button onclick={() => adjMark(m, 'a', 'lap', -1)}>Legg til runde</button>
                  <button onclick={() => adjMark(m, 'a', 'sec', -1)}>Legg til 1 s</button>
                  <button onclick={() => adjMark(m, 'a', 'sec', 1)}>Fjern 1 s</button>
                  <button onclick={() => adjMark(m, 'a', 'lap', 1)}>Fjern runde</button>
                </div>
              {/if}
              <div class="segchart">
                <DayChart blocks={[{ ...dayBlocks[m.block], a: m.a, b: m.b }]} lines={dayLines.map((l) => ({ ...l, data: [l.data[m.block]] }))} segs={[]} hrMax={hrMaxUse} wholeLabel="Vis hele segmentet" {track}
                  posAt={(_, t) => { const ps = views[m.block]?.positionAt(t); return ps && ps.lap !== null ? ps.meters : null; }}>
                  {#snippet links()}<button type="button" class="lnk" onclick={() => (editLen = !editLen)}>{editLen ? 'Ferdig' : 'Rediger lengde på segment'}</button>{/snippet}
                </DayChart>
              </div>
              {#if editLen}
                <div class="lenb">
                  <button onclick={() => adjMark(m, 'b', 'lap', 1)}>Legg til runde</button>
                  <button onclick={() => adjMark(m, 'b', 'sec', 1)}>Legg til 1 s</button>
                  <button onclick={() => adjMark(m, 'b', 'sec', -1)}>Fjern 1 s</button>
                  <button onclick={() => adjMark(m, 'b', 'lap', -1)}>Fjern runde</button>
                </div>
              {/if}
            </div>
          </div>
        {:else}
          <p class="muted">Fant ikke dette draget.</p>
        {/if}

      {:else if screen.name === 'settings'}
        {@render settingsBody()}
      {/if}
    </main>
  {/key}
{/if}

{#if favSerDel}
  {@const f = favSerDel}
  <ConfirmDialog title="Fjerne {f.label} {dayName(f.dayMs)} fra favoritter?" ok="Fjern"
    onok={() => { favSeries = favSeries.filter((x) => favSeriesKey(x) !== favSeriesKey(f)); saveFavSeries(favSeries); favSerDel = null; }} oncancel={() => (favSerDel = null)} />
{/if}
{#if favDel}
  {@const f = favDel}
  <ConfirmDialog title="Fjerne {f.label} {dayName(f.dayMs)} fra favoritter?" ok="Fjern"
    onok={() => { favs = favs.filter((x) => favKey(x) !== favKey(f)); saveFavs(favs); favDel = null; }} oncancel={() => (favDel = null)} />
{/if}
{#if kindPick}
  {@const sid = kindPick.sid}
  <PickDialog title="Type trening" options={KIND_OPTIONS.map(([value, label]) => ({ value, label }))} current={kindValue(sessions.find((x) => x.id === sid)?.meta)}
    onpick={(v) => { void setKind(sid, v); kindPick = null; }} oncancel={() => (kindPick = null)} />
{/if}
{#if testPick}
  {@const id = testPick}
  <PickDialog title="Koble {testDef(id).noun} til trening" current={sessions.find((x) => x.meta?.tests?.includes(id))?.id ?? null}
    options={[...sessions].sort((a, b) => b.startMs - a.startMs).map((ss) => ({ value: ss.id, label: dayName(ss.startMs), sub: kindText(ss.meta) || undefined }))}
    onpick={(sid) => { void setKind(sid, `test:${id}`); testPick = null; }} oncancel={() => (testPick = null)} />
{/if}

<style>
  /* Appbar: svart med logoen og de tre stripene */
  .bar { position: sticky; top: 0; z-index: 40; display: flex; align-items: center; gap: 6px; padding: calc(6px + env(safe-area-inset-top, 0px)) max(10px, env(safe-area-inset-right, 0px)) 8px max(6px, env(safe-area-inset-left, 0px));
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
  .screen.settings { max-width: 1240px; }
  .muted { color: var(--text-secondary); font-size: 13px; }


  /* Oversikt: knutepunkt med én flis per type drag */
  .hub { display: flex; flex-direction: column; gap: 6px; }
  .report { max-width: 1100px; margin: 0 auto; display: grid; gap: 18px; }
  .rsec { padding: 14px 4px; border-bottom: 1px solid var(--grid); background: var(--surface-0, var(--bg, transparent)); }
  .rhead { display: grid; gap: 6px; }
  .rhead .meta { margin: 0; }
  .rtop { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .rtop h2 { margin: 0; font-size: 22px; }
  .rfinds { margin: 10px 0 0; padding-left: 20px; display: grid; gap: 8px; font-size: 15px; line-height: 1.45; }
  .ficon { display: inline-grid; place-items: center; color: var(--text-primary); flex: none; }
  .ficon svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .ficon.good { color: var(--brand-yellow); }
  .ficon.good svg { fill: currentColor; stroke: none; }
  .fbcost small { display: block; font-size: 11px; font-style: normal; font-weight: 600; letter-spacing: 0; text-align: right; color: rgb(239 229 211 / 0.7); }
  .linkbtn { border: 0; background: none; padding: 6px 2px; font-size: 14px; font-weight: 600; color: var(--text-secondary); }
  .linkbtn:hover { background: none; color: var(--text-primary); }
  /* Nøkkelfunn: konklusjon først, alle F200 i en stripe, så det vi så, nummerert */
  .insight { max-width: 680px; margin: 0 auto; }
  .insight.wide { max-width: none; }
  .kicker { margin: 4px 0 6px; font-size: 13px; color: var(--text-secondary); }
  .ih { margin: 0; font-size: 30px; font-weight: 800; letter-spacing: -0.01em; line-height: 1.15; }
  .ih em { font-style: italic; font-weight: 900; }
  .ilead { margin: 8px 0 18px; font-size: 17px; line-height: 1.45; color: var(--text-secondary); text-wrap: pretty; }
  .ov { display: grid; border-top: 6px solid transparent; border-image: var(--stripes) 1; }
  .ovh, .ovr { display: grid; grid-template-columns: minmax(9em, 1.1fr) 5.5em 6.2em minmax(0, 2fr) 5em; gap: 8px 12px; align-items: center; padding: 10px 2px; border-bottom: 1px solid var(--grid); }
  .ovh { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); padding-top: 8px; padding-bottom: 6px; }
  .ovt { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
  .ovk { font-style: normal; font-size: 11px; padding: 1px 6px; border-radius: 6px; background: var(--surface-2); color: var(--text-secondary); }
  .ovn, .ovp { font-variant-numeric: tabular-nums; font-weight: 600; }
  .ovp small { display: block; font-weight: 400; color: var(--status-good); font-size: 11px; }
  .ovf { font-size: 13px; line-height: 1.35; color: var(--text-secondary); }
  .ovl { text-align: right; }
  .ovnote { margin-top: 8px; }
  @media (max-width: 640px) {
    .ovh { display: none; }
    .ovr { grid-template-columns: 1fr auto auto; grid-template-areas: 't n p' 'f f f' 'l l l'; }
    .ovt { grid-area: t; } .ovn { grid-area: n; } .ovp { grid-area: p; } .ovf { grid-area: f; } .ovl { grid-area: l; text-align: left; }
  }
  .istrip { display: grid; }
  .istrip::before { content: ''; display: block; height: 6px; background: var(--stripes); }
  .srow { display: grid; grid-template-columns: 1fr auto 70px 7.5em; align-items: center; gap: 12px; padding: 11px 2px; border: 0; border-bottom: 1px solid var(--grid); border-radius: 0; background: none; text-align: left; font-size: 15px; }
  .srow:hover { background: var(--surface-2); }
  .sname { font-weight: 800; font-style: italic; }
  .sbest { margin-left: 8px; padding: 1px 7px; border-radius: 999px; font-style: normal; font-size: 11px; font-weight: 700; background: var(--brand-yellow); color: var(--brand-ink); }
  .stime { font-variant-numeric: tabular-nums; font-weight: 600; }
  .sbar { height: 6px; border-radius: 3px; background: var(--grid); overflow: hidden; }
  .sbar i { display: block; height: 100%; background: var(--brand-red); border-radius: 3px; }
  .sgap { font-size: 13px; color: var(--text-secondary); text-align: right; font-variant-numeric: tabular-nums; }
  .ilist { list-style: none; margin: 22px 0 0; padding: 0; }
  .ilist li { display: grid; grid-template-columns: 28px 1fr; gap: 10px; padding: 14px 0; border-bottom: 1px solid var(--grid); animation: tile-in 0.4s ease-out both; animation-delay: calc(var(--i) * 80ms + 120ms); }
  .inum { font-style: italic; font-weight: 900; font-size: 22px; line-height: 1.1; color: var(--brand-red); }
  .inote { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.4; text-wrap: pretty; }
  .imeta { margin: 6px 0 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; font-size: 14px; }
  .icost { color: var(--brand-red); font-weight: 700; font-variant-numeric: tabular-nums; }
  .ilink { border: 0; background: none; padding: 2px 0; font-size: 14px; font-weight: 700; color: var(--text-primary); }
  .ilink:hover { background: none; text-decoration: underline; text-underline-offset: 3px; }
  .fcards { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .fcard { display: flex; gap: 6px; align-items: stretch; animation: tile-in 0.35s ease-out both; }
  .fco { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: stretch; gap: 3px; text-align: left; padding: 11px 13px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); }
  .fco:hover { border-color: var(--grid-strong); }
  .fct { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
  .fct b { font-size: 15px; }
  .fcres { margin-left: auto; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .fcres i { font-style: normal; color: var(--brand-red); }
  .fco small { font-size: 13px; line-height: 1.4; color: var(--text-secondary); }
  .fcs { flex: none; width: 44px; display: grid; place-items: center; padding: 0; border: 0; background: transparent; }
  .fcs .pc { width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%; background: transparent; border: 1.5px solid var(--grid-strong); color: var(--text-primary); transition: transform 0.15s ease, border-color 0.15s ease; }
  .fcs .pc svg { fill: currentColor; margin-left: 2px; }
  .fcs:hover .pc { transform: scale(1.08); border-color: var(--text-secondary); }
  .fcs:active .pc { transform: scale(0.94); }
  .srcp { flex: none; padding: 1px 7px; border-radius: 999px; font-style: normal; font-size: 11px; font-weight: 700; white-space: nowrap; }
  .srcp.data { background: color-mix(in srgb, var(--brand-cyan) 22%, transparent); color: var(--text-primary); }
  .srcp.test { background: var(--brand-yellow); color: var(--brand-ink); }
  .srcp.user { background: var(--brand-cream); color: var(--brand-ink); }
  .srcp.none { background: var(--grid); color: var(--text-secondary); }
  div.fco { cursor: default; }
  .pfill { width: 100%; margin: 10px 0 0; padding: 11px 13px; border-radius: 10px; text-align: left; font-size: 14px; background: color-mix(in srgb, var(--brand-yellow) 14%, var(--surface-2)); border: 1px solid var(--brand-yellow); }
  .pspider { margin: 14px 0 0; }
  .ptests { margin: 10px 0 0; padding-left: 18px; display: grid; gap: 8px; font-size: 14px; line-height: 1.5; color: var(--text-secondary); }
  .ptests b { color: var(--text-primary); }
  .profile .tile.next { margin-top: 18px; }
  .avup { font-size: 13px; color: var(--text-secondary); }
  .ldv { display: flex; flex-wrap: wrap; gap: 8px; }
  .ldv button { padding: 7px 12px; border-radius: 10px; border: 1.5px solid var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-size: 13px; cursor: pointer; }
  .ldv button.on { border-color: var(--text-primary); font-weight: 700; }
  .pgrid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 360px); gap: 18px 28px; align-items: start; margin-top: 6px; }
  @media (max-width: 820px) { .pgrid { grid-template-columns: minmax(0, 1fr); } }
  .profile .ttt td:nth-child(6), .profile .ttt th:nth-child(6) { text-align: left; }
  .ttsw { flex: none; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 6px 8px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--grid); cursor: pointer; font-size: 11px; color: var(--text-secondary); }
  .ttsw input { position: absolute; opacity: 0; pointer-events: none; }
  .ttsw .sw { position: relative; width: 38px; height: 22px; border-radius: 999px; background: var(--grid-strong); transition: background 0.2s; }
  .ttsw .sw i { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform 0.2s; }
  .ttsw input:checked + .sw { background: #3fae5a; }
  .ttsw input:checked + .sw i { transform: translateX(16px); }
  .ttsw input:focus-visible + .sw { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
  .ttsw.inl { flex-direction: row; gap: 10px; padding: 0; margin-top: 8px; background: none; border: 0; font-size: 13px; color: var(--text-primary); }
  .ttsw.big { flex-direction: row; gap: 10px; padding: 10px 14px; font-size: 14px; color: var(--text-primary); }
  .ttconf { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 12px 0 0; }
  .ttnote { font-size: 15px !important; color: var(--text-primary) !important; }
  .ttt { margin-top: 14px; max-width: 100%; overflow-x: auto; }
  .insight.wide { min-width: 0; }
  @media (max-width: 560px) { .ttt table { font-size: 13px; } .ttt th, .ttt td { padding: 6px 5px; white-space: nowrap; } }
  .ttt table { width: 100%; border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums; }
  .ttt th, .ttt td { text-align: right; padding: 6px 10px; border-bottom: 1px solid var(--grid); }
  .ttt th:first-child, .ttt td:first-child { text-align: left; }
  .ttt tr.ttkm td { font-weight: 700; }
  .insight .playbtn { margin-top: 16px; }
  .fser { padding: 0; }
  .fserh { display: flex; flex-direction: column; gap: 3px; width: 100%; padding: 11px 13px 8px; border: 0; background: none; text-align: left; }
  .freps { list-style: none; margin: 0; padding: 0 6px 6px; display: grid; gap: 2px; }
  .freps button { display: grid; grid-template-columns: 22px 64px 78px auto 1fr 12px; align-items: baseline; gap: 6px; width: 100%; padding: 6px 7px; border: 0; border-top: 1px solid var(--grid); border-radius: 0; background: none; text-align: left; font-size: 13px; font-variant-numeric: tabular-nums; }
  .freps li:first-child button { border-top: 0; }
  .freps button:hover { background: var(--surface-1); }
  .freps .rn { font-style: italic; font-weight: 900; color: var(--text-secondary); }
  .freps .rw { font-weight: 700; }
  .freps .rh, .freps .rnote { color: var(--text-secondary); }
  .freps .rnote { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .freps button.low .rw { color: var(--brand-red); }
  .freps .rgo { color: var(--text-secondary); }
  @media (max-width: 480px) { .freps button { grid-template-columns: 20px 58px 1fr 12px; } .freps .rk, .freps .rh { display: none; } }
  /* Sittestilling: et konfigurerende funn, ikke en øvelse. Ingen kortramme, men en lapp med innstillingsikon */
  .cfg { display: flex; gap: 12px; margin: 14px 0 0; padding: 12px 4px 12px 0; border-top: 1px dashed var(--grid-strong); border-bottom: 1px dashed var(--grid-strong); }
  .cfgi { flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; color: var(--text-secondary); border: 1px solid var(--grid-strong); }
  .cfgi svg { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
  .cfgb { min-width: 0; flex: 1; }
  .cfgh { margin: 0 0 6px; font-size: 13px; line-height: 1.45; color: var(--text-secondary); }
  .cfgh b { color: var(--text-primary); }
  .cfg ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
  .cfg li { display: grid; grid-template-columns: 10.5em max-content minmax(0, 1fr); align-items: baseline; gap: 2px 10px; font-size: 13px; font-variant-numeric: tabular-nums; }
  .cfg li b, .cfgr { white-space: nowrap; }
  @media (max-width: 520px) { .cfg li { grid-template-columns: minmax(0, 1fr) max-content; padding: 4px 0; border-top: 1px solid var(--grid); } .cfg li:first-child { border-top: 0; } .cfg li .cfgs { grid-column: 1 / -1; } }
  .cfgr { color: var(--text-secondary); }
  .cfgs { color: var(--text-secondary); }
  .cfgf { margin: 6px 0 0; font-size: 12px; color: var(--text-secondary); }
  .cfgl { margin-top: 6px; padding: 2px 0; border: 0; background: none; font-size: 13px; font-weight: 600; color: var(--text-secondary); }
  .cdav { margin: 10px 0 4px; font-size: 15px; line-height: 1.5; }
  .cdav.warn { color: var(--status-warn); }
  tr.picked td { font-weight: 600; }
  .cbar { display: flex; gap: 2px; height: 10px; margin: 10px 0 4px; }
  .cbar i, .ck { display: block; border-radius: 3px; }
  .ck { display: inline-block; width: 10px; height: 10px; margin-right: 8px; vertical-align: -1px; }
  .air { background: var(--series-1); }
  .roll { background: var(--grid-strong); }
  .loss { background: var(--text-secondary); }
  .acc { background: var(--series-7); }
  table.calc td { white-space: nowrap; }
  table.calc .sym { font-style: italic; }
  table.calc .how { color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  table.calc .sym, table.calc .how { text-align: left; }
  table.calc .num { text-align: right; font-variant-numeric: tabular-nums; }
  table.calc tr.sum td { font-weight: 700; border-top: 1px solid var(--grid-strong); }
  .cdadef { margin: 10px 0 0; padding: 0; list-style: none; display: grid; gap: 3px; font-size: 13px; color: var(--text-secondary); }
  .cdadef b { display: inline-block; min-width: 2.2em; color: var(--text-primary); font-style: italic; }
  .cdaok { margin: 4px 0 18px; padding: 12px 14px; border: 1px solid var(--grid-strong); border-radius: 12px; }
  .cdaok.on { border-color: var(--status-good); }
  .cdaok .ttsw.inl { margin: 0; font-size: 14px; }
  .cdaok ul { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 4px; }
  .cdaok li { display: grid; grid-template-columns: 5.5em 10em minmax(0, 1fr); gap: 2px 10px; font-size: 13px; font-variant-numeric: tabular-nums; }
  @media (max-width: 480px) { .cdaok li { grid-template-columns: 5.5em minmax(0, 1fr); } .cdaok li .cst { grid-column: 1 / -1; } }
  .cdaok .cst { color: var(--text-secondary); }
  .cdaok .cst.in { color: var(--text-primary); }
  .cdaok p { margin: 10px 0 0; font-size: 13px; line-height: 1.45; color: var(--text-secondary); }
  .cdaf { margin: 18px 0 0; font-size: 13px; color: var(--text-secondary); }
  .cfg ul.cfgc { gap: 4px; }
  .cfg ul.cfgc li { display: block; }
  .cfgl:hover { background: none; color: var(--text-primary); }
  .ftally { list-style: none; margin: 0; padding: 0 13px 10px; display: grid; gap: 4px; }
  .ftally li { display: grid; grid-template-columns: 8.5em 1fr auto; align-items: center; gap: 8px; font-size: 12px; color: var(--text-secondary); }
  .ftally .tb { height: 6px; border-radius: 3px; background: var(--grid); overflow: hidden; }
  .ftally .tb i { display: block; height: 100%; border-radius: 3px; background: var(--brand-yellow); }
  .ftally .tc { font-variant-numeric: tabular-nums; }
  /* Feeden: hver dag skilt av dato, sted og segmenter */
  .fday { display: flex; flex-direction: column; gap: 2px; margin: 26px 0 10px; padding-top: 14px; border-top: 1px solid var(--grid); font-size: 17px; font-weight: 800; }
  .insight > .fday:first-of-type { margin-top: 4px; padding-top: 0; border-top: 0; }
  .fday .fdd { all: unset; cursor: pointer; display: inline-flex; align-items: baseline; gap: 6px; font: inherit; color: var(--text-primary); }
  .fday .fdd:hover { color: var(--brand-cyan); }
  .fday .fdd:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; border-radius: 4px; }
  .fday .fdd::first-letter { text-transform: uppercase; }
  .fdgo { font-size: 20px; font-weight: 400; color: var(--text-secondary); }
  .upl { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; margin: 4px 0 14px; padding: 12px 16px; border-radius: 12px;
    border: 1.5px dashed var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-weight: 700; cursor: pointer; }
  .upl:hover { border-color: var(--brand-cyan); color: var(--brand-cyan); }
  .upl svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .fday small { font-size: 12.5px; font-weight: 500; color: var(--text-secondary); }
  .fpend { width: 100%; display: flex; flex-direction: row; align-items: center; justify-content: space-between; gap: 10px; text-align: left; }
  .fpgo { flex: none; font-size: 13px; font-weight: 700; color: var(--brand-yellow); }
  .feed { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .feed .fco { width: 100%; }
  .feed .fco.here { cursor: default; opacity: 0.75; }
  .feedd::first-letter { text-transform: uppercase; }
  .gpill { display: inline-flex; margin: 10px 0 4px; padding: 3px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--grid); }
  .gpill button { padding: 5px 14px; border: 0; border-radius: 999px; background: none; font-size: 13px; font-weight: 600; color: var(--text-secondary); }
  .gpill button.on { background: var(--brand-ink); color: var(--brand-cream); }
  @media (prefers-color-scheme: dark) { .gpill button.on { background: var(--brand-cream); color: var(--brand-ink); } }
  .gh { display: flex; align-items: baseline; gap: 10px; margin: 22px 0 0; font-size: 17px; font-weight: 800; }
  .gh::first-letter { text-transform: uppercase; }
  .gh small { font-size: 12px; font-weight: 500; color: var(--text-secondary); }
  .gnote { margin: 8px 0 0; font-size: 13px; line-height: 1.45; color: var(--text-secondary); }
  .gnone { margin: 8px 0 0; font-size: 13px; color: var(--text-secondary); }
  .ifoot { margin: 18px 0 20px; font-size: 13px; line-height: 1.5; color: var(--text-secondary); }
  @media (max-width: 480px) { .srow { grid-template-columns: 1fr auto 6.5em; } .sbar { display: none; } .ih { font-size: 26px; } }
  /* Funnet i avspilleren: flytende boks som kan dras, med strek ned til stedet i banen */
  /* Merkelappen til spøkelset: liten tekst med en myk strek ned til rytteren */
  .ghosttag { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 2; pointer-events: none; overflow: visible; }
  .ghosttag path { fill: none; stroke: var(--brand-cream); stroke-width: 1.3; stroke-dasharray: 4 3; opacity: 0.8; filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.5)); }
  .ghosttag circle { fill: var(--brand-cream); opacity: 0.9; }
  .ghosttag text { font-size: 12px; font-weight: 800; font-style: italic; fill: var(--brand-cream); paint-order: stroke; stroke: rgb(0 0 0 / 0.45); stroke-width: 3px; }
  .leader { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 3; pointer-events: none; overflow: visible; }
  .leader path { fill: none; stroke: var(--brand-yellow); stroke-width: 2; stroke-dasharray: 5 4; filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.6)); }
  .leader .anchor { fill: var(--brand-yellow); }
  /* Rundebrikken nede til venstre i banevinduet */
  .lapchip { position: absolute; left: 12px; bottom: 12px; z-index: 3; display: flex; align-items: baseline; gap: 8px; padding: 5px 11px; border-radius: 999px;
    background: rgb(0 0 0 / 0.72); color: var(--brand-cream); font-size: 13px; pointer-events: none; font-variant-numeric: tabular-nums; }
  .lapchip b { font-weight: 800; }
  .lapchip span { color: var(--brand-yellow); font-weight: 700; font-size: 12px; }
  /* Lukkede funn: nummererte merker med svak strek til stedet */
  .leader .mline { fill: none; stroke: var(--brand-yellow); stroke-width: 1.2; stroke-dasharray: 3 4; opacity: 0.55; }
  .leader .mdot { fill: var(--brand-yellow); opacity: 0.7; }
  .fmark { position: absolute; z-index: 4; translate: -50% -50%; width: 26px; height: 26px; padding: 0; border-radius: 50%; display: grid; place-items: center;
    background: rgb(0 0 0 / 0.85); color: var(--brand-yellow); border: 1.5px solid var(--brand-yellow); font-size: 12px; font-weight: 800; box-shadow: 0 2px 8px rgb(0 0 0 / 0.4); }
  .fmark:hover { background: var(--brand-yellow); color: var(--brand-ink); }
  .fbcause { margin: 6px 0 2px; }
  .fbnum { flex: none; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--brand-yellow); color: var(--brand-ink); font-size: 12px; font-weight: 800; }
  .leader .dot { fill: var(--brand-yellow); stroke: var(--brand-ink); stroke-width: 1.5; }
  .leader .ring { fill: none; stroke: var(--brand-yellow); stroke-width: 2; transform-box: fill-box; transform-origin: center; animation: ping 1.4s ease-out infinite; }
  @keyframes ping { from { transform: scale(0.6); opacity: 1; } to { transform: scale(2.4); opacity: 0; } }
  /* Åpen «I banen»-meny legger seg over funnet */
  .stagebox.lopen .fbox { z-index: 3; }
  .fbox { position: absolute; z-index: 4; width: min(360px, calc(100% - 24px)); padding: 14px 12px 8px; background: rgb(0 0 0 / 0.9); color: var(--brand-cream);
    box-shadow: 0 8px 26px rgb(0 0 0 / 0.4); cursor: grab; touch-action: none; user-select: none; }
  .fbox::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 4px; background: var(--stripes); }
  .fbox.dragging { cursor: grabbing; box-shadow: 0 14px 36px rgb(0 0 0 / 0.55); }
  .fbhead { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .fccause { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 5px; }
  .fcor { font-size: 11.5px; color: var(--text-secondary); }
  .fcunc { font-size: 11.5px; color: var(--text-secondary); font-style: italic; }
  .fchr { display: flex; align-items: flex-start; gap: 5px; margin-top: 5px; font-size: 12px; line-height: 1.4; color: var(--text-secondary); }
  .fchr svg { flex: none; margin-top: 2px; fill: none; stroke: var(--brand-red); stroke-width: 1.6; }
  .fbhead .ficon { color: var(--brand-cream); }
  .fbhead .ficon.good { color: var(--brand-yellow); }
  .fbhead .ficon svg { width: 18px; height: 18px; }
  .fbwhere { flex: 1; font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.75; }
  .fbcost { text-align: right; line-height: 1.05; font-style: italic; font-weight: 900; font-size: 18px; color: var(--brand-yellow); }
  .fbx { border: 0; background: none; color: var(--brand-cream); font-size: 22px; line-height: 1; padding: 0 2px; }
  .fbx:hover { background: none; opacity: 0.7; }
  .fbtext { margin: 8px 0 4px; font-size: 15px; font-weight: 600; line-height: 1.4; }
  .fbmore { font-size: 14px; line-height: 1.45; opacity: 0.9; border-top: 1px solid rgb(239 229 211 / 0.2); margin-top: 6px; padding-top: 6px; }
  .fbmore p { margin: 0 0 6px; }
  .fbnums { font-variant-numeric: tabular-nums; opacity: 0.75; }
  .fbtoggle, .fblink { border: 0; background: none; color: var(--brand-yellow); padding: 4px 0; font-size: 13px; font-weight: 700; }
  .fbtoggle:hover, .fblink:hover { background: none; text-decoration: underline; }
  .fblink { display: block; }
  .mip { display: inline-flex; align-items: center; gap: 8px; }
  .hubname { all: unset; cursor: pointer; border-radius: 6px; }
  .hubname:hover { text-decoration: underline; text-decoration-color: var(--grid-strong); text-underline-offset: 6px; }
  .hubname:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
  .hub.own .kpis { margin-top: 14px; }
  .kpis.ttk { margin-top: 20px; }
  .ttgear { margin: 4px 0 14px; color: var(--text-secondary); font-size: 15px; }
  .ttgear b { color: var(--text-primary); }
  .ttan { margin: 14px 0 18px; padding-left: 18px; color: var(--text-secondary); font-size: 14px; line-height: 1.6; }
  .lnk.rnd { font-size: 13px; font-weight: 500; color: var(--text-secondary); }
  .lnk.rnd:hover { color: var(--brand-cyan); }
  .hubbtn.fav svg, .favb svg { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linejoin: round; }
  .hubbtn.fav.on, .favb.on { color: var(--brand-yellow); }
  .fnote { fill: none; stroke: var(--text-secondary); stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; margin-left: 6px; vertical-align: -2px; }
  .notes { display: flex; flex-direction: column; gap: 4px; margin: 10px 0 14px; max-width: 680px; }
  .notes span { font-size: 12px; color: var(--text-secondary); }
  .notes textarea { font: inherit; font-size: 14px; color: var(--text-primary); background: transparent; border: 1px solid var(--grid-strong); border-radius: 10px; padding: 8px 10px; resize: vertical; field-sizing: content; min-height: 2.6em; }
  .notes textarea:focus { outline: none; border-color: var(--text-secondary); }
  .favany { list-style: none; margin: 0 0 14px; padding: 0; }
  .favany li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 14px; padding: 8px 0; border-bottom: 1px solid var(--grid); }
  .favany span { font-variant-numeric: tabular-nums; }
  .favany small { color: var(--text-secondary); margin-left: auto; }
  .hubbtn.fav.on svg, .favb.on svg { fill: currentColor; }
  .favc { width: 28px; padding-right: 0; }
  .favb { padding: 2px; border: 0; background: none; color: var(--text-secondary); line-height: 0; cursor: pointer; }
  .favb:hover { color: var(--text-primary); background: none; }
  .wtag { display: inline-flex; align-items: center; gap: 5px; vertical-align: -3px; }
  .wtag svg { flex: none; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .wtag svg .in { opacity: 0.45; stroke-width: 1.2; }
  .wtag svg .dot { fill: currentColor; stroke: none; }
  .onlyt { margin: 0 0 10px 8px; padding: 5px 12px; border-radius: 999px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-secondary); font: inherit; font-size: 13px; cursor: pointer; }
  .calb { display: inline-flex; align-items: center; gap: 6px; }
  .calb svg { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
  .onlyt.on { border-color: var(--brand-cream); color: var(--text-primary); }
  .fstar { flex: none; margin-left: 6px; fill: var(--brand-yellow); vertical-align: -2px; }
  .favcards { margin-top: 16px; }
  .favlnk { margin: 0 0 8px; }
  .favhl { color: var(--text-primary); font-weight: 800; }
  .favh { margin: 18px 0 4px; font-size: 16px; font-weight: 800; }
  .serie { display: flex; align-items: center; gap: 14px; margin: 0; font-size: 13px; color: var(--text-secondary); }
  .sernav { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
  .sp { width: 24px; height: 24px; padding: 0; border-radius: 6px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-primary); line-height: 1; cursor: pointer; }
  .sp:disabled { opacity: 0.3; cursor: default; }
  .segwrap { display: flex; align-items: center; gap: 12px; }
  .segchart { flex: 1; min-width: 0; }
  .lenb { flex: none; display: flex; flex-direction: column; gap: 6px; }
  .lenb button { padding: 6px 10px; border-radius: 8px; border: 1px solid var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-size: 12px; white-space: nowrap; cursor: pointer; }
  .lenb button:hover { border-color: var(--text-secondary); }
  .lenb button:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 1px; }
  .lnk { all: unset; cursor: pointer; color: var(--brand-cyan); font-weight: 600; }
  .lnk:hover { text-decoration: underline; }
  .hubtop { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .hubbtn { display: inline-grid; place-items: center; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 1.5px dashed var(--grid-strong);
    background: transparent; color: var(--text-primary); cursor: pointer; }
  .hubbtn svg { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
  .hubbtn:hover { border-color: var(--brand-cyan); color: var(--brand-cyan); }
  .hubbtn:focus-visible { outline: 2px solid var(--brand-cyan); outline-offset: 2px; }
  .hubh { margin: 4px 0 0; font-size: 26px; font-weight: 800; letter-spacing: -0.01em; }
  .hubh b { font-style: italic; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr)); gap: 12px; margin-top: 14px; }
  .tile { position: relative; display: grid; grid-template-columns: 1fr auto; grid-template-rows: auto auto; align-items: end; gap: 2px 10px; text-align: left;
    padding: 16px 44px 16px 18px; border-radius: 16px; border: 1px solid var(--grid-strong); background: var(--surface-1);
    animation: tile-in 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.15) both; animation-delay: calc(0.07s * var(--i)); transition: transform 0.15s ease; }
  .tile:hover { background: var(--surface-1); transform: translateY(-2px); }
  .tile:active { transform: scale(0.98); }
  @keyframes tile-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  .tile .tn { font-size: 15px; font-weight: 700; }
  .tile .tc { grid-row: span 2; font-size: 44px; font-weight: 800; font-style: italic; line-height: 1; font-variant-numeric: tabular-nums; }
  .tile .tc.play { font-size: 26px; font-style: normal; width: 52px; height: 52px; display: grid; place-items: center; border-radius: 50%; background: transparent; border: 1.5px solid var(--grid-strong); color: var(--text-primary); }
  .tile .tc.play svg { fill: currentColor; margin-left: 3px; }
  .tile .tc.play.doc svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; margin-left: 0; }
  .tile .ts { font-size: 13px; color: var(--text-secondary); }
  .tile .go { position: absolute; right: 16px; top: 50%; transform: translateY(-50%); font-size: 22px; color: var(--text-secondary); }
  @media (prefers-reduced-motion: reduce) { .tile { animation: none; transition: none; } }

  /* Meny: panel fra høyre, burger som blir til kryss */
  .burger svg path { transition: transform 0.25s ease, opacity 0.2s ease; transform-origin: 12px 12px; }
  .burger.open .l1 { transform: translateY(5px) rotate(45deg); }
  .burger.open .l2 { opacity: 0; transform: scaleX(0.2); }
  .burger.open .l3 { transform: translateY(-5px) rotate(-45deg); }
  .scrim { position: fixed; inset: 0; z-index: 30; border: 0; padding: 0; border-radius: 0; background: rgb(0 0 0 / 0.45); }
  .scrim:hover { background: rgb(0 0 0 / 0.45); }
  .menu { position: fixed; top: calc(var(--bar-h) + 4px + env(safe-area-inset-top, 0px)); right: 0; bottom: 0; z-index: 31; width: min(320px, 84vw); box-sizing: border-box; display: flex; flex-direction: column; gap: 2px;
    padding: 12px 12px calc(16px + env(safe-area-inset-bottom, 0px)); background: var(--surface-1); border-radius: 16px 0 0 16px; box-shadow: -10px 0 30px rgb(0 0 0 / 0.3); overflow-y: auto; }
  .menu hr { border: 0; border-top: 1px solid var(--grid); margin: 8px 4px; width: auto; }
  .mi { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; border: 0; background: none; text-align: left; padding: 12px 12px; border-radius: 10px; font-size: 17px; font-weight: 600;
    animation: mi-in 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.1) both; animation-delay: calc(0.04s * var(--i) + 0.08s); }
  .mi:hover { background: var(--surface-2); }
  .mi.cur { background: var(--surface-2); }
  .mi small { font-size: 14px; font-weight: 700; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  @keyframes mi-in { from { opacity: 0; transform: translateX(18px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .mi { animation: none; } .burger svg path { transition: none; } }

  .screen.cat .group:first-child { margin-top: 0; }
  .lead2 { margin: 4px 0 0; font-size: 15px; line-height: 1.5; color: var(--text-secondary); max-width: 60ch; }
  .tile .tc.add { font-size: 30px; font-style: normal; width: 52px; height: 52px; display: grid; place-items: center; border-radius: 50%; border: 2px dashed var(--grid-strong); }
  .edit { display: flex; flex-direction: column; gap: 12px; max-width: 900px; }
  .edit select { align-self: flex-start; }
  .trimtimes { display: flex; justify-content: space-between; font-size: 13px; color: var(--text-secondary); font-variant-numeric: tabular-nums; margin-top: -6px; }
  .trimtimes b { color: var(--text-primary); font-size: 15px; }
  .lab2 { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 600; color: var(--text-secondary); }
  .lab2 input { font: inherit; font-size: 16px; color: var(--text-primary); background: var(--surface-1); border: 1px solid var(--grid-strong); border-radius: 10px; padding: 10px 12px; }
  .edit .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .edit .chip { border-radius: 999px; padding: 5px 12px; }
  .edit .chip.on { background: var(--brand-ink); color: var(--brand-cream); border-color: var(--brand-ink); }
  @media (prefers-color-scheme: dark) { .edit .chip.on { background: var(--brand-cream); color: var(--brand-ink); border-color: var(--brand-cream); } }
  .edit .row { display: flex; gap: 8px; }
  .link { border: 0; background: none; padding: 0; color: var(--text-primary); text-decoration: underline; font-size: inherit; }
  /* Funnet */
  .lead { font-size: 20px; font-weight: 700; margin: 0; }
  .meta { margin: 2px 0 6px; font-size: 13px; color: var(--text-secondary); }
  .group { margin-top: 22px; }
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
  .cmp :global(.panel) { border: 0; padding: 8px 0 0; }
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
  /* Smal skuff fra siden: tallene i to kolonner */
  .player.land .now { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 2px; }
  .layers { position: relative; }
  .layerbtn { padding: 3px 12px; }
  .layerbtn span { font-size: 10px; margin-left: 2px; }
  .layerbtn.sel { background: var(--brand-cream); color: var(--brand-ink); border-color: var(--brand-cream); }
  .lscrim { position: fixed; inset: 0; z-index: 4; background: none; border: 0; padding: 0; cursor: default; }
  .lscrim:hover { background: none; }
  .lmenu { position: absolute; left: 0; top: calc(100% + 6px); z-index: 5; min-width: 220px; padding: 6px; display: grid; gap: 2px; overflow: hidden;
    background: var(--brand-ink); color: var(--brand-cream); border-radius: 10px; box-shadow: 0 10px 30px rgb(0 0 0 / 0.4); }
  .lmenu::before { content: ''; display: block; height: 3px; margin: -6px -6px 4px; background: var(--stripes); }
  .lmenu label { display: grid; grid-template-columns: 16px 18px 1fr auto; align-items: center; gap: 8px; padding: 7px 8px; border-radius: 6px; font-size: 13px; cursor: pointer; }
  .lmenu label:hover { background: rgb(239 229 211 / 0.08); }
  .lmenu input { accent-color: var(--brand-yellow); margin: 0; }
  .lmenu small { font-size: 12px; opacity: 0.65; font-variant-numeric: tabular-nums; }
  .lctx { margin: 2px 8px 4px; font-size: 12px; color: var(--text-secondary); }
  .lnone { margin: 4px 8px 6px; font-size: 13px; line-height: 1.4; opacity: 0.75; max-width: 240px; }
  .lk { display: inline-block; width: 16px; height: 10px; border-radius: 2px; }
  .lk.ghostk { border: 1.5px dashed var(--brand-cream); background: rgb(239 229 211 / 0.25); }
  .lk.m5 { background: color-mix(in srgb, var(--brand-red) 60%, transparent); }
  .lk.m10 { background: repeating-linear-gradient(45deg, var(--brand-yellow) 0 3px, transparent 3px 6px); }
  .lk.topk { width: auto; height: auto; color: var(--brand-cyan); font-size: 15px; font-weight: 900; line-height: 1; }
  .lk.bolt { width: auto; height: auto; color: var(--brand-yellow); font-size: 12px; }
  /* Panelet: avspilling øverst, så Energi og Grafer som rolige seksjoner */
  .psec { margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--grid); }
  .psec h4 { margin: 0 0 8px; font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-secondary); }
  .psec .battery { margin-top: 0; }
  .rate { flex: none; padding: 3px 8px; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; border-radius: 999px; min-width: 38px; }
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
  .wlegend { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 8px; font-size: 12px; color: var(--text-secondary); }
  .wlegend .mk { display: inline-flex; align-items: center; gap: 5px; }
  .wlegend .m5 { display: inline-block; width: 16px; height: 10px; border-radius: 2px; background: color-mix(in srgb, var(--brand-red) 45%, transparent); }
  .wlegend .m10 { display: inline-block; width: 16px; height: 10px; border-radius: 2px; background: repeating-linear-gradient(45deg, var(--brand-yellow) 0 3px, transparent 3px 6px); }
  .wlegend .bolt { color: var(--brand-yellow); font-size: 14px; }
  .now { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 8px 0 2px; }
  .now div { min-width: 0; }
  .now dt { font-size: 11px; color: var(--text-secondary); }
  .now dd { margin: 0; font-size: 19px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .now small { font-size: 12px; font-weight: 400; color: var(--text-secondary); }
  .transport { display: flex; align-items: center; gap: 10px; }
  .transport input[type='range'] { flex: 1 1 auto; min-width: 0; accent-color: var(--brand-yellow); }
  /* Avspilling i logoens stil: svart og krem, fargestripene under når den spiller */
  .pp { position: relative; flex: none; width: 44px; height: 44px; padding: 0; display: grid; place-items: center; border-radius: 50%;
    background: var(--brand-ink); color: var(--brand-cream); border: 2px solid var(--brand-cream); transition: transform 0.15s; }
  .pp svg { fill: currentColor; }
  .pp:hover { background: var(--brand-ink); transform: scale(1.06); }
  .pp:active { transform: scale(0.95); }
  .pp::after { content: ''; position: absolute; left: 6px; right: 6px; bottom: -7px; height: 3px; border-radius: 2px; background: var(--stripes); opacity: 0; transform: scaleX(0.3); transition: opacity 0.2s, transform 0.25s; }
  .pp.on::after { opacity: 1; transform: none; }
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
  /* Innstillinger: én rad per innstilling, navn og kort forklaring til venstre, kontrollen til høyre */
  .settings { max-width: 860px; margin: 0 auto; font-size: 14px; }
  .sfiles { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; padding: 14px 16px; border-radius: 12px; background: var(--surface-2); }
  .sfiles p { margin: 2px 0; font-size: 13px; color: var(--text-secondary); }
  .sfiles b { color: var(--text-primary); margin-right: 4px; }
  .sbtns { display: flex; gap: 8px; flex-wrap: wrap; }
  .sintro { margin: 0; font-size: 14px; line-height: 1.5; color: var(--text-secondary); }
  .sh { margin: 30px 0 0; padding-bottom: 8px; font-size: 13px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-secondary); border-bottom: 1px solid var(--grid-strong); }
  .tdue { margin: 10px 0 0; font-size: 13px; color: var(--text-secondary); }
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
  .wlog { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 2px; font-size: 13px; font-variant-numeric: tabular-nums; }
  .wlog li { display: flex; gap: 10px; align-items: baseline; }
  .wlog span { color: var(--text-secondary); }
  .wdel { border: 0; background: none; padding: 0 4px; color: var(--text-secondary); cursor: pointer; font-size: 15px; }
  .srow2 { display: grid; grid-template-columns: minmax(0, 1fr) 300px; align-items: center; gap: 12px 32px; padding: 18px 0; border-bottom: 1px solid var(--grid); }
  .sdesc h3 { margin: 0 0 4px; font-size: 16px; font-weight: 700; }
  .sdesc p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--text-secondary); max-width: 46ch; }
  .sdesc .link { margin-top: 6px; font-size: 13px; }
  .swarn { margin: 6px 0 8px; font-size: 13px; line-height: 1.45; color: var(--status-warn); }
  .sfine { font-size: 12px; color: var(--text-secondary); }
  .sdesc .sfine { margin-top: 4px; }
  .sctl { display: flex; justify-content: center; min-width: 0; }
  .sgears { padding: 18px 0; }
  .sgears h3 { margin: 0 0 4px; font-size: 16px; font-weight: 700; }
  .sgears table { margin-top: 10px; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  .sgears td { padding: 5px 16px 5px 0; border-bottom: 1px solid var(--grid); white-space: nowrap; }
  .sgears td:first-child { font-weight: 700; }
  @media (max-width: 640px) {
    .srow2 { grid-template-columns: 1fr; gap: 10px; }
    .sctl { justify-content: stretch; }
    .sgears table { width: 100%; }
  }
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
