<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: de complete handleiding

**RPG Engine** laat je een tafelrollenspel spelen met een **AI als spelleider**. Je speelt in het **dashboard**, een venster op je computer met je karakterblad, de dobbelstenen, de kaarten, je dagboek en de **chat** met de spelleider.

Deze handleiding vertelt je hoe je speelt. De pagina legt haar eigen knoppen uit: laat de muisaanwijzer op een knop rusten om te zien wat die doet.

## Snelstart <!-- icon: send -->

1. Installeer **Node.js** vanaf [nodejs.org](https://nodejs.org) (de LTS-versie).
2. Open een nieuwe terminal en schrijf `npm install -g rpg-engine`. Als Windows meldt dat het uitvoeren van scripts is uitgeschakeld, schrijf dan `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, antwoord ja en probeer het opnieuw.
3. Schrijf `rpg open`: dat zet het pictogram van RPG Engine op je bureaublad ([2.2](#22-installing)). Vanaf dan start je RPG Engine met het pictogram.
4. Druk op **Nieuwe campagne**, kies **Een nieuw verhaal**, geef de campagne een naam en druk op **Aanmaken** ([2.3](#23-a-new-campaign)).
5. Kies in de chat je AI-app en het model ([2.4](#24-connect-your-ai)): Claude Code heeft een betaald Claude-abonnement nodig, Codex een ChatGPT-account, gratis of betaald. Druk op **Chat openen** en dan op **Beginnen**.

Het eerste antwoord kan een paar minuten duren. Daarna vraagt de spelleider hoe je wilt spelen, en maken jullie samen je personage.

## 1. Wat RPG Engine is <!-- icon: about -->

| Wie | Wat die doet |
|---|---|
| **Jij** | Jij speelt je personage: wat die doet, zegt en probeert. |
| **De spelleider** (de AI) | Vertelt het verhaal, speelt alle anderen, bepaalt wat er gebeurt en vraagt om worpen. |
| **RPG Engine** | Bewaart de wereld in bestanden, gooit de dobbelstenen, telt hitpoints, geld, tijd en afstanden en houdt geheimen verborgen tot jij ze ontdekt. |

Zo blijft de wereld van de ene avond op de andere hetzelfde, ook in een nieuwe chat, ook met een andere AI:

- **Wat gezegd is, blijft waar.** Een dode schurk blijft dood.
- **De dobbelstenen zijn echt.** De spelleider kan ze niet veranderen, behalve bij de makkelijkste moeilijkheidsgraad.
- **Geheimen blijven geheim.** De spelleider vertelt je nooit wat jouw personage niet weet.
- **De wereld beweegt mee.** Dreigingen rukken op terwijl je rust of reist.
- **Een campagne is een map** op je computer: stop wanneer je wilt en ga later verder.

Een spel komt als spelsysteem: op dit moment is dat van ons de **vijfde editie**, uit de gratis System Reference Document 5.1. Zonder spelsysteem speel je vrij: een verhaal zonder cijfers.

---

## 2. Aan de slag <!-- icon: path -->

### 2.1 Wat je nodig hebt

- Een computer met Windows, macOS of Linux.
- **Node.js 24** of nieuwer, van [nodejs.org](https://nodejs.org).
- Een **terminal**, alleen om te installeren: op Windows Terminal of PowerShell, op macOS Terminal.
- Een **AI-app** voor de spelleider, met je eigen account ([2.4](#24-connect-your-ai)).

### 2.2 Installeren

```text
npm install -g rpg-engine
rpg open
```

De eerste regel installeert RPG Engine. Als npm aanbiedt om zichzelf bij te werken, kun je dat negeren.

`rpg open` opent het venster van RPG Engine. De eerste keer zet het ook een pictogram op je bureaublad en in je menu: vanaf dan start je met het pictogram. Wil je het weghalen? Schrijf dan `rpg icon --remove`.

Mislukt de installatie? Controleer dan of `node --version` 24 of hoger zegt. Als Windows meldt dat het uitvoeren van scripts is uitgeschakeld, schrijf dan `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` en antwoord ja. Zet RPG Engine en je campagnes op Windows niet in paden die een `&` bevatten.

### 2.3 Een nieuwe campagne

Druk op **Nieuwe campagne** en kies **Een nieuw verhaal**, of **Een kant-en-klaar avontuur** ([6](#6-your-own-adventure)). Geef een **Naam**, een **Taal** en een **Spelsysteem** op. De rest maakt de spelleider samen met je. Druk op **Aanmaken**: de campagne opent in een eigen venster.

De spelleider en het dashboard spreken de taal van de campagne. De regeltekst van de vijfde editie is beschikbaar in het Engels, Frans, Duits, Italiaans en Spaans; in een andere taal vertelt de spelleider die in jouw taal.

De campagne is een map met haar naam, in de map `RPG Engine` van je gebruikersmap. Klik de volgende keer op de kaart van de campagne.

### 2.4 Je AI koppelen

De spelleider draait in een **AI-app** op je computer, met je account. Die app open je nooit zelf: RPG Engine start hem, en jij speelt op de pagina ervan. Een webchat zoals claude.ai of ChatGPT is niet genoeg: de spelleider moet bij de bestanden van de campagne kunnen.

- **Claude Code**: een betaald Claude-abonnement (Pro of hoger).
- **Codex**: een ChatGPT-account, gratis of betaald.
- **OpenCode**: geen account; een paar gratis modellen voor een beperkte tijd, of die van je eigen aanbieder, ook lokale.
- **Antigravity**: een Google-account; het gratis gebruik heeft weeklimieten.

Kies in de chat de app, het **Model** en het **Denkwerk van de spelleider**. Ontbreekt de app, of ben je niet ingelogd? Dan installeert een knop de app, logt je in of opent de site ervan. RPG Engine ziet nooit je wachtwoord.

Een speelavond is een lange chat: met de kleinste abonnementen kun je de limiet bereiken voordat de avond voorbij is. Speel met het grootste model dat je hebt: een klein model laat zich sneller overhalen om geheimen te verklappen.

Wij spelen en testen RPG Engine het meest met **Claude Code**. Antigravity is **in proefperiode**: de app kan uit het spel stappen en bewaart je chats in een geheugen dat je niet kunt uitzetten. Wat je daar schrijft, gaat naar Google, dat het door mensen kan laten lezen. RPG Engine is geen product van Google.

Verschillende gratis modellen van OpenCode kunnen wat je schrijft gebruiken om zichzelf te verbeteren, en sommige bewaren het: schrijf daar niets persoonlijks. [De pagina van OpenCode](https://opencode.ai/docs/zen/) zegt welke dat zijn.

### 2.5 De eerste chat

Druk op **Chat openen** en dan op **Beginnen**. Het eerste antwoord kan een paar minuten duren. Daarna doorloopt een nieuwe campagne drie stappen:

1. **Instellingen**: de spelleider vraagt hoe je wilt spelen, een paar vragen tegelijk: hoe zwaar de wereld is, of je kunt doodgaan, wanneer je terug mag naar een opgeslagen spel. Schrijf *Jij beslist* en de spelleider kiest. Alles kan later veranderen.
2. **Sessie nul**: je maakt je personage samen met de spelleider, zoals aan een tafel. RPG Engine doet de sommen van het karakterblad. Heb je al een personage? Voeg dan het karakterblad in de chat toe met de paperclip, of plak het.
3. **Spelen**: de spelleider zet de eerste scène op.

---

## 3. Spelen <!-- icon: chat -->

### 3.1 Praten met de spelleider

Schrijf wat jouw personage doet of zegt:

> Ik vraag de herbergier wie er vanavond nog meer langskwam.

Jij zegt wat je probeert; de spelleider zegt wat er gebeurt. De spelleider beslist nooit voor jouw personage.

Wil je buiten het verhaal praten? Druk dan vóór het schrijven op de gestippelde tekstballon naast het veld, of schrijf `[OOC: …]` (out of character): *[OOC: Hoe werkt grijpen?]* Je kunt de spelleider naar de regels vragen, of naar hoe het dashboard werkt.

**De personages die ertoe doen** spreken voor zichzelf. Elk weet alleen wat het zelf weet en wat het heeft gehoord toen het erbij was. Ze kunnen je iets weigeren, tegen je liegen of een geheim bewaren. Bij **Instellingen** kies je of dat gebeurt op de momenten die ertoe doen, of bij elke zin.

Vraagt de spelleider je iets? Antwoord dan met de knoppen of in je eigen woorden. Je kunt ook handelen vanaf je karakterblad: klik op een wapen, een spreuk of een voorwerp en kies wat je ermee doet.

**Vaste orders**: zeg tegen je metgezellen iets wat moet blijven gelden, zoals *Vanaf nu laten we altijd één in leven*. De spelleider houdt het aan tot jij het opheft.

**De ring** onder het veld, naast het model, laat zien hoeveel van de chat de spelleider voor zich heeft. Als de chat daar voorbij gaat, vat de spelleider de chat samen en gaat verder. Is de chat bijna vol, dan stelt de pagina een nieuwe chat voor en begint de spelleider opnieuw vanaf de campagne.

### 3.2 Worpen

De spelleider vraagt alleen om een worp als de uitkomst onzeker is en ertoe doet. Een banner toont de worp: klik erop en de dobbelstenen vallen.

De dobbelstenen zijn van RPG Engine, niet van de spelleider. Je kunt altijd vragen: *[Was die worp echt?]* Ook bij een geheime worp kan de spelleider bewijzen dat die is gedaan voordat je het vroeg.

Staat **Dobbelstenen** op fysiek? Gooi dan je eigen dobbelstenen en schrijf de uitkomst op: *[Ik gooide een 14.]* Worpen die je voor de lol doet, vanaf je karakterblad of met **Vrije worp**, tellen nooit mee.

### 3.3 Scènes, gevechten en reizen

Het verhaal verloopt in **scènes**: een gevecht, een gesprek, een reis, een rust. Aan het einde van elke scène slaat het spel zichzelf op en komt de scène in je dagboek.

In een gevecht speelt de spelleider elke beurt die niet van jou is, en stopt als jij moet beslissen.

Zeg waarheen je gaat, *We nemen de weg naar het noorden, naar Rocca*: RPG Engine rekent de afstand en de dagen uit en stopt als er onderweg iets gebeurt. Intussen gaan de plannen van de schurken door, en jij ziet de tekenen ervan.

### 3.4 Opgeslagen spellen

RPG Engine slaat de campagne op aan het einde van elke scène. De instelling **Opgeslagen spellen** bepaalt wanneer je terug mag:

- **Permanente dood**: nooit.
- **Checkpoint**: naar het laatste opgeslagen spel, alleen als je personage sterft.
- **Vrij**: naar elk opgeslagen spel, en je kunt opslaan wanneer je wilt.

In elke modus kun je opnieuw beginnen, in de chat of bij **Opgeslagen spellen**.

Na het teruggaan opent de chat van het dashboard vanzelf een nieuwe, want de oude chat onthoudt wat ongedaan is gemaakt, en de spelleider gaat verder vanaf het opgeslagen spel. Is er geen chat open? Dan begint de volgende chat die je opent op dat punt.

### 3.5 Stoppen en hervatten

Stop wanneer je wilt: alles is al opgeslagen. Sluit het venster van het dashboard, en kort daarna stopt het spel. Er gaat niets verloren.

Om terug te komen open je RPG Engine met het pictogram en klik je op je campagne. Druk op **Chat hervatten** en schrijf de spelleider: het verhaal gaat verder waar jullie gebleven waren. De volgende keer kun je ook een andere AI-app kiezen.

### 3.6 Beperkingen en stop

**Grenzen** komen nooit in het spel voor; **sluiers** gebeuren alleen buiten beeld. Je stelt ze in bij **Instellingen**.

Schrijf op elk moment *[stop]*: de spelleider laat die inhoud vallen en voegt hem toe aan je grenzen.

### 3.7 Afbeeldingen

De spelleider kan afbeeldingen laten maken van plaatsen, missies en mensen, zoals de instelling **Afbeeldingen** bepaalt, en een portret van je personage als je erom vraagt. Je AI-app maakt ze, op jouw abonnement. Kies je onder **Wie maakt ze** een andere, zoals ElevenLabs? Dan maakt die ze, op jouw abonnement daar. Verschijnt er niets? Dan laat **Instellingen** zien of deze computer ze kan maken.

Je kunt ook je personage, of een pagina van de wereld, een eigen afbeelding geven, vanaf de pagina zelf.

### 3.8 Commando's in de chat

Typ `/` aan het begin van het veld: de chat toont een lijst met zijn commando's. Kies er een met de pijltjestoetsen en Enter of Tab, of typ gewoon verder.

- `/roll 2d6+3`: gooi dobbelstenen voor de lol; de worp telt nergens voor mee.
- `/ooc woorden`: zeg iets buiten het spel. `/ooc` alleen drukt op de gestippelde tekstballon.
- `/save naam`: sla het spel nu op; de naam is optioneel.
- `/load`: open de opgeslagen spellen, om naar een ervan terug te gaan.
- `/new`: begin een nieuwe chat, nadat de spelleider heeft opgeschreven wat er openstaat.
- `/sheet`, `/map`, `/journal`, `/notes`: open die pagina.
- `/help`: open dit deel van de handleiding.

`/me` voor je woorden verandert niets: wat je schrijft is al van je personage. De commando's bereiken de spelleider nooit; een woord met `/` dat de chat niet kent, wordt ook niet verstuurd.

---

## 4. Het dashboard <!-- icon: party -->

Het venster waarin je je spel ziet. Het toont alleen wat jouw personage weet.

- **Rollenspel**: de chat met de spelleider, als die niet naast de pagina staat.
- **Groep**: jouw karakterblad, dat van je metgezellen en de worpen.
- **Scène**: waar je bent, wie er is en de kaart; in een gevecht de beurten.
- **Dagboek**: missies, het verhaal als boek, eerdere sessies (je chats met de spelleider zoals je ze tijdens het spel zag), de dagboeken van je metgezellen en je notities.
- **Wereld**: de wereldkaart, wat jouw personage weet, de gevonden documenten en de kalender.
- **Decks**: zodra er een kaartspel in het spel opduikt. Spellen en legpatronen speel je hier: als de spelleider erom vraagt, tik je op de kaarten. Is er geen spel bezig, dan kun je voor de lol schudden en trekken. Je kunt de achterkant van het kaartspel opnieuw laten tekenen, of er een eigen achterkant aan geven.
- **Opgeslagen spellen**: teruggaan en opnieuw beginnen.
- **Instellingen**: hoe je speelt, en hoe de pagina eruitziet.
- **Pakketten**: het spelsysteem, uitbreidingen, je handleidingen en updates: als er een nieuwe RPG Engine is, staat dat hier.

Op de **Wereld**kaart is een stad van veraf een symbool: zoom in en de stad opent zich in wijken, straten en huizenblokken, met de plaatsen erin. Je ziet alleen de straten en plaatsen die jouw personage kent: de straten naast waar je bent geweest, en de hele stad zodra je de kaart ervan vindt.

Zegt de pagina dat ze niet verbonden is? Druk dan op **Campagne heropenen**.

Spelen vanaf je telefoon, een tablet of een andere computer, thuis: zet bij **Instellingen**, **Dashboard**, **Toegang via telefoon** aan en richt de camera van het apparaat op de code. Het apparaat moet op hetzelfde wifi zitten als de computer. Dit doe je één keer: het apparaat blijft gekoppeld, en je kunt de pagina bij de bladwijzers bewaren. Vanaf dan gaat de toegang bij elk spel vanzelf open, tot je de toegang uitzet; met **Apparaten vergeten** ontkoppel je ze allemaal. Windows kan vragen of Node.js het netwerk mag gebruiken: sta dat toe op privénetwerken, en stel het wifi in als privénetwerk. Het spel reist onversleuteld: gebruik het alleen op een netwerk dat je vertrouwt, zoals je eigen thuisnetwerk, nooit op een openbaar wifi, van een hotel of van een kantoor. Het spel stopt met het laatste venster van de computer. Geeft de router de computer een ander adres? Dan opent de bladwijzer het spel niet meer: richt de camera dan opnieuw op de code.

Een **Thema** verandert hoe de pagina eruitziet. Voeg er een toe bij **Pakketten** en kies het dan bij **Instellingen**, **Dashboard**, **Thema**. Wil je een eigen thema maken? Typ dan `rpg package new "Mijn thema"` in een terminal, in de map waar je het thema wilt hebben: het maakt de map van het thema, met een pagina die de rest uitlegt, en het dashboard toont elke wijziging zodra je die opslaat.

Maakt een thema de pagina slecht leesbaar? Voeg dan `#/settings/page` toe aan het einde van het adres en kies bij **Thema** een ander thema.

---

## 5. Regels, handboeken en extensies <!-- icon: dice -->

Een **Spelsysteem** bevat de gegevens van één spel: het karakterblad, wezens, voorwerpen, spreuken en regels. RPG Engine rekent het karakterblad uit. Hoe een regel werkt, leest en bepaalt de spelleider, zoals aan een echte speltafel.

**Fifth edition** bevat de vrije regels van het System Reference Document 5.1. Je kunt ook inhoud spelen uit een boek dat je zelf hebt: de spelleider schrijft die in je campagne.

**Je handboeken**: vertel de spelleider waar ze staan, of voeg hun map toe bij **Pakketten**. De spelleider zoekt regels erin op en noemt het boek en de pagina. RPG Engine verandert ze nooit en kopieert ze nooit naar een campagne.

**Huisregels**: vraag het de spelleider, *[House rule: a natural 1 on an attack means you drop your weapon.]* De spelleider onthoudt de regel. Een uitspraak die de spelleider eenmaal doet, geldt de volgende keer ook.

**Extensies** voegen iets toe aan het spel, zoals het weer. Kies ze wanneer je een campagne aanmaakt, onder **Voeg iets toe aan het spel**, of later bij **Pakketten**, of vraag het de spelleider.

---

## 6. Je eigen avontuur <!-- icon: world -->

Als er geen uitgewerkte wereld is, bouwt de spelleider er een uit jouw uitgangspunt en onthoudt die.

Wil je een kant-en-klaar avontuur spelen? Druk op **Nieuwe campagne** en dan op **Een kant-en-klaar avontuur**: kies een van de avonturen die op GitHub zijn gepubliceerd, of geef de link of het `.zip`-bestand ervan. Je ziet wat het is en wat het installeert. Wat het avontuur zelf bepaalt, zoals het spelsysteem, wordt niet gevraagd. Je kunt het in een andere taal spelen: de spelleider spreekt jouw taal, de namen blijven zoals ze geschreven zijn. Onder **Aanbevolen door de auteur** kun je de extensies aanzetten waarmee het beter werkt: elke extensie vertelt wat ze doet en wat je eerst moet weten, en is al ingesteld. Laat je ze uit, dan vind je ze later bij **Pakketten**.

Wil je een avontuur of een boek spelen dat je zelf hebt? Voeg het bestand in de chat toe met de paperclip en vraag: *[Import this adventure as our campaign. Don't tell me anything that's in it.]* Of schrijf het pad op, zoals `D:\Books\adventure.pdf`: een bestand buiten de campagne wordt pas gelezen na jouw ja. Het leest het best als tekst, EPUB, Word of een pdf waarvan je de tekst kunt selecteren.

Het hele document gaat naar het bedrijf van de AI die het leest. Een campagne speel je één keer: wil je hetzelfde avontuur opnieuw spelen, maak dan een nieuwe campagne.

### 6.1 Een avontuur schrijven

Je kunt ook zelf een avontuur schrijven, om te spelen of om aan anderen te geven, met een AI als **co-auteur**. Druk op **Avontuur maken**, geef het een **Naam**, een **Taal** en een **Spelsysteem**, en druk op **Aanmaken**. Het komt in de map `Adventures` in `RPG Engine`. In het venster van RPG Engine staat het onder **Avonturen in wording**.

Hier wordt niets gespeeld: de co-auteur kent elk geheim en praat er openlijk over. Open de chat en druk op **Beginnen**. Eerst spreken jullie af hoe je werkt: hoeveel jullie elk schrijven en wat je leest voordat het erin komt. Daarna doet de co-auteur een voorstel, wacht op jouw ja, schrijft, en vertelt je wat er is geschreven en waar. Voeg je notities, kaarten of een hele map toe met de paperclip: de co-auteur leest ze en vraagt waar ze voor dienen.

De pagina **Avontuur** is het document voor wie het avontuur gaat leiden: de hoofdstukken, de personages en facties, de geheimen. Het groeit mee terwijl je schrijft en laat zien wat nog **Nodig voor de export** is. Druk op **Vraag het de co-auteur** naast een regel om die leemte te laten invullen.

Als er niets meer ontbreekt, vraag je de co-auteur om het te exporteren. Of je drukt op **Exporteren…** bij **Pakketten**: dan krijg je een `.zip` om te bewaren of aan anderen te geven. Wil je het spelen? Start er dan een **Nieuwe campagne** mee en kies het `.zip`-bestand.

Wil je het op papier hebben? Druk dan op **Afdrukken…** naast **Exporteren…**. Het opent als een boek, met inhoudsopgave, kaarten, de getallen van het spelsysteem dat het gebruikt en achteraan de bladen om aan de spelers te geven, elk een kaart of een brief, zonder geheimen. Kies het papier en de bladen en druk het dan af of sla het op als pdf. Een avontuur dat nog niet af is, kun je ook afdrukken, met wat er al in staat.

---

## 7. Jouw gegevens <!-- icon: lock -->

- Een campagne is een map. Daarin staan de geheimen van de campagne, ook je chats met de spelleider: je hoeft de map nooit te openen.
- RPG Engine leest en schrijft alleen in die map. Je handboeken leest het alleen; al het andere buiten de campagne pas na jouw ja, in een venster van je computer.
- In de chat van het dashboard opent de spelleider uit zichzelf geen enkel bestand van je.
- Wat je schrijft, gaat naar het bedrijf wiens model de spelleider speelt, onder de voorwaarden van jouw account. Bij een lokaal model blijft het op je computer.
- Een spelsysteem of een extensie die niet van ons is, is code die op je computer draait: die komt er alleen met jouw ja. Zeg alleen ja tegen makers die je vertrouwt.
- **GitHub koppelen**, in **Instellingen**, bewaart een kopie van de campagne in een privérepository van jou en commit die voor je. Laat je chats alleen toe zolang de repository privé blijft.
- Met **Toegang via telefoon** aan gaat het spel onversleuteld van de computer naar de telefoon, via je thuisnetwerk en zonder externe dienst: wie op dat netwerk zit, kan het meelezen.
- Bij een echte stad zien de diensten die de kaart sturen je IP-adres en de plaats die je opzoekt: die van OpenStreetMap voor het zoeken, en voor de straten, één keer per stad, Protomaps via Cloudflare, of Source Cooperative als Protomaps niet antwoordt. Welke zoekdienst gebruikt wordt, vraagt RPG Engine hooguit één keer per dag aan de site van het project op GitHub: die ziet je IP-adres en verder niets. Gebruik je een eigen adres of bestand, dan wordt alleen dat gebruikt.
- De weerextensie kan het echte weer van een stad laten zien. Dat staat uit tot je het kiest in **Instellingen**: dan ziet Open-Meteo je IP-adres en die stad. De dienst is alleen gratis voor niet-commercieel gebruik.
