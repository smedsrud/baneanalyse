# TODO

## Testdag: strategi på F200 (samme gir hele dagen)

Gir: 60/14 hele økten. Ikke bytt underveis. Noter dekktrykk i dagens notat.

Lap-trykk: etter hver F200, ved 2. passering av start/mål etter målgang. Ikke trykk før løpet. Appen kobler lapp til VinkSite-passering i etterkant.

Rekkefølge (ett valg endres om gangen, 2 løp per variant, hvil til watten er tilbake):

| # | Variant | Hva som endres |
|---|---|---|
| 1–2 | A: «som vanlig» | Referanse. Gjør som du pleier. |
| 3–4 | B: sen start | Full gass først på toppen/ved dykket, ikke i bakken. |
| 5–6 | C: tidlig start | Full gass allerede ved foten av bakken. |
| 7–8 | D: rolig opptrapping | Jevn, lavere watt opp bakken, så full gass. |
| 9–10 | A igjen | Kontroll: er du like rask som i #1–2? Viser trøtthet/støy. |

Etter hvert løp, skriv på telefonen eller rope inn:
- Hvordan føltes bena (0–10)?
- Linjevalg (svart / litt opp / langt opp)?
- Hvor tok du av, ca meter eller «i dykket»?

Dag-etterpå:
- Last ned VinkSite-CSV og Karoo-FIT samme dag.
- Send filene hit, så slår jeg dem sammen til én FIT-fil og laster den inn i appen.

## Gir-test (egen dag, etter strategidagen)
- 14T og 15T, ev. 13T. Samme strategi (velg beste fra strategidagen).
- To maks-innsatser per gir, for å måle optimal kadens i stedet for å anta 125 rpm.

## Appen: åpne punkter
- [ ] Sjekk høyde ved dykkstart (ca 3,5 m) mot virkelig bane.
- [ ] Kalibrering: mpr uten å anta at raskeste runder er 200 m.
- [ ] Rullemotstand i svingene (ca 4 % ekstra arbeid ender i dag opp i CdA).
- [ ] Hjulomkrets/rollout som parameter, målt med full vekt på sykkelen.
- [ ] Valg: ikke skaler hver runde til 200 m. Bruk fast meter per omdreining (rollout) og vis distanse per runde fra kadens, som mål på linjevalg (200 m er bare en nedre grense).
- [ ] CdA: bruk bare jevn fart (ikke tilløpet), og vis usikkerhet (±1 s synk ≈ ±0,02). Test stillinger med 4–5 jevne runder per stilling, samme linje.
- [ ] Støtte for 250 m-bane: 200m starter ved 200 m-streken, 50 m etter start/mål, midt i sving 1/2. Profilen (f200Profile) må forskyves.
- [ ] Modellen når ikke faktisk fart ved start på F200 1 (59,7 mot 59,3 km/t). Sjekk CdA og sprintkurve.
- [ ] Rad «Tempo gjennom 200m» og «Fartstap etter toppen» måler nesten det samme. Slå sammen?
- [ ] Tabell med uskalert distanse per runde.
- [ ] Gir-sammenligning 13T/14T/15T som visning.
- [ ] Samle F200-visningen i færre faner.
- [ ] Gjennomgå resten av den utfyllende teksten, fortsatt teknisk.

## Feilhåndtering (neste runde)
- [ ] Tydelig melding ved manglende watt, kadens, fart, FTP, vekt (F200-panelet har «dette mangler» nå, intervall og resten mangler).
- [ ] Generelle feil ved innlasting: ugyldig FIT/CSV, tom fil, feil format, filer fra ulike dager.
- [ ] Beregninger som feiler (modellsøk) skal gi en melding og ikke tom visning.
- [ ] Tekstene når banedata og sykkeldata ikke matcher (ulik tid/dato): i dag dropper analysen sykkeldata uten å si tydelig hvorfor. Skriv om meldingene, og si hva brukeren kan gjøre (velge riktig fil, justere tid).

## Lagring (gjort 2.12)
- [x] Økter lagres i IndexedDB (src/lib/store.ts), liste på startsiden, åpne og slette.
- [x] Opplasting tåler mange filer, sorteres og pares etter tid/dato (src/lib/group.ts).
- [x] Backup og import (én JSON-fil, slår sammen uten duplikater, tar med innstillinger).
- [x] Økta samlet (2.12): intervallserier som én enhet med feil lagt på riktig intervall, F200 samlet med felles nevner.
- [ ] Felles nevner på tvers av økter (samme type over flere dager): trenger lagret analysesammendrag per økt.
- [ ] Mål (F200-tid, FTP/snittwatt på intervaller) som brukeren legger inn, og fremgang mot dem.
- [ ] Sammenligning av økter over tid (F200-tid, beste watt per varighet, CP/W′).
- [ ] Melding om løse filer vises ikke når én økt åpnes direkte.

