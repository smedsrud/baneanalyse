<script lang="ts">
  /**
   * Innstillingene: rytter (vekt, FTP, W′, maks puls, beste kadens), sykkel (vekt, klinge, hjulomkrets og
   * utvekslingen i treningen), visning og synkronisering. Verdiene eies av App (de lagres der og brukes i hele
   * analysen) og bindes inn hit; det som bare vises her (listen over forskyvninger, tannhjul fra meter per tråkk)
   * regnes her.
   */
  import type { Ride, TimingSession } from '../types';
  import type { AlignResult } from '../align';
  import type { BlockGear } from '../gear';
  import { gearInches } from '../gear';
  import { saveWeights, type WeightEntry } from '../weight';
  import Wheel from './Wheel.svelte';
  import WeightDial from './WeightDial.svelte';
  import { Detent } from 'svelte-detent';

  let {
    riderKgSet = $bindable(), bikeKg = $bindable(), cadOptSet = $bindable(), chainring = $bindable(), circMm = $bindable(),
    ftpSet = $bindable(), wSizeSet = $bindable(), maxHrSet = $bindable(), weightLog = $bindable(), offsetMs = $bindable(),
    timing, rawRide, ride, detection, ftpAuto, wSizeKj, wMinKj, sessionMaxHr, cadFit, gears, gearSet, align, alignNote, loaderVar,
    nav, downloadReport, runAlign, setLoaderVar,
  }: {
    riderKgSet: number; bikeKg: number; cadOptSet: number; chainring: number; circMm: number;
    ftpSet: number | null; wSizeSet: number | null; maxHrSet: number | null;
    /** Vekthistorikk (ny vekt gjelder fra dagen den settes). */
    weightLog: WeightEntry[];
    /** Sykkelcomputer-tid minus tidtakingstid (ms). */
    offsetMs: number;
    timing: TimingSession | null; rawRide: Ride | null; ride: Ride | null;
    detection: { ftp: number | null } | null;
    ftpAuto: number | null; wSizeKj: number; wMinKj: number | null; sessionMaxHr: number | null;
    cadFit: { peak: number; cadOpt: number } | null;
    gears: BlockGear[] | null; gearSet: boolean;
    align: AlignResult | null; alignNote: string;
    loaderVar: 'a' | 'b' | 'c';
    nav: (href: string) => void;
    downloadReport: () => void;
    runAlign: () => void;
    setLoaderVar: (v: 'a' | 'b' | 'c') => void;
  } = $props();

  const nb2 = (x: number, d = 2) => x.toFixed(d).replace('.', ',');
  const sign = (ms: number) => `${ms >= 0 ? '+' : '−'}${Math.abs(ms / 1000).toFixed(1)}`;
  /** Tannhjul anslått fra meter per omdreining, klinge og omkrets. */
  const cogOf = (mpr: number) => (chainring * circMm) / 1000 / mpr;
  /** Tidsforskyvning i telleverket: −60 til +60 s i steg på 0,1 s. */
  const OFFSETS = Array.from({ length: 1201 }, (_, i) => Math.round((i - 600)) / 10);
</script>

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

<style>
  /* Flyttet fra App.svelte (bare innstillingene), og kopi av de felles tabellstilene den bruker. */
  .ldv { display: flex; flex-wrap: wrap; gap: 8px; }
  .ldv button { padding: 7px 12px; border-radius: 10px; border: 1.5px solid var(--grid-strong); background: transparent; color: var(--text-primary); font: inherit; font-size: 13px; cursor: pointer; }
  .ldv button.on { border-color: var(--text-primary); font-weight: 700; }
  .link { border: 0; background: none; padding: 0; color: var(--text-primary); text-decoration: underline; font-size: inherit; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  td { text-align: right; padding: 4px 10px; white-space: nowrap; }
  td:first-child { text-align: left; }
  tbody tr { cursor: pointer; }
  tbody tr:hover { background: var(--surface-2); }
  /* Innstillinger */
  /* Innstillinger: én rad per innstilling, navn og kort forklaring til venstre, kontrollen til høyre */
  .settings { max-width: 860px; margin: 0 auto; font-size: 14px; }
  .sfiles { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; padding: 14px 16px; border-radius: 12px; background: var(--surface-2); }
  .sfiles p { margin: 2px 0; font-size: 13px; color: var(--text-secondary); }
  .sfiles b { color: var(--text-primary); margin-right: 4px; }
  .sbtns { display: flex; gap: 8px; flex-wrap: wrap; }
  .sintro { margin: 0; font-size: 14px; line-height: 1.5; color: var(--text-secondary); }
  .sh { margin: 30px 0 0; padding-bottom: 8px; font-size: 13px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-secondary); border-bottom: 1px solid var(--grid-strong); }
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
</style>
