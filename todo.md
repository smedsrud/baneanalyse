# TODO

## Farger og uttrykk i grafene: sett av en hel kveld (17.12)
Ikke landet. Ta det samlet, ikke bit for bit.
- Regel som står: kropp i varme farger, sykkel i kalde, én farge per mål i alle grafer, terskler (LT1/LT2) nøytrale. Fargene ligger som `--c-*` i `src/app.css`.
- Nå i appen: paletten «Bold & premium» (`Til inspirasjon/Screenshot 2026-12-17 at 23.22.55.png`, forslag `bold`), lagt inn sent 17.12. Første forsøk, «Kropp varm / Sykkel kald» (`…21.45.14.png`), ble for dempet.
- Prøvd 17.12, med ekte data fra trappetesten (`Til inspirasjon/fargeforslag 17.12/`, åpne .html i nettleseren):
  - `farger`: hierarki, én farge per familie, mer mettet. Ikke valgt.
  - `polert`: mørkt glass, lys emalje, neon. For glødende.
  - `eksklusiv`: grafitt og champagne, elfenben og blekk, midnatt og messing. Retningen «polert, eksklusivt», ikke avgjort.
  - `retro`: paletten «Retro sport» (`Til inspirasjon/Screenshot 2026-12-17 at 23.17.53.png`). Ikke avgjort.
- Må avgjøres: palett, lys og mørk modus (egen palett for hver?), strektykkelse og hierarki (hvilke linjer er hovedlinjer), glatting av kurver (vis glattet zoomet ut, ekte verdier zoomet inn?), typografi i grafene (versaler, seriff for tall), sonefarger (Seilers tre soner) og hvordan LT1/LT2 merkes.
- Kjente feil uansett valg: LT1-etiketten kan havne oppå linjene; α1 legger seg over alt (eget felt under hovedgrafen?).

## F200 er fortsatt for dominerende i koden (kartlagt 17.12)
F200 er det eneste draget med full analyse. Resten (intervall, tempoløp, serie, sprint) er gjenkjent og har egne sider, men ikke samme dybde.
| Område | F200 | Resten |
|---|---|---|
| Analyse (`analysis.ts`) | ca 840 av 1237 linjer (`f200Report`, overskrift, poeng) | `intervalReport` ca 75 linjer |
| Fysikkmodell (`ideal.ts`, 690 linjer) | bare F200 | ingen «slik burde det vært kjørt» |
| Nøkkelfunn (`findings.ts`) | `Finding.report` er alltid en `F200Report` | gir aldri nøkkelfunn på dagen |
| Avspilling (`playview.ts`) | spøkelse, ideell W′, klokke på gulvet, rundebrikke | tempoløp har klokke på gulvet |
| Favoritter | eget lagret format (`FavF200`) og egen sammenligning | generisk rad |
| Lagret sammendrag (`SessionSummary`) | eget felt `f200`, `FeedSummary.nF200` | ingen egne felt |
| Navigasjon (`route.ts`) | egen kategori `#/f200` | samlet under «Annet» |

Bundet til 200 m-bane: F200 regnes som én flygende runde av `track.length` (`analysis.ts`, `s200/e200`), feil på 250 m der tidtakingen starter ved 200 m-streken. Høydeprofilen (`f200Profile`) og tersklene i `isF200` er målt på Asker (6 F200).

Forslag i rekkefølge (alle er arkitekturvalg som også endrer det brukeren ser, ikke startet):
- [ ] **Generelle funn:** `Finding` peker på et hvilket som helst drag (ikke `F200Report`), så intervaller, tempoløp og serier gir nøkkelfunn på dagen. Størst gevinst.
- [ ] **Flygende innsats over en distanse, ikke banelengde:** F200 som 200 m fra 200 m-streken, så den virker på 250 m-baner, og flygende 250/500 og kilo kan bruke samme maskineri (henger sammen med Baneprofil og 250 m-baner).
- [ ] **Avspilling og favoritter per type drag:** f.eks. spøkelse for jevn fart på tempoløp, felles lagret format for favoritter.
- [ ] Mindre: egen kategori i navigasjonen for tempoløp/intervaller, og `SessionSummary` med drag generelt i stedet for `f200`-feltet.

## Automatiske tester (17.12)
`npm test` (Vitest, i `tests/`) og `npm run check` (typesjekk, også av testene). Kjøres av GitHub Actions ved hver push (`.github/workflows/test.yml`); publiseringen til Pages venter ikke på dem.
- [x] Lesing av filer (`readfile.ts`): gyldige filer og alle feilmeldingene for ødelagte filer.
- [x] Manglende data: varianter av eksempel-FIT-en uten watt, kadens, puls og fart lages i testen (`tests/helpers.ts`), og «Mangler i dataene» og W′bal sjekkes for hver.
- [x] Paring av tidtaking og sykkelfiler (`group.ts`) og meldingene når de ikke passer i tid eller dato.
- [x] Baneprofilen: Asker-målene og at hvert mål har en kilde (fant at `bankBend` manglet kilde).
- [x] Fasit for hele analysen av eksempeldataene (`tests/__snapshots__/`): synk, drag, F200, funn og sammendraget. Er en endring i tallene ment: `npm test -- -u` og se over diffen.
- [ ] Ekte filer fra flere dager som fasit (tempoløp, trappetest, økt uten bane, innetrening), lagt i `tests/data/`.
- [x] Tester av sidene (17.12, Playwright, `e2e/`, `npm run test:sider`): sideteksten på 19 sider med eksempeldataene mot fasit (`e2e/__snapshots__`), på PC og mobil; klikk (rediger intervall, 2D/i banen, tempoløp med bryter); to treninger (feed, kalender, favoritter); feil (ødelagte filer i køen, uten watt, uten kadens, bare rundetider). Testen stopper ved feil i siden. Kjøres i GitHub Actions, med rapport og opptak ved feil. Tar ca 2,5 min.
  - Fant to feil som er rettet: rekkefølgen i køen hang av hvilken fil workeren leste ferdig først, og synkteksten kunne si «sannsynlig +Infinity til −Infinity s» når beste forskyvning kom fra finjusteringen (`align.ts`, test i `tests/align.test.ts`).
  - Sammenligner tekst, ikke skjermbilder og stiler (de avhenger av fonter og maskin). Stil og bilder sjekkes fortsatt for hånd ved store flyttinger av CSS.
- [ ] Regler for gjenkjenning (`detect.ts`), W′bal og CdA med små konstruerte eksempler der svaret er kjent.

## Konseptet (fugleperspektiv, 16.12)
**Track Performance er en personlig banetrener som husker.** Du laster opp tidtakingsfila og Karoo-fila fra samme økt. Appen forstår hva du gjorde (F200, tempoløp, drag, intervaller) og spør deg når den er usikker. Den forklarer på dagligtale hvor tid og energi gikk og hva du kan prøve neste gang. Over tid sammenligner den dager, gir og strategier og foreslår neste test. Alt ligger lokalt på enheten.
- **Data inn:** tidtaking (Sporthive/MyLaps) og Karoo-FIT. Senere RR fra H10 (karoo-rr), venstre/høyre-balanse og eventuelt bevegelse fra H10.
- **Motor:** gjenkjennere (se «Gjenkjenning: omskriving»), fysikkmodell (F200 som energimodell, W′, CdA, Crr, lufttetthet, banegeometri) og kalibreringer, alle med usikkerhet vist. Appen sier «jeg vet ikke» når det er sant.
- **Visning:** adaptiv feed som glir fra dag til serie til drag, i dine egne ord.
- **Skiller seg fra andre:** koblingen mellom tidtakingsfil og Karoo, og F200 som energimodell (se «Konkurrenter og marked»).
- **Åpne valg:** (1) bare for deg, eller klubb og andre ryttere (flere baner og rytterprofiler)? (2) bare etter økta, eller også live på Karoo? (3) låse synk og kalibrering først, eller legge til flere løpstyper først?

se mappen inspirasjon - vi kan lage en "virtuell vindtunell" der man går enda dypere inn på forskjellige posisjoner og utstyr. 
Adaptive Insights
se https://momnium.com/tools/gear-calculator
se https://momnium.com/tools/metabolism
se https://www.trackcycling.org/tools.html
se https://www.velodrome.shop/faqtips
vi kan innføre en mer adaptivt design eller evolving interface, basert på brukerns/ rytterns egenskaper - sprinter eller endourance?
automatsk legge til en bra utført økt i en sammenligning mot andre 
lagt til av meg:
-Levende datavisualiseringer, Adaptive grensesnitt, Grensesnitt med kontinuitet
-inne intervaller, lite interessant med fart der. kan strykes fra feed, hr inn og ut er det som gjelder. ev. rr/hrv hvis vi får inn det. 
## Grensesnitt: levende, adaptivt og med kontinuitet (8.12)
- [ ] **Levende datavisualiseringer:** grafer som tegner seg opp og glir mellom tilstander i stedet for å hoppe (Svelte `tweened`/`spring`, overganger). Først: bytte watt/fart og tid/distanse, zoom i dagsgrafen, og RR-opptaket live.
- [ ] **Adaptive grensesnitt:** vis det som gjelder for treningen og enheten. Inne: puls inn → ut, ikke fart (gjort i feeden, på seriesiden og dragsiden 8.12). Videre: F200 mot intervaller mot rolig, telefon på banen mot PC hjemme.
- [ ] **Adaptivt etter bruksmønsteret ditt:** appen lærer hva du gjør etter opplasting og gjør det før du ber om det. Motsatt av Strava, der du alltid må gå tilbake på en lagret trening for å skjule kartet eller fylle ut et felt som ikke vises første gang. Eksempler: åpne treningen på siden du pleier å gå til (F200, serie), vis notatfeltet med en gang hvis du ofte skriver notater, foreslå typen (test, ritt) du pleier å sette, og husk visningsvalg per type trening.
- [ ] **Grensesnitt med kontinuitet:** kortet eller grafen glir over i neste side (feed → serie → drag) med View Transitions, i stedet for sideskift.
- [ ] **Knapper reagerer på berøring** (rundeboksene i dagsgrafen gjort 8.12, resten gjenstår): synlig trykk (litt nedskalering eller mørkere) med en gang fingeren treffer, også på telefon, der `:hover` ikke finnes.

## Analysen: hva vi ser etter (notat 11.12)
Analyseteksten er kjernen. Disse spørsmålene skal den kunne svare på, per drag og ved sammenligning:
- Raskere fordi kapasiteten har økt, fordi teknikken er bedre, fordi CdA er lavere, eller fordi kreftene er bedre disponert?
- Hvilke forbedringer har faktisk gitt utslag i konkurranse?
- [ ] **Taktisk eller fysiologisk** som hovedspørsmål når to drag sammenlignes (finnes for F200 som «Taktikk»/«Krefter», utvid til sammenligning og andre øvelser).
- [ ] Per øvelse: F200 (inngangsfart, akselerasjon, toppfart, fartstap), 500 m/kilo (start, akselerasjon, stabilisering, avslutning; kilo mangler ekte løp), 3/4 km forfølgelse (rundetider, pacing, effektfordeling, fatigue), sprint (akselerasjon, toppfart, disponering), intervaller (repetisjonsevne, variasjon mellom drag, restitusjon; se «Intervallsett: aktiv eller passiv pause»).
- [ ] **Form på analyseteksten** (bilde «Session insights» i `Til inspirasjon/`, 8.12): tre deler. Prestasjon (tid mot forrige sammenlignbare forsøk), gjennomføring (ett forbedringsområde, f.eks. «oppkjøringen: lavere fart inn i målesonen enn i ditt beste forsøk») og foreslått test (f.eks. «gjenta F200 med fokus på oppkjøring, hold resten likt»). Foreslått test er det samme som «anbefalte tester» under Gratis/Pro.
- [ ] **Adaptive innsikter** (bilde med tekst i `Til inspirasjon/`, 8.12): ikke de samme innsiktene for alle. Sprinter får akselerasjon, forfølgelsesrytter pacing, aero-rytter CdA. Ser brukeren ofte på W′bal, løftes den fram. Henger sammen med «Adaptivt etter bruksmønsteret ditt» under Grensesnitt.
- NB fastnav: kadens = fart og watt/kg = watt i samme gir. Kadens som eget mål gir bare mening ved stående start.

