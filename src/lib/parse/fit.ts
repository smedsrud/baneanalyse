import { Decoder, Stream } from '@garmin/fitsdk';
import type { Ride, RideSample } from '../types';

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** Leser FIT fra sykkelcomputer: 1 s record-punkter og manuelle lap-trykk. */
export function parseRideFit(buf: ArrayBuffer, name: string): Ride {
  const decoder = new Decoder(Stream.fromArrayBuffer(buf));
  if (!decoder.isFIT()) throw new Error('Ikke en FIT-fil');
  const { messages, errors } = decoder.read();
  if (errors.length) console.warn('FIT-feil', errors);

  const records: any[] = messages.recordMesgs ?? [];
  const samples: RideSample[] = records.map((r) => ({
    ms: new Date(r.timestamp).getTime(),
    speed: num(r.enhancedSpeed ?? r.speed),
    cadence: num(r.cadence),
    hr: num(r.heartRate),
    power: num(r.power),
  }));

  // Siste lap-melding er avslutningen av treningen, ikke et trykk.
  const lapMsgs: any[] = messages.lapMesgs ?? [];
  const lapPresses = lapMsgs
    .slice(0, -1)
    .filter((l) => l.lapTrigger === 'manual')
    .map((l) => new Date(l.timestamp).getTime());

  const hasWheel = samples.some((s) => (s.speed ?? 0) > 0);
  const hasCadence = samples.some((s) => (s.cadence ?? 0) > 0);
  if (!hasWheel) for (const s of samples) s.speed = null;
  if (!samples.some((s) => (s.hr ?? 0) > 0)) for (const s of samples) s.hr = null;

  const ftp = num(messages.sessionMesgs?.[0]?.thresholdPower) ?? undefined;
  const indoor = indoorOf(messages);
  const maker = String((messages as any).fileIdMesgs?.[0]?.manufacturer ?? '').toLowerCase() || undefined;
  // Første GPS-punkt (semisirkler → grader); ikke for innetrening, der GPS-en er virtuell
  const SC = 180 / 2 ** 31;
  const pos = indoor ? null : records.find((r) => typeof r.positionLat === 'number' && typeof r.positionLong === 'number' && (r.positionLat !== 0 || r.positionLong !== 0));
  const start = pos ? { lat: pos.positionLat * SC, lon: pos.positionLong * SC } : null;
  return { name, samples, lapPresses, speedSource: hasWheel ? 'wheel' : hasCadence ? 'cadence' : 'none', ftp, start, indoor, maker };
}

/**
 * Innetrening (Zwift, rulle): fila sier det selv, i økta (sport/undersport «virtual»/«indoor») eller i hvem som laget den.
 * Filnavnet brukes ikke, det kan endres.
 */
export function isIndoorFit(buf: ArrayBuffer): boolean {
  try { return indoorOf(new Decoder(Stream.fromArrayBuffer(buf)).read().messages); } catch { return false; }
}
function indoorOf(messages: unknown): boolean {
  try {
    const ses = (messages as any).sessionMesgs?.[0] ?? {};
    const fid = (messages as any).fileIdMesgs?.[0] ?? {};
    const sub = String(ses.subSport ?? '').toLowerCase(), sport = String(ses.sport ?? '').toLowerCase();
    const maker = String(fid.manufacturer ?? '').toLowerCase();
    return /virtual|indoor|trainer|spin/.test(sub) || /virtual/.test(sport) || maker === 'zwift' || maker === 'wahoo_fitness' && /trainer/.test(sub);
  } catch { return false; }
}
