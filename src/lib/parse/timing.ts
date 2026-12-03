import type { TimingSession } from '../types';
import { parseVinkCsv } from './vinksite';
import { isMyLapsCsv, parseMyLapsCsv } from './mylaps';

/** Tidtaking i CSV: MyLaps/Sporthive (med 100 m-passeringer) eller VinkSite, kjent igjen på kolonnene. */
export function parseTimingCsv(text: string, fileName: string): TimingSession {
  return isMyLapsCsv(text) ? parseMyLapsCsv(text, fileName) : parseVinkCsv(text, fileName);
}