## Visualisering: fra gimmick til verktøy (notat 11.12)
Problemet i dag er unøyaktig posisjon. Det må løses før noe av det under er verdt å bygge.
- [ ] **Debug-visning bak `?debug`:** vis under avspilling (på skjermen, ikke konsoll per bilde):
  1. rawPosition: distanse fra hjul/kadens (`dAt(t)` i `model.ts`)
  2. correctedPosition: skalert til 200 m mellom passeringene (`positionAt`)
  3. renderedPosition: punktet i 3D (`dFromMeters` + sideforskyvning i `Track3D.svelte`)
  4. synkforskyvningen (±1 s ≈ ±17 m i 60 km/t, trolig største feilkilde)
  pluss én linje per passering med avvik.
- [ ] **Mål feilen:** regn posisjonen uten 100 m-passeringen (MyLaps) og se hvor langt fra 100 m den havner ved passering. Gir feil i meter per runde, og et tall å måle forbedringer mot.
- [ ] Begrensning: Karoo logger 1 Hz, ca 17 m mellom punkter i 60 km/t (ca 12 per runde). Sving mot langside går, meterpresisjon ikke.
- [ ] **A. Velg hva som farger banen:** watt, fart, akselerasjon (finnes for watt i `WattMap`/`Track3D`). Kadens og watt/kg gir samme bilde på fastnav.
- [ ] **B. Akselerasjon og fartstap langs banen:** hvor starter akselerasjonen, hvor lenge, hvor kraftig, hvor tapes fart, hvor mye gjenvinnes på langsiden. Piler langs banen. Fartstap i sving er delvis geometri (høyde/dykk, sykkelen går lengre vei enn tyngdepunktet når den lener seg) og må regnes mot modellen, ellers blir det misvisende. Ikke «bremsing», det er ingen brems.
- [ ] **C. To drag i samme 3D-modell:** hvor raskere, mer watt, tid vunnet/tapt, taktisk eller fysiologisk (bygger på `FavCompare` og spøkelsesrytteren).
- [ ] **D. Strategier i 3D:** fysikkmodellen finnes (`ideal.ts`). Nytt: simuler jevn effekt, hard start, kontrollert første halvdel, hard siste km, optimal ut fra CP/W′, og spill av mot faktisk gjennomføring. Se også ideell fordeling for forfølgelse under Tempoløp.
- [ ] **Sensitivitet: hva er en endring verdt** (bilde Swiss Side i `Til inspirasjon/`, 8.12): tabell med tid spart på F200 (og forfølgelse) for +1 W, −0,5 kg, −0,001 CdA og −0,0001 Crr, regnet med `ideal.ts` for rytterens egne tall. Grunnlag for «virtuell vindtunnel» øverst i todo.
- [ ] **Optimal plan per del av banen** (samme bilde): watt per del (sving/langside/dykk) og om aero, watt eller masse betyr mest der. Bane-varianten av Swiss Sides segmenttabell.
- [ ] **Klikk et sted på banen:** alle paneler viser data for det området (krever nøyaktig posisjon, se over).

## Gratis/Pro (notat 11.12, beslutning, ikke bygg ennå)
- Gratis, forstå prestasjonen: full analyse av enkelttreninger, runde- og splittider, watt/puls/kadens/fart, taktisk analyse, grunnleggende pacing, enkle fysiologiske nøkkeltall, lokal historikk.
- Pro, forbedre prestasjonen: individuell prestasjonsmodell, kalibrering av fysiologiske parametere, avansert CdA/aero-simulering, kontrafaktiske scenarier, optimal pacing, sammenligning av mange treninger og konkurranser, utvikling og begrensende faktorer, anbefalte tester.
- [ ] Avklar: appen har ingen konto eller server (det skiller den fra konkurrentene). Pro krever en måte å låse opp på. Flere Pro-punkter finnes allerede gratis (ideell F200 og tapt tid er kontrafaktiske, CP/W′ i profilen).

## Testdag 6.12: synk, kadens, trappetest (LT1/LT2, CdA/Crr) og 500 m
Fra lett til hardt. Samme gir og samme stilling hele dagen. Noter dekktrykk, gir, temperatur i hallen og vekt.
Lap-trykk bare ved start, ved hvert stopp og ved hvert trinnskifte i trappetesten.

| # | Test | Tid | Hva appen får |
|---|---|---|---|
| 0 | Start Polar-opptak (H10, hele økta som én økt) og Karoo. Trykk lap ved start/mål. | – | Felles tidsanker for RR, FIT og MyLaps |
| 1 | Oppvarming på svart, jevnt | 10 min | Pulsbaseline og HRV i ro |
| 2 | Synk-test: lap på start, stopp helt med forhjulet på 190-linja, stå 10 s, full start, én runde | 5 min | Forsinkelse per strøm (watt, kadens, fart) mot Sporthive |
| 3 | Kadens og omkrets: rolig 190 → 90, stopp, tilbake til 190, to–tre ganger, samme veivstilling | 5 min | Kadensfaktor og hjulsensor mot kjente 100 m |
| 4 | Trappetest på svart: 4 min per trinn på 150, 180, 210, 240, 270, 300, 330 W (til det blir tungt). Lap ved trinnskifte. Ikke reis deg. | 25–30 min | LT1/LT2 (DFA-α1 fra RR, og puls per watt), CdA og Crr fra jevne drag i ulik fart, stillingen bekreftet |
| 5 | Hvile, rolig | 15 min | Restitusjon i HRV |
| 6 | 500 m fra stående start på start/mål | 1 min | Tempoløp, start, akselerasjon, beste 5/10/20 s |
| 7 | Eventuelt 1000 m, bare hvis frisk etter 500 | 1,5 min | Nytt punkt for W′ og CP |

- [ ] Polar: få økta inn i Polar Flow (Beat synket ikke korte økter; prøv Flow-appen) og finn RR-eksport på flow.polar.com. Legg eksempelfila i roten.
- [ ] Appen: innlesing av RR-fil (Polar Flow), koblet på klokkeslett til FIT og MyLaps.
- [ ] Appen: DFA-α1 i glidende vinduer (ca 2 min), LT1 ved α1 ≈ 0,75 og LT2 ved ≈ 0,5, i watt og puls. Vis i profilen.
- [ ] **Bygges (bestemt 7.12): RR-opptak i appen.** Chrome (Web Bluetooth) på Mac/PC eller Android, for rulla. H10 sender RR i den vanlige pulsmeldingen (0x180D/0x2A37, flere RR per melding, 1/1024 s), og tåler to tilkoblinger (Zwift + Chrome). Virker ikke i Safari på iPhone; på banen trengs fortsatt en app med RR-eksport (engangskjøp, for eksempel iOSHrAnalysisPH10 Pro eller HRV Logger; Elite HRV og Kubios gir ikke RR ut gratis). Forbilde: github.com/williamma621/HRV-Recording-Webapp (MIT, ca 20 linjer for lesingen), men den mangler klokkeslett.
  - Klokkeslett: lagre starttid (epoch) og tid per Bluetooth-melding, så fila kan synkes mot Zwift/Karoo på klokka. Reserve: synk på pulskurven mot FIT-fila (samme H10).
  - Lagres løpende på enheten (IndexedDB), så ingenting forsvinner hvis fanen lukkes. Kobles til treningen når FIT-fila lastes opp. Eksport til CSV.
  - Live-visning i vår stil: puls, RR (tachogram), RMSSD og DFA-α1 i glidende vindu, andel feilslag. Svelte-overganger og tall som ruller (Roll), som i resten av appen.
  - Etterpå: DFA-α1 i dagsgrafen og LT1/LT2 i profilen (punktene under).
  - [x] Steg 1 (15.12, testet med H10 i ro 16.12: 0 % feilslag, α1 1,33, RMSSD 12): tilkobling på profilsiden («Puls og RR»), puls, RR, hudkontakt og batteri, feilslag (utenfor 300–2000 ms eller > 20 % fra median), RMSSD siste min, RR-graf (`RrChart`) med bpm på høyre akse (`hrm.svelte.ts`).
  - [x] Steg 2 (15.12): lagres i IndexedDB (egen tabell `rr`, databaseversjon 3) hvert 10. s og ved stopp, med i backupen. Siste opptak vises når appen åpnes; mer enn 10 min siden siste slag gir nytt opptak.
  - [x] Steg 3 (15.12): DFA-α1 (bokser 4–16 slag, vindu 2 min, hvert 5. s; null ved > 5 % feilslag eller < 80 gode slag). Høyre akse i RR-grafen 0–1,5 med strek ved 0,75 (LT1) og 0,5 (LT2); RMSSD i avlesningen. Testet på kunstig støy (hvit 0,67, brun 1,54), ikke på ekte opptak.
  - [x] Ny tilkobling av seg selv (16.12) når forbindelsen ryker uten Stopp: etter 1, 2, 5, 10 s, så hvert 15. s så lenge siden er åpen. Etter omlasting må beltet velges på nytt (Chrome krever trykk).
  - [x] Liste over lagrede opptak på profilsiden (16.12): dag, start, varighet, slag, feilslag; trykk åpner. «Last ned opptak» (CSV) og «Slett» for det som vises. Ett opptak per post (id = starttid), flere per dag.
  - [x] LT1/LT2 i puls (16.12): rett linje α1 mot snittpuls (2 min) der α1 er 0,3–1,1, lest av ved 0,75 og 0,5. Bare når α1 har gått fra over 0,8 til under 0,7, minst 12 punkter, r ≤ −0,7, og ikke over høyeste puls i testen. LT2 krever α1 ned til 0,55. Vist som tall og markert på pulsstreken. Testet bare på kunstige data.
  - [x] Første ekte trappetest (17.12, 110–335 W, stoppet 1 min inn i 335): rene data (6 feilslag av 5350), men RMSSD bare ca 2 ms over 140 puls, så korte pulsbølger (RR 420 → 449 → 409 ms på 20 s ved 17:30) løftet α1 til 1,5 i nøyaktig 2 min (vinduet). Rettet: trendfjerning med smoothness priors (λ 500, som Kubios) før DFA, og tersklene bare fram til høyeste puls. Gir LT1 152 bpm / 272 W, stabil fra 17:34; LT2 ikke nådd (anslag 171 bpm / ca 345 W, over testens høyeste). Filene ligger i `trappetester/`.
  - [x] Under testen (17.12): «Skjul graf» (tallene står), og grønn «mottar data» / rød «mistet forbindelsen» ved beltet (ingen melding siste 3 s).
  - [ ] Neste trappetest: fortsett til α1 er under 0,5 i minst ett helt trinn (eller til det ikke går lenger), så LT2 kan leses av. Unngå å drikke eller endre stilling midt i trinnene.
  - [ ] Før helnatt-opptak: RMSSD- og α1-kurvene i `RrChart` leter gjennom alle slag for hvert vindu (for tregt med ca 30 000 slag). Binærsøk til vinduets start.
  - [x] Steg 4 (17.12): opptaket kobles av seg selv på klokkeslett til lagret trening samme dag med watt (Zwift eller Karoo, den som dekker mest). Snittwatt i samme 2-minuttersvindu som α1, egen rett linje α1 mot watt, LT1/LT2 i watt og puls på profilsiden og i grafen. Testet bare på kunstige data. Ingen finjustering av klokka på wattsprangene ennå (Mac og Zwift går på samme nettklokke, og vinduet er 2 min).
  - [ ] Vurder senere: Polars egen strøm (PMD) gir EKG 130 Hz og akselerometer, også fra Chrome. EKG gir sikrere slagtider og feilslag.
- [ ] Appen: kjenne igjen trappetest (trinn med jevn watt), og anslag på LT1/LT2 fra puls per watt også uten RR.
- [ ] Appen: LT2 fra CP og pulsen i lange drag rundt CP (uten egen test).
- [ ] **Watt i LT1/LT2-testen på rulla (16.12).** Trappetesten i Zwift måler i dag bare RR/puls. Legg på watt fra trenerens watt (Zwift-FIT) per trinn: snittwatt de siste 1–2 min av hvert trinn (puls og α1 henger 30–60 s etter), og interpolér mellom trinnene til α1 krysser 0,75 (LT1) og 0,5 (LT2). Vis watt og puls ved begge.
  - Klokke: H10-opptaket og Zwift-FIT må ligge på samme klokke. Bruk wattsprangene ved trinnstart som fast punkt for å legge dem oppå hverandre (som lap-trykkene på Karoo).
  - Merk wattkilden per test (trener på rulla eller Wahoo-pedaler). Ikke bland dem i samme profil uten merking. Rulla kan kjøres med Wahoo-pedalene på Zwift-sykkelen, så begge målingene finnes i samme økt (16.12) og kan sammenlignes.
  - Terskelverdiene 0,75 og 0,5 er gjennomsnitt for mange utøvere. Sammenlign med din egen laktat- eller FTP-test før sonene brukes.
  - To pulsbelter eller H10 med to tilkoblinger (Zwift og appen) er begge mulig (bekreftet 16.12).
