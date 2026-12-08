# F200-analyse: litteratur, modell og datakontekst

## Mål
- F200 beste tid: 11.7 s. Mål: 10.x s.
- Spørsmål: Hvor brukes energien (kJ) på rundene opp mot den raske runden, og i den raske runden, sammenlignet med det som er teoretisk nødvendig/tilgjengelig? Hvor er mest gevinst per innsats?

## Data og kjente begrensninger
- Karoo FIT: 1 Hz, watt og kadens (ingen HR i 20. nov-filen).
- VinkSite/MyLaps: passeringer ved start/mål og 100 m. Fart er én konstant verdi per runde, alt annet er interpolert.
- Klokkeforskjell Karoo vs MyLaps: 58 s i oktober, ca. ±5 s 20. nov. Ikke konstant.
- Watt har ca. 0.5-1 s forsinkelse/glatting. 1 s ≈ 16 m ved 60 km/t.
- Konsekvens: stol på snitt per runde/løp (rundetid fra MyLaps, snittwatt og kJ per runde fra Karoo). Ikke bruk watt mot fart sekund for sekund.
- Strava viser 0 km/h rett etter lange pausegap (artefakt, ikke ekte data).
- Sensorer: Wahoo-pedaler gir watt per pedalomdreining (ca. 0.55 s ved 110 rpm). Wahoo POWRLINK Zero gir kun balanse, ikke TE/PS.
- Utstyr: 60T foran. Hjulomkrets ca. 2.10 m. 14T bak = 9.0 m/omdr., 13T = 9.7 m/omdr.
- Verifiser banelengde og geometri mot rundetabellen før modellen kjøres.

## Fysikkmodell for nødvendig arbeid per runde
P_mek = [ 0.5 * rho * CdA * v^3 + Crr * m * g * v * cos(alpha) ] / (1 - lambda) + m * v * dv/dt + m * g * dh/dt

- rho: lufttetthet (temperatur, trykk, hall)
- CdA: drag area (estimeres fra virtual elevation eller tilpasses)
- Crr: rullemotstand
- lambda: drivverkstap
- m: rytter + sykkel
- alpha: banking (påvirker normalkraft og rullemotstand i sving)
- dh/dt: høydeendring i banen (potensiell energi, dive/klatring)
- dv/dt: akselerasjon (kinetisk energi)

Bruk: beregn nødvendig kJ per runde fra rundetid og geometri. Sammenlign med målt kJ fra Karoo. Differansen er tap fra teknikk, gearing, kadens, linjevalg og modellfeil.

## Litteratur

### Direkte relevant for F200 og energi
- Analytic Cycling, Fly200: modell som finner optimal akselerasjonsdistanse og dive-punkt ut fra effektkurve.
  http://www.analyticcycling.com/Fly200_Disc.html
- Bos, Slawinski, Slawinski, Stanoev: Modelling of a cyclist's power for time trials on a velodrome. Straights, sirkelbuer, overgangskurver og banking. Luft-, rulle-, sidefriksjon- og drivverkstap pluss kinetisk/potensiell energi. Refererer også Lukes m.fl. (2012), Fitzgerald m.fl. (2021).
  https://arxiv.org/abs/2201.06788
- Temporal power of a cycling sprinter: experiments and effective time theory (Royal Society B, 2025). Utmattelsesmodell med "effective time". Nevner F200 med gravitasjonell potensiell energi som neste steg.
  https://royalsocietypublishing.org/rspb/article/292/2050/20242649/234686/Temporal-power-of-a-cycling-sprinter-experiments

### Hva begrenser F200
- Dorel m.fl. (2005), Int J Sports Med 26(9): 739-746. Pmax i forhold til frontalareal er nøkkelfaktor for 200 m-resultatet.
  https://thieme-connect.de/products/all/doi/10.1055/s-2004-830493
- Douglas, Ross, Martin (2021), Maximal muscular power: lessons from sprint cycling, Sports Med Open 7:48. Kraft-hastighet, aktiveringskinetikk og kadens.
  https://www.doi.org/10.1186/S40798-021-00341-7
- Using Field Based Data to Model Sprint Track Cycling Performance (Sports Med Open, 2021). Feltdata og F200. Merk debatten: kommentar og svar nedenfor.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC7966696/
  Kommentar: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8380600/
  Svar: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8380603/
- Time-dependent force-velocity profiles og gearvalg (Sports, 2023). Gear i OL-F200 økte fra under 7.5 m/omdr. (2000) til 10 m eller mer (2021).
  https://www.mdpi.com/2075-4663/11/1/19
- Applied Sciences 2021 (doi 10.3390/app112412105). Elite sprintere forlater fersk F/v-profil etter under 3 s, effekten faller omtrent eksponentielt.
  https://doi.org/10.3390/app112412105

## Forbehold
Litteraturen er lest som sammendrag og utdrag, ikke full tekst. Sjekk detaljer før tall hentes ut. Kommentarartikkelen hevder at energifrigjøring i sprint under 60 s er begrenset av mekanisk belastning, ikke energitilgang. "Tilgjengelig kJ" er derfor et mykere tall enn "nødvendig kJ".

## Første steg i appen
1. Parametre: m, CdA, Crr, rho, lambda, banegeometri.
2. Funksjon: nødvendig kJ per runde fra rundetid (MyLaps).
3. Målt kJ per runde fra Karoo (snitt, ikke sekundvis).
4. Residual per runde, og for raskeste runde mot de andre.
5. Sensitivitet: hvor mye endrer 10 % i CdA, masse og gearing tiden.
