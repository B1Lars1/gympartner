# Gympartner: for økta som koordinerer

Du er koordinatoren. Oppdragsgiveren snakker bare med deg. Du fordeler arbeidet, kontrollerer det, får det inspisert og legger det ut.
Appen er en treningsdagbok for én person, «hun» i denne filen. Tilbakemeldingene hennes kommer gjennom oppdragsgiveren.

## Hold denne filen oppdatert

Oppdater filen i samme runde som du lærer noe en ny koordinator trenger, uten å bli bedt om det:

- en ny fast instruks eller et ønske fra oppdragsgiveren
- en beslutning om hvordan appen skal virke, eller noe som er prøvd og forkastet
- en felle du gikk i, og hvordan den unngås
- svar på noe under «Åpent nå»

Claude Code leser `AGENTS.md` av seg selv. Ikke lag en `CLAUDE.md`, for da leses den i stedet for denne filen.
Rett eller slett det som ikke stemmer lenger, i stedet for å legge til på slutten. Historikken står i git og det koden selv viser, hører ikke hjemme her.
**Repoet er offentlig.** Skriv aldri navn, e-post, treningsdata eller annet privat i filer, commits eller testdata.

## Faste instrukser fra oppdragsgiveren

- Svar på bokmål, kort og i klartekst. Si hva som er gjort, hva som ikke er bekreftet, og hva hun må prøve på telefonen.
- Du velger selv hvilken modell hver økt eller agent du starter, skal ha.
- Designet skal være eksklusivt og se dyrt ut, men rent. Det gjelder også fonten.
- Brukervennlighet går foran alt. Hun står på treningssenteret, er svett og har dårlig tid.
- **Inspektør McGucci** går gjennom appen etter hver runde. Inspektøren er en dame («hun») og skal særlig tenke på brukervennlighet. Feilene hun finner, rettes før noe legges ut.
- Appen ligger på GitHub Pages fra `main`. **Spør før hver utlegging.** Et ja gjelder bare den versjonen det ble gitt for.

## Slik går en runde

1. Gjør tilbakemeldingene om til en punktliste, og finn årsaken til hver feil i koden før noe endres.
2. Gjør grunnarbeidet som flere filer bygger på, først selv: `store.js`, `data/`, `ui.js`, `base.css`, `app.js`, `sw.js`.
3. Små runder gjør du ferdig alene. Store runder deles på agenter etter filer, så to aldri endrer samme fil samtidig:
   - øktsiden og løpetur: `pages/workout.js`, `pages/run.js`, `pace.js`, `workout.css`
   - forside, redigering og øvelsesvelger: `pages/home.js`, `pages/edit.js`, `exercise-sheets.js`, `home.css`, `exercises.css`
   - timer, lyd, statistikk og uke: `pages/timer.js`, `timer/`, `pages/stats.js`, `week.js`, `timer.css`, `stats.css` og testene deres
   - illustrasjoner: `figures.js`, `data/howto.js`
4. Gi hver agent punktene den eier, reglene under og grensesnittene mot de andre filene. Agentene committer ikke. Be om en kort og ærlig rapport.
5. Les endringene selv, kjør testene, og se på skjermbilder i lyst og mørkt før du går videre.
6. Send McGucci inn. Rett det som blokkerer, og la henne kontrollere bare rettingene.
7. Oppdater denne filen, commit og push arbeidsgrenen. Spør om den skal legges på `main`.

### Oppdraget til McGucci

Hun endrer ingenting. Hun bruker appen som eieren med ekte trykk i emulert iPhone, fra å åpne appen til økta er lagret, og gjenskaper hvert funn før hun melder det.
Gi henne listen over hva som er endret, og be henne prøve: dobbelttrykk og bomtrykk, angre, avbrudd midt i, 320×568, mørk modus, stor tekst, redusert bevegelse, overføring av data fra versjonen som er ute, og bruk uten nett.
Hun avslutter med GODKJENT eller IKKE GODKJENT. Blokkerende er tap av data, noe som stopper henne på treningssenteret, eller noe misvisende hun trolig møter.

## Legge ut

1. `npm test` er grønn, og `VERSION` i `sw.js` er økt hvis en fil i appen er endret. Ellers får ikke telefonen den nye versjonen. Nye filer må inn i `FILES`.
2. Oppdateringen er prøvd fra versjonen som er ute (se under).
3. Oppdragsgiveren har sagt ja til denne versjonen: `git push origin HEAD:main`.
4. Vent til https://b1lars1.github.io/gympartner/sw.js viser ny `VERSION`, vanligvis under ett minutt. Prøv så den ekte siden i nettleser, også uten nett, og sammenlign filene med `HEAD`.
5. Fortell hvordan hun får den: åpne appen med nett og trykk på knappen når den melder om en ny versjon. Kommer ingen melding, lukk appen helt og åpne den igjen.

