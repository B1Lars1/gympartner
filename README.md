# Gympartner

Treningsdagbok for iPhone med tre faste økter, intervalltimer med lyd og statistikk.
Appen er en nettside som legges på Hjem-skjermen. Den virker uten nett, og alle data ligger kun på telefonen.

## Legge appen på iPhone

1. Åpne adressen i **Safari**.
2. Trykk på Del-knappen og velg **Legg til på Hjem-skjerm**.
3. Åpne appen fra ikonet. Bruk alltid ikonet: Safari og Hjem-skjermen har hver sin lagring.

Ta en sikkerhetskopi av og til: **Statistikk → Lagre sikkerhetskopi**.

## Endre innholdet

- `js/data/program.js`: øvelser, sett, reps, kommentarer og ukeplanen for økt 3. Ikke endre `id` på en øvelse, for den kobler øvelsen til historikken.
- `js/data/presets.js`: intervalløktene appen starter med.
- `sw.js`: øk `VERSION` ved hver endring, ellers får ikke telefonen den nye versjonen. Nye filer må inn i listen der.

## Utvikling

Ingen byggesteg og ingen avhengigheter.

```bash
npm start   # http://localhost:8080
npm test
```
