import type { BlockView } from './model';
import { fmtClock, fmtLap, fmtTime, valueAt } from './model';
import type { Detection } from './detect';
import { segmentLabel } from './detect';
import type { F200Report, IntervalReport, Check } from './analysis';
import { mean, energyKJ, aboveKJ } from './stats';
import type { Series, TimingSession } from './types';
import { idealKmhAt, idealUsedAt } from './ideal';

/**
 * Rapport som Markdown, laget for å deles med Claude (eller andre) for videre analyse.
 * Tekst og tabeller, pluss rådata sekund for sekund rundt hver F200.
 */
export interface ReportInput {
  timing: TimingSession;
  rideName: string | null;
  speedSource: string | null;
  hrSimulated: boolean;
  views: BlockView[];
  detection: Detection;
  f200s: F200Report[];
  intervals: IntervalReport | null;
  lapExtra: (number[] | null)[];
  wbal: (Series | null)[];
  track: { name: string; length: number; straight: number; bankingBend: number };
  settings: {
    riderKg: number; bikeKg: number; ftp: number | null; ftpSource: string; wPrimeKj: number; wPrimeSource: string;
    gear: string | null; offsetS: number; offsetRange: [number, number] | null; alignNote: string;
  };
}

const n1 = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? '' : x.toFixed(1));
const n0 = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? '' : Math.round(x).toString());
const ba = (m: number | null) => (m === null ? '–' : m >= 0 ? `${Math.round(m)} m før start/mål` : `${Math.round(-m)} m etter start/mål`);
const table = (head: string[], rows: (string | number)[][]) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const checks = (cs: Check[]) => cs.map((c) => `- **${c.label}** (${c.verdict}): ${c.value}. ${c.note}`).join('\n');

