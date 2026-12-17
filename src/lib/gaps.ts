/**
 * Det som mangler i dataene for en trening, i klartekst med hva det betyr for analysen og hva du kan gjøre.
 * Vises på dagen og dragsidene (F200-sidene har sin egen liste for modellen).
 */
import type { Ride } from './types';
import type { BlockView } from './model';

export interface DataGap { key: 'ride' | 'power' | 'speed' | 'cadence' | 'hr' | 'ftp'; text: string }

export function dataGaps(p: { rawRide: Ride | null; views: BlockView[]; ftp: number | null; hasBlocks: boolean }): DataGap[] {
  const { rawRide, views, ftp, hasBlocks } = p;
  const out: DataGap[] = [];
  if (!rawRide) {
    if (hasBlocks) out.push({ key: 'ride', text: 'Bare rundetider fra banen, ingen sykkeldata. Watt, kadens, puls og vurdering av utførelsen mangler. Last opp FIT-fila fra sykkelcomputeren for samme økt.' });
    return out;
  }
  // Bare bolkene der sykkeldataene dekker bolken teller (bolker utenfor opptaket har eget varsel)
  const covered = views.filter((v) => v.hasRide);
  if (!covered.length) return out;
  const anyPow = covered.some((v) => v.power.length > 0);
  if (!anyPow) out.push({ key: 'power', text: 'Ingen watt i sykkeldataene. Watt, W′bal, CdA og vurdering mot ideell innsats mangler. Sjekk at wattmåleren var koblet til sykkelcomputeren.' });
  if (rawRide.speedSource === 'none') out.push({ key: 'speed', text: 'Ingen fart fra hjulsensor eller kadens. Farten er snittet per runde (eller per 100 m) fra tidtakingen, og CdA og fart i svingene kan ikke regnes.' });
  else if (!covered.some((v) => v.cadence.length > 0)) out.push({ key: 'cadence', text: 'Ingen kadens i sykkeldataene. Utvekslingen kan ikke anslås, og modellen justerer ikke watt for kadens.' });
  if (!rawRide.hrSimulated && !covered.some((v) => v.hr.length > 0)) out.push({ key: 'hr', text: 'Ingen puls i sykkeldataene. Puls inn og ut av dragene og makspuls mangler.' });
  if (anyPow && !ftp) out.push({ key: 'ftp', text: 'Fant ikke terskelwatt (FTP). Legg inn FTP under Innstillinger, eller last opp en trening med hardere drag.' });
  return out;
}