- [ ] **Idé: live bane under testen (16.12).** Vis rytteren på 3D-banen mens testen kjøres (Track3D/TrackPlay finnes). Krever sanntidsdata fra trener og H10 via Web Bluetooth (Chrome på Mac/PC/Android, ikke Safari på iPhone). Zwift har ikke åpent API for sanntid, og treneren tillater få tilkoblinger, så enklest er at appen styrer trinnene selv (ERG) og erstatter Zwift for denne testen. Fart på banen fra watt via modellen (`ideal.ts`) eller fra treneren; velg etter prøving. Billig forstadium: spill av testen på banen etterpå (TrackPlay).
- [ ] **RR på banen (16.12).** Mangler fortsatt en løsning uten telefon i lomma. Alternativer, i rekkefølge etter innsats:
  1. Telefonapp som logger RR parallelt med Karoo (H10 med to tilkoblinger, eller to belter). Synk mot FIT via lap-trykk og pulskurven.
  2. **Egen Karoo-extension (ønsket, 16.12: appen kjører bare på Mac med Chrome og kan ikke bæres på kroppen).** Kotlin, Hammerheads karoo-ext SDK. Les RR fra H10 over Bluetooth. Kan ikke testes uten Karoo; ny verktøykjede (Android Studio) ved siden av Svelte.
     - **Første valg: RR inn i selve FIT-fila (funnet mulig 16.12).** karoo-ext har en egen kanal for FIT, `startFit(emitter: Emitter<FitEffect>)`, ikke en `KarooEffect` (derfor stod det ikke i effektlisten). Den har `WriteToRecordMesg`, `WriteToSessionMesg` og `WriteEventMesg`, og `DeveloperField` (navn, enhet, FIT-basetype) eller et vanlig felt etter nummer (`FieldValue(7, ...)` er watt). Eksempelet skriver «Doughnuts Earned» som developer field i hver record-melding. Ingen egen `hrv`-melding er sett, så RR må pakkes i developer fields i recordene (for eksempel `rr1`–`rr4` i ms som uint16, pluss antall), siden record skrives omtrent 1 gang i sekundet og pulsen kan gi opptil 3 slag i sekundet.
     - **Reserve: egen RR-fil ved siden av** (CSV med tidsstempel fra Karoos klokke, ingen sky og ingen konto), hvis developer fields ikke blir med i FIT-fila eller mister slag.
     - **Å teste først:** at developer fields faktisk ligger i FIT-fila etter økta, at ingen slag mangler (sammenlign med telefonopptak av samme H10), og at appens FIT-leser (`@garmin/fitsdk`) leser developer fields. Under pause skrives ingen records, så RR i pausen forsvinner (eller bufres til neste record).
     - **Lest i kildekoden 16.12 (klonet karoo-ext og velovigil-karoo):** FIT-skriving krever `fitFile="true"` i `extension_info.xml` og karoo-ext ≥ 1.1.4 (standardfelt Karoo ikke kjenner krever ≥ 1.1.10 og base-type). `FieldValue` har én `Double` per felt, ingen arrays, og bare record-, session- og event-meldinger kan skrives (ingen `hrv`). Opptil 255 developer fields per extension. veloVigil skriver **ingenting** til FIT (ingen `FitEffect`), lagrer ikke rå-RR (bare RMSSD, SDNN og pNN50 i rullerende vindu, sendt som JSON til sky hvert 5. s), og har ikke DFA-α1. Siste commit 31.10.2026, versjon 0.3.2 forhåndsutgave. Kan ikke gjenbrukes som den er; nyttigst er `KAROO_DEV_REFERENCE.md` (fallgruvene under).
     - **Fallgruver fra veloVigil:** (1) H10-konflikt: de skriver at H10 bare tillater én BLE-tilkobling og at Karoo tar den; løsningen er at extensionen registrerer seg som pulssensor (`scansDevices="true"`), du fjerner H10 fra Karoos sensorliste og extensionen eier BLE og gir pulsen videre til Karoo. Testes mot at H10 kan ha to tilkoblinger (Martin: ja; FatMaxxer: «dual channel» må slås på i Polar Beat). (2) Android viser en usynlig parringsforespørsel; sveip ned fra toppen på Karoo og trykk PAIR & CONNECT én gang, ellers kuttes linken hvert ~37. s. (3) Rettigheter: Karoo 2 trenger posisjon (ACCESS_FINE_LOCATION), Karoo 3 BLUETOOTH_SCAN og BLUETOOTH_CONNECT; gis med `adb shell pm grant`. (4) Feil attributt i `extension_info.xml` kan krasje hele Karoos AppStore og profilkonfigurator. (5) Karoo 3 installerer ikke uverifiserte extensions via butikk eller fil; bruk `adb install` fra Mac med USB-feilsøking på. (6) karoo-ext hentes fra GitHub Packages og trenger et token med `read:packages`. (7) Ikke `foregroundServiceType` (krasjer).
     - **Bestemt 16.12: bare Karoo 3** (Martin har Karoo 3, ingen støtte for Karoo 2). Rettigheter: `BLUETOOTH_SCAN` og `BLUETOOTH_CONNECT`; installering med `adb install`. Bygg mot nyeste karoo-ext, ikke legacy-SDK. H10 har to tilkoblinger satt opp i Polar Flow-appen (to-kanals), så Karoo kan beholde sin tilkobling og extensionen få en egen; veloVigils omvei (fjerne H10 fra Karoos sensorliste) er reserve hvis det ikke virker i praksis.
     - Plan: extensionen leser RR fra H10 over Bluetooth (BleManager + parser, som i `DoubleHrSensor`), lytter på `RideState` og `Lap`, og skriver RR via `startFit` inn i FIT-fila (reserve: CSV med Karoos klokke). Karoo kan bruke H10 over ANT+ for puls (som i dag) mens extensionen bruker Bluetooth, så de to ikke konkurrerer om samme tilkobling. Må testes på Karoo. `RequestBluetooth(resourceId)` ber bare verten slå på Bluetooth for appen (følges av `ReleaseBluetooth` når den er ferdig), så den avgjør ikke om H10 kan ha to tilkoblinger; selve tilkoblingen til H10 gjøres med vanlig Android BLE.
     - Gjenbruk (16.12): `BleManager.kt` i karoo-ext-eksempelet (Apache 2.0, Nordic Kotlin BLE) kan skanne, koble til med automatisk ny tilkobling og abonnere på en karakteristikk (`observeCharacteristic`). For H10: tjeneste 0x180D, karakteristikk 0x2A37 (Heart Rate Measurement), RR i 1/1024 s. Vi skriver bare parseren og CSV-skrivingen.
     - Bonus: `MarkLap` lar extensionen selv trykke lap, for eksempel ved trinnskifte i trappetesten.
     - Neste steg: minimal prototype (installer eksempelet fra karoo-ext på Karoo og se om developer fields kommer i FIT-fila), så H10 + RR-parser. Rettigheter: eksempelet sjekker `BLUETOOTH_SCAN` og varsler «needs permissions» hvis de ikke er gitt.
  3. veloVigil (Karoo-extension, MIT, privat beta fullt, nettsiden nevner RMSSD, SDNN og pNN50, ikke DFA-α1 og ikke RR-fil): bygger på sky og AI-coaching, ikke lokal RR-fil. Se på koden (github.com/velovigil/velovigil-karoo) før vi bestemmer om vi forker eller skriver selv.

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

## Kadens- og omkretstest (4.12)
Mål: finne hvorfor kadensdistansen blir 1,5–4 % kortere enn 200 m per runde, når tenner (60/14), banelengde (UCI, 200 m) og hjulomkrets (2095 mot leverandørens 2096 mm) er sikre. En rytter kan ikke sykle kortere enn svart strek, så underskuddet må komme fra kadensen (Wahoo-pedalene), hjulsensoren eller tidsgrunnlaget.
Samme gir hele testen, 60/14. Noter dekktrykk, dekktype og temperatur i hallen.
- [ ] **Rulletest med rytter på sykkelen**, samme trykk som i testen: 3 ganger i hver retning på langsiden (ca 10 omdreininger), snitt. Gjenta etter testen (varme dekk, trykket stiger litt).
- [ ] **Telling av tråkk:** film 20–30 s i jevn fart (ca 35–40 km/t på svart), tell veivomdreininger for hånd og sammenlign med kadensen i fila. Et andre kadensmål (annen sensor eller veivsensor) hvis det finnes.
- [ ] **Jevn blokk 8–10 runder** på svart strek, ca 40 km/t, uten spurt. Lap ved 2. passering etter mål. Her sammenlignes kadens og hjulsensor per runde uten antakelser om banelengde.
- [ ] **Hjulsensoren i Karoo:** noter at den er Wahoo, foran. Karoo har ikke innstilling for hjulstørrelse, så skriv ned hva sensoren er satt til hvis det går an.
- [ ] **Én runde langsomt** (ca 20 km/t) og én rask (ca 45 km/t): stemmer kadensdistansen bedre ved lav fart enn ved høy (tegn på kadens som henger etter)?
- [ ] Etterpå: regn kadensfaktor (200 m delt på kadensdistanse) og hjulsensorfaktor per runde. Hvis de to avviker like mye i samme retning, er det noe felles (tid, runde). Hvis bare kadensen avviker, er det sensoren, og appen får en kadensfaktor.
- [ ] Dekk og trykk som kilde til feil (anslag): lean mot underlaget, ikke mot lodd, er det som teller for omkretsen, og den er liten (ca 0,2 % ved 35 km/t, ca 0,03 % ved 59 km/t i svingen). Dekktrykk ±1 bar og 10 °C gir ca 1–3 mm (0,05–0,15 %). Sentrifugalkraft ved 60 km/t gir under 0,1 mm. Tilsammen under ca 0,3 %, altså ikke nok til å forklare 1,5–4 %. Last (rytter på sykkelen) gir derimot noen mm kortere omkrets enn uten last, derfor rulletest med rytter.

## Synk-test med pursuit-linje (5.12)
Mål: finne forsinkelsen mellom Karoo-strømmene (watt, fart, kadens, distanse) og mot Sporthive, og kalibrere hjulføler og kadensfaktor med kjente posisjoner. Kun svart strek, tom bane eller stå på côte d'azur ved linjen.
- [ ] **Plan:** sykle ut, noter dekktrykk og hvilket merke veivene står i, sykle over start og trykk lap, sykle til pursuit-linjen og stopp med forhjulet på linjen, trykk lap stillestående, start igjen med full kraft, ta en runde og sykle av.
- [ ] Stopp helst på **190-linjen** (10 m før start/mål): da gir transponderen et ekte tidspunkt 10 m etter standing start. 90-linjen gir 110 m til mållinjen og er fint som nummer to.
- [ ] Stå stille minst 10 s før start og hold samme veivstilling (f.eks. høyre veiv på 3) ved hvert stopp.
- [ ] **Kalibrering av hjulføler og kadensfaktor:** stopp på 190, sykle rolig på svart til 90, stopp, og tilbake til 190. Antall omdreininger er et heltall med lik veivstilling (100 m ≈ 11,15 omdr.). To–tre slike runder gir kadensfaktoren, og distanse mot 100,00 m gir hjulstørrelsen i Karoo.
- [ ] Noter selv: dekktrykk, veivstilling, vekt på rytter og sykkel, Karoo-innstilling for hjulstørrelse.
- [ ] Bruk lap-trykkene som tidsanker, og se etter hvor watt, fart, kadens og distanse endrer seg ved stopp og start (lagen).
- [ ] Appen: marker «stopp/start» automatisk i fila og vis lagen per strøm (sammen med visualiseringen av rull-testen).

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

