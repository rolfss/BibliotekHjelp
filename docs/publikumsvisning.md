# Publikumsvisningen

Forsiden viser Karmøy folkebibliotek. Velg Norheim, Kopervik, Åkrehamn eller Skudeneshavn under «Arrangementer» og del lenken for å vise programmet ved valgt filial. En QR-kode kan også åpne et tema eller en veiledning direkte. «Se arrangement» åpner en lokal side med dato, sted, beskrivelse og eventuell påmelding.

Bildet av bøker og leselampe er en lokalt lagret, KI-generert illustrasjon. Det viser ingen bestemt avdeling og lastes uten kontakt med en tredjepart.

## Tidligere kontroller av fellesgrensesnittet

Disse kontrollene ble gjennomført med prototypeinnhold før Karmøy-piloten. Resultatene gjelder den testede versjonen.

| Kontroll | Resultat |
| --- | --- |
| Struktur og språk | HTML har bokmål som sidespråk, sidetittel, ett hovedområde, hovedoverskrift, hopp-lenke og etikett for spørsmålsfeltet. Engelske og polske svar får riktig språkkode fra svartjenesten. |
| Første innsending | Spørsmålsfeltet er sperret mens biblioteket lastes. Fritekst sendes deretter i en POST-forespørsel. Spørsmål må være 2–500 tegn og tilbakemeldinger maksimalt 1 200 tegn. |
| Stier og steg | Funksjonstesten med datidens eksempelinnhold bygget tre forsider, 15 temasider og 32 veiledningssider i en forenklet DOM. Testen kontrollerte tittel, antall veiledninger, navigasjon til neste steg og merking av lokal kvalitetssikring. |
| Nettleser i smal bredde | Chromium ved 300 prosent zoom ga 449 × 312 CSS-piksler. Forsiden og utskriftsveiledningen passet uten vannrett rulling. Brukeren kunne åpne utskriftstemaet og gå til steg 2, der overskriften fikk fokus. Ved 400 prosent zoom (337 × 234) kunne brukeren bytte mellom to testbibliotek og åpne innloggingen til ansattportalen, også uten vannrett rulling. Dette er en begrenset reflow-test i skrivebordsnettleser. |
| Tomme og utgåtte sider | Eget testinnhold ga forståelig beskjed både ved tom temaliste, tom kategori og slettet veiledning. |
| Tekstkontrast | Beregnet kontrast er 13,53 for brødtekst på papirbakgrunn, 6,20 for sekundærtekst, 5,18 for plassholder i søkefeltet og 12,07 for hvit tekst på grønn spørreknapp. Normaltekst skal ha minst 4,5 mot bakgrunnen. [WCAG 2.1, 1.4.3](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html) |
| Tastatur og visuelle behov | Koden bruker lenker, knapper, dialog, valglister og fremdriftsindikator med innebygd semantikk. Svar får fokus etter innsending. Neste veiledningssteg får fokus etter stegbytte. Synlig fokus har kontrast 5,75 mot sidebakgrunnen. Redusert bevegelse respekteres. |

Funksjonskontrollen brukte testdata og nettverkssvar i en simulert DOM. Den dokumenterer rute- og visningslogikken. En full vurdering av universell utforming krever også gjennomgang i nettleser med skjermleser, zoom, reell betjening på berøringsskjerm og kontroll av tekstalternativer og teksting for bibliotekets egne medier.

## Oppgaver for piloten

1. Åpne bibliotekets QR-kode i mobilkameraet på iPhone og Android. Gjenta med et tema og en veiledning. Etter en publisert tekstendring skal samme QR-kode åpne den nye teksten.
2. Bruk kun tastatur til å velge filial i programmet, sende et spørsmål, åpne en kilde og gå gjennom en veiledning. Kontroller dialogene med VoiceOver eller NVDA.
3. Forstørr til 200 og 400 prosent. Kontroller at filialfilter, spørsmålsfelt, steg, tilbakemelding og kilder fortsatt kan brukes.
4. Be bibliotekansatte måle arbeidsoppgavene i den innebygde pilottesten på nettstien `/brukertest`. Sammenhold observasjonene med målene før utrulling til flere avdelinger.