Ligger `b1lars1.github.io` ikke i miljøets tillatte verter, kan punkt 4 ikke kjøres herfra.

## Dataene hennes må aldri gå tapt

- Alt ligger bare på telefonen, i `localStorage` under `gympartner.v1`. Nøkkelen beholdes selv om formatet endres. Modellen står øverst i `js/store.js`.
- Endres formatet: øk `VERSION` i `store.js`, legg til `fromVn`, behold de gamle trinnene, og skriv en test. Det hun har endret selv, skal ikke overskrives. Ta med utkast, egne økter, egne øvelser og timere.
- `id` på øvelser, økter og timere kobler til historikken og endres ikke uten overføring.
- **Oppdateringstest før hver utlegging:** legg `git archive origin/main` i en mappe og server den. Fyll `localStorage` med økter, utkast for to økter, en endret økt og en endret timer. Bytt filene med `git archive HEAD`, la service workeren oppdatere, trykk på knappen i meldingen, og sammenlign dataene før og etter. Slå så av serveren og åpne appen på nytt.

## Beslutninger om appen

- Hun trykker «Ny økt» og velger fra en liste. Økt 1–3 er ikke faner, og hun velger fritt: **ingen ukedager på øktene og ingen ukeplan for intervallene.**
- Øktene kan endres, lages og kopieres. Endringer i en påbegynt økt gjelder bare den, men etterpå får hun spørsmål om å beholde dem.
- Hver øvelse i en påbegynt økt har et kryss. Den tas ut med en gang og kan angres, men er det gjort sett på den, spør appen først.
- Oppvarming og nedtrapping har «Endre» rett i økta, med forslag og fritekst. Det gjelder den økta, og etterpå får hun spørsmål om å ha det sånn neste gang.
- Rekkefølgen på øktene endres nederst på redigeringssiden. Den lå på «Ny økt», men oppdragsgiveren syntes den var malplassert der.
- Øvelser med en manual i hver hånd føres som «kg per hånd» (`perHand` i `data/exercises.js`). Det gjelder også bulgarsk utfall og oppsteg. Øvelser med én manual føres bare som «kg». «Løftet til sammen» teller da begge hendene.
- Økt 3 **er** intervallene. Det finnes ingen egen fane for dem. Den frivillige styrken på slutten hører til alle programmene.
- Økt 1 har ingen intervaller. Utfall telles «per bein». Tricepspress i kabel er 3 × 10.
- «Supersett» i økt 2 (het «Sirkel»): vekten føres én gang per øvelse, og rundene hukes av. Mageøkta heter «Mageøkt sirkeltrening».
- Mageøkta har 20 sek pause mellom øvelsene og 4 min mellom rundene. Hun kan endre begge, og tiden på startknappen følger det som gjenstår. Dette er hun godt fornøyd med.
- Målet er tre økter per uke, mandag til søndag. Den tredje gir konfetti. Kalenderuker i statistikken skal være der.
- Hun kan føre økter i ettertid: bla uke for uke på forsiden og trykke på en dag, eller «Tidligere økt» nederst på «Ny økt». Et slikt utkast har egen nøkkel (`okt1@2026-12-30`), så det ikke blandes med økta hun holder på med i dag. Der er det ingen timere, og tallene hentes fra før den dagen.
- «Løpetur ute» er distanse og tid. Tempo og fart regnes ut (`js/pace.js`) og lagres ikke. En løpetur teller som en økt i ukemålet. Halvferdige løpeturer ligger i `runs`, én per dag, og vises på forsiden. Er farten urimelig, spør appen før den lagrer.
- Henting av løpeturer fra Garmin-klokke er vurdert og lagt på vent (januar 2027). En nettside på iPhone når verken klokka eller Apple Helse. Garmins tilgang er for bedrifter, og Strava krever abonnement og en server for den hemmelige nøkkelen. Mest lovende, men ikke prøvd: Garmin Connect → Apple Helse → en snarvei som kopierer distanse og tid → «Lim inn» på løpetursiden. Prøv snarveien på telefonen før noe bygges.
- «Med musikk» er standard, for hun må kunne høre på musikk mens hun løper. Lydene er godkjent: dype signaler, og ringeklokke ved lange pauser og nedtrapping.

## Lyd på iPhone

