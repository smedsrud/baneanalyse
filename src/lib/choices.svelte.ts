/**
 * Valgene dine per trening, lagret på treningens id (localStorage «tp.choices»), med i backupen:
 * tt = tempoløp bekreftet ('yes') eller avvist ('no'), og CdA bekreftet ('cda': 'yes');
 * segFix = start og slutt du har rettet på drag; notInSeries = drag du har tatt ut av serien sin; marks = egne drag; hidden = drag skjult i dagsgrafen og «vis bare drag».
 * Før lå de under en nøkkel laget av filnavn og starttid («tp.tt.<navn>|<ms>» osv.). De flyttes hit én gang per felt
 * (migrate); de gamle nøklene står igjen som reserve.
 */
export type TTMarks = Record<string, 'yes' | 'no'>;
export type SegFix = Record<string, { t0: number; t1: number }>;
/** Eget drag: felt du har merket selv (start a og slutt b i bolken, og hva det var). */
export interface Mark { id: string; block: number; a: number; b: number; label: string }
export interface Hidden { ids: string[]; only: boolean }
interface Choice { tt?: TTMarks; segFix?: SegFix; marks?: Mark[]; hidden?: Hidden; notInSeries?: string[] }

const KEY = 'tp.choices';
function read(): Record<string, Choice> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } }
let all = $state<Record<string, Choice>>(read());
function save() { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* ingen lagring */ } }
const EMPTY_TT: TTMarks = {}, EMPTY_FIX: SegFix = {}, EMPTY_MARKS: Mark[] = [], EMPTY_IDS: string[] = [], EMPTY_HIDDEN: Hidden = { ids: [], only: false };
function put<K extends keyof Choice>(sid: string | null | undefined, k: K, v: Choice[K]) { all = { ...all, [sid ?? '']: { ...all[sid ?? ''], [k]: v } }; save(); }

export const choices = {
  tt(sid: string | null | undefined): TTMarks { return all[sid ?? '']?.tt ?? EMPTY_TT; },
  segFix(sid: string | null | undefined): SegFix { return all[sid ?? '']?.segFix ?? EMPTY_FIX; },
  marks(sid: string | null | undefined): Mark[] { return all[sid ?? '']?.marks ?? EMPTY_MARKS; },
  hidden(sid: string | null | undefined): Hidden { return all[sid ?? '']?.hidden ?? EMPTY_HIDDEN; },
  notInSeries(sid: string | null | undefined): string[] { return all[sid ?? '']?.notInSeries ?? EMPTY_IDS; },
  setTT(sid: string | null | undefined, tt: TTMarks) { put(sid, 'tt', tt); },
  setSegFix(sid: string | null | undefined, segFix: SegFix) { put(sid, 'segFix', segFix); },
  setMarks(sid: string | null | undefined, marks: Mark[]) { put(sid, 'marks', marks); },
  setHidden(sid: string | null | undefined, hidden: Hidden) { put(sid, 'hidden', hidden); },
  setNotInSeries(sid: string | null | undefined, ids: string[]) { put(sid, 'notInSeries', ids); },
  /** Flytt valg fra de gamle nøklene (filnavn|starttid) til treningens id, for treninger som ikke har valg her ennå. */
  migrate(list: { id: string; startMs: number; timing: { name: string } }[]) {
    let changed = false;
    const next = { ...all };
    const get = (k: string) => { try { const v = JSON.parse(localStorage.getItem(k) ?? 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; } };
    const OLD: [keyof Choice, string][] = [['tt', 'tp.tt.'], ['segFix', 'tp.segFix.'], ['marks', 'tp.ownMarks.'], ['hidden', 'tp.dayHidden.']];
    for (const x of list) {
      const key = `${x.timing.name}|${x.startMs}`;
      for (const [field, prefix] of OLD) {
        if (next[x.id]?.[field] !== undefined) continue;
        const v = get(prefix + key);
        if (!v) continue;
        // Skjulte drag lå som { ids, only }; tom liste eller tomt objekt hoppes over
        if (Array.isArray(v) ? !v.length : !Object.keys(v).length) continue;
        next[x.id] = { ...next[x.id], [field]: field === 'hidden' ? { ids: Array.isArray(v.ids) ? v.ids : [], only: !!v.only } : v };
        changed = true;
      }
    }
    if (changed) { all = next; save(); }
  },
};
