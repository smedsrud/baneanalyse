// Lesing av opplastede filer: gyldige filer gir banedata eller sykkeldata, ødelagte filer en melding som sier hva du kan gjøre.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { readFile } from '../src/lib/readfile';
import { DEMO_CSV, DEMO_FIT, buf } from './helpers';

const csv = fs.readFileSync(DEMO_CSV, 'utf8');
const ab = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const err = (name: string, data: string | ArrayBuffer) => {
  const r = readFile(1, name, data);
  expect(r.ok).toBe(false);
  return r.ok ? '' : r.error;
};

describe('gyldige filer', () => {
  it('MyLaps/Sporthive-CSV blir banedata med tidsrom', () => {
    const r = readFile(1, '2026-11-29_sporthive.csv', csv);
    expect(r.ok && r.kind).toBe('timing');
    if (r.ok && r.kind === 'timing') { expect(r.t.blocks.length).toBeGreaterThan(0); expect(r.t1).toBeGreaterThan(r.t0); }
  });
  it('MyLaps-CSV trenger ikke dato i filnavnet', () => {
    expect(readFile(1, 'runder.csv', csv).ok).toBe(true);
  });
  it('FIT fra sykkelcomputeren blir sykkeldata, ikke innetrening', () => {
    const r = readFile(1, 'ride.fit', buf(DEMO_FIT));
    expect(r.ok && r.kind).toBe('ride');
    if (r.ok && r.kind === 'ride') expect(r.indoor).toBe(false);
  });
});

describe('ødelagte og feil filer', () => {
  it('tom CSV og tom FIT', () => {
    expect(err('2026-11-29_tom.csv', '')).toMatch(/fila er tom.*tidtakingen/);
    expect(err('tom.fit', new ArrayBuffer(0))).toMatch(/fila er tom.*sykkelcomputeren/);
  });
  it('GPX og TCX: last ned originalfila som FIT', () => {
    expect(err('rute.gpx', ab('<gpx/>'))).toMatch(/GPX leses ikke.*FIT/);
    expect(err('okt.tcx', ab('<tcx/>'))).toMatch(/TCX leses ikke/);
  });
  it('zip og regneark', () => {
    expect(err('okt.zip', ab('PK'))).toMatch(/pakk ut fila/);
    expect(err('runder.xlsx', ab('PK'))).toMatch(/regneark leses ikke/);
  });
  it('ukjent filtype nevner hva appen leser', () => {
    expect(err('notat.txt', ab('hei'))).toMatch(/ukjent filtype \(\.txt\).*MyLaps/);
  });
  it('tilfeldige bytes med .fit er ikke en gyldig FIT-fil', () => {
    const junk = new Uint8Array(3000).map((_, i) => (i * 7919) % 251);
    expect(err('soppel.fit', junk.buffer)).toMatch(/ikke en gyldig FIT-fil/);
  });
  it('CSV med .fit-endelse blir gjenkjent som tekst', () => {
    expect(err('runder.fit', ab(csv))).toMatch(/CSV med feil endelse/);
  });
  it('CSV med ukjente kolonner', () => {
    expect(err('2026-11-29_tull.csv', 'hei;på;deg\n1;2;3\n')).toMatch(/kjente ikke igjen kolonnene/);
  });
  it('MyLaps-CSV med bare overskriftslinjen har ingen runder', () => {
    expect(err('2026-11-29_tom.csv', csv.split('\n')[0] + '\n')).toMatch(/ingen runder/);
  });
  it('VinkSite-CSV uten dato i filnavnet sier hvordan fila skal hete', () => {
    expect(err('runder.csv', 'Laptime;Transit\n')).toMatch(/datoen først i filnavnet/);
  });
  it('avkuttet FIT leses likevel (det som er der)', () => {
    const r = readFile(1, 'avkuttet.fit', buf(DEMO_FIT).slice(0, 5000));
    expect(r.ok).toBe(true);
  });
});