## Oppdeling av App.svelte (startet 7.12, tunge steg, tas når det er kapasitet)
Gjort: én analyse (`analyseFull`), lagrede valg i egne moduler (notater, favoritter, valg per trening), modellen i `modelLog.svelte.ts`, favorittene i `FavLists.svelte`, felles sidestiler i `app.css`, profilsiden i `ProfilePage.svelte`, innstillingene i `SettingsPage.svelte`, dagen og dragsidene i egne `*Page.svelte`, avspillingen i `PlayStage.svelte` (banen) og `PlayPanel.svelte` (skuffen), og resten av sidene (innsikten, F200-lista, Annet, Egne drag, CdA, rapporten). App.svelte er ca 2790 linjer.
- [x] Profilsiden som egen komponent (17.12): `ProfilePage.svelte`, med RR-opptaket, opptakslisten og LT1/LT2. Spideren (`profAxes`), α1-serien og LT1/LT2, slettedialogen for RR og tallene øverst (FTP, W′, sprintstilling) regnes nå i komponenten. Det som også brukes andre steder (kurvene, CP, stillingene, Crr, testene, makspuls) regnes fortsatt i App og sendes inn som props. Stilene som bare profilen brukte er flyttet; de felles (kort, tabeller, overskrifter) er kopiert inn i komponenten, siden App sine stiler ikke når inn i en komponent. Fire `.tile`-regler som ikke lenger var i bruk noe sted er fjernet fra App.
  - Sjekket før/etter med to bygg side om side (Chrome, eksempeldata og to kunstige RR-opptak, PC- og mobilbredde): samme sidetekst, samme beregnede stil og plassering for alle elementene, og like skjermbilder, tom profil, med data, med eldste opptak åpnet og med slettedialogen. Knappene (Modellen, Koble til trening, Bekreft som test, kortene, Last opp filer) gjør det samme som før.
  - Neste gang: de felles stilene som nå finnes både i App og i komponenten bør flyttes til `app.css` (som for favorittene), når innstillinger og dagen også er delt ut og vi ser hvilke som er felles.
- [x] Innstillinger som egen komponent (17.12): `SettingsPage.svelte`. Verdiene (vekt og vekthistorikk, sykkelvekt, FTP, W′, maks puls, beste kadens, klinge, hjulomkrets, tidsforskyvning) eies fortsatt av App, som lagrer dem, og bindes inn (`bind:`). Listen over forskyvninger (`OFFSETS`) og tannhjulet fra meter per tråkk regnes i komponenten. Stilene som bare innstillingene brukte er flyttet; tabellstilene er kopiert inn.
  - Sjekket før/etter på samme måte som profilsiden: uten trening, etter endringer (fjernet vektendring, «Anslå fra treningen») og med eksempeldataene lastet («Finn automatisk», «Bruk fila»), PC- og mobilbredde. Samme sidetekst, stil, plassering og skjermbilder, og det som lagres i nettleseren etter klikkene er likt.
- [x] Dagen, dragsidene og avspillingen som egne komponenter (17.12), én commit per side: `F200Page`, `IntervalPage`, `SeriesPage`, `TTPage`, `MarkPage` (eget drag), `DayPage` (dagen), `PlayPanel` (skuffen i avspillingen) og `PlayStage` (banen med funnboksen). Tallene og grafene regnes fortsatt i App og sendes inn; tilstand som avspillingen trenger (tidspunkt, fart, redigeringsmodus, mål på vinduet og funnboksen) bindes. Notatfeltet og favorittstjerna er snippets fra App.
  - Sjekket før/etter for hver side (PC- og mobilbredde): samme sidetekst, beregnet stil og plassering for alle elementene, og like skjermbilder, pluss at knappene gjør det samme (adresse, favoritter, lagrede valg). Eksempeldataene dekker F200, intervaller, serien, dagen og avspillingen. Eget drag ble sjekket med to drag lagt inn i nettleseren, tempoløp med en kunstig trening (500 m fra stående start). Eneste forskjell i skjermbildene er den pulserende ringen i funnboksen, som også varierer mellom to kjøringer av samme versjon.
  - Stilene er kopiert inn i hver komponent (samme regler og rekkefølge som i App); det som ikke lenger kunne treffe noe i App er fjernet derfra.
- [x] Resten av sidene som egne komponenter (17.12), én commit per side: `F200ListPage`, `OtherPage` og `OwnMarksPage` (kategorisidene), `CdaPage`, `ReportPage` og `InsightPage` (feeden). Favoritter og kalender er bare noen få linjer rundt `FavLists` og `Calendar` og blir stående i App.
  - Sjekket på samme måte, og til slutt alle sidene mot main fra før oppdelingen startet: like, bortsett fra tilfeldige id-er i hjulene på innstillingene.
  - Pass på: `main` har klassen `screen <sidenavn>` (for eksempel `screen report`, `screen insight`), så en regel som `.report` eller `.insight` i App kan gjelde både main og en div i en komponent. Slike regler må bli stående i App.
- [x] Beregningene ut av App (17.12), én commit per gruppe, koden flyttet uendret til rene funksjoner som App kaller i `$derived`:
  - `dayview.ts`: linjene og dragene i dagsgrafen, grafen og vurderingen på tempoløpssiden.
  - `playview.ts`: det avspillingen viser (rundebrikken, merkene i banen, W′-batteriet og den ideelle F200-en, spøkelset, klokkene på gulvet, kortet etter et drag, høyden i banen og banefeltet i F200).
  - `feedview.ts`: dagene i feeden, kalenderdagene og bolkene uten sensordata, med typene for feeden.
  - `route.ts`: skjermene, tolkningen av adressen, tilbakeknappen og tittelen øverst.
  - `sessioncalc.ts`: CdA-regnestykket, CdA i intervaller og tallene for egne drag.
  - `ingest.ts`: lagring av opplastede filer (paring, innetrening, uten bane, sammenslåing av treninger lastet opp hver for seg).
  - Sjekket hver gang med hele sammenligningen (alle sidene med eksempeldata, tempoløp, to treninger, innstillinger), og avspillingen gjennom hele F200-bolken og tempoløpet; opplastingen i flere omganger og duplikater for `ingest.ts`.
- [x] Opplastingskøen ut av App (17.12): `queue.svelte.ts` med `UploadQueue` (radene i køen, lesing og gruppering per dag, venting på resten av dagen, lagring og analyse én dag om gangen) og workeren (`readInWorker`, `analyseJob`). App bygger analysejobben med innstillingene og profilen (`analyseInWorker`) og gir køen det den trenger.
  - Sjekket med hele sammenligningen, og opplasting i omganger (banefil alene, sykkelfil alene, samme par igjen, ny trening), sykkelfila sluppet 2 s etter banefila (samme rad), og en fil som ikke kan leses: like rader, tekster og lagrede treninger før og etter.
- [ ] Det som er igjen i App (ca 2100 linjer): tilstanden (lastet trening, innstillinger, valg), åpning og analyse av treningen som vises (`analyze`, `openStored`), analyse av flere lagrede (`analyzeMany`), effektene (avspillingsløkka, lagring), dialogene og snippets som brukes flere steder.
- [ ] Funnet underveis (fantes fra før): prosenten av makspuls i feeden («Puls 127 før start (72 % av makspuls …)») kan bli 70 % i stedet for 72 % når to treninger lastes opp samtidig. Det avhenger av om den andre treningen (med høyere makspuls) er analysert og profilen lastet på nytt før den åpne treningen regnes. Sett i ca 1 av 12 kjøringer, også på koden fra før oppdelingen.
- [x] Rydde stilene (18.12): 43 regler som sto likt i flere komponenter ligger nå nederst i `app.css` (brytere `.ttsw`, knappene `.cfgl`, varslene `.cfg*`, feedkortene `.fco/.fct/.fcres`, `.tog`, `.lenb`, `.serie`, `.kicker`, rundeboksene i grafene `.lapb/.lapn`, avspillingen `.now/.leader/.ptools`). Sammenlignet tekst, stil og bilder mot main: ingen endring. Døde regler i DayPage fjernet.
  - Står fortsatt i komponentene, med vilje: regler på bare elementer (`table`, `td`, `svg`, ville truffet alle tabeller og grafer), generelle klassenavn som brukes til ulike ting (`.dot`, `.card`, `.sw`, `.t`, `.start`, `.roll`, `.loss`, `.ideal`), og regler som taper mot andre regler i komponenten når de blir globale (`.insight`, `.report`, `.hubbtn`, `.gh`, `.ttt`, `.favb`): en regel i en komponent får en ekstra klasse fra Svelte, så flyttet til `app.css` blir den svakere. Disse må gis egne navn (f.eks. `.c-table`) før de kan samles, og det er naturlig å gjøre på fargekvelden.
- [ ] Etter hvert steg: sammenlign sidetekster og skjermbilder før/etter (to versjoner av appen side om side), som for modellen og favorittene.

## Watt-balanse venstre/høyre (funnet 7.12)
Karoo-filene har `leftRightBalance` hvert sekund fra Wahoo-måleren. Snitt ca 48 % alle dager, 1–2 prosentpoeng lavere over 400 W. Høyre-flagget står aldri, så vi vet ikke hvilken side tallet er: sjekk V/H på Karoo-skjermen. 0 % og 100 % (ca 2 % av sekundene) er sekunder med nesten ingen watt eller ett tråkk og må filtreres bort.
- [ ] Balanse (vektet etter watt) per drag, og i starten av tempoløp og sprinter (første 5 s og 5–15 s). 500 m 6.12: 100 % første sekund (ett bein), 49–56 % i 2.–7. s, 43–48 % fra kadens 65–70.
- [ ] **Hvilken side er tallet? (16.12).** Bekreftet i `Evening_Ride.fit` (6.12): `left_right_balance` finnes i 1694 av 1717 records (snitt 47,9 % over 100 W, de fleste 42–55 %), men bit 7 (høyre-flagget, 128) står aldri, så filen sier ikke hvilken side. Brukes ikke i analysen som «venstre» eller «høyre» før dette er avklart. Todelt test (Martin):
  - **Del 1:** start med venstre fot, trykk mest med venstre gjennom hele draget.
  - **Del 2:** samme, men start med høyre fot og trykk mest med høyre.
  - Les av: følger tallet *siden* (samme retning begge ganger, riktig side) eller *første/andre pedal* (snur mellom del 1 og del 2)? Hvis det snur, er tallet «pedalen som kom først» og ikke venstre/høyre, og da kan det ikke brukes som V/H uten å vite startfoten. Ta også med en kort variant med ett ben av gangen (30 s hver, andre foten ute av pedalen) som kontroll.
  - Kjøres helst både på rulla (Zwift-sykkelen med pedalene) og på banen, siden Karoo-filen bestemmer hva som lagres. Noter at fordelingen kan ha et annet format i Karoo-FIT enn i filen fra rulla.
  - Når siden er kjent: sett en inndataparameter «balanse gjelder: venstre/høyre/ukjent» på profilsiden, og vis V/H først etter det.
- [ ] Rundtråkk (pedal smoothness, torque effectiveness) finnes ikke i dataene: Wahoo Speedplay Powrlink Zero sender bare total watt, kadens og balanse. Ikke lov slike tall i appen.
- [ ] Test av startfot: 4 × 60 m stående start med full pause, vekselvis venstre og høyre fot foran, noter startfoten. Sammenlign watt og fart etter 2, 3 og 5 s.

## Intervallsett: aktiv eller passiv pause
- [ ] Et intervallsett (serie) får metadata om pausen mellom dragene: **aktiv pause** (tråkker videre, rolig) eller **passiv pause** (står/ruller uten å tråkke). Kan gjettes fra watten i pausen (for eksempel snitt over/under ca 30 % av FTP) og rettes av deg på seriesiden.
- [ ] Sammenlign intervallsett med aktiv og passiv pause mot hverandre (på tvers av dager): fall fra første til siste drag, watt inn/ut, puls inn (restitusjon) og jevnhet. Svarer på om aktiv eller passiv pause «lønner seg».

