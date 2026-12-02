# Gjenopprett ett bibliotek i en lokal øvingsdatabase

Verktøyet er beregnet på den som drifter løsningen. Det bygger en ny SQLite-fil fra en BibliotekHjelp-1-eksport. Bruk Node.js 22.18 eller nyere i en privat mappe på maskinen.

1. Hent JSON-filen fra administrasjonens sikkerhetskopi eller fra `backups/<bibliotek>/<dato>.json` i R2. Den automatiske kopien viser tilstanden før dagens første redigering, målt i UTC. En manuell eksport viser tilstanden på eksporttidspunktet.
2. Velg et nytt filnavn og kjør kommandoen fra prosjektmappen.

   ```sh
   node scripts/restore-library.mjs bibliotek-karmoy.json kontroll-karmoy.sqlite
   ```

3. Har du en SHA-256-kontrollsum fra da kopien ble tatt, legg til `--sha256` etterfulgt av kontrollsummen. Oppbevar den separat fra sikkerhetskopien. Verktøyet kontrollerer alltid format, bibliotekstilhørighet, filreferanser, versjoner og databasens integritet. Disse kontrollene alene kan ikke avgjøre hvem som laget eksporten eller oppdage endringer i en ellers gyldig svartekst.
4. Kontroller en kjent veiledning, dens publiserte versjon, antall vedlegg og statistikk. Kommandoen skriver aldri over en eksisterende fil. Databasen inneholder også upubliserte utkast og skal behandles som intern.

## Bildefiler, video og PDF

Tabellen `bh_media` inneholder R2-objektenes nøkler og forventede størrelser. Hent de faktiske filene fra originalbøtten eller en separat sikkerhetskopi av medieobjektene. Gjenopprett dem i en isolert testbøtte med samme objektnøkler, kontroller størrelse og eventuell separat kontrollsum, og prøv å åpne filene i testmiljøet. En kopiert veiledning kan peke til et objekt under et annet bibliotek. Verifiser dette mot en betrodd objektoversikt før filen tas i bruk.

## Hel driftsgjenoppretting

JSON-eksporten inneholder bibliotekinnstillinger, kategorier, veiledninger, utkast, versjoner, mediemetadata og anonyme tellere. Friteksttilbakemeldinger, kontoer, rettigheter, sesjoner, e-postverifisering og driftshemmeligheter inngår ikke. Full gjenoppretting krever separat gjenoppretting av D1, R2 og hemmelighetene i driftsmiljøet. Test innlogging, tilgang per bibliotek, tilgang til filer og noen eksisterende QR-lenker i et isolert miljø før produksjon kobles til. Gjenoppretting til driftsleverandørens produksjonsmiljø er ikke testet.
