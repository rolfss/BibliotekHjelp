# BibliotekHjelp

Selvbetjent hjelp for norske folkebiblioteker. Publikum kan stille et spørsmål, bla i lokale veiledninger eller skanne en QR-kode ved en tjeneste. Ansatte kan redigere og publisere fra nettleseren.

[Åpne piloten](https://bibliotekhjelp.rolfsselas.chatgpt.site/) · [Ansattportal](https://bibliotekhjelp.rolfsselas.chatgpt.site/admin) · [Visuell hurtigguide](https://bibliotekhjelp.rolfsselas.chatgpt.site/adminveiledning) · [Mål tiden på seks oppgaver](https://bibliotekhjelp.rolfsselas.chatgpt.site/brukertest)

## Pilotinnhold

Asker, Bærum, Drammen og Karmøy har til sammen 38 veiledninger med offisielle kilder. Innholdet er merket for lokal godkjenning. Hver kommune har egen nettadresse, kunnskapsbase, statistikk og tilgangsliste. Den felles forsiden viser Karmøy ved første besøk. Velgeren øverst bytter bibliotek. Bruk bibliotekets egen lenke på lokale oppslag.

| Hva vil du dele? | Eksempel |
| --- | --- |
| Hele tjenesten | `/` |
| Ett bibliotek | `/l/asker` |
| Et tema | `/l/baerum/c/utskrift` |
| En veiledning | `/l/baerum/g/skriv-ut-mobil` |

Bibliotek-, kategori- og veilednings-ID er uavhengige av tittelen. QR-kodene genereres på egen server og tåler senere redigering. Arkivering skjuler en veiledning til den gjenopprettes og publiseres igjen.

## Arrangementer i Karmøy

[Se programmet for alle avdelinger](https://bibliotekhjelp.rolfsselas.chatgpt.site/l/karmoy#arrangementer). Velg Norheim, Kopervik, Åkrehamn eller Skudeneshavn for å vise én avdeling. Hver dato har en egen delbar side under `/l/karmoy/arrangement/{id}`. Siden viser tidspunkt, sted, bibliotekets omtale og eventuell påmelding. Besøkende kan åpne billettbestilling, e-post eller telefon direkte når arrangøren oppgir det. Avlysninger og utsolgte arrangementer følger kilden. Detaljsiden fungerer også uten JavaScript.

Worker-en henter publiserte arrangementer fra samme offentlige CMS som [bibliotekets kalender](https://bibliotek.karmoy.kommune.no/nb/arrangementer). Kilden er avgrenset til Karmøy-nettstedet og leses uten nøkler. Kalenderen hentes ved besøk, med fem minutters mellomlagring. Ved kildefeil kan en merket kopi vises i opptil ett døgn. Etter det vises en lenke til originalprogrammet. Ansatte oppdaterer arrangementene der de allerede publiserer dem.

## Administrasjon

Oppstartskontoen er bundet til én forhåndsvalgt, verifisert e-postadresse. Første innlogging krever passordbytte. Kontoen kan opprette flere bibliotek. Hvert bibliotek kan gi egne ansatte tilgang og hente kopier av publiserte veiledninger fra andre bibliotek. Kopiene kan redigeres lokalt.

Utkast lagres mens ansatte skriver. Publisering oppdaterer den offentlige veiledningen umiddelbart. Samtidige endringer bruker versjonskontroll for å hindre at en kollegas endring overskrives. Bilde-, video- og dokumentvedlegg lagres i objektlager. Historiske publiseringer kan gjenopprettes til utkast. Ansatte kan importere tekst fra en støttet nettside, PDF med tekstlag, Word-dokument eller tekstfil.

[Oppsett av administratortilgang](docs/administratortilgang.md) · [Kilder og gjenbruk av prototypen](docs/kilder.md) · [Spørsmål og KI](docs/sporsmalsassistent.md)

## Teknisk oppsett

Worker-moduler og vanlig HTML, CSS og JavaScript holder driftskostnadene lave. D1 lagrer kontoer, rettigheter, utkast, publikasjoner og tellere. R2 lagrer filer og bibliotekvise sikkerhetskopier. Miniflare kjører samme Worker lokalt.

Krever Node 22.18 eller nyere og npm. Fra prosjektets rot:

```sh
npm ci
npm test
npm run build
npm run dev
```

Åpne adressen utviklingsserveren viser. Lokal demonstrasjon av e-postbekreftelse er beskrevet i tilgangsveiledningen. Lokal database og testpost er utelatt fra Git.

| Del | Plassering |
| --- | --- |
| Offentlig grensesnitt, ansattportal og hurtigguide | `public/` |
| Ruting, sikkerhetshoder og stabile QR-koder | `src/worker.js`, `src/qr.js` |
| Kontoer, passordbytte, verifisering og tilgang per bibliotek | `src/auth.js` |
| Publisering, historikk, statistikk og filer | `src/data.js` |
| Språkmodell, lokal klassifisering og kildesøk | `src/assist*.js`, `src/guide-languages.js` |
| Daterte kilder og startinnhold | `src/seed.json` |
| Databaseskjema og versjonerte migreringer | `schema/`, `drizzle/` |

Publisering krever database med bindingen `DB` og objektlager med bindingen `BUCKET`. Installer migreringene i rekkefølge fra `drizzle/meta/_journal.json`. Nye skjemaendringer får nye filer. Bygget leverer `dist/server/index.js` og migreringer i `dist/.openai/`. Sett kjøretidshemmeligheter i driftsmiljøet. Se nøkkelnavn i `.env.example`. Pilotens autentiseringsgrense er beskrevet i tilgangsveiledningen.

## Hvordan spørsmål blir besvart

Den lokale assistenten klassifiserer spørsmålet med eksempler på norsk, engelsk og polsk og rangerer publiserte veiledninger fra valgt bibliotek. Den svarer med kilde, kan stille oppfølgingsspørsmål og kan vise trinn og vedlegg fra en veiledning. Ukjente lokale rutiner henvises til biblioteket. En oversettelse gjelder bare så lenge den opprinnelige teksten stemmer.

Ekstern generativ modell er et tilvalg. Med egen nøkkel kan modellen velge kildeavsnitt og omarbeide dokumentasjon til et redigerbart utkast. Eksternt modellkall må vurderes som en egen behandling før aktivering. Utkast må publiseres av en autorisert ansatt. Veiledninger og lokalt kildesøk fungerer uten modellnøkkel.

## Måling og drift

Rapporten teller spørsmål, visninger og tilbakemeldinger. Løsningsandel regnes blant ja/nei-svarene. Estimert spart tid er antall ja-svar multiplisert med en synlig, lokalt justerbar minuttsats. Den viser et anslag. Faktisk reduksjon krever en før- og ettermåling i skranken. Rå spørsmål lagres ikke. Frivillige kommentarer vises for lokale administratorer.

Før dagens første redaksjonelle endring lagres et øyeblikksbilde i R2. Det refererer til uforanderlige mediefiler. Ansatte kan også eksportere bibliotekets innhold og statistikk. En full gjenoppretting av kontoer krever sikkerhetskopi av D1 og separat sikring av de private driftshemmelighetene. Bruk databasetjenestens gjenopprettingsmuligheter, og prøv en gjenoppretting på separat lagring før ordinær drift. Instruksjoner finnes i [datalagring](docs/datalagring.md) og [lokal gjenoppretting](docs/gjenoppretting.md).

For piloten er det ikke avtalt drift, behandlingsansvar, servicenivå eller godkjenning fra kommunene. Kildene er offentlige. Personverninformasjon er tilgjengelig på `/personvern`. Bibliotekansatte kan rapportere manglende funksjoner, feil svar og tidkrevende oppgaver fra ansattportalen.

## Test i biblioteket

1. Tell relevante skrankehenvendelser og minutter i en sammenlignbar periode før piloten. Velg samme tjenester, ukedager og åpningstider i begge perioder.
2. Be ansatte utføre de seks oppgavene på `/brukertest` uten instruksjoner fra utvikler. Siden måler tid og eksporterer resultater uten navn.
3. Heng en veiledningskode ved skriveren. Skann både på iPhone og Android og kontroller filial, etasje og skriver. Gjenta etter publisering av en endring.
4. Sammenlign skranketid, besøk og vurderinger. Registrer tid brukt på vedlikehold og vurder nettobesparelsen. Noter antall observasjoner og hvilke oppgaver som krevde hjelp.

Automatiske tester dekker innlogging, isolasjon mellom bibliotek, publisering, filtilgang, gjenoppretting av versjoner, optisk lesing av QR-koder og kildetreff. Fysisk skanning, Safari/iOS, brukertester med ansatte, full WCAG-revisjon og dokumentert tidsgevinst krever oppfølging i piloten.