## Feeden: likt innhold for alle dager (skrevet 7.12)
- [x] «Åpen trening» er den som sist ble åpnet og ligger analysert i minnet. Feeden viser den dagen live, mens de andre dagene vises fra sammendraget som ble lagret. Fire ting står bare under den åpne dagen: CdA/Crr-test funnet, stillinger (CdA) med bekreft-bryter (de andre dagene har stillinger fra sammendraget), bolker uten sensordata, og «ingen lap-trykk» (synk mot klokka). Feeden ser dermed ulik ut avhengig av hvilken dag som sist ble åpnet.
- [x] Varslene lagres i sammendraget (18.12, `notes` i `SessionSummary`: bolker uten sensordata, ingen lap-trykk med forskyvningen, og om CdA/Crr-testen er bekreftet). Feeden viser dem for alle dager. CdA/Crr-testen på en dag som ikke er åpen har lenken «Åpne dagen for å bekrefte ›» i stedet for bryteren, siden bryteren hører til den åpne treningen. «Sjekk synkroniseringen ›» åpner riktig dag først.
  - Ingen ny modellversjon: varslene er ikke en del av fysikkmodellen. Dager som er analysert før 18.12 viser ingen varsler før de analyseres på nytt (åpnes, eller «Analyser» når modellen endres neste gang). Test i `tests/feed.test.ts`.
  - Gjenstår: prosenten av makspuls i feeden (kappløpet, se under Oppdeling av App.svelte) er ikke løst av dette.

## Spørsmål
- [ ] Skal rolige bolker og drag kunne spilles av på banen? I dag går «Annet» (sprinter, rolige bolker) rett til avspilling.

## Feilhåndtering (neste runde)
- [x] Tydelig melding ved manglende watt, kadens, fart, FTP, vekt (17.12): boksen «Mangler i dataene» (`gaps.ts`, `DataGaps.svelte`) på dagen, CdA, intervall, serie og tempoløp sier hva som mangler, hva det betyr og hva du kan gjøre. En strøm uten et eneste tall regnes nå som manglende (ikke en serie med hull), så F200 sier «Ingen watt» i stedet for «Klarte ikke å anslå CdA», fasene vurderes ikke uten watt, og W′bal vises ikke uten watt. Hull i fartssensoren akkurat på en 200 m får egen melding. Testet med varianter av eksempel-FIT-en uten watt, kadens, puls og fart (fitvar.mjs), og kun banedata.
- [x] Generelle feil ved innlasting (17.12): lesingen er flyttet til `readfile.ts`, og hver feil sier hva som er galt og hva du kan gjøre: tom fil, ukjent filtype (GPX/TCX, zip, regneark), ikke FIT, CSV med feil endelse, ukjente kolonner, ingen runder, dato mangler i VinkSite-filnavnet. Testet med ødelagte filer i køen. Gjenstår: avkuttet FIT leses uten varsel (bare `console.warn`).
- [x] Beregninger som feiler (17.12): modellsøket på en F200 feiler for seg, med melding i «dette mangler» og målingene vist. Feiler hele analysen av en trening, vises «Kunne ikke analysere treningen» med hva du kan gjøre, i stedet for en tom side.
- [x] Tekstene når banedata og sykkeldata ikke matcher (17.12): køen sier når rundetidene mangler sykkeldata (og at de kobles når FIT-fila kommer), når filene er fra samme dag men ikke overlapper i tid (koblet, sjekk klokka), og når en sykkelfil er fra en annen dag eller en annen passet bedre. Bolker uten sykkeldata i innsikt sier mulige årsaker og at du kan justere synkroniseringen.

## Lagring (gjort 2.12)
- [x] Økter lagres i IndexedDB (src/lib/store.ts), liste på startsiden, åpne og slette.
- [x] Opplasting tåler mange filer, sorteres og pares etter tid/dato (src/lib/group.ts).
- [x] Backup og import (én JSON-fil, slår sammen uten duplikater, tar med innstillinger).
- [x] Økta samlet (2.12): intervallserier som én enhet med feil lagt på riktig intervall, F200 samlet med felles nevner.
- [ ] Felles nevner på tvers av økter (samme type over flere dager): trenger lagret analysesammendrag per økt.
- [ ] Mål (F200-tid, FTP/snittwatt på intervaller) som brukeren legger inn, og fremgang mot dem.
- [ ] Sammenligning av økter over tid (F200-tid, beste watt per varighet, CP/W′).
- [ ] Melding om løse filer vises ikke når én økt åpnes direkte.

## Begreper (i morgen)
- [ ] Bestem ett begrep for delen før 200 m: rundebrikken sier «Tilløp 1 av 2», mens fasene heter «Bygge høyde» og «Bygge fart» (og teksten bruker også «opptrapping» og «tilløp»). Velg ord, og bruk dem likt i rundebrikken, fasene, funnene, strekningstabellen og rapporten.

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
- [ ] Mål hjulomkretsen med rulletest (se «Kadens- og omkretstest»). Leverandøren oppgir 2096 mm og egen måling er 2095 mm, så omkretsen regnes som riktig. Antall tenner og banelengde (UCI, 200 m) er sikre. Dataene fra 29.11 og 2.12 gir likevel kadensdistanse under 200 m per runde, så feilen ligger i kadensen eller tidsgrunnlaget, ikke i hjuldiameteren (se funnet om Wahoo-pedalene).
- [ ] **Forutsetninger og feil grunnlag på profilsiden** (7.12): all analyse hviler på tall brukeren selv har satt: masse (rytter + sykkel + utstyr), hjulomkrets, Crr/dekk og trykk, gir, FTP, temperatur i hallen. Feil masse flytter CdA, ideell F200 og «tapt tid» uten at noe ser galt ut. Profilsiden skal derfor:
  - Vise en egen blokk «Grunnlaget analysen bruker» med verdi, kilde (målt / satt av deg / antatt) og når den sist ble endret, og si rett ut at feil grunnlag gir feil analyse.
  - Vise hvor mye resultatene endrer seg ved feil i grunnlaget (f.eks. ±1 kg, ±0,0005 Crr, ±1 % omkrets; se følsomhetstabellen under «Neste steg for lista»), så brukeren ser hva som er viktigst å få riktig.
  - Advare når tall er utdaterte eller mistenkelige: vekt eldre enn X uker, masse som ikke stemmer med CdA-spredningen mellom økter, omkrets som avviker fra rulletest, Crr/dekk uendret mens kadensdistansen avviker.
  - Hver analyse (F200, tempoløp, CdA) merker hvilket grunnlag den brukte, så gamle resultater kan regnes om når grunnlaget rettes.

## Tempoløp (bygget 2.12)
- [x] Gjenkjenner 500 m, 1 km og forfølgelse 2/3/4 km: stående start, startsted (start/mål eller forfølgelsesstreken 90/190 m), distanse og slutt på distansen, intensitet. Kjøres før F200 og intervaller, så rundene ikke blir intervaller.
- [x] Bekreft med bryter på kortet og på siden; «Det var ikke et tempoløp» gjør det til ett hardt drag over samme tid (aldri F200, sprint eller del av intervallene). «Vis originalen» på #/funnet og på dragsiden angrer (6.12). Lagres per trening.
- [x] Side per løp: tid, mellomtider per runde og per 100 m fra sløyfene (ikke utregnet mellom sløyfene, 6.12), start, fordeling, W′bal ved mål, CdA i jevne runder.
- [x] Ekte 500 m 6.12: start fra 100 m-merket i ca 11 km/t, 40,23 s. Startsted følger distansen, start fra lav fart (< 15 km/t), start må ligge på en sløyfe.
- [ ] Test med ekte kilo og forfølgelse.
- [ ] Kjent risiko, bevisst ikke sjekket (6.12): en FIT fra en annen idrett med watt (løping med Stryd, roing fra Concept2) leses som sykkelwatt og går inn i kraftkurven, CP og W′. Sjeldent; brukeren kan slette treningen.
- [ ] F200 skal ikke være en reservetype: i dag er F200 «klart raskeste runde blant naboene». Gjenkjenning bygger på rundetidene (mest presise måling) med watt lagt oppå; ikke på posisjon ved vantet (ikke til å stole på ennå). Kjennetegn å kreve:
  - Rundetider: tilløp på 1–3 runder som blir raskere, flygende runde raskest i bolken, tydelig fall i fart etter. Fordelingen 0–100/100–200 m er ikke et krav: andre halvdel kan være raskere eller lik.
  - Watt: at det finnes en kort maksinnsats (ikke holdt over ca 40 s, skiller fra 500 m og kilo), men ikke hvor i tilløpet eller runden den ligger. Watt på feil sted er nettopp det analysen skal finne som forbedringspotensial, så det kan ikke være et krav for å kalle noe F200.
  - Når rundetidene alene er tvetydige, avgjør watten hva som ble forsøkt (som en treg runde med stående start i et tempoløp).
- [ ] Ideell fordeling for forfølgelse (jevn plan fra CP/W′ og CdA), og «tapt tid» per km mot den.
- [ ] Fellesstart (keirin, matchsprint, scratch, poengløp) som senere utvidelse.

## Gjenkjenning: omskriving (skissert 7.12, ikke startet)
Bakgrunn: `detect()` er én lang funksjon i fast rekkefølge (tempoløp → F200 → harde drag → sprint → fyll) med delt `used[]`. `SegmentType` er flat, og `'f200'` er hardkodet bredt (App.svelte 175 treff, analysis.ts 33, pipeline.ts 26; `overview.ts` kjenner bare `'f200' | 'interval'`). Nye typer (3000 m, 4000 m, kilo, match sprint, derny, poengløp) vil krangle om rundene, og alt som ikke er intervall havner i F200-sporet.
- [ ] **Steg 1: gjenkjennere + megler.** Hver type får sin egen gjenkjenner som leverer kandidater: `{type, block, lapFrom, lapTo, t0, t1, tillit 0–1, hvorfor}`. Ingen gjenkjenner endrer andres runder. Et eget meglersteg velger (eier rundene, høyest tillit vinner, ikke-overlappende) og beholder de tapende som alternativer. `findTT` og `isF200` flyttes dit nesten uendret.
- [ ] **Steg 2: familie i stedet for typenavn.** Hvert segment får en familie: `standing` (tempoløp, stående start mot klokka), `flying` (F200 og flygende del av andre løp), `effort` (intervall, hardt drag), `race` (flere ryttere: match, derny, poengløp, scratch, keirin), `fill` (oppvarming, pause, nedkjøring). Analyse, oversikt og visning velger på familie. `f200Report` blir «flygende-analyse» som kan brukes på siste 200 m i et løp.
- [ ] **Steg 3: valget som egen mekanisme.** `rejectTT` og `segFix` samles til «dette er egentlig en X» (lagres per trening). Når to kandidater ligger tett i tillit, eller ingen når terskelen, vises «Hva var dette?» med de to–tre beste, og analysen venter på svaret. Ikke gjett stille.
- [ ] **Sikkerhetsnett før omskrivingen:** en test (`tests.ts`) som kjører dagens gjenkjenning mot kjente økter (29.11, 2.12, 4.12, 6.12 og andre med fasit) og lagrer typer og runder. Etter hvert steg skal resultatet være likt, eller endringen forklares.
- [ ] **Flere ryttere på banen** (match sprint, derny, gruppetrening): data fra én transponder skiller dem ikke sikkert.
  - Match sprint ligner F200: to rolige runder, et strategisk midtparti som varierer, og en rask spurt på slutten. F200 er mer strukturert (jevn akselerasjon), men de kan ligne hverandre nok til at appen ikke skal avgjøre alene. Bruker velger når analysen er usikker.
  - Derny: kan skilles på CdA (lav CdA gjennom lange drag, lang jevn fart på lav watt).
  - Generelt: svært lav CdA (utenfor det rytteren har vist alene) tyder på at flere lå på banen. Hallen er innendørs uten vind, så lavere luftmotstand kommer bare av at andre ryttere gir rygg (drafting). Bruk det som signal om at økta er gruppe/drafting og vis valget, ikke som sikker gjenkjenning. Må sjekkes mot rytterens egen CdA-profil og mot feil grunnlag (se «Forutsetninger og feil grunnlag på profilsiden» under): feil masse eller Crr gir også feil CdA.
  - CdA og F200-modellen (ideal.ts) skal ikke brukes på segmenter merket som løp, bare på flygende-delen hvis brukeren bekrefter at den var alene.
- [ ] Nye typer legges til som en gjenkjenner hver (3000 m og 4000 m forfølgelse følger `findTT`-logikken; kilo mangler test med ekte løp), uten å endre de eksisterende.

## Forslag til utvidelse senere
- [ ] Sammenligne med andres filer (annen rytter): egen funksjon, ikke blandet inn i egne økter. Appen er personlig; filnavn er for svakt til å kjenne igjen rytter (VinkSite kan endre navnene). Ingen rytterprofiler før det trengs.
- [ ] Flere treninger med lang tid imellom: vis FTP og W′ per økt tydeligere, og vurder W/kg når vekt per økt lagres.

