<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: den komplette veiledningen

**RPG Engine** lar deg spille et bordrollespill med en **KI som spilleder**. Du spiller i **dashbordet**, et vindu på datamaskinen din med karakterarket, terningene, kartene, dagboken og **chatten** med spillederen.

Denne veiledningen forteller deg hvordan du spiller. Siden forklarer knappene sine selv: hold pekeren over en knapp for å se hva den gjør.

## Hurtigstart <!-- icon: send -->

1. Installer **Node.js** fra [nodejs.org](https://nodejs.org) (LTS-versjonen).
2. Åpne en ny terminal og skriv `npm install -g rpg-engine`. Hvis Windows sier at det er slått av å kjøre skript, skriver du `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, svarer ja og prøver igjen.
3. Skriv `rpg open`: da legges ikonet til RPG Engine på skrivebordet ([2.2](#22-installing)). Fra da av starter du RPG Engine fra ikonet.
4. Trykk **Ny kampanje**, velg **En ny historie**, gi den et navn og trykk **Opprett** ([2.3](#23-a-new-campaign)).
5. I chatten velger du KI-appen din og modellen ([2.4](#24-connect-your-ai)): Claude Code krever et betalt Claude-abonnement, Codex en ChatGPT-konto, gratis eller betalt. Trykk **Åpne chatten**, og deretter **Begynn**.

Det første svaret kan ta et par minutter. Så spør spillederen hvordan du vil spille, og dere lager karakteren din sammen.

## 1. Hva RPG Engine er <!-- icon: about -->

| Hvem | Hva gjør de |
|---|---|
| **Du** | Du spiller karakteren din: hva karakteren gjør, sier og prøver. |
| **Spilleder** (AI-en) | Forteller historien, spiller alle andre, bestemmer hva som skjer og ber om kast. |
| **RPG Engine** | Oppbevarer verden i filer, kaster terningene, teller hitpoints, penger, tid og avstander og holder hemmeligheter skjult til du oppdager dem. |

Verden er den samme fra den ene kvelden til den neste, selv i en ny chat, selv med en annen KI:

- **Det som er sagt, forblir sant.** En død skurk forblir død.
- **Terningene er ekte.** Spillederen kan ikke endre dem, bortsett fra på letteste vanskelighetsgrad.
- **Hemmeligheter forblir hemmelige.** Spillederen forteller aldri hva karakteren din ikke vet.
- **Verden beveger seg.** Trusler rykker fram mens du hviler eller reiser.
- **En kampanje er en mappe** på datamaskinen din: stopp når du vil, og fortsett senere.

Et spill kommer som et spillsystem: i dag er vårt **femte utgave**, fra det frie System Reference Document 5.1. Uten spillsystem spiller du fritt, en historie uten tall.

---

## 2. Kom i gang <!-- icon: path -->

### 2.1 Dette trenger du

- En datamaskin med Windows, macOS eller Linux.
- **Node.js 24** eller nyere, fra [nodejs.org](https://nodejs.org).
- En **terminal**, bare for å installere: på Windows Terminal eller PowerShell, på macOS Terminal.
- En **KI-app** til spillederen, med din egen konto ([2.4](#24-connect-your-ai)).

### 2.2 Installere

```text
npm install -g rpg-engine
rpg open
```

Den første linjen installerer RPG Engine. Hvis npm tilbyr å oppdatere seg selv, kan du ignorere det.

`rpg open` åpner vinduet til RPG Engine. Første gang legger den også et ikon på skrivebordet og i menyen din: fra da av starter du fra ikonet. Hvis du vil fjerne det, skriver du `rpg icon --remove`.

Hvis installeringen mislykkes, sjekk at `node --version` viser 24 eller høyere. Hvis Windows sier at det er slått av å kjøre skript, skriver du `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` og svarer ja. På Windows må du holde RPG Engine og kampanjene dine unna stier som inneholder `&`.

### 2.3 En ny kampanje

Trykk **Ny kampanje** og velg **En ny historie**, eller **Et ferdigskrevet eventyr** ([6](#6-your-own-adventure)). Gi den et **Navn**, et **Språk** og et **Spillsystem**. Resten lager spillederen sammen med deg. Trykk **Opprett**: kampanjen åpnes i et eget vindu.

Spillederen og dashbordet snakker kampanjens språk. Regelteksten i femte utgave finnes på engelsk, fransk, tysk, italiensk og spansk. På et annet språk forteller spillederen den på ditt.

Kampanjen er en mappe med samme navn, inne i mappen `RPG Engine` i brukermappen din. Neste gang klikker du på kortet.

### 2.4 Koble til AI-en din

Spillederen kjører i en **KI-app** på datamaskinen din, med din egen konto. Du åpner den aldri selv: RPG Engine starter den, og du spiller på siden til appen. En nettchat som claude.ai eller ChatGPT er ikke nok: spillederen må kunne nå filene til kampanjen.

- **Claude Code**: et betalt Claude-abonnement (Pro eller høyere).
- **Codex**: en ChatGPT-konto, gratis eller betalt.
- **OpenCode**: ingen konto; noen gratis modeller i en begrenset tid, eller modellene fra din egen leverandør, også lokale.
- **Antigravity**: en Google-konto; gratisbruken har ukentlige grenser.

I chatten velger du appen, **Modell** og **Spillederens tenkning**. Hvis appen mangler, eller du ikke er logget inn, installerer en knapp den, logger deg inn eller åpner nettstedet. RPG Engine ser aldri passordet ditt.

En spillkveld er en lang chat: med de minste abonnementene kan du nå grensen før kvelden er over. Spill med den største modellen du har: en liten modell lar seg lettere lokke til å avsløre hemmeligheter.

Vi spiller og tester mest med **Claude Code**. Antigravity er **på prøve**: den kan gå ut av spillet, og den beholder chattene dine i et minne du ikke kan slå av. Det du skriver der, går til Google, som kan la folk lese det. RPG Engine er ikke et Google-produkt.

Flere av de gratis modellene i OpenCode kan bruke det du skriver til å forbedre seg selv, og noen lagrer det: ikke skriv noe personlig der. [Siden til OpenCode](https://opencode.ai/docs/zen/) forteller hvilke.

### 2.5 Den første chatten

Trykk **Åpne chatten**, og deretter **Begynn**. Det første svaret kan ta et par minutter. Så går en ny kampanje gjennom tre trinn:

1. **Innstillinger**: spillederen spør hvordan du vil spille, noen få spørsmål om gangen: hvor hard verden er, om du kan dø, når du kan gå tilbake til et lagret spill. Skriv *Du bestemmer* for å la spillederen velge. Alt kan endres senere.
2. **Sesjon null**: du lager karakteren din sammen med spillederen, som ved et bord. RPG Engine gjør regnestykkene på karakterarket. Hvis du allerede har en karakter, legger du ved karakterarket i chatten med binderspennet, eller limer det inn.
3. **Spill**: spillederen setter den første scenen.

---

## 3. Å spille <!-- icon: chat -->

### 3.1 Å snakke med spillederen

Skriv hva karakteren din gjør eller sier:

> Jeg spør vertshusholderen hvem andre som kom innom i kveld.

Du sier hva du prøver, og spillederen sier hva som skjer. Spillederen bestemmer aldri for karakteren din.

Utenfor historien trykker du på den stiplede boblen ved siden av feltet før du skriver, eller du skriver `[OOC: …]` (out of character, utenfor rollen): *[OOC: Hvordan fungerer det å gripe tak i noen?]* Du kan spørre spillederen om reglene, eller om hvordan dashbordet fungerer.

**Karakterene som betyr noe**, snakker for seg selv. Hver av dem vet bare det de selv vet, og det de hørte mens de var der. De kan si nei til deg, lyve eller holde på en hemmelighet. I **Innstillinger** velger du om det skjer i øyeblikkene som teller, eller ved hver replikk.

Når spillederen spør deg om noe, svarer du med knappene eller med dine egne ord. Du kan også handle fra karakterarket: klikk på et våpen, en trylleformel eller en gjenstand, og velg hva du gjør.

**Faste ordrer**: si til følgesvennene dine noe som skal gjelde over tid, for eksempel *Fra nå av lar dere alltid én leve*. Spillederen holder fast ved det til du opphever det.

**Ringen** under feltet, ved siden av modellen, viser hvor mye av chatten spillederen har foran seg. Går chatten ut over det, oppsummerer spillederen den og fortsetter. Når den nesten er full, tilbyr siden en ny chat, og spillederen begynner på nytt fra kampanjen.

### 3.2 Kast

Spillederen ber om et kast bare når utfallet er uvisst og har noe å si. Et banner viser kastet: klikk på det, så faller terningene.

Terningene tilhører RPG Engine, ikke spillederen. Du kan alltid spørre *[Var det kastet ekte?]*: selv for et hemmelig kast kan spillederen bevise at det ble gjort før du spurte.

Når innstillingen **Terninger** står på fysiske, kaster du dine egne terninger og skriver resultatet: *[Jeg kastet 14.]* Kastene du gjør for moro skyld, fra karakterarket eller med **Fritt kast**, teller aldri.

### 3.3 Scener, kamper og reiser

Historien går i **scener**: en kamp, en samtale, en reise, en hvile. Ved slutten av hver scene lagrer spillet seg selv, og scenen havner i dagboken din.

I en kamp spiller spillederen hver tur som ikke er din, og stopper når du må bestemme.

Si hvor dere drar, *Vi tar veien nordover til Rocca*: RPG Engine regner ut avstanden og dagene, og stopper hvis noe skjer underveis. I mellomtiden går skurkenes planer videre, og du ser tegnene på dem.

### 3.4 Lagrede spill

RPG Engine lagrer kampanjen ved slutten av hver scene. Innstillingen **Lagrede spill** avgjør når du kan gå tilbake:

- **Permanent død**: aldri.
- **Sjekkpunkt**: til siste lagrede spill, bare når karakteren din dør.
- **Fri**: til et hvilket som helst lagret spill, og du kan lagre når du vil.

I alle modi kan du begynne på nytt, i chatten eller i **Lagrede spill**.

Etter at du har gått tilbake, åpner chatten i dashbordet en ny av seg selv, for den gamle husker det som er blitt angret, og spillederen fortsetter fra det lagrede spillet. Hvis ingen chat er åpen, begynner den neste du åpner der.

### 3.5 Å stoppe og gjenoppta

Stopp når du vil: alt er allerede lagret. Lukk vinduet til dashbordet, så stopper spillet kort tid etter. Ingenting går tapt.

For å komme tilbake åpner du RPG Engine fra ikonet og klikker på kampanjen din. Trykk **Gjenoppta chatten** og skriv til spillederen: historien fortsetter der dere slapp. Neste gang kan du også velge en annen KI-app.

### 3.6 Grenser og stopp

**Linjer** vises aldri i spillet. **Slør** skjer bare utenfor scenen. Du setter dem i **Innstillinger**.

Når som helst kan du skrive *[stopp]*: spillederen dropper det innholdet og legger det til i linjene dine.

### 3.7 Bilder

Spillederen kan få laget bilder av steder, oppdrag og personer, slik innstillingen **Bilder** sier, og et portrett av karakteren din når du ber om det. KI-appen din lager dem, på abonnementet ditt. Velger du en annen under **Hvem lager dem**, for eksempel ElevenLabs, er det den som lager dem, på abonnementet ditt der. Hvis ingen dukker opp, sier **Innstillinger** om denne datamaskinen kan lage dem.

Du kan også gi karakteren din, eller en side i verden, et eget bilde, fra siden selv.

### 3.8 Kommandoer i chatten

Skriv `/` først i feltet: chatten viser kommandoene sine. Velg en med piltastene og Enter eller Tab, eller skriv videre.

- `/roll 2d6+3`: kast terninger for moro skyld; de teller ikke.
- `/ooc ord`: si noe utenfor spillet. `/ooc` alene trykker på den stiplede boblen.
- `/save navn`: lagre spillet nå; navnet er valgfritt.
- `/load`: åpne lagrede spill, for å gå tilbake til ett av dem.
- `/new`: start en ny chat, etter at spillederen har skrevet ned det som er åpent.
- `/sheet`, `/map`, `/journal`, `/notes`: åpne den siden.
- `/help`: åpne denne delen av guiden.

`/me` foran ordene dine endrer ingenting: det du skriver, er allerede karakterens. Kommandoene når aldri spillederen. Et ord med `/` som chatten ikke kjenner, blir heller ikke sendt.

---

## 4. Dashboardet <!-- icon: party -->

Vinduet der du ser spillet ditt. Det viser bare det karakteren din vet.

- **Rollespill**: chatten med spillederen, når den ikke står ved siden av siden.
- **Gruppe**: karakterarket ditt, følgesvennenes og kastene.
- **Scene**: hvor du er, hvem som er der og kartet; i en kamp, turene.
- **Dagbok**: oppdrag, historien som en bok, tidligere økter (chattene dine med spillederen slik du så dem i spillet), dagbøkene til følgesvennene dine og notatene dine.
- **Verden**: verdenskartet, det karakteren din vet, dokumentene som er funnet og kalenderen.
- **Kortstokker**: dukker opp når en kortstokk dukker opp i spillet. Spill og tolkninger gjøres her: når spilleder ber om det, trykker du på kortene. Når ingen spill pågår, kan du stokke og trekke for moro skyld. Du kan la baksiden av kortstokken tegnes på nytt, eller gi den din egen.
- **Lagrede spill**: å gå tilbake og begynne på nytt.
- **Innstillinger**: hvordan du spiller, og hvordan siden ser ut.
- **Pakker**: spillsystemet, utvidelser, dine egne manualer og oppdateringer: når en ny RPG Engine er ute, står det her.

På kartet under **Verden** er en by et symbol på avstand: zoom inn, så åpner den seg til bydeler, gater og kvartaler, med stedene inni. Du ser bare gatene og stedene karakteren din kjenner: gatene ved siden av der du har vært, og hele byen når du finner kartet over den.

Hvis siden sier at den ikke er koblet til, trykk **Åpne kampanjen igjen**.

For å spille fra telefonen, et nettbrett eller en annen datamaskin, hjemme: slå på **Mobiltilgang** under **Innstillinger**, **Dashbord**, og rett kameraet på enheten mot koden, på samme Wi-Fi som datamaskinen. Du gjør dette bare én gang: enheten forblir koblet til, og du kan ha siden blant bokmerkene. Fra da av åpnes tilgangen av seg selv ved hvert spill, helt til du slår den av. **Glem enhetene** kobler fra alle sammen. Windows kan spørre om Node.js får bruke nettverket: tillat det på private nettverk, og sett Wi-Fi-et som privat nettverk. Spillet sendes ukryptert: bruk det bare på et nettverk du stoler på, som hjemmenettet ditt, aldri på et offentlig Wi-Fi eller et Wi-Fi på hotell eller kontor. Spillet avsluttes med det siste vinduet på datamaskinen. Hvis ruteren gir datamaskinen en annen adresse, åpner ikke bokmerket spillet lenger: rett kameraet mot koden igjen.

Et **Tema** endrer hvordan siden ser ut. Legg til et under **Pakker**, og velg det så under **Innstillinger**, **Dashbord**, **Tema**. For å lage ditt eget skriver du `rpg package new "My theme"` i en terminal, fra mappen der du vil ha det: det lager temaets mappe, med en side som forklarer resten, og dashbordet viser hver endring idet du lagrer den.

Hvis et tema gjør siden vanskelig å lese, legger du til `#/settings/page` på slutten av adressen og velger et annet under **Tema**.

---

## 5. Regler, håndbøker og utvidelser <!-- icon: dice -->

Et **spillsystem** er dataene til ett spill: karakterarket, skapninger, gjenstander, trollformler og regler. RPG Engine regner ut karakterarket. Hvordan en regel gjelder, leser og avgjør spilleder, slik det gjøres rundt et bord.

**Femte utgave** har de frie reglene fra System Reference Document 5.1. Du kan også spille innhold fra en bok du eier: spilleder skriver det inn i kampanjen din.

**Dine håndbøker**: si til spilleder hvor de er, eller legg til mappen deres under **Pakker**. Spilleder slår opp regler i dem og oppgir bok og side. RPG Engine endrer dem aldri og kopierer dem aldri inn i en kampanje.

**Husregler**: be spilleder, *[House rule: a natural 1 on an attack means you drop your weapon.]* Spilleder husker regelen. En avgjørelse som er tatt én gang, gjelder også neste gang.

**Utvidelser** legger til noe i spillet, for eksempel været. Velg dem når du oppretter en kampanje, under **Legg til noe i spillet**, eller senere under **Pakker**, eller spør spillederen.

---

## 6. Ditt eget eventyr <!-- icon: world -->

Uten en skrevet verden bygger spilleder en ut fra premisset ditt, og husker den.

Vil du spille et ferdigskrevet eventyr, trykker du på **Ny kampanje** og så på **Et ferdigskrevet eventyr**: velg et av dem som er publisert på GitHub, eller oppgi lenken eller `.zip`-filen. Du ser hva det er og hva det installerer. Det eventyret selv bestemmer, som spillsystemet, blir du ikke spurt om. Du kan spille det på et annet språk: spillederen snakker ditt, og navnene i eventyret blir stående slik de er skrevet. Under **Forfatteren anbefaler** kan du slå på utvidelsene som gjør eventyret bedre: hver av dem forteller hva den gjør og hva du bør vite først, og er ferdig innstilt. Lar du dem være av, finner du dem senere under **Pakker**.

Vil du spille et eventyr eller en bok du eier, legger du ved filen i chatten med binderspennet og spør: *[OOC: Import this adventure as our campaign. Don't tell me anything that's in it.]* Du kan også skrive stien, for eksempel `D:\Books\adventure.pdf`: en fil utenfor kampanjen leses først etter at du har sagt ja. Den leses best som tekst, EPUB, Word eller en PDF der teksten kan markeres.

Hele dokumentet går til selskapet bak AI-en som leser det. En kampanje spilles bare én gang: vil du spille det samme eventyret igjen, oppretter du en ny kampanje.

### 6.1 Skrive et eventyr

Du kan også skrive et eventyr, for deg selv eller andre å spille, med en AI som **Medforfatter**. Trykk på **Lag et eventyr**, gi det et **Navn**, et **Språk** og et **Spillsystem**, og trykk på **Opprett**. Eventyret havner i mappen `Adventures` inne i `RPG Engine`, og vinduet til RPG Engine viser det under **Eventyr under skriving**.

Her spilles ingenting: medforfatteren kjenner alle hemmeligheter og snakker åpent om dem. Åpne chatten og trykk på **Begynn**. Først blir dere enige om hvordan dere jobber: hvor mye hver av dere skriver, og hva du leser før noe føres inn. Så kommer medforfatteren med et forslag, venter på ditt ja, skriver og forteller deg hva den skrev og hvor. Legg ved notatene dine, kartene dine eller en hel mappe med binderspennet: medforfatteren leser dem og spør hva de skal brukes til.

Siden **Eventyr** er dokumentet for den som skal lede spillet: kapitlene, personene og fraksjonene, hemmelighetene. Det vokser mens du skriver, og forteller hva som fortsatt **Trengs for å eksportere**. Trykk på **Spør medforfatteren** ved siden av en linje for å få den til å fylle det hullet.

Når ingenting mangler, ber du medforfatteren eksportere eventyret, eller du trykker på **Eksporter …** under **Pakker**: du får en `.zip` du kan beholde eller gi til andre. For å spille det starter du en **Ny kampanje** med det og velger `.zip`-filen.

Vil du ha eventyret på papir, trykker du på **Skriv ut …** ved siden av **Eksporter …**. Det åpnes som en bok, med innholdsfortegnelse, kart, tallene til spillsystemet det bruker, og bakerst arkene du kan gi til spillerne, ett kart eller ett brev hver, uten hemmeligheter. Velg papir og ark, og skriv det ut eller lagre det som PDF. Et eventyr som ikke er ferdig, kan også skrives ut, med det det har.

---

## 7. Dataene dine <!-- icon: lock -->

- En kampanje er en mappe. Den inneholder kampanjens hemmeligheter, også samtalene dine med spillederen: du trenger aldri å åpne den.
- RPG Engine leser og skriver bare i den mappen. Håndbøkene dine leser det bare. Alt annet utenfor kampanjen skjer bare etter at du har sagt ja, i et vindu på datamaskinen din.
- I chatten i dashbordet åpner spillederen ingen av filene dine på egen hånd.
- Det du skriver, går til selskapet som eier modellen som spiller spillederen, under vilkårene for kontoen din. Med en lokal modell blir det på datamaskinen din.
- Et spillsystem eller en utvidelse som ikke er fra oss, er kode som kjører på datamaskinen din: den kommer bare med ditt ja. Si bare ja til utviklere du stoler på.
- **Koble til GitHub**, under **Innstillinger**, tar vare på en kopi av kampanjen i et privat repositorium hos deg og committer den for deg. Slipp chattene dine inn bare så lenge repositoriet er privat.
- Når **Mobiltilgang** er på, går spillet ukryptert fra datamaskinen til telefonen over hjemmenettverket ditt, uten noen ekstern tjeneste: den som er på det nettverket, kan lese det.
- For en ekte by ser tjenestene som sender kartet over den, IP-adressen din og stedet du slår opp: OpenStreetMaps tjeneste for søket, og Protomaps, via Cloudflare, eller, når den ikke svarer, Source Cooperative, for gatene, én gang per by. RPG Engine spør prosjektets side på GitHub om hvilken søketjeneste som skal brukes, høyst én gang om dagen: den ser IP-adressen din og ingenting annet. Med din egen adresse eller fil gjelder det bare den ene.
- Vær-utvidelsen kan vise det virkelige været i en by. Det er slått av til du velger det under **Innstillinger**: da ser Open-Meteo IP-adressen din og den byen. Tjenesten deres er bare gratis til ikke-kommersiell bruk.