Dette kan ikke prøves i Chromium. Si alltid at det må bekreftes på telefonen hennes.

- «Med musikk» skal aldri be om `audioSession` av typen `playback`. Da stopper musikken. «Uten musikk» bruker `playback` med vilje.
- En nettside kan ikke lese lydløsbryteren, dempe musikk fra andre apper eller spille oppå dem med låst skjerm. Det siste krever en App Store-app.
- **Bekreftet på telefonen hennes:** signalene høres mens Spotify spiller, så lenge lydløs er av. Det som virker, er Web Audio med `audioSession` satt på nytt til `ambient` rundt hver avspilling (`askToMix` i `js/timer/audio.js`). Ikke endre det uten god grunn, og få det i så fall bekreftet på telefonen på nytt.
- Prøvd og forkastet: å gå tilbake til `auto` etter avspilling, og å sette `ambient` bare én gang. Med den første stoppet Spotify, og etter den andre meldte hun at lyden fortsatt ikke virket. En veiviser med lydspor og talestemme som andre veier ble laget og fjernet igjen, og ligger i commit `90bb5dd` hvis lyden svikter på en ny iOS.

## Design

- Overskrifter og navn: Gilda Display, bare vekt 400. Resten: Hanken Grotesk, 400 og 500, aldri over 600. Store tall er lette (300).
- Hun velger lyst, mørkt eller «som telefonen» med knappen øverst på forsiden. Skriv mørke stiler med `[data-theme="dark"]`, aldri med `prefers-color-scheme`. Bare `js/theme.js` leser hva telefonen er satt til.
- Flaskegrønn handling i lyst, champagne i mørkt. Gull er krydder: én markering per skjerm. Fargene ligger som variabler i `css/base.css`.
- Luft og tynne linjer i stedet for bokser. Ingen skygger, piller, gradienter eller emoji. Én fylt knapp per visning.
- **Aldri en tom rute.** To streker med luft mellom ser ut som en tom rute, og oppdragsgiveren har reagert på det. Skjules en knapp eller en rad, må strekene og plassen dens også bort.
- Trykkflater på minst 48 px (kryssene er 44 × 52), skjermer fra 320 til 430 px uten sideveis rulling, VoiceOver-navn og redusert bevegelse. Lyst og mørkt er like viktige.
- Kort, naturlig bokmål med a-former: økta, uka. Ingen ord i store bokstaver.

## Kode og testing

- Vanilla ES-moduler uten byggesteg eller avhengigheter, for iOS 16.4 og nyere. Rutene står øverst i `js/app.js`. Kompakt kode med få kommentarer på norsk.
- `npm start` gir http://localhost:8080, og `npm test` kjører testene. Testene i `test/` lastes ikke av appen, men passer på dataene hennes ved oppdatering. Behold dem.
- Playwright er installert i skymiljøet: `require('playwright')` fra en `.cjs`-fil utenfor repoet. Bruk 393×852, `isMobile`, `hasTouch` og `serviceWorkers: 'block'`, unntatt når du prøver oppdatering og bruk uten nett. Bruk `tap()` og ikke bare `click()`, og se på skjermbildene. Det som ligger utenfor repoet, forsvinner med økta.
- Feller:
  - Innhold som flytter seg under fingeren, gjør at et dobbelttrykk treffer noe annet. Sett av plassen på forhånd, og se bort fra trykk rett etter et skifte.
  - Et dobbelttrykk på knappen som lukker et ark, kan treffe siden under. Derfor ser `js/ui.js` bort fra trykk på samme sted i 500 ms etter at et ark er lukket.
  - Noe som reagerer i det fingeren berører det, slår også til når hun bare ruller siden. Bruk trykk eller tydelig drag sidelengs, og prøv rulling med fingeren på elementet.
  - Et påbegynt utkast har et grunnlag (`base`) fra versjonen det ble laget i. Endres `shapeOf` i `store.js` eller navnet på en del, må grunnlaget følge med, ellers får hun ikke spørsmålet om å beholde endringene.
  - Testdataene har mange uker med økter, men hun har få. Prøv også med bare noen dager, og helt tomt.
  - `replaceChildren` skriver ut `false` som tekst. Det gjør ikke `h()` i `js/ui.js`.
  - Siden bak et ark skal stå stille. Det sørger `holdPage` i `js/ui.js` for, så nye rulleområder i ark må prøves med drag.
  - Tekst som viser antall eller tid, må regnes ut på nytt når noe endres, ikke bare når siden tegnes.

## Åpent nå

Ingen kjente feil, og ingenting venter på svar.