## Baneprofil (i tillegg til rytterprofil)
I dag er Asker (Langenga, 200 m) fast i koden (`ASKER` i `track.ts`, `const track = ASKER` i `App.svelte`, blå strek 2,35 m i `analysis.ts`, høyde og dosering fra 3D-modellen). Neste bane er kanskje Sola, deretter utlandet. Hver bane trenger en profil som økter og analyse peker på, på samme måte som rytterprofilen.
- [x] **Datamodell for bane (`TrackProfile`, 17.12, `trackprofile.ts`):** Asker ligger inne med 2D- og 3D-målene og kilde per mål. Mangler ennå høydeprofil rundt runden og tidtaking per bane brukt i gjenkjenningen. Opprinnelig plan: navn, sted, innendørs/utendørs, svart strek (m), langside, radius, start/mål-posisjon, pursuit-linjer, banehelning i sving og langside, blå strek og vant (mål fra svart), høydeprofil rundt runden, overflate (tre, betong), og hvilken tidtaking som brukes (VinkSite/MyLaps m.fl.). Hvert tall med kilde: målt, tegning eller antakelse, med dato.
- [~] **Bytt ut hardkodingen (17.12, delvis):** `ASKER` brukes nå bare i baneprofilen; App, pipeline, KjMap, 3D-målene (`defaultParams`) og blå strek i F200 leser fra profilen via `trackFor()`, som gir Asker for alle økter. Ingen synlig endring. Gjenstår: lagre `trackId` per økt og velge bane (brukerreise, venter). Opprinnelig plan: fjern `ASKER` og `BLUE_M` som faste verdier. Banen velges per økt (fra tidtakingsfila, eller valgt av deg) og lagres sammen med økta. Alle steder som i dag bruker 200 m, `straight` og `finishAt` leser fra profilen.
- [ ] **Registrering av ny bane:** skjema for å legge inn mål, med forhåndsvisning av 2D- og 3D-modellen, så den kan sjekkes mot virkeligheten før bruk. Eksport og import av baneprofil som JSON (deling mellom brukere).
- [ ] **Ferdige profiler:** Asker først (målt des. 2026). Sola som neste (mål og lengde må hentes inn på banen). Så utenlandske baner (kjente 250 m-baner med standardgeometri, og UCI-mål der de finnes).
- [ ] **250 m-baner:** 200 m-tidtakingen starter ved 200 m-streken, 50 m etter start/mål, midt i sving 1/2, så F200-profilen og høydeprofilen må forskyves (se «250 m-bane» under Appen). Distanse per runde skal følge banelengden, ikke 200 m.
- [ ] **Per bane i modellen:** Crr (overflate og helning i sving), luft (innendørs temperatur, høyde over havet), høydeforskjeller (bakke, dykk) og dosering påvirker tilløp, tapt energi og CdA. Sammenligninger mellom baner (f.eks. samme rytter på Asker og Sola) må vise at banen er ulik.
- [ ] **Registrer rytterens egne forskjeller per bane:** CdA, Crr og beste linje kan avvike per bane. Rytterprofilen holder dem per bane når data finnes.
- [ ] **Versjonering:** baneprofil og modell får versjon sammen (se Modellversjonering), så en endring i en banemåling ikke endrer gamle tall uten at brukeren velger det.
- [ ] **Måleplan på ny bane:** pursuit-linjer, langside, sving, vant og blå strek (rullehjul eller målehjul), og høyde ved dykkstart (ca 3,5 m på Asker). Lag en kort sjekkliste.

## Konkurrenter og marked (kartlagt 3.12, enkelt søk, ikke fullstendig)
- Tidtaking og øktlogg: TrackTimer (iOS/iPad, manuell tidtaking av tempo, forfølgelse og flying, øktlogg), Timer4Track, MyRaceLab (motorsport). Ingen watt eller fysikkmodell.
- Tidtakingsanlegg i velodromer: RACE RESULT (Manchester, gaffelsendere og sløyfebokser), Swiss Timing (CT Trainer-app, statistikk og puls). Leverer tider, ikke modellering. VinkSite/MyLaps hos oss er i samme kategori.
- Aero/CdA: A Faster You (profesjonell programvare og tjeneste, 10+ WorldTour-lag, Visma | Lease a Bike), Alphamantis Track Aero System (CdA per runde, utstyr og pris), Best Bike Split analytics (landevei og triatlon, ikke velodrom). Akademisk: Bos mfl. (arXiv 2201.06788, modell for watt per runde), TU Delft (velodromgeometri og CdA), Ferguson mfl. 2021 (modeller for sprint), Springer 2026 (perturbasjonsanalyse for marginal gain i sprint).
- Ikke funnet: noe som kobler tidtakingsfil med Karoo/FIT og regner F200 som energimodell (W′, tapt tid per fase, hopp, bakke), uten konto og med statisk drift. Dette er det som skiller appen ut.
- Ikke sjekket: WKO5, Golden Cheetah, Notio, andre kraftanalyseverktøy og eventuelle velodrom-apper i Europa (BahnRadsport, UCI-miljøer).
- [ ] Gjør en grundigere markedsundersøkelse før App Store/beta: funksjonssammenligning, pris, brukergrupper (sprinter, ungdom, klubb, trener), hvem som har tilgang til tidtakingsdata (formater, API).
- [x] MyLaps/Sporthive CSV støttes (3.12): kjennes igjen på kolonnene, gir 100 m-passering i hver runde (brukt i posisjon, 100 m-tider, F200 og synk), dato og transponder i fila. VinkSite CSV/FIT virker som før.
- [ ] Risiko: velodromer med eget tidtakingsanlegg gir ulike dataformater. I dag VinkSite (CSV/FIT) og MyLaps (CSV).
- [x] Datakvalitet i Karoo-fila (3.12): varsel når bolker mangler sensordata (watt, kadens og puls) inne i opptaket, eller ligger utenfor sykkelfila. Hjulsensoren (Wahoo, foran) sammenlignes med kadensen per hel runde, ikke sekund for sekund (der henger den etter); den brukes ikke når forholdet spriker mellom rundene (> 4 %) eller skalaen spriker mellom bolkene (> 2 %, typisk F200-bolker med kraftig akselerasjon). Rundene bestemmer uansett utviklingen der de finnes.
- [ ] **Kadensen fra Wahoo-pedalene ser ut til å være 1,5–4 % for lav** (2.12: med 60T, 13/14/15 og rulletest 2095 mm blir alle runder kortere enn 200 m; hjulsensoren peker på ca 4 % hvis den sto på ca 2115 mm, men Karoo har ingen innstilling for hjulstørrelse). Test: 8–10 jevne runder helt på svart (ca 40 km/t), så gir 60/14 og 2095 mm en kadensfaktor appen kan bruke. Til da brukes utviklingen fra rundene (den tar med seg feilen).
- [ ] Venstre/høyre-fordeling ligger i Karoo-fila hvert sekund (Wahoo dobbeltsidig), men uten flagg for hvilken side. 2.12: 47/53, i sprint 46/54. Avklar side, og vis fordeling per drag (særlig sprint) hvis ønsket.
- [x] 2.12: girkalibreringen fant 60/13, 60/14 og 60/15 på F200 1–3 ut fra rundene alene, og rytteren bekrefter det (13 først, 14 over to timer senere, så 15). Tre gir samme dag gir nedre grense for omkretsen: minst ca 2137 mm (F200 1 på svart), F200 2 og 3 da ca 1–1,5 m lengre. Sjekk mot rulletest.
- [x] VinkSite skrevet ut av alt brukeren ser (3.12): forsiden og feilmeldinger nevner bare Sporthive (MyLaps). Innlesingen av VinkSite beholdes i det stille for lagrede treninger og backup. Eksempeldata byttet til Sporthive-CSV for 29.11.
- [x] (3.12: hver F200 regnes også med synk ±0,5 s; skifter hovedfunnet mellom Taktikk og Krefter, vises begge med «avhenger av synken». 29.11 F200 1 og 2 ble usikre, 2.12 står fast. Koster ca 1,5 s i analysen.) **F200-funn er følsomme for synken:** 29.11 F200 2 byttet hovedfunn (Krefter → Taktikk) da synken flyttet seg ca 0,6 s (innenfor usikkerheten ±1 s). Farten ved start/mål endret seg 0,7 km/t, og ca 0,08 s flyttet mellom fase 3 og 4. Vurder: regn funnene ved synk ±0,5 s og merk dem som usikre når hovedfunnet skifter, eller vis begge årsaker når tapene er nesten like. Kartlegg MyLaps, RACE RESULT, Swiss Timing og deres eksport, og lag importer per format.
- [ ] Risiko: A Faster You eller lignende legger til sprintanalyse. Hold forspranget på F200-modellen, tilløp og tapt tid per fase.

## Lufttetthet per økt (funnet 3.12)
Lufttetthet er i dag fast (1,18 i modellen, 1,2 i CdA per runde). Dag-til-dag-variasjon er ±3–4 % (ca ±0,1–0,15 s på F200, ca 0,04 s per 1 %), ekstremt spenn ca 9 %. CdA-anslaget tar opp feilen, så stillinger sammenlignet mellom dager kan bli skjeve (3 % ρ ≈ ±0,008 CdA).
- [ ] **Temperatur:** les `temperature` fra Karoo-fila (29.11: 18–22 °C) og bruk snitt for økta.
- [ ] **Trykk fra høyden i fila:** `altitude` finnes i alle punkter, men er rått barometer (29.11: ca −129 m, ikke ekte høyde). Regn trykk fra median høyde: `p = 1013,25·(1 − 2,25577e-5·h)^5,256` (29.11 ≈ 1029 hPa). Antakelse: Karoo bruker standardatmosfære 1013,25 hPa som referanse. Fila har ingen trykkverdi og ingen posisjon.
- [ ] **Sjekk antakelsen:** sammenlign 29.11 med barometertrykk fra Yr eller en målestasjon for Asker (må gjøres manuelt, ikke hentbart fra serveren). Hvis det avviker, legg til korreksjon.
- [ ] **Fornuftsgrense:** hvis beregnet trykk er utenfor 950–1060 hPa, bruk 1013 hPa og si fra i appen.
- [ ] **Overstyring:** felt for trykk (hPa) per økt, lagret sammen med økta. Fuktighet standard 40 % (liten effekt, ±0,3 %), kan overstyres.
- [ ] **Formel:** ρ = (p − e)/(Rd·T) + e/(Rv·T). Grunnverdi 1,1996 kg/m³ ved 20 °C, 1013 hPa og 40 %.
- [ ] Bruk ρ per økt i modellen og i CdA, i stedet for 1,18 og 1,2. Vis ρ og kilden (fil, anslått eller satt av deg) i «Forutsetninger».
- [ ] Ved modellendring: versjoner (se Modellversjonering), så eldre sammendrag ikke endrer tall uten at brukeren velger det.
- [ ] Senere, valgfritt: hent trykk og fuktighet fra MET (Locationforecast / Frost) via en liten proxy (nettlesere kan ikke sette User-Agent, og Frost krever autentisering).

