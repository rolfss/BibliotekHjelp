# Lagring, statistikk og gjenoppretting

Hvert bibliotek har en stabil nettadresse og egne administratorer. Kategorier, veiledninger og mediefiler har egne ID-er som beholdes når biblioteket endrer navn, tekst eller rekkefølge. En kopiert veiledning får en ny ID i mottakerbiblioteket.

## Innhold og sikkerhetskopier

D1 inneholder utkast, publisert innhold, tidligere versjoner, bibliotekinnstillinger og anonyme tellere. Filene ligger i R2. En opplasting får en ny objektadresse. Eldre mediefiler blir derfor fortsatt tilgjengelige når en eldre versjon gjenopprettes.

- **Gjenopprett én veiledning.** Åpne tidligere versjoner i ansattportalen og hent den ønskede versjonen som utkast. Kontroller teksten før publisering. Den eksisterende QR-koden virker videre.
- **Ta ut dagens innhold.** Velg «Eksporter sikkerhetskopi av innhold» under bibliotekets avanserte innstillinger. JSON-filen inneholder bibliotekets innstillinger, kategorier, veiledninger, versjoner, mediereferanser og tellere. For en uavhengig fullkopi må driftsansvarlig også kopiere de refererte R2-objektene.
- **Gjenopprett etter større feil.** Før første redaksjonelle endring på en UTC-dato tar applikasjonen en egen JSON-kopi i R2. Driftsansvarlig kan bruke det medfølgende verktøyet til å gjenopprette en kontrollkopi i en ny database. [Gjenopprett ett bibliotek](gjenoppretting.md).
- **Kontoer og kommentarer.** Innholdseksport og R2-kopier inneholder ingen innloggingsopplysninger, sesjoner eller fritekstkommentarer. Gjenoppretting av slike data krever separat databasegjenoppretting i driftsplattformen. Dersom kontoene må etableres på nytt, kontroller bibliotektilgangene særskilt.

## Tolk tallene

Spørsmål telles når assistenten behandler dem. Åpning av en veiledning telles separat. Flere åpninger eller spørsmål fra samme person kan inngå. Andel løst beregnes bare blant dem som svarte ja eller nei på om de fikk hjelp. En visning eller et AI-svar teller aldri automatisk som løst.

Estimert tidsbesparelse er antall «løst» ganget med bibliotekets valgte minutter per henvendelse. Utgangspunktet er fire minutter. Endring av forutsetningen oppdaterer anslaget for hele perioden. Sammenhold gjerne anslaget med observerte tidsmålinger i skranken.

Statistikken lagrer aggregater per dag, bibliotek, hendelse og eventuelt veiledning. Den lagrer ikke bruker-ID, spørsmålsordlyd eller samtalehistorikk. Manglende treff kan gi et forbedringsforslag basert på et forhåndsdefinert tema. Anonyme fritekstkommentarer er synlige for bibliotekets administratorer i 90 dager. Eldre kommentarer slettes ved neste mottatte tilbakemelding. Begrensning av misbruk bruker kortvarige tellere separat fra besøksstatistikken.
