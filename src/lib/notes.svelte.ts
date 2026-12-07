/** Notater per drag eller serie, på enheten (localStorage «tp.notes», nøkkel «sid|id»). Med i backupen. */
const KEY = 'tp.notes';
function read(): Record<string, string> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } }
let all = $state<Record<string, string>>(read());

export const notes = {
  /** Notatet for et drag eller en serie i en trening ('' når det ikke finnes). */
  get(sid: string | null | undefined, id: string): string { return sid ? all[`${sid}|${id}`] ?? '' : ''; },
  /** Lagre mens du skriver; tom tekst sletter notatet. */
  set(sid: string | null | undefined, id: string, text: string) {
    if (!sid) return;
    const k = `${sid}|${id}`, next = { ...all };
    if (text.trim()) next[k] = text; else delete next[k];
    all = next;
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ingen lagring */ }
  },
};