## Modellversjonering (beta, ikke ennå)
Frem til beta utvikles modellen fritt mot egne data og sprinter. Før andre får appen må dette på plass, så tall ikke endrer seg bak ryggen på brukeren.
- [ ] Modellversjon med nummer (f.eks. `1.0`, `1.1`) samlet på ett sted (`constants.ts` + `MODEL_VERSION`), og alle konstanter i variabellisten under hører til en versjon.
- [x] Hvert sammendrag merkes med analyseversjonen (ANALYSIS_VERSION, 2 fra 6.12). Eldre sammendrag står til brukeren trykker «oppdater» på dagen; feeden endres ikke i det stille. Rådata (filene) lagres alltid.
- [ ] Gamle modellversjoner beholdes i koden og kan velges, også etter at nye er kommet. Ingen versjon fjernes etter at noen har brukt den.
- [ ] Ny bruker starter på den nyeste modellen, og versjonen markeres «Du startet her».
- [ ] CdA-bekreftelse per trening (bryteren på CdA-siden) endrer profilen og dermed modellen for andre dager: må inn i versjonshistorikken, så det er sporbart hvilke bekreftelser et tall ble regnet med.
- [x] Beslutning 6.12: gamle dager fryses. De regnes med modellen og tallene som gjaldt da; brukeren får en bedre modell etter hvert, og det er greit.
- [ ] To typer variabler: de som endrer seg over tid og aldri gjelder bakover (vekt, gjelder fra dato), og de som er bedre innsikt og også gjaldt før (CdA, Crr, CP). Merk hver parameter med type i modellen.
- [x] Frys hver dag (6.12): modellen for en dato hentes fra modellloggen (modelAt: siste verdi som gjaldt på datoen; eldre enn loggen = første kjente verdi). Treningen analyseres med modellen for sin dato, både når den åpnes og i køen. Tar bare noen kB, i stedet for å lagre hele analysen. Endringer i selve koden kan ikke fryses; de vises som analyseversjon.
- [ ] For gøy, tvilsomt: side der man blar i modellversjonene for en trening og ber om utregning med en valgt versjon, bare for å se (lagres ikke).
- [ ] Knapp på dagssiden: «Se denne med ny modell» (regner dagen med dagens modell, viser forskjellen, lagrer ikke uten at brukeren vil). Analysekoden er alltid den nye; dette gjelder tallene i modellen.
- [ ] «Frys modellen her»: brukeren kan låse innsikts-variablene (CdA, Crr, CP …) på et punkt. Automatiske endringer logges som «venter» i changeloggen, men brukes ikke før brukeren låser opp. Vekt kan fortsatt endres.
- [ ] Varsel i feeden når modellen endres automatisk (lenke til modellsiden).
- [ ] Terskler for endringer i modellen må evalueres. Nå: CdA og Crr byttes når det gir minst 5 W på 50 km/t (ca 0,02 s på F200), CP og FTP 5 W, W′ 1 kJ, makspuls 2 bpm. Vi tenker mye F200, som er en nisje: de fleste trener ustrukturert (se navnelista for egne segmenter), så tersklene bør også gi mening for rolig trening, intervaller og tempo.
- [x] Usikkerhet per parameter (6.12): CdA fra runde- og dag-til-dag-spredning, CP/W′ fra regresjonen på kraftkurven. Vises som «± … · sikker/trolig» på modellkortene, og verdien i bruk byttes bare når anslaget ligger utenfor båndet (og over effektterskelen).
- [ ] Usikkerhet etter målemetode: vekt og FTP fra fila er oppgitt (ingen bånd, skrives ikke). Makswatt og beste tider er oppnådd uten hjelp (sikre, gitt kalibrert wattmåler). CdA kan være for lav hver gang (hjul), så båndet sier ikke alt; skriv det ærlig.
- [ ] Usikkerheten inn i analysen: spenn på «mulig» (F200) og «kunne spart» (intervaller), skjul funn som er mindre enn usikkerheten, og skill «sikkert» og «trolig» i vurderingen. Brukeren ser at anslagene blir skarpere etter hvert.
- [ ] Neste beste test: appen vet hvilken parameter som er mest usikker og hvor mye det betyr (f.eks. «Crr er det største usikkerhetsmomentet; en CdA/Crr-test ville snevret inn F200 med ca 0,04 s»).
- [ ] Testoversikt på profilsiden: alle testene vi anbefaler (CP 3+12 min, CdA/Crr, stillingstest, sprint/makswatt, trappetest, synk …), avkrysset når de er gjennomført og lastet opp, med regler for utførelse og lenke til treningen.
- [x] Type per trening (6.12): Trening/Ritt/Test: <test> i køen ved opplasting og «Koble til trening» i testoversikten på profilen. Vises i feeden.
- [x] Testoversikt på profilen (6.12): sprint, CP 3+12 min, CdA/Crr, stillingstest, med regler, siste gjennomføring (koblet eller funnet i dataene) og levetid.
- [ ] Levetider er antakelser og må evalueres: sprint 6 uker, CP 8 uker, CdA/Crr og stilling 6 mnd (tests.ts).
- [x] Alder inn i usikkerhetsbåndet (6.12, vises og styrer sikker/trolig; ikke byttet): båndet vokser med tiden siden forrige bekreftende måling, så en utgått måling også blir «trolig» i modellen, ikke bare på profilen.
- [x] Hva bekrefter en måling (6.12): en sprint innen ca 3 % av beste 5 s bør fornye sprinttesten, selv om den ikke er ny rekord. Lave verdier fra vanlige treninger skal ikke trekke ned.
- [x] Varsel i feeden når en test går ut (dempet linje med lenke til testoversikten).
- [ ] Trappetest (LT1/LT2) og synk-test inn i testoversikten når de er bygget.
- [x] Test krever sjekk (6.12): en trening merket som test teller først når dataene består kravene (sprint: 2 spurter ≥ 8 s innen 10 % av toppwatt, 2 min mellom; CP: 3 min ≥ 1,15 × 12 min og 12 min nær FTP; posisjon: 3 tydelige stillinger med ≥ 8 runder; CdA/Crr: gjenkjent test). Merking kjører analysen på nytt for treningen. Treninger som består uten å være merket, foreslås på profilen («Bekreft som test»). Ikke godkjent: ingen effekt på modellen, og grunnen vises i køen, feeden og på profilen.
- [ ] Kravene i testsjekken må evalueres med ekte testdata (6.12 og senere). F200 teller i dag som spurter i sprinttesten.
- [ ] «Mitt utstyr» på profilen: flere sykler, hver med vekt, klinge/tannhjul og hjulomkrets, hjul (for eksempel plate bak, høyprofil foran), dekk og trykk, hjelm (aero eller vanlig) og styre (sprintstyre, bøyler/drops, tempobøyle/extensions, bullhorn). Velg sykkel og utstyr per trening (standard er sist brukte), så CdA, Crr og utveksling knyttes til riktig oppsett. Bytte av utstyr logges i modellen og kan gjøre CdA/Crr-testen ugyldig.
- [ ] Vask navnelista for egne segmenter (segnames.ts): fjern dubletter og rare navn, samme stil som typene i valgdialogen.
- [ ] W′: anbefal test som snevrer inn W′ (se notat 6.12): på banen 3-min all-out (Vanhatalo mfl. 2007) eller flere maksdrag 2–15 min; 500 m/1 km gir en nedre grense for W′. Lab: tid til utmattelse på 3–4 konstante watt (klassisk CP-metode), mest presist. Bruk observert W′-forbruk i drag (W′bal under 0) til å heve nedre grense automatisk.
- [ ] W′-gjenoppbygging (τ i Skiba) er individuell og usikker: vurder test med gjentatte drag og ulike pauser for å tilpasse den.
- [x] Vekting etter type (6.12: ritt gir ikke CdA, posisjons- og CdA/Crr-test regnes som bekreftet og veier dobbelt, vektet median etter runder): tester følger regler og gir ekte data, så de veier mer enn vanlige treninger. Ritt (startnummer på ryggen) gir ofte bedre FTP og sprintwatt enn tester, så oppnådde toppverdier fra ritt går rett inn i modellen; CdA fra ritt brukes ikke (hjul).
- [ ] Endringer går begge veier: formen faller også. Se litteraturen om detrening (f.eks. Mujika og Padilla 2000) for hvor fort CP/FTP faller uten trening, og bruk det så gamle toppverdier ikke straffer deg i nye utregninger. Kraftkurven bruker i dag beste fra siste 90 dager.
- [ ] Mistenk lavere aktivitet når hyppigheten på opplastede treninger faller, og vurder å la CP/FTP i bruk falle tilsvarende (logget i modellen, med begrunnelse).
- [ ] Ta stilling til om en ny modell skal kunne kjøres på gamle treninger. Det kan fort bli flere hundre dager: omregning må gå i bakgrunnen (worker), kunne avbrytes og fortsette, og kanskje bare gjelde valgte dager eller de siste N.
- [ ] Brukeren velger selv: beholde sin modell (konsistens over tid) eller oppdatere. Appen varsler om ny versjon, men bytter aldri uten at brukeren sier ja.
- [ ] Innstilling med liste over versjoner: nummer, dato, endringslogg (hva som er endret og hva det gjør med tall), «Du startet her», «Valgt modell» (foretrukket), og knapp for å bytte, også tilbake til en eldre.
- [ ] Ved bytte: regn om lagrede økter i bakgrunnen, vis forskjellen (tid, CdA, potensial) mot forrige versjon før brukeren bekrefter.
- [ ] Trend og mål over tid regnes med én modellversjon om gangen, så utviklingen ikke skyldes modellbytte. Vis tydelig hvis økter er regnet med ulike versjoner.
- [ ] Eksport/import tar med modellversjon og valgt versjon.
- [ ] Endringsloggen skrives som del av hver endring i modellen (konstant, formel, terskel), ikke etterpå.

## Variabelliste: alle tall i beregningene (3.12)
Kartlagt fra koden. Kolonner: hva det er, hvor det brukes, og om det er **måling** (fra filene), **antakelse** (fast tall eller standardverdi), **tilpasset** (regnet ut fra rytterens egne data) eller **avrunding/glatting**. Filer: `ideal.ts` = modell, `analysis.ts` = F200/intervall-rapport, `profile.ts` = CdA/CP, `App.svelte` = innstillinger.

### Funn å følge opp (uenigheter i koden)
- [x] **Lufttetthet to steder** (samlet i `constants.ts` som `RHO` = 1,2 overalt, 3.12; F200-tidene ble uendret fordi CdA tilpasses): `PHYS.rho` = 1,18 (`ideal.ts`, F200-modellen) mot `RHO` = 1,2 (`profile.ts`, CdA per runde). Samme fysikk, to verdier (1,7 % forskjell, ca 0,06 s på F200). Samle i én konstant, helst beregnet per økt (temperatur fra Karoo, trykk og fuktighet inntastet).
- [x] **Beste kadens** (samlet: `CAD_OPT_DEFAULT` = 115 i `constants.ts`, også standard i Innstillingene): `CAD_OPT_DEFAULT` = 125 rpm (`ideal.ts`), men `cadOptSet` starter på 115 rpm i `App.svelte`. Appen bruker 115. Gjør kommentarer og standardverdi like.
- [ ] **Hjulomkrets 2095 mm** stemmer med leverandørens 2096 mm. Underskuddet i kadensdistansen (runder < 200 m) skyldes noe annet, trolig kadensen (se «Kadens- og omkretstest»). Påvirker all fart fra kadens.
- [ ] **Rullemotstand i svingene:** Crr er én verdi for hele banen. Svingene har mer rulletap (helning, skrubb).
- [ ] **Lagret sammendrag og modellendring:** endres en konstant under, må lagrede sammendrag regnes om (versjonsnummer på modellen).

### Fysikk (konstanter i koden)
| Variabel | Verdi | Brukes i | Type | Merknad |
|---|---|---|---|---|
| ρ (lufttetthet) | 1,18 kg/m³ (`PHYS.rho`) og 1,2 (`profile.ts`) | Modell (bevegelseslikning), CdA fra 200m, CdA per runde, watt for fart | Antakelse | 20 °C, 1013 hPa, 40 % gir 1,200. ±1 % ρ gir ca ±0,04 s på F200. Se funn over. |
| Crr (rullemotstand) | 0,0025 (`PHYS.crr`, `CRR_DEFAULT`); 0,004 i gamle lagrede sammendrag (`CRR_OLD`) | Modell, CdA, wattbehov | Antakelse, overstyres av tilpasset Crr fra CdA/Crr-test | Tre med høyt trykk 0,0015–0,002 pluss sving. |
| η (drivlinjetap) | 0,98 (`PHYS.eta`, `ETA`) | Alle effektbalanser | Antakelse | Fastnav, ren kjede. |
| g | 9,81 m/s² | Rulling, stigning, bakke | Konstant | |
| Rotasjonsfaktor | 1,03 (`ROT` i `constants.ts`) | Bevegelsesenergi, akselerasjon | Antakelse | Hjulenes treghet. |
| τf (tidskonstant sprintfall) | 20 s (`PHYS.tauF`) | Sprintkurve når den ikke kan tilpasses | Antakelse, tilpasses normalt fra egne data | `fitSprint` søker 3–120 s i 0,5 s-steg, `fitSprintEnvelope` 5–60 s i 0,25 s-steg. |
| P_LAG | 0,7 s (`ideal.ts`) | Watt henger etter farten i simuleringen | Antakelse | Ikke målt. |