export function buildReport(x: ReportInput): string {
  const { timing, views, detection, track, settings: s } = x;
  const out: string[] = [];
  const day = timing.blocks[0] ? new Date(timing.blocks[0].startMs).toLocaleDateString('no-NO', { timeZone: 'Europe/Oslo' }) : '';
  out.push(`# Baneanalyse: ${track.name} ${day}`);
  out.push(`Laget av Baneanalyse (https://smedsrud.github.io/baneanalyse/) ${new Date().toLocaleString('no-NO', { timeZone: 'Europe/Oslo' })}. Tider er lokal tid (Europe/Oslo). Meter "før start/mål" er målt langs svart strek.`);

  out.push(`\n## Oppsett og antakelser`);
  out.push([
    `- Bane: ${track.name}, ${track.length} m på svart strek, langsider ${track.straight} m, dosering ${track.bankingBend}° midt i svingen (pilleform-modell).`,
    `- Tidtaking: ${timing.name}, ${timing.blocks.length} bolker, ${timing.blocks.reduce((a, b) => a + b.lapTimes.length, 0)} runder. Rundetider med tusendeler, klokkeslett ±1 s.`,
    `- Sykkelcomputer: ${x.rideName ?? 'ikke lastet'}${x.speedSource ? `, fart fra ${x.speedSource}` : ''}${x.hrSimulated ? ', puls simulert (ikke ekte)' : ''}.`,
    `- Tidsforskyvning sykkelcomputer mot tidtaking: ${s.offsetS >= 0 ? '+' : ''}${s.offsetS.toFixed(1)} s${s.offsetRange ? ` (sannsynlig ${s.offsetRange[0].toFixed(1)} til ${s.offsetRange[1].toFixed(1)} s)` : ''}. ${s.alignNote}`,
    `- Rytter ${s.riderKg} kg, sykkel ${s.bikeKg} kg (totalt ${(s.riderKg + s.bikeKg).toFixed(1)} kg).${s.gear ? ` Utveksling ${s.gear}.` : ''}`,
    `- Terskelwatt (CP) ${s.ftp ?? 'ukjent'} W (${s.ftpSource}). W′ ${s.wPrimeKj} kJ (${s.wPrimeSource}), Skibas differensialmodell.`,
    `- Høyde i banen er anslått fra ekstra distanse per runde mot de raske rundene (antatt på svart strek).`,
  ].join('\n'));

  out.push(`\n## Funnet`);
  out.push(`${detection.summary}. Fartsterskel rolig/hardt: ${n1(detection.thresholdKmh)} km/t.`);
  out.push(table(['Segment', 'Bolk', 'Start', 'Runder', 'Varighet'], detection.segments.map((g) => [
    segmentLabel(g), g.block + 1, fmtClock(timing.blocks[g.block].startMs + g.t0 * 1000), `${g.lapFrom + 1}–${g.lapTo + 1}`, fmtTime(g.t1 - g.t0),
  ])));

  // Best utførte (høyest poeng, ved likt raskest) når det er flere
  const scored = x.f200s.filter((r) => r.scoreTotal !== null);
  const best = x.f200s.length > 1 && scored.length ? scored.reduce((a, b) => (b.scoreTotal! > a.scoreTotal! || (b.scoreTotal === a.scoreTotal && b.lapTime < a.lapTime) ? b : a)) : null;
  if (x.f200s.length > 1) {
    out.push(`\n## F200 sammenlignet`);
    out.push(table(['F200', 'Tid s', 'Gear inches', 'Toppwatt', 'Beste 5 s', 'Beste 10 s', 'Tømt på 200 %', 'Utførelse %', 'W′ før start/mål kJ', 'Full innsats før start/mål s', 'Siste økning m før', 'Fart ved start/mål', 'Fall %', 'Hopp med ideell innsats m før'],
      x.f200s.map((r) => [`${r === best ? '★ ' : ''}${segmentLabel(r.segment)}`, fmtLap(r.lapTime), n1(r.gearInches), n0(r.peakW), n0(r.best5?.w), n0(r.best10?.w), n0(r.capacityPct), r.scoreTotal ?? '', n1(r.wkjApproach), n1(r.ideal?.actualJumpS),
        n0(r.accelMeters), n1(r.ideal?.targetKmh ?? r.entryKmh), n1(r.dropPct), n0(r.ideal?.jumpX)])));
    if (best) out.push(`★ = best utført: ${segmentLabel(best.segment)}.`);
  }

  for (const r of x.f200s) {
    const g = r.segment, v = views[g.block], id = r.ideal;
    out.push(`\n## ${segmentLabel(g)}${r === best ? ' ★ best utført' : ''} (bolk ${g.block + 1}, ${fmtClock(timing.blocks[g.block].startMs + g.t0 * 1000)})`);
    out.push([
      `- 200 m: ${fmtLap(r.lapTime)} s${r.gearInches ? ` (${n1(r.gearInches)} gear inches, ${r.mpr!.toFixed(3)} m per tråkk)` : ''}, snitt ${n1(r.kmh)} km/t, maks ${n0(r.maxW)} W, snitt ${n0(r.avgW)} W, ${n1(r.kjFlying)} kJ.`,
      `- Tilløp: ${n1(r.kjApproach)} kJ totalt, ${n1(r.wkjApproach)} kJ W′. Rullestart ${r.rollStart !== null ? `${n0(-r.rollStart)} s, ${n1(r.rollKJ)} kJ` : 'ikke med'}.`,
      `- Toppfart ${n1(r.topKmh)} km/t, ${ba(r.topMeters)} (${r.topPlace}). Toppwatt ${n0(r.peakW)} W, ${ba(r.peakMeters)} (${r.peakPlace}).`,
      `- Siste fartsøkning ${n0(r.accelMeters)} m før start/mål (${r.accelPlace}), fra ${n1(r.accelFromKmh)} km/t.`,
      `- W′bal: ${n1(r.balStart)} kJ ved start/mål, ${n1(r.balFinish)} kJ ved mål. Bevegelsesenergi ved start/mål ${n1(r.keStart)} kJ. CdA ${r.cdA?.toFixed(3) ?? '–'} m².`,
    ].join('\n'));
    if (r.rises.length) {
      out.push(`\nFartsøkninger:`);
      out.push(table(['m før start/mål', 'Sted', 'Fra km/t', 'Til km/t', 'Varighet s', 'Snitt W', 'W′ kJ'],
        r.rises.map((q) => [n0(q.meters), q.place, n1(q.fromKmh), n1(q.toKmh), n1(q.duration), n0(q.avgW), n1(q.wkj)])));
    }
    if (r.scores.length) {
      out.push(`\n### Mot ideell innsats: ${r.scoreTotal} %`);
      out.push(r.summary.map((l) => `> ${l}`).join('\n>\n'));
      out.push('');
      out.push(table(['Mål', 'Poeng', 'Deg', 'Ideell innsats'], r.scores.map((q) => [q.label, q.value, q.actual, q.perfect])));
    }
    if (id) {
      out.push(`\nModell: CdA ${r.cdA?.toFixed(3)} m², CP ${n0(id.rider.cp)} W, sprintwatt ${n0(id.rider.pmax)} W fersk og fall τ ${n0(id.rider.tauF)} s (tilpasset beste snitt 1–15 s i treningen), høyeste mulige fart ved start/mål ${n1(id.maxEntryKmh)} km/t, høydeprofil opp ${n0(id.profile.upFrom)}–${n0(id.profile.upTo)} m før, dykk ${n0(id.profile.diveFrom)}–${n0(id.profile.diveTo)} m før start/mål, ${n1(id.profile.H)} m, ρ 1,18, Crr ${(id.rider.crr ?? 0.0025).toFixed(4).replace('.', ',')}, η 0,98. Hopp med ideell innsats fra toppen ${n0(id.jumpX)} m før start/mål (${r.idealJumpPlace}), ${n1(id.jumpS)} s, snitt ${n0(id.jumpW)} W. Faktisk tid i full innsats før start/mål ${n1(id.actualJumpS)} s. Anslått gevinst ${id.gainS.toFixed(2)} s.${id.targetCapped ? ' Modellen nådde ikke helt den faktiske farten ved start/mål.' : ''}`);
    }
    out.push(`\n### Per halve runde`);
    out.push(table(['Strekning', 'Hvor', 'W′ kJ', 'W′ kJ ideell innsats', 'kJ totalt', 'Snitt W', 'km/t inn', 'km/t ut', 'km/t ut ideell innsats'],
      r.splitsHalf.map((q) => [
        q.flying ? `200 m: ${n0(-q.fromM)}–${n0(-q.toM)}` : `${n0(q.fromM)}–${n0(Math.max(0, q.toM))} m før`, q.where,
        n1(q.wkj), n1(q.idealWkj), n1(q.kj), n0(q.avgW), n1(q.kmhIn), n1(q.kmhOut), n1(q.idealKmhOut),
      ])));
    if (r.checks.length) { out.push(`\n### Sjekker`); out.push(checks(r.checks)); }

    // Rådata, 1 s, fra start av tilløpet til mål
    const sp = v.speed.find((q) => q.key === 'raw') ?? v.speed[0];
    const wb = x.wbal[g.block];
    const rows: (string | number)[][] = [];
    const s200 = v.block.passings[g.flyingLap!];
    for (let t = Math.ceil(r.t0); t <= r.t1 + 0.01; t += 1) {
      const m = r.metersAt(t);
      rows.push([n1(t - s200), n0(m), n1(sp && sp.key !== 'lap' ? valueAt(sp, t) : null), n0(v.power[0] ? valueAt(v.power[0], t) : null),
        n0(v.cadence[0] ? valueAt(v.cadence[0], t) : null), n1(wb ? valueAt(wb, t) : null),
        id ? n1(idealKmhAt(id, m)) : '', id && r.balApproach !== null ? n1(r.balApproach - idealUsedAt(id, m)) : '']);
    }
    out.push(`\n### Rådata (1 s)`);
    out.push('Tid er sekunder relativt til starten av den tidtatte 200m. Fart fra ' + (x.speedSource ?? 'ukjent') + '. Watt har ca 0,5–1 s forsinkelse mot fart.');
    out.push('```csv\nt_s,m_for_streken,kmh,watt,kadens,wprime_kj,kmh_estmaks,wprime_kj_estmaks\n' + rows.map((q) => q.join(',')).join('\n') + '\n```');
  }

  if (x.intervals) {
    out.push(`\n## Intervaller`);
    out.push(table(['Drag', 'Varighet', 'Runder', 'Snitt W', 'km/t', 'Variasjon rundetid %', 'Fall fart %', 'Fall watt %', 'Puls', 'Pause før'],
      x.intervals.rows.map((q) => [segmentLabel(q.segment), fmtTime(q.duration), q.laps, n0(q.avgW), n1(q.kmh), n1(q.lapCv), n1(q.fadeKmh), n1(q.fadeW), n0(q.avgHr), q.restBefore ? fmtTime(q.restBefore) : ''])));
    if (x.intervals.checks.length) out.push('\n' + checks(x.intervals.checks));
  }

  out.push(`\n## Runder`);
  views.forEach((v, bi) => {
    const b = v.block, p = b.passings, ex = x.lapExtra[bi];
    out.push(`\n### Bolk ${bi + 1}, ${fmtClock(b.startMs)}`);
    out.push(table(['#', 'Rundetid', 'km/t', '+m', 'Snitt W', 'kJ', 'W′ kJ', 'Kadens', 'Segment'], b.lapTimes.map((lt, i) => {
      const seg = detection.segments.find((g) => g.block === bi && g.type !== 'sprint' && i >= g.lapFrom && i <= g.lapTo);
      const pw = v.power[0];
      return [i + 1, fmtLap(lt), n1((track.length / lt) * 3.6), ex ? n1(ex[i]) : '', n0(mean(pw, p[i], p[i + 1])), n1(energyKJ(pw, p[i], p[i + 1])),
        n1(x.settings.ftp ? aboveKJ(pw, p[i], p[i + 1], x.settings.ftp) : null), n0(mean(v.cadence[0], p[i], p[i + 1])), seg ? segmentLabel(seg) : ''];
    })));
  });
  return out.join('\n') + '\n';
}
