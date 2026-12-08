/**
 * Alle faste tall i fysikken, samlet ett sted. Brukes av F200-modellen (ideal.ts), CdA per runde og
 * stillinger (profile.ts), W′bal (wbal.ts) og appen. Endres et tall her, endres alle beregninger likt.
 * Se variabellista i todo.md for kilde og følsomhet.
 */

/** Lufttetthet (kg/m³). 20 °C, 1013 hPa og 40 % fuktighet gir 1,200. Fast til den hentes per trening fra Karoo-fila. */
export const RHO = 1.2;
/** Drivlinjetap: andel av watten som når hjulet (fastnav, ren kjede). */
export const ETA = 0.98;
/** Tyngdeakselerasjon (m/s²). */
export const G = 9.81;
/** Rotasjonsfaktor: hjulenes treghet lagt til massen i bevegelsesenergi. */
export const ROT = 1.03;
/**
 * Rullemotstand på tre når ingen CdA/Crr-test finnes. Tre med høyt trykk ligger rundt 0,0015–0,002 på trommel;
 * svingene (helning og skrubb) legger til litt. Landevei ligger rundt 0,004.
 */
export const CRR_DEFAULT = 0.0025;
/** Crr som ble brukt før 0,0025 (sammendrag lagret uten crr). */
export const CRR_OLD = 0.004;
/**
 * Beste kadens for sprintwatt (rpm) når du ikke har satt den. Litteraturen for sprintere ligger rundt 120–130 rpm
 * (Dorel mfl. 2005, Douglas mfl. 2021); 115 er standardverdien i Innstillingene.
 */
export const CAD_OPT_DEFAULT = 115;
/** Tidskonstant for fall i sprintwatt (s) når den ikke kan tilpasses fra dataene. */
export const TAU_F_DEFAULT = 20;

/**
 * Den globale modellen: lik for alle brukere. Ny versjon når formler, konstanter eller terskler endres, med en linje
 * om hva som er endret og hva det gjør med tallene. De personlige tallene (vekt, CdA, Crr, CP …) logges for seg.
 */
export const MODEL_VERSION = '1.2';
/** Minst så mange jevne runder i en stilling før feeden kaller det godt grunnlag for CdA (som i posisjonstesten: 8 runder). */
export const CDA_NOTE_MIN_LAPS = 8;
export const MODEL_CHANGES: { v: string; date: string; title: string; text: string }[] = [
  {
    v: '1.0', date: '2026-12-06', title: 'Første versjon',
    text: 'Kraftbalanse på banen med lufttetthet 1,2 kg/m³, virkningsgrad 0,98 i drivverket og rullemotstand 0,0025 til du har testet din egen. CdA regnes per jevn runde og samles i stillinger; en stilling blir med i modellen når den er sett på 4 dager eller du bekrefter den. W′bal etter Skiba, med CP og W′ fra kraftkurven.',
  },
  {
    v: '1.1', date: '2026-12-07', title: 'Gjenkjenning og høyde i banen',
    text: 'F200 krever tilløp og fall i rundetidene og en kort maksinnsats, ikke bare raskeste runde. 500 m gjenkjennes fra 100 m-merket og fra lav fart. Intervaller skilles med watt, så hvilerunder i høy fart ikke slår sammen drag. Høyden i banen regnes per halvrunde med 100 m-passeringen. Treninger regnes med modellen som gjaldt på sin dato.',
  },
  {
    v: '1.2', date: '2026-12-07', title: 'Ryddigere feed',
    text: 'Harde drag (enkeltdrag utenfor serier) står på dagen, ikke i feeden. Godt grunnlag for CdA i feeden krever minst 8 jevne runder i stillingen, som i posisjonstesten. Endrer du samme tall flere ganger samme dag, logges bare den siste endringen. Intervaller inne viser puls inn → ut i stedet for fart i feeden.',
  },
];
