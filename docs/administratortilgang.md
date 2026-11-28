# Tilgang for ansatte

Publikum bruker BibliotekHjelp uten konto. Ansatte registrerer en e-postadresse, bekrefter at de kontrollerer den og velger passord. En konto må få tilgang til hvert bibliotek separat. Ansattportalen har en egen side for å gi og fjerne tilganger.

## Første administrator

Driftsansvarlig setter følgende i det private driftsmiljøet før oppstart. Verdiene skal ikke legges i kildekode, byggeartefakter eller logger.

| Innstilling | Bruk |
| --- | --- |
| `BOOTSTRAP_EMAIL` | Den bestemte e-postadressen som får aktivere den første kontoen. |
| `BOOTSTRAP_PASSWORD` | Midlertidig passord. Del det med kontoeieren gjennom en privat kanal. |
| `BOOTSTRAP_LIBRARIES` | Kommaseparerte bibliotek-ID-er som den første kontoen skal forvalte. |
| `AUTH_PEPPER` | Egen, kryptografisk tilfeldig hemmelighet på minst 32 byte. Ta en beskyttet kopi separat fra databasen. |
| `TRUST_SITES_IDENTITY` | Sett til `true` bare når alle forespørsler går gjennom en identitetsproxy som setter og beskytter de to identitetshodene for Sites. Deaktiver ved direkte Worker-tilgang uten slik proxy. |
| `RESEND_API_KEY`, `MAIL_FROM`, `PUBLIC_ORIGIN` | Aktiverer e-postlenker. Bruk en verifisert avsender og den kanoniske offentlige HTTPS-adressen. |

Kontoeieren velger **Første oppsett** i ansattportalen og bekrefter adressen via innloggingsleverandøren eller en e-postlenke. Først etter passordbytte og ny innlogging får kontoen redigere. Oppsettet lukkes permanent i samme databasetransaksjon som første konto får tilgang. Driftsansvarlig kan da fjerne engangshemmeligheten fra driftsmiljøet. `AUTH_PEPPER` må beholdes.

## Registrering og glemt passord

E-postlenker utløper etter 30 minutter. Ved registrering må mottakeren oppgi passordet som ble valgt da registreringen startet. Å åpne lenken alene gir ingen tilgang. Ved endring eller tilbakestilling av passord oppheves tidligere innlogginger.

Når e-postutsending ikke er konfigurert, kan en ansatt bekrefte sin egen adresse gjennom **Bekreft e-postadresse med ChatGPT** dersom denne funksjonen er aktivert. Bruk den samme adressen til registrering og tilbakestilling. Når begge metodene er avslått, kan nye kontoer ikke opprettes.

## Drift og gjenoppretting

Databasen lagrer saltede passordavtrykk. Den private nøkkelen i `AUTH_PEPPER` brukes før passordavledningen. Sesjonskapsler er kryptert under overføring og utilgjengelige for JavaScript. Serveren lagrer bare avtrykket av sesjonsnøkkelen og av engangslenker. Innlogging gjelder i åtte timer. Ved hver beskyttet forespørsel kontrollerer serveren sesjon, tvunget passordbytte og tilgang til det aktuelle biblioteket.

En rotasjon av `AUTH_PEPPER` uten migrering gjør eksisterende passordavtrykk ubrukelige. Planlegg passordtilbakestilling for alle kontoer, varsle bibliotekene og opphev alle gamle sesjoner ved et sikkerhetsbrudd. En innholdseksport for ett bibliotek inneholder ingen kontoer eller passordavtrykk. En full gjenoppretting av identitet krever databasebackup, den separate nøkkelen og den valgte metoden for e-postbekreftelse.

## Prøv hele innloggingen lokalt

Med Node 22.18 eller nyere kan utviklere teste alle e-postflytene uten en e-postleverandør. Sett `BH_PREVIEW_MAIL=1`, en selvvalgt testadresse i `BOOTSTRAP_EMAIL`, bibliotek-ID-er i `BOOTSTRAP_LIBRARIES` og et midlertidig passord i `BOOTSTRAP_PASSWORD` i prosessmiljøet. Start `npm run dev`, åpne `http://localhost:3000/admin` og velg **Første oppsett**. En privat tekstfil med bekreftelseslenken dukker opp i `.wrangler/preview-mail/`. Åpne lenken i nettleseren, skriv oppstartspassordet og følg passordbyttet. Samme lokale postkasse brukes til registrering og glemt passord. Slett testmeldingene når du er ferdig.

Forhåndsvisningen lytter på loopback og godtar aldri identitetshoder fra nettleseren. Den private prøvenøkkelen i `.wrangler/preview-auth/` gjør at testkontoene fungerer etter omstart. Begge mappene er utelatt fra Git. Den lokale postkassen inngår ikke i den publiserte applikasjonen. I produksjon brukes en betrodd innloggingsleverandør eller verifisert avsender hos Resend.
