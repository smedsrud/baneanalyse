// Lager den kunstige banetreningen i tests/data (2026-12-06): et 500 m tempoløp fra stående start, som FIT og
// Sporthive-CSV, til testene av tempoløpssiden. Bruk: node tests/tools/gen-tt.mjs tests/data (filene får nytt navn med dato)
import fs from 'node:fs';
import path from 'node:path';
const sdk = await import(path.resolve('node_modules/@garmin/fitsdk/src/index.js'));
const { Encoder, Profile, Utils } = sdk;
const out = process.argv[2];

const L = 200, m = 92, rho = 1.2, cda = 0.25, crr = 0.003, g = 9.81, mpr = (2095 * 60) / 14 / 1000;
const T0 = Date.UTC(2026, 11, 6, 17, 0, 0); // 18:00 norsk tid
const dt = 0.01;
let t = 0, d = 0, v = 0;
const rec = []; // per sekund
const pass = []; // { t, at: 0 | 100 }
let nextLine = 0; // neste passering (m)
function step(P, vTarget = null) {
  if (vTarget !== null) v = vTarget;
  else { const F = P / Math.max(v, 1.5) - 0.5 * rho * cda * v * v - crr * m * g; v = Math.max(0, v + (F / m) * dt); }
  const d0 = d; d += v * dt; t += dt;
  while (d >= nextLine && d0 < nextLine + 1e-9 && v > 0) { pass.push({ t: t - (d - nextLine) / Math.max(v, 1e-6), at: nextLine % L === 0 ? 0 : 100 }); nextLine += 100; }
  if (Math.abs(t - Math.round(t)) < dt / 2) rec.push({ t: Math.round(t), v, d, P: vTarget !== null ? P : P, cad: v > 0.5 ? Math.round((v / mpr) * 60) : 0 });
}
const run = (secs, P, vt) => { const end = t + secs; while (t < end - 1e-9) step(P, vt); };
// Rolig inn til banen: 3 min i 30 km/t
nextLine = 0;
run(180, 150, 30 / 3.6);
// Brems ned til stopp på 100 m-merket
const stopAt = Math.ceil((d + 60) / L) * L + 100;
const v0 = v, s0 = stopAt - d;
while (d < stopAt - 0.05 && v > 0.05) { const rem = stopAt - d; step(0, Math.max(0.05, v0 * Math.sqrt(Math.max(0, rem / s0)))); }
v = 0; run(20, 0, 0);
// Stående start, 500 m
const start = d;
let sec = 0;
while (d - start < 500) { const P = t - Math.floor(t) < 0 ? 0 : 0; sec += dt; const pw = sec < 6 ? 1150 : sec < 14 ? 850 : sec < 25 ? 650 : 560; step(pw); rec.at(-1) && (rec.at(-1).Pp = pw); }
// Rull ut: lav watt, 5 min i 28 km/t
run(300, 90, 28 / 3.6);

// Watt per sekund: gjennomsnitt av det som ble brukt (enkelt: sett ut fra fasen)
const startT = rec.find((r) => r.d >= start && r.v > 0.3)?.t ?? 0;
for (const r of rec) {
  if (r.d < start - 0.01 || r.v < 0.05 && r.d <= start + 0.01) r.P = r.v > 0.5 ? 150 : 0;
  if (r.d > start + 0.01 && r.d - start < 500) { const s = r.t - startT; r.P = s < 6 ? 1150 : s < 14 ? 850 : s < 25 ? 650 : 560; }
  else if (r.d - start >= 500) r.P = 90;
  if (r.v < 0.05) { r.P = 0; r.cad = 0; }
}

// FIT
const enc = new Encoder();
const date = (s) => new Date(T0 + s * 1000);
enc.onMesg(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'hammerhead', product: 0, timeCreated: date(0), serialNumber: 1 });
for (const r of rec) enc.onMesg(Profile.MesgNum.RECORD, { timestamp: date(r.t), speed: r.v, enhancedSpeed: r.v, distance: r.d, power: Math.round(r.P), cadence: r.cad, heartRate: Math.round(100 + Math.min(80, r.P / 10)) });
const last = rec.at(-1).t;
enc.onMesg(Profile.MesgNum.LAP, { timestamp: date(last), startTime: date(0), totalElapsedTime: last, totalTimerTime: last, lapTrigger: 'sessionEnd' });
enc.onMesg(Profile.MesgNum.SESSION, { timestamp: date(last), startTime: date(0), totalElapsedTime: last, totalTimerTime: last, sport: 'cycling', subSport: 'track', thresholdPower: 310, numLaps: 1, firstLapIndex: 0 });
enc.onMesg(Profile.MesgNum.ACTIVITY, { timestamp: date(last), numSessions: 1, type: 'manual', event: 'activity', eventType: 'stop', totalTimerTime: last });
fs.writeFileSync(`${out}/tt-ride.fit`, enc.close());

// Sporthive-CSV: en rad per runde (start/mål til start/mål), med 100 m-splitten
const fins = pass.filter((p) => p.at === 0), mids = pass.filter((p) => p.at === 100);
const hms = (s) => { const x = new Date(T0 + 3600e3 + s * 1000); return x.toISOString().slice(11, 19); };
const dur = (s) => { const h = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60; return `${h}:${String(mm).padStart(2, '0')}:${ss.toFixed(3).padStart(6, '0')}`; };
let csv = 'Transponder,Date,"Start time",Lap,"Total time",Laptime,"Finish to 100m","100m to Finish",Speed,Diff\n,,,,,,,,,\n';
for (let k = 1; k < fins.length; k++) {
  const a = fins[k - 1].t, b = fins[k].t, mid = mids.find((x) => x.t > a && x.t < b);
  const lt = b - a;
  csv += `RN-00000,06-12-2026,${hms(a)},${k},${dur(b - fins[0].t)},${dur(lt)},${mid ? dur(mid.t - a) : ''},${mid ? dur(b - mid.t) : ''},"${((L / lt) * 3.6).toFixed(3)} km/h",\n`;
}
fs.writeFileSync(`${out}/tt-sporthive.csv`, csv);
console.log('runder', fins.length - 1, 'start på', stopAt % L, 'm, varighet', last, 's');
