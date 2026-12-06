/** Grafenes x-akse: tid (standard) eller distanse, felles for alle grafene og husket på enheten. */
function read(): boolean { try { return localStorage.getItem('tp.xdist') === '1'; } catch { return false; } }
let dist = $state(read());
export const xmode = {
  get dist() { return dist; },
  set dist(v: boolean) { dist = v; try { localStorage.setItem('tp.xdist', v ? '1' : '0'); } catch { /* ingen lagring */ } },
};
