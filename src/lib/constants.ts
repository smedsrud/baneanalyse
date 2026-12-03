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
