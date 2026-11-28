# Spørsmål og utkast

Spørsmålsassistenten virker uten API-nøkkel. Den bruker kun publiserte veiledninger i det valgte biblioteket. Et lokalt trent språkklassifiseringssystem kjenner igjen vanlige bibliotekoppgaver fra korte eksempler på norsk, engelsk og polsk. Modellen bruker multinomisk naiv Bayes med utjevning av ordfrekvenser. Deretter rangeres bibliotekets veiledninger med dokumentfrekvens, ordformer, oppgave, enhet og treff i overskrift, nøkkelord og tekst. Alt dette skjer på serveren uten eksterne modellkall.

Svaret hentes fra gjeldende veiledning med kilde og lenke til stegene. De 32 opprinnelige sammendragene har engelske og polske oversettelser. Når en ansatt redigerer et sammendrag, må en ny oversettelse passe ordrett til den nye kildeteksten før den kan brukes. I mellomtiden vises den gjeldende norske teksten med en forklaring på valgt språk. Ukjente temaer henvises til personalet. Ved tvetydig utskrift kan assistenten be om enhet. Følsomme eller instruksjonsoverstyrende spørsmål sendes aldri til en modell.

Statistikken teller bruken etter veilednings-ID. Et manglende treff kan få en forhåndsdefinert emnekode slik at ansatte kan se hvor tilbudet bør utvides. Spørsmål og dialoghistorikk lagres ikke. Språkmodellen for klassifisering lærer ikke av besøkendes tekster.

## Utkast fra nettsider og dokumenter

En administrator kan lage et utkast fra innlimt tekst, en offisiell nettside eller et dokument. Nettleseren leser TXT, Markdown, HTML, DOCX og PDF med tekstlag lokalt. Bilder av tekst i skannede PDF-er krever tekstgjenkjenning før import. Tekst fra en valgt fil sendes til egen server når administratoren ber om utkastet. Maksimum er 8 MB per fil, 60 PDF-sider og 30 000 teksttegn.

Nettsider kan hentes med HTTPS fra godkjente bibliotekdomener. Alle omdirigeringer kontrolleres. En driftsansvarlig kan utvide vertslisten med eksakte vertsnavn i variabelen `IMPORT_HOSTS`. Importen henter lesbar tekst, velger ut korte instrukser og returnerer redigerbare steg. Publisering krever egen handling med bibliotekets administratorrettigheter.

## Valgfri ekstern språkmodell

Hvis driftsansvarlig aktiverer `OPENAI_API_KEY` som hemmelighet og eventuelt `OPENAI_MODEL`, kan tjenesten bruke OpenAIs Responses API. Oppdater personverninformasjonen og avklar databehandling før denne funksjonen slås på. Publikumsforespørsler til modellen inneholder enhetsklasse, tema, ord som allerede finnes i kildene og et lite utvalg publiserte veiledninger. Modellen får aldri den opprinnelige friteksten. Den velger kun gyldige kilde- og stegindekser. Publikumsvisningen bygger svarteksten lokalt. Ved tidsavbrudd, tom kvote eller ugyldig svar brukes lokalt søk. Forespørslene setter `store: false`.

Ved aktivert ekstern modell kan administratorens valgte kildetekst sendes til modellen for språklig omarbeiding. Resultatet er alltid et upublisert utkast. Uten nøkkel trekkes instruksjonene ut fra originalteksten. Endepunktene har egne grenser for forespørsler. Den eksterne modellen har i tillegg en felles dagskvote.

Grunnlaget fra prototypens `server.py` er videreført i kildebegrensning, personopplysningssjekk, bruk av strukturerte svar og deaktivering av modellagring. Pilotens Worker henter publiserte data, bruker bibliotekvise grenser og kjører også uten ekstern modell. PDF-leseren i nettleseren er Mozilla PDF.js 5.6.205, distribuert med lisensen i `public/vendor/pdfjs-LICENSE.txt`.
