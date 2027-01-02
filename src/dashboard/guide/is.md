<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: heildarleiðbeiningar

**RPG Engine** lætur þig spila borðhlutverkaleik með **gervigreind sem sögumann**. Þú spilar í **yfirlitinu**, glugga á tölvunni þinni með persónublaðinu þínu, teningunum, kortunum, dagbókinni og **spjallinu** við sögumanninn.

Þessar leiðbeiningar segja þér hvernig á að spila. Síðan útskýrir hnappana sína sjálf: haltu bendlinum yfir hnapp til að sjá hvað hann gerir.

## Fljótleg byrjun <!-- icon: send -->

1. Settu upp **Node.js** frá [nodejs.org](https://nodejs.org) (LTS-útgáfuna).
2. Opnaðu nýjan skipanaglugga og skrifaðu `npm install -g rpg-engine`. Ef Windows segir að keyrsla skripta sé óvirk skaltu skrifa `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, svara já og reyna aftur.
3. Skrifaðu `rpg open`: það setur tákn RPG Engine á skjáborðið ([2.2](#22-installing)). Eftir það ræsirðu RPG Engine með tákninu.
4. Ýttu á **Ný herferð**, veldu **Ný saga**, gefðu henni nafn og ýttu á **Búa til** ([2.3](#23-a-new-campaign)).
5. Veldu í spjallinu gervigreindarforritið þitt og líkan þess ([2.4](#24-connect-your-ai)): Claude Code krefst greiddrar Claude-áskriftar, Codex ChatGPT-reiknings, ókeypis eða greidds. Ýttu á **Opna spjallið** og svo á **Byrja**.

Fyrsta svarið getur tekið nokkrar mínútur. Síðan spyr sögumaðurinn hvernig þú vilt spila og þið búið til persónuna saman.

## 1. Hvað RPG Engine er <!-- icon: about -->

| Hver | Hvað gerir hann |
|---|---|
| **Þú** | Þú spilar persónuna þína: hvað hún gerir, segir og reynir. |
| **Sögumaður** (gervigreindin) | Segir söguna, leikur alla aðra, ákveður hvað gerist og biður um köst. |
| **RPG Engine** | Geymir heiminn í skrám, kastar teningunum, telur lífsstig, peninga, tíma og vegalengdir og heldur leyndarmálum földum þar til þú uppgötvar þau. |

Heimurinn helst eins frá einu kvöldi til þess næsta, jafnvel í nýju spjalli, jafnvel með annarri gervigreind:

- **Það sem hefur verið sagt stendur.** Dauður óþokki helst dauður.
- **Teningarnir eru raunverulegir.** Sögumaðurinn getur ekki breytt þeim, nema á léttasta erfiðleikastiginu.
- **Leyndarmál haldast leyndarmál.** Sögumaðurinn segir þér aldrei það sem persónan þín veit ekki.
- **Heimurinn hreyfist.** Ógnir færast nær á meðan þú hvílist eða ferðast.
- **Herferð er mappa** á tölvunni þinni: þú hættir hvenær sem þú vilt og heldur áfram síðar.

Leikur kemur sem leikjakerfi: núna er það okkar **fimmta útgáfa**, úr ókeypis System Reference Document 5.1. Án leikjakerfis spilar þú frjálst, sögu án talna.

---

## 2. Að byrja <!-- icon: path -->

### 2.1 Það sem þú þarft

- Tölva með Windows, macOS eða Linux.
- **Node.js 24** eða nýrra, frá [nodejs.org](https://nodejs.org).
- **Skipanagluggi**, aðeins til að setja upp: á Windows Terminal eða PowerShell, á macOS Terminal.
- **Gervigreindarforrit** fyrir sögumanninn, með þínum eigin reikningi ([2.4](#24-connect-your-ai)).

### 2.2 Uppsetning

```text
npm install -g rpg-engine
rpg open
```

Fyrsta línan setur RPG Engine upp. Ef npm býðst til að uppfæra sig sjálft geturðu hunsað það.

`rpg open` opnar glugga RPG Engine. Í fyrsta skipti setur það líka tákn á skjáborðið og í valmyndina: eftir það ræsirðu forritið með tákninu. Til að fjarlægja það skaltu skrifa `rpg icon --remove`.

Ef uppsetningin mistekst skaltu athuga að `node --version` segi 24 eða hærra. Ef Windows segir að keyrsla skripta sé óvirk skaltu skrifa `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` og svara já. Á Windows skaltu hafa RPG Engine og herferðirnar þínar utan slóða sem innihalda `&`.

### 2.3 Ný herferð

Ýttu á **Ný herferð** og veldu **Ný saga** eða **Tilbúið ævintýri** ([6](#6-your-own-adventure)). Gefðu herferðinni **Nafn**, **Tungumál** og **Leikjakerfi**. Sögumaðurinn býr til afganginn með þér. Ýttu á **Búa til**: herferðin opnast í sérstökum glugga.

Sögumaðurinn og yfirlitið tala tungumál herferðarinnar. Reglutexti fimmtu útgáfu er á ensku, frönsku, þýsku, ítölsku og spænsku; á öðru tungumáli segir sögumaðurinn þér hann á þínu tungumáli.

Herferðin er mappa með nafni hennar, inni í möppunni `RPG Engine` í notandamöppunni þinni. Næst smellirðu á spjald hennar.

### 2.4 Tengja gervigreindina

Sögumaðurinn keyrir í **gervigreindarforriti** á tölvunni þinni, með þínum reikningi. Þú þarft ekki að opna það: RPG Engine ræsir það og þú spilar á síðu þess. Vefspjall eins og claude.ai eða ChatGPT dugar ekki: sögumaðurinn þarf að komast í skrár herferðarinnar.

- **Claude Code**: greidd Claude-áskrift (Pro eða hærri).
- **Codex**: ChatGPT-reikningur, ókeypis eða greiddur.
- **OpenCode**: enginn reikningur; nokkur ókeypis líkön í takmarkaðan tíma, eða líkön þíns eigin þjónustuaðila, líka staðbundin.
- **Antigravity**: Google-reikningur; ókeypis notkun hans hefur vikuleg mörk.

Veldu í spjallinu forritið, **Líkan** þess og **Hugsun sögumanns**. Ef forritið vantar eða innskráning vantar, setur hnappur það upp, skráir þig inn eða opnar vefsíðu þess. RPG Engine sér aldrei lykilorðið þitt.

Kvöld í spilun er langt spjall: á minnstu áskriftunum getur þú náð mörkunum áður en kvöldinu lýkur. Spilaðu með stærsta líkaninu sem þú átt: lítið líkan er auðveldara að fá til að ljóstra upp leyndarmálum.

Við spilum og prófum RPG Engine mest með **Claude Code**. Antigravity er **í prófun**: það getur stigið út úr leiknum og geymir spjöllin þín í minni sem ekki er hægt að slökkva á. Það sem þú skrifar þar fer til Google, sem gæti látið fólk lesa það. RPG Engine er ekki vara frá Google.

Nokkur af ókeypis líkönum OpenCode gætu notað það sem þú skrifar til að bæta sig og sum geyma það: skrifaðu ekkert persónulegt þar. [Síða OpenCode](https://opencode.ai/docs/zen/) segir hver þeirra gera það.

### 2.5 Fyrsta spjallið

Ýttu á **Opna spjallið** og svo á **Byrja**. Fyrsta svarið getur tekið nokkrar mínútur. Síðan fer ný herferð í gegnum þrjú stig:

1. **Stillingar**: sögumaðurinn spyr hvernig þú vilt spila, nokkrar spurningar í einu: hversu erfiður heimurinn er, hvort persónan getur dáið, hvenær þú mátt fara aftur í vistun. Skrifaðu *Þú ákveður* til að láta hann velja. Allt má breyta síðar.
2. **Núllti fundur**: þú býrð til persónuna þína með sögumanninum, eins og við borð. RPG Engine sér um útreikningana á persónublaðinu. Ef þú átt nú þegar persónu skaltu hengja persónublaðið hennar við í spjallinu með bréfaklemmunni eða líma það inn.
3. **Spilun**: sögumaðurinn setur fyrsta atriðið.

---

## 3. Að spila <!-- icon: chat -->

### 3.1 Að tala við sögumanninn

Skrifaðu hvað persónan þín gerir eða segir:

> Ég spyr gestgjafann hver annar kom hér við í kvöld.

Þú segir hvað þú reynir; sögumaðurinn segir hvað gerist. Sögumaðurinn ákveður aldrei neitt fyrir persónuna þína.

Utan sögunnar ýtirðu á strikuðu blöðruna við hliðina á reitnum áður en þú skrifar, eða skrifar `[OOC: …]` (utan persónu): *[OOC: Hvernig virka glímutök?]* Þú getur spurt sögumanninn um reglurnar eða um það hvernig yfirlitið virkar.

**Persónurnar sem skipta máli** tala fyrir sig sjálfar. Hver þeirra veit aðeins það sem hún veit og það sem hún heyrði meðan hún var á staðnum. Þær geta neitað þér, logið eða þagað yfir leyndarmáli. Í **Stillingar** velur þú hvort það gerist á þeim augnablikum sem skipta máli eða við hverja línu.

Þegar sögumaðurinn spyr þig einhvers geturðu svarað með hnöppunum hans eða með þínum eigin orðum. Þú getur líka athafnað þig af persónublaðinu: smelltu á vopn, galdur eða hlut og veldu hvað þú gerir.

**Varanleg fyrirmæli**: segðu félögum þínum eitthvað sem á að gilda áfram, til dæmis *Héðan í frá skaltu alltaf skilja einn eftir á lífi*. Sögumaðurinn man það þar til þú afléttir því.

**Hringurinn** undir reitnum, við hliðina á líkaninu, sýnir hversu mikið af spjallinu sögumaðurinn hefur fyrir framan sig. Fari spjallið yfir það tekur sögumaðurinn það saman og heldur áfram. Þegar spjallið er nærri fullt býður síðan upp á nýtt spjall og sögumaðurinn byrjar aftur út frá herferðinni.

### 3.2 Köst

Sögumaðurinn biður um kast aðeins þegar útkoman er óviss og skiptir máli. Borði sýnir kastið: smelltu á hann og teningarnir falla.

Teningarnir tilheyra RPG Engine, ekki sögumanninum. Þú getur alltaf spurt *[Var þetta kast raunverulegt?]*: jafnvel fyrir leynilegt kast getur sögumaðurinn sannað að það var gert áður en þú spurðir.

Þegar stillingin **Teningar** er á líkamlegum kastarðu þínum eigin teningum og skrifar útkomuna: *[Ég kastaði 14.]* Köst sem þú gerir til gamans, af persónublaðinu eða með **Frjálst kast**, telja aldrei.

### 3.3 Atriði, bardagar og ferðalög

Sagan gengur fram í **atriðum**: bardaga, samtali, ferðalagi eða hvíld. Í lok hvers atriðis vistast leikurinn sjálfkrafa og atriðið fer í dagbókina þína.

Í bardaga leikur sögumaðurinn hverja röð sem er ekki þín og stoppar þegar þú þarft að ákveða.

Segðu hvert þú ferð, *Við förum veginn norður til Rocca*: RPG Engine reiknar út vegalengdina og dagana og stoppar ef eitthvað gerist á leiðinni. Á meðan halda áætlanir skúrkanna áfram og þú sérð merki þeirra.

### 3.4 Vistanir

RPG Engine vistar herferðina í lok hvers atriðis. Stillingin **Vistanir** ræður hvenær þú mátt fara til baka:

- **varanlegur dauði**: aldrei.
- **vistunarpunktur**: á síðustu vistun, aðeins þegar persónan þín deyr.
- **frjálst**: á hvaða vistun sem er, og þú getur vistað hvenær sem þú vilt.

Í öllum stillingum geturðu byrjað upp á nýtt, í spjallinu eða í **Vistanir**.

Eftir að þú ferð til baka opnar spjall yfirlitsins nýtt spjall sjálfkrafa, því gamla spjallið man það sem var afturkallað, og sögumaðurinn heldur áfram frá vistuninni. Ef ekkert spjall er opið byrjar næsta spjall sem þú opnar þar.

### 3.5 Að hætta og halda áfram

Hættu hvenær sem þú vilt: allt er þegar vistað. Lokaðu glugga yfirlitsins og stuttu síðar stöðvast leikurinn. Ekkert tapast.

Til að koma aftur skaltu opna RPG Engine með tákninu og smella á herferðina þína. Ýttu á **Halda spjallinu áfram** og skrifaðu sögumanninum: sagan heldur áfram þar sem þið hættuð. Næst geturðu líka valið annað gervigreindarforrit.

### 3.6 Mörk og stopp

**Línur** birtast aldrei í leiknum; **slæður** gerast aðeins utan sviðs. Þú stillir þær í **Stillingar**.

Hvenær sem er geturðu skrifað *[stopp]*: sögumaðurinn sleppir því efni og bætir því við línurnar þínar.

### 3.7 Myndir

Sögumaðurinn getur látið gera myndir af stöðum, verkefnum og fólki, eins og stillingin **Myndir** segir til um, og andlitsmynd af persónunni þinni þegar þú biður um það. Gervigreindarforritið þitt býr þær til, á þinni áskrift. Ef þú velur annað undir **Hver býr þær til**, til dæmis ElevenLabs, sér það um það, á þinni áskrift þar. Ef engar birtast segir **Stillingar** hvort þessi tölva getur gert þær.

Þú getur líka gefið persónunni þinni, eða síðu í heiminum, mynd að eigin vali, af síðunni sjálfri.

### 3.8 Skipanir í spjallinu

Skrifaðu `/` fremst í reitinn: spjallið sýnir lista yfir skipanir sínar. Veldu eina með örvunum og Enter eða Tab, eða haltu áfram að skrifa.

- `/roll 2d6+3`: kastaðu teningum til gamans; þau telja ekki.
- `/ooc words`: segðu eitthvað utan leiksins. `/ooc` eitt og sér ýtir á strikuðu blöðruna.
- `/save name`: vistaðu leikinn núna; nafnið er valfrjálst.
- `/load`: opnaðu vistanirnar til að fara aftur á eina þeirra.
- `/new`: byrjaðu nýtt spjall eftir að sögumaðurinn skrifar niður það sem er opið.
- `/sheet`, `/map`, `/journal`, `/notes`: opnaðu þá síðu.
- `/help`: opnaðu þennan hluta leiðarvísisins.

`/me` á undan orðunum þínum breytir engu: það sem þú skrifar er nú þegar orð persónunnar þinnar. Skipanirnar berast aldrei til sögumannsins; orð með `/` sem spjallið þekkir ekki er heldur ekki sent.

---

## 4. Mælaborðið <!-- icon: party -->

Glugginn þar sem þú sérð leikinn þinn. Hann sýnir aðeins það sem persónan þín veit.

- **Leikur**: spjallið við sögumanninn, þegar það er ekki við hlið síðunnar.
- **Hópur**: persónublaðið þitt, blöð félaga þinna og köstin.
- **Atriði**: hvar þú ert, hverjir eru þar og kortið; í bardaga raðirnar.
- **Dagbók**: verkefni, sagan sem bók, fyrri lotur (spjöllin þín við sögumanninn eins og þú sást þau í leiknum), dagbækur félaga þinna og minnisblöðin þín.
- **Heimur**: heimskortið, það sem persónan þín veit, skjölin sem hafa fundist og dagatalið.
- **Spilastokkar**: birtist þegar spilastokkur kemur fyrir í leiknum. Spil og lestrar eru spilaðir hér: þegar sögumaðurinn biður um það, snertir þú spilin. Þegar enginn leikur er í gangi geturðu stokkað og dregið til gamans. Yfir stokknum geturðu látið teikna bakhlið hans upp á nýtt eða gefið þína eigin.
- **Vistanir**: að fara til baka og byrja upp á nýtt.
- **Stillingar**: hvernig þú spilar og hvernig síðan lítur út.
- **Pakkar**: leikjakerfið, viðbætur, handbækurnar þínar og uppfærslur: þegar ný útgáfa af RPG Engine kemur segir það hér.

Á **Heimur** kortinu er borg tákn úr fjarska: þegar þú þysjar inn opnast hún í hverfi, götur og húsaþyrpingar, með stöðunum innan í. Þú sérð aðeins göturnar og staðina sem persónan þín þekkir: göturnar við hliðina á þeim stöðum sem þú hefur komið á, og alla borgina þegar þú finnur kortið af henni.

Ef síðan segir að hún sé ekki tengd skaltu ýta á **Opna herferðina aftur**.

Til að spila úr símanum, spjaldtölvu eða annarri tölvu heima: farðu í **Stillingar**, síðan í **Yfirlit**, kveiktu á **Aðgangur úr síma** og miðaðu tækinu á kóðann. Tækið þarf að vera á sama Wi-Fi og tölvan. Þú gerir þetta einu sinni: tækið helst parað og þú getur sett síðuna í bókamerki. Eftir það opnast aðgangurinn sjálfkrafa í hverjum leik, þar til þú slekkur á honum. **Gleyma tækjunum** aftengir þau öll. Windows gæti spurt hvort Node.js megi nota netið: leyfðu það á einkanetum og stilltu Wi-Fi sem einkanet. Leikurinn berst ódulkóðaður: notaðu hann aðeins á neti sem þú treystir, eins og heimanetinu þínu, aldrei á opinberu Wi-Fi, hótelneti eða skrifstofuneti. Leikurinn endar með síðasta glugga tölvunnar. Ef beinirinn gefur tölvunni nýtt vistfang opnar bókamerkið ekki lengur leikinn: miðaðu þá aftur á kóðann.

**Þema** breytir því hvernig síðan lítur út. Bættu einu við í **Pakkar** og veldu það svo í **Stillingar**, **Yfirlit**, **Þema**. Til að búa til þitt eigið skaltu skrifa `rpg package new "My theme"` í skipanalínu, í möppunni þar sem þú vilt hafa það: þá verður til mappa þemans, með síðu sem segir restina, og mælaborðið sýnir hverja breytingu um leið og þú vistar hana.

Ef þema gerir síðuna erfiða aflestrar skaltu bæta `#/settings/page` aftan við slóð hennar og velja annað undir **Þema**.

---

## 5. Reglur, handbækur og viðbætur <!-- icon: dice -->

**Leikjakerfi** er gagnasafn eins leiks: persónublaðið, verur, hlutir, galdrar og reglur. RPG Engine reiknar út persónublaðið. Sögumaðurinn les hvernig regla gildir og ákveður það, eins og við borðið.

**Fimmta útgáfa** inniheldur frjálsu reglurnar úr System Reference Document 5.1. Þú getur líka spilað efni úr bók sem þú átt: sögumaðurinn skrifar það inn í herferðina þína.

**Handbækurnar þínar**: Segðu sögumanninum hvar þær eru, eða bættu möppunni þeirra við í **Pakkar**. Sögumaðurinn flettir upp reglum í þeim og vísar í bókina og blaðsíðuna. RPG Engine breytir þeim aldrei og afritar þær aldrei inn í herferð.

**Húsreglur**: Biddu sögumanninn, *[House rule: a natural 1 on an attack means you drop your weapon.]* Hann man regluna. Úrskurður, sem hann gefur einu sinni, gildir líka næst.

**Viðbætur** bæta einhverju við leikinn, til dæmis veðri. Veldu þær þegar þú býrð til herferð, undir **Bættu einhverju við leikinn**, eða síðar í **Pakkar**, eða biddu sögumanninn um þær.

---

## 6. Þitt eigið ævintýri <!-- icon: world -->

Ef þú ert ekki með skrifaðan heim býr sögumaðurinn til heim út frá forsendunni þinni og heldur honum.

Til að spila tilbúið ævintýri skaltu ýta á **Ný herferð** og svo á **Tilbúið ævintýri**: veldu eitt af þeim sem birt eru á GitHub, eða gefðu upp tengil á ævintýrið eða `.zip` skrá þess. Þú sérð hvað það er og hvað það setur upp. Ekki er spurt um það sem ævintýrið ákveður sjálft, eins og leikjakerfið. Þú getur spilað það á öðru tungumáli: sögumaðurinn talar þitt mál, en nöfnin í ævintýrinu haldast eins og þau eru skrifuð. Undir **Höfundur mælir með** geturðu kveikt á viðbótunum sem gera ævintýrið betra: hver þeirra segir hvað hún gerir og hvað þú þarft að vita fyrst, og kemur forstillt. Ef þú kveikir ekki á þeim finnurðu þær síðar í **Pakkar**.

Til að spila ævintýri eða bók sem þú átt skaltu hengja skrána við í spjallinu með bréfaklemmunni og biðja um það: *[Fluttu þetta ævintýri inn sem herferðina okkar. Segðu mér ekkert af því sem í því stendur.]* Eða skrifaðu slóðina að henni, til dæmis `D:\Books\adventure.pdf`: skrá utan herferðarinnar er aðeins lesin eftir að þú hefur samþykkt það. Best er að hún sé á textaformi, EPUB, Word eða PDF þar sem hægt er að velja textann.

Allt skjalið fer til fyrirtækisins sem rekur gervigreindina sem les það. Herferð er spiluð einu sinni: til að spila sama ævintýri aftur skaltu búa til nýja herferð.

### 6.1 Að skrifa ævintýri

Þú getur líka skrifað ævintýri, fyrir þig eða aðra til að spila, með gervigreind sem **meðhöfund**. Ýttu á **Búa til ævintýri**, gefðu því **Nafn**, **Tungumál** og **Leikjakerfi** og ýttu á **Búa til**. Það fer í möppuna `Adventures` inni í `RPG Engine`, og gluggi RPG Engine sýnir það undir **Ævintýri í skrifum**.

Hér er ekkert spilað: meðhöfundurinn þekkir öll leyndarmál og ræðir þau opinskátt. Opnaðu spjallið og ýttu á **Byrja**. Fyrst komið þið ykkur saman um vinnulagið: hversu mikið hvort ykkar skrifar og hvað þið lesið áður en það er fært inn. Síðan kemur meðhöfundurinn með tillögu, bíður eftir að þú samþykkir, skrifar og segir þér hvað hann skrifaði og hvar. Hengdu minnisblöðin þín, kort eða heila möppu við með bréfaklemmunni: meðhöfundurinn les þau og spyr til hvers þau eru.

Síðan **Ævintýri** er skjalið fyrir þann sem stýrir ævintýrinu: kaflar þess, persónur og fylkingar, leyndarmál. Það stækkar eftir því sem þú skrifar og sýnir hvað er enn **Þarf fyrir útflutning**. Ýttu á **Spyrja meðhöfundinn** við hlið línu til að láta hann fylla í eyðuna.

Þegar ekkert vantar skaltu biðja meðhöfundinn um að flytja ævintýrið út, eða ýta á **Flytja út…** í **Pakkar**: þá færðu `.zip` skrá til að geyma eða gefa öðrum. Til að spila ævintýrið skaltu ýta á **Ný herferð** og velja `.zip` skrána.

Til að fá ævintýrið á pappír ýtirðu á **Prenta…** við hlið **Flytja út…**: það opnast sem bók með efnisyfirliti, kortum, tölunum úr leikjakerfinu sem það notar og aftast með blöðunum sem á að gefa spilurum, einu korti eða bréfi hvert, án leyndarmála. Veldu pappírinn og blöðin og prentaðu það síðan eða vistaðu það sem PDF. Ævintýri sem er enn í vinnslu er líka hægt að prenta, með því sem komið er.

---

## 7. Gögnin þín <!-- icon: lock -->

- Herferð er mappa. Í henni eru leyndarmál herferðarinnar og líka spjöllin þín við sögumanninn: þú þarft aldrei að opna hana.
- RPG Engine les og skrifar aðeins í þessari möppu. Handbækurnar þínar les það aðeins; allt annað utan herferðarinnar aðeins eftir að þú hefur samþykkt það, í glugga í tölvunni þinni.
- Í spjalli yfirlitsins opnar sögumaðurinn engar skrár frá þér að eigin frumkvæði.
- Það sem þú skrifar fer til fyrirtækisins sem rekur líkanið sem leikur sögumanninn, samkvæmt skilmálum reikningsins þíns. Með staðbundnu líkani helst það í tölvunni þinni.
- Leikjakerfi eða viðbót sem er ekki frá okkur er kóði sem keyrir á tölvunni þinni: hann kemur aðeins með samþykki þínu. Samþykktu aðeins höfunda sem þú treystir.
- **Tengja GitHub**, í **Stillingum**, geymir afrit af herferðinni í einkasafni hjá þér og vistar breytingar í það fyrir þig. Hleyptu spjöllunum þínum inn aðeins á meðan safnið er áfram einkasafn.
- Þegar kveikt er á **Aðgangi úr síma** fer leikurinn ódulritaður úr tölvunni í símann um heimanetið þitt, um enga utanaðkomandi þjónustu: hver sem er á því neti gæti lesið hann.
- Fyrir raunverulega borg sjá þjónusturnar sem senda kortið af henni IP-töluna þína og staðinn sem þú leitar að: þjónusta OpenStreetMap vegna leitarinnar og Protomaps, í gegnum Cloudflare, eða, svari hún ekki, Source Cooperative, vegna gatnanna, einu sinni fyrir hverja borg. Til að vita hvaða leitarþjónustu eigi að nota spyr RPG Engine vefsvæði verkefnisins á GitHub, í mesta lagi einu sinni á dag: það sér IP-töluna þína og ekkert annað. Með þinni eigin vefslóð eða skrá sér aðeins sú þjónusta þær upplýsingar.
- Veðurviðbótin getur sýnt raunverulegt veður í bæ. Slökkt er á því þar til þú velur það í **Stillingum**: þá sér Open-Meteo IP-töluna þína og þann bæ. Þjónustan þar er aðeins ókeypis til nota sem eru ekki í viðskiptaskyni.