### Rytter og sykkel (innstillinger)
| Variabel | Standard | Brukes i | Type | Merknad |
|---|---|---|---|---|
| Rytter + sykkel (kg) | 85 + 7,5 | Alle effektbalanser og kinetisk energi | Satt av deg | 1 kg ≈ 1,1 % av massen; påvirker CdA og tilløp. |
| FTP / CP | Fra FIT-fila, ellers anslått 0,9 × beste 5 min (`detect.ts`), ellers satt av deg; 300 W som siste utvei i en funksjon (`App.svelte` ca linje 956) | Terskel i W′bal, «full innsats», intervallvurdering, CdA-filter | Måling eller antakelse | Anslaget 0,9 × 5 min er en tommelfingerregel. |
| W′ (batteri) | Satt av deg, ellers fra CP-kurven (3–20 min), ellers minste verdi som ikke går tom (`minW0`), minst 20 kJ | W′bal, poengsum (andeler av W′), «Effektivt tilløp» | Tilpasset eller antakelse | `minW0` er et nedre anslag (binærsøk 1–80 kJ, 30 steg). |
| Toppwatt Pmax | Høyeste watt i økta, eller tilpasset kurve | Sprintkurve, «full innsats»-grense | Måling, tilpasset | 1 s målefeil og enkelttopper slår rett inn. |
| Full innsats-grense (`fullW`) | CP + 0,5 × (Pmax − CP) | Hvilke sekunder som teller som full innsats (`fatigueWeight`, kvadratisk mellom CP og fullW) | Antakelse | Valgt, ikke validert. |
| Beste kadens (`cadOpt`) | 115 rpm i appen (125 i `ideal.ts`) | Kadensfaktor x·(2−x) på sprintwatt | Antakelse | Kan ikke bestemmes uten maksinnsats godt under og over toppen. Kadensfaktor har bunn 0,15. |
| Klinge, tannhjul, hjulomkrets | 60, 15, 2095 mm | Fart fra kadens (meter per omdreining) | Satt av deg (2095 mot leverandørens 2096) | Rulletest mangler. Utvikling brukes bare når du har satt den selv (`gearSet`). |
| Maks puls | 190 (hjul), ellers ikke brukt i regning | Visning | Satt av deg | |
| Tidsforskyvning (offset) | −60…+60 s i 0,1 s | Synk av Karoo mot tidtaking | Tilpasset (runde-trykk, kadens-match) | Feil her flytter watt mot fart og gir feil CdA (1 s ≈ ±0,02 CdA). |

### Bane (`track.ts`, `line.ts`)
| Variabel | Verdi | Brukes i | Type |
|---|---|---|---|
| Rundelengde (svart strek) | 200 m | Fart fra rundetid, F200-lengde, alle meter-posisjoner | Måling (banen), men rytterens linje er lenger |
| Langside | 38 m, svinger 62 m, radius ca 19,7 m | Posisjon, bakke, 3D | Målt des. 2026 |
| Start/mål mot sving 1 | 9 m | Meter-posisjon | Målt |
| Pursuit-linjer | 190 og 90 m | Tempoløp | Målt |
| Blå strek | 2,35 m fra svart (`BLUE_M`) | Høyde/linjevalg | Målt, lik hele veien (antakelse) |
| Sideposisjon `BLUE` / `FENCE` / `SAFETY` / `SAFETY_DIST` | 0,5 / 0,95 / −1 / 3,5 m | Linje i banen (2D/3D) | Tegnevalg |
| Rullestart `ENTRY_AT/DONE`, `EXIT_AT/DONE` | −110/−75 m, 75/110 m | Linje før første og etter siste passering | Antakelse (visualisering) |
| Banehelning (`bankingBend`) | 46,7 | 3D/høyde | Målt/anslått |
| Høyde H (vantet i sving 4 mot svart) | Fra 3D-modellen i `App.svelte` | Gratis fart i dykk, kostnad i bakke | Anslått fra modell; **sjekkes** (ca 3,5 m ved dykkstart, se over) |
| Profil (`f200Profile`) | `upFrom` midt på langsiden, `upTo` = 0,25 × sving 3, `diveFrom` = 0,7 × sving 3-4, `diveTo` 5 m | Høyde langs svart strek | Antakelse, andelene er valgt |
| Heights `pre`, `deckOfLap` | 15 m glatting rundt hver runde (`near >= 15`) | Høyde før start, fra distanse per runde | Tilpasset |

### Fart, distanse og CdA
| Variabel | Verdi/regel | Brukes i | Type |
|---|---|---|---|
| Fart fra kadens | kadens/60 × meter per omdreining (rullet ut av utvikling, ellers kalibrert mot raskeste runder: ratio 0,955–1,012 mot oppsett) | Alle fartsserier, CdA | Tilpasset; 200 m per runde er en nedre grense |
| Fartsregel for slow lap | runde < 93 % av median regnes som sakte; flyer ≥ 1,25 × median og ≥ 1,1 × «hard» | Gjenkjenning av F200 | Antakelse (`detect.ts`) |
| Hard terskel | 0,85 × FTP (`HARD_FTP`), skilt mellom hard og lett 60 % av veien | Gjenkjenning av intervall | Antakelse |
| Sprint-gjenkjenning | watt > 2,2 × FTP | `detect.ts` | Antakelse |
| Jevn runde (CdA per runde) | fartsforskjell til nabo ≤ 6 %, watt 40–110 % av FTP, ≥ 60 % wattdekning | `profile.ts` | Antakelse |
| Gyldig CdA | 0,12–0,6 per runde; 0,15–0,45 fra 200m (klemmes); 0,12–0,7 med Crr 0,001–0,04 i CdA/Crr-test | `estimateCdA`, `cdaLaps`, `dragTest` | Antakelse (filter) |
| CdA fra 200m | η·∫P dt + (KE inn − KE ut) − rulling = ½·ρ·CdA·∫v³ dt, dt 0,25 s, fart med 0,05 s før mål | `estimateCdA` | Tilpasset; følsom: ±1 s synk ≈ ±0,02, ±2 % watt ≈ ±0,005 |
| Distanse fra 0,1 s-steg | kmh/3,6 × dt, skalert | Tempoløp (`tt.ts`) | Avrunding i integrasjon |

### Modellen for ideell F200 (`ideal.ts`)
| Variabel | Verdi | Brukes i | Type |
|---|---|---|---|
| Steglengde `ds` | 0,5 m | Alle simuleringer | Numerisk valg (feil < 0,01 s) |
| Sprintkurve | Pmaks(τ) = CP + (Pmax − CP)·e^(−(τ−τ0)/τf) | «Ideell innsats», fall i watt | Tilpasset; modellen, ikke validert for flere sprinter |
| Opptrappingswatt | Fra CP til wMax i 25 W-steg (full søk) eller 50 W-steg (hill/dive) | Valg av opptrapping | Numerisk valg |
| Hoppunkt | Søk i 10 m-steg (2,5 m i dive-tabell), 18/11/12/16 halveringer for andel k | Valg av hopp | Numerisk valg |
| W′-likhet | 50 J toleranse mellom kandidater | Velger kortest hopp ved lik W′ | Avrunding |
| Måltid-fart | `targetV` = 0,998 × maks inngangsfart når modellen ikke når din | Fall-back for F200 1 | Antakelse |
| Effort (innsats) | mean(watt / (Pcap × kadensfaktor)), klemt 0,3–1 | Skalering av ideell innsats | Tilpasset |
| kJ-verdikart | +40 W i 10 m-biter, hundredeler per kJ | Hvor energi gir mest | Numerisk valg |
| Wattfall (hold) | Beste 10 s som holde-nivå, ikke hvis fx ≤ −L + 20 | Kost av wattfall | Antakelse (10 s) |
| Dive-tabell | Startfart og avtrapping 0,55 km/t per km/t | Fart ut av sving 4 | Tilpasset fra modellen |

### Vurderinger og poeng (`analysis.ts`, `overview.ts`, `session.ts`)
| Variabel | Verdi | Brukes i | Type |
|---|---|---|---|
| Toppfartsvindu | −1,5 til +2 s fra start/mål | Toppfart ved start | Tommelfingerregel |
| Fartsfall bra / dårlig | 5 % / 10 % | Vurdering | Tommelfingerregel |
| Fartsøkning | 10 % av veien bunn → topp, min 3 km/t | «Hvor begynner opptrappingen» | Antakelse |
| Spider: Fart ved start | 100 − 100·(vMax − vLine)/(0,08·vMax) | Poeng | Antakelse (8 % nedslag til 0) |
| Spider: Effektivt tilløp | 0,4 × W′ til 0 poeng | Poeng | Antakelse |
| Spider: Full gass før start | 8 s til 0 poeng | Poeng | Antakelse |
| Spider: W′bal ved start | 0,4 × W′ til 0 poeng | Poeng | Antakelse |
| Spider: Ingen tapt innsats | 0,25 × W′ til 0 poeng | Poeng | Antakelse |
| Spider: Fartstap etter toppen | 4 prosentpoeng til 0 poeng | Poeng | Antakelse |
| Spider: Anaerob kapasitet | < 94 % = «krefter igjen», ≥ 99 % = tømt | Tekst og poeng | Antakelse |
| Tapt tid per fase | > 0,04 s = vurderes; > 0,1 s = «bad»; ≤ 0,02 s = «ingen tid tapt» | Funn og oversikt | Antakelse |
| Opptrappingsfase | W′ > 0,4 kJ = advarsel, > 1 kJ = «bad»; > 1,2 × FTP snitt | Tilløp | Antakelse |
| Intervall: «ujevn» | lapCv ≥ 1,5 %; fall ≤ −3 % eller ≥ 0,3 s tapt | Oversikt | Antakelse |
| Intervall: «potensial» | Snitt av første tredjedel hvis ≥ 1,5 % over snittet | Oversiktstabell | Antakelse |
| Serie: samme intervall | hvile ≤ maks(300 s, 3 × forrige); varighet 0,6–1,67 × forrige | `session.ts` | Antakelse |
| Serie: fall/sterk start | fall ≥ 3 %; intervall 1 ≥ 4 % over resten | `session.ts` | Antakelse |
| Tempoløp: andre halvdel | > 2,5 % tregere / > 1,5 % raskere | `tt.ts` | Antakelse |
| Tempoløp: gjenkjenning | stående start (< 4 km/t), toppwatt ≥ 1,8 × FTP, ≥ 25 km/t, tillit ≥ 0,7 | `tt.ts` | Antakelse |

### Avrunding og glatting (visning mot regning)
- **Bare visning:** `Math.round` og `toFixed` i tekst (W heltall, tid 0,01 s, kJ 0,1, % heltall); komma som desimaltegn. Påvirker ikke beregninger.
- **Påvirker beregning:** `Math.round(cp)`, `Math.round(wPrime)` i `fitCp`; `powerCurve` runder beste watt til heltall; `cdaLaps` runder watt til heltall (men CdA er ikke rundet); posisjoner i 0,1 m (`Math.round(v*10)/10`); tid i 0,5 m-tabell (`Math.round(x/0.5)`); `OFFSETS` i 0,1 s; kadens-bøtter på 5 rpm (`floor(c/5)*5+2.5`); wattvindu 11 punkter × 0,5 m = 5 m glatting (`sm`).
- **Glatting av watt:** snitt over 1 s for «full innsats» og beste 5/10 s i 0,25 s-steg. Watt henger 0,5–1 s etter fart, derfor snitt over hele 200m i CdA.

### Neste steg for lista
- [x] (3.12: `src/lib/constants.ts` med RHO, ETA, G, ROT, CRR_DEFAULT, CRR_OLD, CAD_OPT_DEFAULT, TAU_F_DEFAULT; terskler i vurderingene ligger fortsatt der de brukes) Flytt alle konstanter til én fil (`constants.ts`) med kommentar, kilde og «antakelse/måling»-merke, og bruk samme verdi overalt (fjerner ρ, rot og cadOpt-uenigheten).
- [ ] Vis «Forutsetninger» i appen: ρ, Crr, η, masse, FTP, W′, cadOpt og hjulomkrets med kilde per økt, så forskjeller mellom økter kan forklares.
- [ ] Følsomhetstabell per F200: hvor mye tiden endrer seg med ±2 % ρ, ±0,0005 Crr, ±1 kg, ±10 W FTP, ±0,5 s synk.
