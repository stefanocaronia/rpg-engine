<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: den kompletta guiden

**RPG Engine** låter dig spela ett bordsrollspel med en **AI som spelledare**. Du spelar i **översikten**, ett fönster på din dator med ditt rollformulär, tärningarna, kartorna, din dagbok och **chatten** med spelledaren.

Den här guiden berättar hur du spelar. Sidan förklarar sina egna knappar: håll pekaren över en knapp för att se vad den gör.

## Snabbstart <!-- icon: send -->

1. Installera **Node.js** från [nodejs.org](https://nodejs.org) (LTS-versionen).
2. Öppna en ny terminal och skriv `npm install -g rpg-engine`. Om Windows säger att det är inaktiverat att köra skript, skriv `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, svara ja och försök igen.
3. Skriv `rpg open`: då hamnar RPG Engines ikon på skrivbordet ([2.2](#22-installing)). Därefter startar du RPG Engine från ikonen.
4. Tryck på **Ny kampanj**, välj **En ny berättelse**, ge den ett namn och tryck på **Skapa** ([2.3](#23-a-new-campaign)).
5. I chatten väljer du din AI-app och dess modell ([2.4](#24-connect-your-ai)): Claude Code kräver ett betalt Claude-abonnemang, Codex ett ChatGPT-konto, gratis eller betalt. Tryck på **Öppna chatten** och sedan på **Börja**.

Det första svaret kan ta ett par minuter. Sedan frågar spelledaren hur du vill spela, och ni skapar din rollperson tillsammans.

## 1. Vad RPG Engine är <!-- icon: about -->

| Vem | Vad de gör |
|---|---|
| **Du** | Du spelar din rollperson: vad hen gör, säger och försöker. |
| **Spelledaren** (AI:n) | Berättar historien, spelar alla andra, avgör vad som händer och ber om slag. |
| **RPG Engine** | Förvarar världen i filer, slår tärningarna, räknar träffpoäng, pengar, tid och avstånd och håller hemligheter tills du upptäcker dem. |

Därför förblir världen densamma från en kväll till nästa, även i en ny chatt, även med en annan AI:

- **Det som har sagts förblir sant.** En död skurk förblir död.
- **Tärningarna är på riktigt.** Spelledaren kan inte ändra dem, utom på den lättaste svårighetsgraden.
- **Hemligheter förblir hemliga.** Spelledaren berättar aldrig vad din rollperson inte vet.
- **Världen rör sig.** Hot närmar sig medan du vilar eller reser.
- **En kampanj är en mapp** på din dator: sluta när du vill och fortsätt senare.

Ett spel kommer som ett spelsystem: just nu är vårt **femte utgåvan**, från det fria System Reference Document 5.1. Utan spelsystem spelar du fritt, en berättelse utan siffror.

---

## 2. Kom igång <!-- icon: path -->

### 2.1 Det här behöver du

- En dator med Windows, macOS eller Linux.
- **Node.js 24** eller nyare, från [nodejs.org](https://nodejs.org).
- En **terminal**, bara för att installera: i Windows Terminal eller PowerShell, i macOS Terminal.
- En **AI-app** till spelledaren, med ditt eget konto ([2.4](#24-connect-your-ai)).

### 2.2 Installera

```text
npm install -g rpg-engine
rpg open
```

Den första raden installerar RPG Engine. Om npm erbjuder sig att uppdatera sig själv kan du strunta i det.

`rpg open` öppnar RPG Engines fönster. Första gången läggs det också en ikon på skrivbordet och i menyn: därefter startar du från ikonen. Vill du ta bort den, skriv `rpg icon --remove`.

Om installationen misslyckas, kontrollera att `node --version` visar 24 eller högre. Om Windows säger att det är inaktiverat att köra skript, skriv `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` och svara ja. I Windows ska du hålla RPG Engine och dina kampanjer borta från sökvägar som innehåller `&`.

### 2.3 Skapa en kampanj

Tryck på **Ny kampanj** och välj **En ny berättelse**, eller **Ett färdigskrivet äventyr** ([6](#6-your-own-adventure)). Ange ett **Namn**, ett **Språk** och ett **Spelsystem**. Resten skapar du tillsammans med spelledaren. Tryck på **Skapa**: kampanjen öppnas i ett eget fönster.

Spelledaren och översikten talar kampanjens språk. Regeltexten i femte utgåvan finns på engelska, franska, tyska, italienska och spanska. På ett annat språk berättar spelledaren den på ditt språk.

Kampanjen är en mapp med dess namn, inuti mappen `RPG Engine` i din användarmapp. Nästa gång klickar du på dess kort.

### 2.4 Anslut din AI

Spelledaren körs i en **AI-app** på din dator, med ditt konto. Du öppnar den aldrig själv: RPG Engine startar den, och du spelar på appens sida. En webbchatt som claude.ai eller ChatGPT räcker inte: spelledaren måste kunna nå kampanjens filer.

- **Claude Code**: ett betalt Claude-abonnemang (Pro eller högre).
- **Codex**: ett ChatGPT-konto, gratis eller betalt.
- **OpenCode**: inget konto; några gratismodeller under en begränsad tid, eller din egen leverantörs modeller, även lokala.
- **Antigravity**: ett Google-konto; den gratis användningen har veckovisa begränsningar.

I chatten väljer du appen, dess **Modell** och **Spelledarens tankar**. Om appen saknas eller om du inte är inloggad finns en knapp som installerar den, loggar in dig eller öppnar appens webbplats. RPG Engine ser aldrig ditt lösenord.

En spelkväll är en lång chatt: med de minsta abonnemangen kan du nå gränsen innan kvällen är slut. Spela med den största modell du har: en liten modell går lättare att prata till rätta så att den avslöjar hemligheter.

Vi spelar och testar RPG Engine mest med **Claude Code**. Antigravity är **på prov**: den kan kliva ut ur spelet, och den sparar dina chattar i ett minne som du inte kan stänga av. Det du skriver där går till Google, som kan låta människor läsa det. RPG Engine är inte en produkt från Google.

Flera av OpenCodes gratismodeller kan använda det du skriver för att förbättra sig själva, och vissa sparar det: skriv inget personligt där. [OpenCodes sida](https://opencode.ai/docs/zen/) berättar vilka.

### 2.5 Den första chatten

Tryck på **Öppna chatten** och sedan på **Börja**. Det första svaret kan ta ett par minuter. Sedan går en ny kampanj igenom tre steg:

1. **Inställningar**: spelledaren frågar hur du vill spela, några frågor i taget: hur hård världen är, om din rollperson kan dö, när du får gå tillbaka till ett sparat spel. Skriv *Du bestämmer* så väljer spelledaren. Allt går att ändra senare.
2. **Session noll**: du skapar din rollperson tillsammans med spelledaren, som vid ett spelbord. RPG Engine gör uträkningarna på rollformuläret. Om du redan har en rollperson bifogar du dess rollformulär i chatten med gem-ikonen, eller klistrar in det.
3. **Spel**: spelledaren sätter den första scenen.

---

## 3. Att spela <!-- icon: chat -->

### 3.1 Prata med spelledaren

Skriv vad din rollperson gör eller säger:

> Jag frågar värdshusvärden vem mer som kom förbi ikväll.

Du säger vad du försöker göra. Spelledaren säger vad som händer. Spelledaren bestämmer aldrig något åt din rollperson.

Utanför berättelsen trycker du på den streckade bubblan vid fältet innan du skriver, eller skriver `[OOC: …]` (out of character): *[OOC: Hur fungerar brottning?]* Du kan fråga spelledaren om reglerna, eller om hur översikten fungerar.

**Personerna som betyder något** talar för sig själva. Var och en vet bara det den vet och det den hörde medan den var där. De kan säga nej till dig, ljuga eller bevara en hemlighet. I **Inställningar** väljer du om det sker i de ögonblick som räknas eller vid varje replik.

När spelledaren frågar dig något svarar du med dess knappar eller med egna ord. Du kan också agera från ditt rollformulär: klicka på ett vapen, en besvärjelse eller en sak och välj vad du gör.

**Stående order**: säg till dina följeslagare något som ska gälla en längre tid, till exempel *Från och med nu lämnar ni alltid en vid liv*. Spelledaren behåller det tills du häver det.

**Ringen** under fältet, vid modellen, visar hur mycket av chatten spelledaren har framför sig. Går chatten över den gränsen, sammanfattar spelledaren den och fortsätter. När chatten nästan är full föreslår sidan en ny chatt, och spelledaren börjar om från kampanjen.

### 3.2 Slag

Spelledaren ber om ett slag bara när utgången är osäker och spelar roll. En banderoll visar slaget: klicka på den så faller tärningarna.

Tärningarna tillhör RPG Engine, inte spelledaren. Du kan alltid fråga *[Var det slaget på riktigt?]*: även för ett hemligt slag kan spelledaren bevisa att det gjordes innan du frågade.

När inställningen **Tärningar** står på fysiska slår du dina egna tärningar och skriver resultatet: *[Jag slog en 14.]* De slag du gör på skoj, från ditt rollformulär eller med **Fritt slag**, räknas aldrig.

### 3.3 Scener, strider och resor

Berättelsen går i **scener**: en strid, ett samtal, en resa, en vila. I slutet av varje scen sparas spelet av sig självt, och scenen hamnar i din dagbok.

I en strid spelar spelledaren varje tur som inte är din, och stannar där du måste bestämma.

Säg vart ni går, *Vi tar vägen norrut mot Rocca*: RPG Engine räknar ut avståndet och dagarna, och stannar om något händer på vägen. Under tiden fortsätter skurkarnas planer, och du ser tecknen på dem.

### 3.4 Sparade spel

RPG Engine sparar kampanjen i slutet av varje scen. Inställningen **Sparade spel** avgör när du får gå tillbaka:

- **Permanent död**: aldrig.
- **Kontrollpunkt**: till det senaste sparade spelet, bara när din rollperson dör.
- **Fri**: till vilket sparat spel som helst, och du kan spara när du vill.

I alla lägen kan du börja om, i chatten eller i **Sparade spel**.

När du har gått tillbaka öppnar översiktens chatt en ny av sig själv, eftersom den gamla kommer ihåg det som ogjorts, och spelledaren fortsätter från det sparade spelet. Om ingen chatt är öppen börjar nästa chatt du öppnar därifrån.

### 3.5 Att sluta och komma tillbaka

Sluta när du vill: allt är redan sparat. Stäng översiktens fönster, så stannar spelet strax efter. Inget går förlorat.

För att komma tillbaka öppnar du RPG Engine från ikonen och klickar på din kampanj. Tryck på **Återuppta chatten** och skriv till spelledaren: berättelsen fortsätter där ni slutade. Nästa gång kan du också välja en annan AI-app.

### 3.6 Begränsningar och stopp

**Gränser** förekommer aldrig i spelet. **Slöjor** händer bara utanför bild. Du ställer in dem under **Inställningar**.

Skriv *[stopp]* när som helst: spelledaren släpper det innehållet och lägger till det bland dina gränser.

### 3.7 Bilder

Spelledaren kan låta skapa bilder av platser, uppdrag och personer, så som inställningen **Bilder** säger, och ett porträtt av din rollperson när du ber om det. Din AI-app skapar dem, på ditt abonnemang. Väljer du en annan under **Vem gör dem**, till exempel ElevenLabs, är det den som skapar dem, på ditt abonnemang där. Om inga bilder dyker upp visar **Inställningar** om den här datorn kan skapa dem.

Du kan också ge din rollperson, eller en sida i världen, en egen bild, från själva sidan.

### 3.8 Kommandon i chatten

Skriv `/` i början av fältet: chatten visar sina kommandon. Välj ett med piltangenterna och Enter eller Tab, eller skriv vidare.

- `/roll 2d6+3`: slå tärningar på skoj; de räknas aldrig.
- `/ooc ord`: säg något utanför spelet. Bara `/ooc` trycker på den streckade bubblan.
- `/save namn`: spara spelet nu; namnet är valfritt.
- `/load`: öppna sparade spel, för att gå tillbaka till ett.
- `/new`: starta en ny chatt, sedan spelledaren har skrivit ner det som är öppet.
- `/sheet`, `/map`, `/journal`, `/notes`: öppna den sidan.
- `/help`: öppna den här delen av guiden.

`/me` före dina ord ändrar ingenting: det du skriver är redan din rollpersons. Kommandona når aldrig spelledaren. Ett ord med `/` som chatten inte känner till skickas inte heller.

---

## 4. Dashboarden <!-- icon: party -->

Fönstret där du ser ditt spel. Det visar bara det din rollperson vet.

- **Rollspel**: chatten med spelledaren, när den inte står bredvid sidan.
- **Grupp**: ditt rollformulär, dina följeslagares och slagen.
- **Scen**: var du är, vilka som är där och kartan; i en strid, turerna.
- **Dagbok**: uppdrag, berättelsen som en bok, tidigare sessioner (dina chattar med spelledaren så som du såg dem i spelet), dina följeslagares dagböcker och dina anteckningar.
- **Värld**: världskartan, det din rollperson vet, de dokument som hittats och kalendern.
- **Kortlekar**: dyker upp när en kortlek kommer fram i spelet. Spel och läggningar spelas här: när spelledaren ber om det, rör du vid korten. Om inget spel pågår kan du blanda och dra kort för skojs skull. Över kortleken kan du låta rita om dess baksida eller välja en egen.
- **Sparade spel**: att gå tillbaka och börja om.
- **Inställningar**: hur du spelar och hur sidan ser ut.
- **Paket**: spelsystemet, tillägg, dina handböcker och uppdateringar: när en ny RPG Engine finns står det här.

På kartan under **Värld** är en stad en symbol på avstånd: zooma in, så öppnas den i sina stadsdelar, gator och kvarter, med platserna inuti. Du ser bara de gator och platser som din rollperson känner till: gatorna intill dem du har besökt, och hela staden när du hittar dess karta.

Om sidan säger att den inte är ansluten, tryck på **Öppna kampanjen igen**.

För att spela från mobilen, en surfplatta eller en annan dator, hemma: under **Inställningar**, **Översikt**, slå på **Åtkomst från mobil** och rikta enhetens kamera mot koden, på samma wifi som datorn. Du gör det en gång: enheten förblir ihopkopplad, och du kan spara sidan bland enhetens bokmärken. Därefter öppnas åtkomsten av sig själv vid varje spel, tills du stänger av den. **Glöm enheterna** kopplar bort dem alla. Windows kan fråga om Node.js får använda nätverket: tillåt det på privata nätverk och ställ in wifi-nätet som ett privat nätverk. Spelet skickas okrypterat: använd det bara på ett nätverk du litar på, som ditt hem, aldrig på ett offentligt wifi, ett hotells eller ett kontors. Spelet avslutas med datorns sista fönster. Om routern ger datorn en annan adress öppnar bokmärket inte längre spelet: rikta kameran mot koden igen.

Ett **tema** ändrar hur sidan ser ut. Lägg till ett under **Paket** och välj det sedan under **Inställningar**, **Översikt**, **Tema**. Vill du göra ett eget, skriv `rpg package new "My theme"` i en terminal, från mappen där du vill ha det: det skapar temats mapp, med en sida som berättar resten, och översikten visar varje ändring när du sparar den.

Om ett tema gör sidan svår att läsa, lägg till `#/settings/page` i slutet av dess adress och välj ett annat under **Tema**.

---

## 5. Regler, manualer och tillägg <!-- icon: dice -->

Ett **Spelsystem** är datan för ett spel: rollformuläret, varelser, föremål, besvärjelser och regler. RPG Engine räknar ut rollformuläret. Hur en regel används läser spelledaren och avgör, precis som vid ett spelbord.

**Femte utgåvan** innehåller de fria reglerna i System Reference Document 5.1. Du kan också spela med innehåll från en bok som du äger: spelledaren skriver in det i din kampanj.

**Dina manualer**: tala om för spelledaren var de finns, eller lägg till deras mapp i **Paket**. Spelledaren slår upp regler i dem och anger bok och sida. RPG Engine ändrar dem aldrig och kopierar dem aldrig in i en kampanj.

**Hemmaregler**: be spelledaren, *[House rule: en naturlig 1 på en attack betyder att du tappar ditt vapen.]* Spelledaren behåller regeln. Ett avgörande som spelledaren har gjort en gång gäller också nästa gång.

**Tillägg** lägger till något i spelet, till exempel vädret. Välj dem när du skapar en kampanj, under **Lägg till något i spelet**, eller senare i **Paket**, eller be spelledaren.

---

## 6. Ditt eget äventyr <!-- icon: world -->

Om det inte finns någon skriven värld bygger spelledaren en utifrån din idé och behåller den.

Vill du spela ett färdigskrivet äventyr? Tryck på **Ny kampanj** och sedan på **Ett färdigskrivet äventyr**: välj ett av dem som har publicerats på GitHub, eller ange dess länk eller dess `.zip`-fil. Du får se vad det är och vad det installerar. Det som äventyret självt bestämmer, till exempel spelsystemet, får du ingen fråga om. Du kan spela det på ett annat språk: spelledaren talar ditt, men namnen förblir som de är skrivna. Under **Författaren föreslår** kan du slå på de tillägg som gör äventyret bättre: varje tillägg berättar vad det gör och vad du bör veta först, och är redan inställt. Låter du dem vara avstängda hittar du dem senare i **Paket**.

Vill du spela ett äventyr eller en bok som du äger? Bifoga filen i chatten med gem-ikonen och skriv: *[Import this adventure as our campaign. Don't tell me anything that's in it.]* Eller skriv filens sökväg, till exempel `D:\Books\adventure.pdf`: en fil utanför kampanjen läses först när du har sagt ja. Den fungerar bäst som text, EPUB, Word eller en PDF där texten går att markera.

Hela dokumentet skickas till företaget bakom den AI som läser det. En kampanj spelas bara en gång: vill du spela samma äventyr igen, skapa en ny kampanj.

### 6.1 Att skriva ett äventyr

Du kan också skriva ett äventyr som du själv eller andra kan spela, med en AI som **Medförfattare**. Tryck på **Skapa ett äventyr**, ange ett **Namn**, ett **Språk** och ett **Spelsystem** och tryck på **Skapa**. Äventyret hamnar i mappen `Adventures` inuti `RPG Engine`, och RPG Engines fönster listar det under **Äventyr som skrivs**.

Här spelas inget: medförfattaren känner till alla hemligheter och talar öppet om dem. Öppna chatten och tryck på **Börja**. Först kommer ni överens om hur ni arbetar: hur mycket var och en skriver och vad du läser innan något förs in. Sedan föreslår medförfattaren, väntar på ditt ja, skriver och berättar vad den har skrivit och var. Bifoga dina anteckningar, kartor eller en hel mapp med gem-ikonen: medförfattaren läser dem och frågar vad de ska användas till.

Sidan **Äventyr** är dokumentet för den som ska leda spelet: dess kapitel, dess personer och falanger, dess hemligheter. Det växer medan du skriver och visar vad som fortfarande **Krävs för att exportera**. Tryck på **Fråga medförfattaren** vid en rad så fyller den i det som saknas.

När inget saknas ber du medförfattaren att exportera äventyret, eller trycker på **Exportera…** i **Paket**: då får du en `.zip`-fil att spara eller ge till andra. Vill du spela äventyret, starta en **Ny kampanj** med det och välj `.zip`-filen.

Vill du ha äventyret på papper? Tryck på **Skriv ut…** bredvid **Exportera…**: det öppnas som en bok, med innehåll, kartor, värdena för det spelsystem som äventyret använder och, sist, de blad som ska delas ut till spelarna, en karta eller ett brev var, utan några hemligheter. Välj papper och blad och skriv sedan ut det eller spara det som PDF. Även ett äventyr som inte är klart går att skriva ut, med det som finns.

---

## 7. Dina data <!-- icon: lock -->

- En kampanj är en mapp. Den innehåller kampanjens hemligheter, och även dina chattar med spelledaren: du behöver aldrig öppna den.
- RPG Engine läser och skriver bara i den mappen. Dina manualer läser programmet bara. Allt annat utanför kampanjen öppnas först när du har sagt ja, i ett fönster på din dator.
- I översiktens chatt öppnar spelledaren aldrig några av dina filer på eget bevåg.
- Det du skriver skickas till företaget vars modell spelar spelledaren, enligt villkoren för ditt konto. Med en lokal modell stannar det på din dator.
- Ett spelsystem eller ett tillägg som inte är från oss är kod som körs på din dator: det kommer bara med ditt ja. Säg bara ja till upphovspersoner som du litar på.
- **Anslut GitHub**, i **Inställningar**, sparar en kopia av kampanjen i ett privat förråd som är ditt och checkar in den åt dig. Släpp bara in dina chattar så länge förrådet är privat.
- När **Åtkomst från mobil** är på går spelet okrypterat från datorn till mobilen över ditt hemmanätverk, utan någon extern tjänst: den som är på det nätverket kan läsa det.
- För en verklig stad ser tjänsterna som skickar dess karta din IP-adress och platsen du söker efter: OpenStreetMaps för sökningen, Protomaps, via Cloudflare, eller, när den inte svarar, Source Cooperative, för gatorna, en gång per stad. Vilken söktjänst som ska användas frågar RPG Engine projektets webbplats på GitHub, högst en gång per dygn: den ser din IP-adress och inget annat. Med din egen adress eller fil gäller det bara den.
- Vädertillägget kan visa det verkliga vädret i en stad. Det är avstängt tills du väljer det i **Inställningar**: då ser Open-Meteo din IP-adress och den staden. Deras tjänst är gratis endast för icke-kommersiellt bruk.