## Profil og sittestilling (bygget 2.12)
- [x] Sittestilling: CdA per rolig runde på svart, stillinger delt der de skifter, vist i funnene og i profilen. «Raskeste stilling hadde gitt …» på intervaller.
- [x] Profil (#/profil, ikon i appbaren og på forsiden): kraftkurve 5 s–20 min (bane, inne som referanse), CP og W′ fra ekte maksdrag, stillinger, sprint-CdA, makspuls, vekt og kadens. Kilde på hvert tall (fra data / fra test / satt av deg) med lenke til økta.
- [x] Innetrening (Zwift/rulle) kjennes igjen på selve fila og lagres som referanse, blandes ikke inn i analysen.
- [x] Stillingstest gjenkjennes automatisk (minst tre tydelig ulike stillinger i samme trening).
- [ ] Navn på stillingene (oppreist, drops, hoods …) satt av brukeren.
- [ ] Sprint-CdA i F200 på 2.12 ble 0,15, urimelig lavt. Sjekk utveksling/fart fra kadens og watt den dagen.
- [ ] CP-test (3 + 12 min) gjenkjent som test (i dag bare «fra data» når 12 min er nær FTP).
- [ ] Bruke profilens sprintkurve (historikk) i F200-modellen når én F200 gir for lite data.
- [x] Rullemotstand: standard Crr 0,0025 for tre (var 0,004, landevei). Eldre lagrede stillinger regnes om. CdA/Crr-test (Chung-metoden: 3+ jevne drag på 5+ runder i ulik fart, samme stilling) gjenkjennes, bekreftes med bryter og brukes i stillinger og F200-modellen.
- [ ] CdA/Crr-test testet bare med kunstige runder. Test med en ekte protokoll (f.eks. 8 runder på 35, 45 og 55 km/t).
- [ ] Dekk og trykk i innstillingene, så testen kan sammenligne oppsett (f.eks. 140 mot 180 psi). Én ting om gangen.
- [ ] Temperatur i hallen (lufttetthet, i dag fast 1,2), helst lagret per trening.
- [x] Ingen antakelse om svart strek: med klinge og omkrets satt regnes utviklingen fysisk (klinge/tannhjul × omkrets), rundene brukes bare til å finne tannhjulet. Stillinger og CdA bruker faktisk distanse per runde.
- [ ] Mål hjulomkretsen med rulletest. Dataene fra 29.11 og 2.12 krever minst ca 2125–2133 mm (med 60T) for at de raskeste rundene skal bli 200 m; 2095 mm er for lite.

## Tempoløp (bygget 2.12)
- [x] Gjenkjenner 500 m, 1 km og forfølgelse 2/3/4 km: stående start, startsted (start/mål eller forfølgelsesstreken 90/190 m), distanse og slutt på distansen, intensitet. Kjøres før F200 og intervaller, så rundene ikke blir intervaller.
- [x] Bekreft med bryter på kortet og på siden; «Det var ikke et tempoløp» gjør det til vanlig drag. Lagres per trening.
- [x] Side per løp: tid, mellomtider per runde og km, start, fordeling, W′bal ved mål, CdA i jevne runder.
- [ ] Testet bare med kunstig 3000 m (ingen ekte stående start i filene ennå). Test med ekte 500 m, kilo og forfølgelse.
- [ ] Ideell fordeling for forfølgelse (jevn plan fra CP/W′ og CdA), og «tapt tid» per km mot den.
- [ ] Fellesstart (keirin, matchsprint, scratch, poengløp) som senere utvidelse.

## Forslag til utvidelse senere
- [ ] Sammenligne med andres filer (annen rytter): egen funksjon, ikke blandet inn i egne økter. Appen er personlig; filnavn er for svakt til å kjenne igjen rytter (VinkSite kan endre navnene). Ingen rytterprofiler før det trengs.
- [ ] Flere treninger med lang tid imellom: vis FTP og W′ per økt tydeligere, og vurder W/kg når vekt per økt lagres.

## Annet
- [ ] Squat-test (fri stang med sikring) etter sykdom, regn om 5/3/1.
- [ ] Neste 4×4: 315 W, +5 W-regelen.
- [ ] Melding til VinkSite/Velodromen om live-feed, API, tidsoppløsning og fotocelle.
