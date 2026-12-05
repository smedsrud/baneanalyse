import { TrackGeometry, defaultParams } from './track3d';
import { pointAt, type GpsFitInput } from './gpsfit';

/**
 * GPX til Strava, bygd som Vinksite sin: tette punkter langs banen (ca. 4 m), tidsstempel i hele sekunder (flere
 * punkter per sekund), og watt, kadens og puls bare på første punkt i hvert sekund.
 */
export interface GpxMeta { name: string; description: string }
export interface GpxResult { text: string; points: number; seconds: number }

const STEP_MS = 250;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

type Num = number | null;
function lerp(ts: number[], vs: Num[], x: number): Num {
  const n = ts.length;
  if (!n || x < ts[0] - 1500 || x > ts[n - 1] + 1500) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= x) lo = m; else hi = m; }
  if (x <= ts[lo]) return vs[lo];
  if (x >= ts[hi]) return vs[hi];
  const a = vs[lo], b = vs[hi];
  if (a === null || b === null) return a ?? b;
  return a + ((x - ts[lo]) / (ts[hi] - ts[lo])) * (b - a);
}

export function buildGpsGpx(inp: GpsFitInput, meta: GpxMeta): GpxResult {
  const tg = new TrackGeometry(inp.track, defaultParams(inp.track));
  const ts = inp.ride.samples.map((s) => s.ms);
  const pow = inp.ride.samples.map((s) => s.power), cad = inp.ride.samples.map((s) => s.cadence), hr = inp.ride.samples.map((s) => s.hr);
  const out: string[] = [];
  let n = 0, secs = 0;
  const wins = [...inp.windows].filter((w) => w.block !== null).sort((a, b) => a.startMs - b.startMs);
  for (const w of wins) {
    const base = Math.round(w.startMs / 1000) * 1000;
    let lastSec = -1;
    const times: number[] = [];
    for (let x = w.startMs; x < w.endMs; x += STEP_MS) times.push(x);
    times.push(w.endMs);
    for (const x of times) {
      const sec = Math.floor((x - w.startMs) / 1000);
      const stamp = base + sec * 1000;
      const g = pointAt(inp, tg, w.block!, x);
      let ext = '';
      if (sec !== lastSec) {
        lastSec = sec;
        const p = lerp(ts, pow, x), c = lerp(ts, cad, x), h = lerp(ts, hr, x);
        const tp = (h !== null && h > 0 ? `<gpxtpx:hr>${Math.round(h)}</gpxtpx:hr>` : '') + (c !== null ? `<gpxtpx:cad>${Math.round(c)}</gpxtpx:cad>` : '');
        if (p !== null || tp) ext = `<extensions>${p !== null ? `<power>${Math.round(p)}</power>` : ''}${tp ? `<gpxtpx:TrackPointExtension>${tp}</gpxtpx:TrackPointExtension>` : ''}</extensions>`;
      }
      out.push(`<trkpt lat="${g.lat.toFixed(7)}" lon="${g.lon.toFixed(7)}"><ele>${g.alt.toFixed(1)}</ele><time>${iso(stamp)}</time>${ext}</trkpt>`);
      n++;
    }
    secs += (w.endMs - w.startMs) / 1000;
    out.push('</trkseg><trkseg>');
  }
  out.pop();
  const text = `<?xml version="1.0" encoding="UTF-8"?>
<gpx creator="Track Performance" version="1.1" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
<metadata><time>${iso(wins[0]?.startMs ?? Date.now())}</time></metadata>
<trk><name>${esc(meta.name)}</name><desc>${esc(meta.description)}</desc><type>cycling</type>
<trkseg>
${out.join('\n')}
</trkseg></trk>
</gpx>
`;
  return { text, points: n, seconds: secs };
}
