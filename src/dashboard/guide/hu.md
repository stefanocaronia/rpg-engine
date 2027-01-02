<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: a teljes útmutató

Az **RPG Engine** lehetővé teszi, hogy asztali szerepjátékot játssz egy **AI mesélővel**. Az **irányítópulton** játszol: ez egy ablak a számítógépeden, benne a karakterlapoddal, a kockákkal, a térképekkel, a naplóddal és a mesélővel folytatott **csevegéssel**.

Az útmutató megmutatja, hogyan játssz. Az oldal maga elmagyarázza a gombjait: tartsd az egérmutatót egy gomb fölé, és megtudod, mit csinál.

## Gyors kezdés <!-- icon: send -->

1. Telepítsd a **Node.js**-t a [nodejs.org](https://nodejs.org) oldalról (az LTS verziót).
2. Nyiss egy új terminált, és írd be: `npm install -g rpg-engine`. Ha a Windows azt írja, hogy a szkriptek futtatása le van tiltva, írd be: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, válaszolj igennel, és próbáld újra.
3. Írd be: `rpg open`: ez kirakja az RPG Engine ikonját az asztalodra ([2.2](#22-installing)). Ettől kezdve az RPG Engine-t az ikonról indítod.
4. Nyomd meg az **Új kampány** gombot, válaszd **Az új történet** lehetőséget, adj neki nevet, és nyomd meg a **Létrehozás** gombot ([2.3](#23-a-new-campaign)).
5. A csevegésben válaszd ki az AI-appodat és a modelljét ([2.4](#24-connect-your-ai)): a Claude Code-hoz fizetős Claude-csomag kell, a Codexhez ChatGPT-fiók, ingyenes vagy fizetős. Nyomd meg a **Csevegés megnyitása**, majd a **Kezdés** gombot.

Az első válasz akár pár percig is eltarthat. Utána a mesélő megkérdezi, hogyan szeretnél játszani, és együtt megalkotjátok a karaktered.

## 1. Mi az az RPG Engine <!-- icon: about -->

| Ki | Mit csinál |
|---|---|
| **Te** | A karaktered szerepét játszod: mit tesz, mit mond, mivel próbálkozik. |
| **A mesélő** (az MI) | Elmeséli a történetet, megszemélyesít mindenki mást, eldönti, mi történik, és dobást kér. |
| **RPG Engine** | Fájlokban tárolja a világot, dob a kockákkal, számolja az életerőpontokat, a pénzt, az időt és a távolságokat, és titokban tartja a titkokat, amíg fel nem fedezed őket. |

A világ így egyik estéről a másikra ugyanaz marad, új csevegésben is, más AI-val is:

- **Ami elhangzott, az igaz marad.** Egy halott főgonosz halott marad.
- **A kockák valódiak.** A mesélő nem változtathatja meg őket, kivéve a legkönnyebb nehézségi szinten.
- **A titkok titkok maradnak.** A mesélő sosem árulja el, amit a karaktered nem tud.
- **A világ mozog.** A fenyegetések tovább haladnak, amíg pihentek vagy utaztok.
- **Egy kampány egy mappa** a számítógépeden: abbahagyhatod, amikor akarod, és később folytathatod.

A játék egy játékrendszerrel érkezik: jelenleg a miénk az **ötödik kiadás**, az ingyenes System Reference Document 5.1 alapján. Nélküle szabadon játszol, számok nélküli történetet.

---

## 2. Első lépések <!-- icon: path -->

### 2.1 Amire szükséged van

- Egy számítógép Windows, macOS vagy Linux rendszerrel.
- **Node.js 24** vagy újabb, a [nodejs.org](https://nodejs.org) oldalról.
- Egy **terminál**, csak a telepítéshez: Windowson a Terminal vagy a PowerShell, macOS-en a Terminal.
- Egy **AI-app** a mesélőnek, a saját fiókoddal ([2.4](#24-connect-your-ai)).

### 2.2 Telepítés

```text
npm install -g rpg-engine
rpg open
```

Az első sor telepíti az RPG Engine-t. Ha az npm felajánlja, hogy frissíti magát, nyugodtan figyelmen kívül hagyhatod.

Az `rpg open` megnyitja az RPG Engine ablakát. Első alkalommal az asztalra és a menübe is kirak egy ikont: ettől kezdve az ikonról indítasz. Ha el akarod távolítani, írd be: `rpg icon --remove`.

Ha a telepítés nem sikerül, ellenőrizd, hogy a `node --version` 24-et vagy nagyobbat ír. Ha a Windows azt írja, hogy a szkriptek futtatása le van tiltva, írd be: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, és válaszolj igennel. Windowson az RPG Engine-t és a kampányaidat ne tartsd olyan útvonalon, amelyben `&` van.

### 2.3 Új kampány

Nyomd meg az **Új kampány** gombot, és válaszd **Az új történet** vagy a **Kész kaland** lehetőséget ([6](#6-your-own-adventure)). Add meg a **Név**, a **Nyelv** és a **Játékrendszer** mezőt. A többit a mesélő készíti el veled. Nyomd meg a **Létrehozás** gombot: a kampány egy saját ablakban nyílik meg.

A mesélő és az irányítópult a kampány nyelvén beszél. Az ötödik kiadás szabályszövege angolul, franciául, németül, olaszul és spanyolul érhető el; más nyelven a mesélő mondja el a te nyelveden.

A kampány a nevével megegyező mappa a felhasználói mappádon belüli `RPG Engine` mappában. Legközelebb kattints a kártyájára.

### 2.4 Az AI csatlakoztatása

A mesélő egy **AI-appban** fut a számítógépeden, a saját fiókoddal. Te magad sosem nyitod meg: az RPG Engine indítja el, te pedig az oldalán játszol. Egy webes csevegés, például a claude.ai vagy a ChatGPT nem elég: a mesélőnek el kell érnie a kampány fájljait.

- **Claude Code**: fizetős Claude-csomag (Pro vagy magasabb).
- **Codex**: ChatGPT-fiók, ingyenes vagy fizetős.
- **OpenCode**: nem kell fiók; néhány ingyenes modell korlátozott ideig, vagy a saját szolgáltatód modelljei, a helyiek is.
- **Antigravity**: Google-fiók; az ingyenes használatának heti korlátai vannak.

A csevegésben válaszd ki az appot, majd a **Modell** és **A mesélő gondolatai** értékét. Ha az app hiányzik, vagy nem vagy bejelentkezve, egy gomb telepíti, bejelentkeztet, vagy megnyitja az oldalát. Az RPG Engine sosem látja a jelszavad.

Egy játékest hosszú csevegés: a legkisebb csomagoknál elérheted a korlátot, mielőtt az este véget érne. A legnagyobb modellel játssz, amid van: egy kis modellt könnyebb rávenni, hogy elárulja a titkokat.

Az RPG Engine-nel a legtöbbet a **Claude Code-dal** játszunk és tesztelünk. Az Antigravity **kipróbálás alatt** van: kiléphet a játékból, és a csevegéseidet egy memóriában őrzi, amelyet nem kapcsolhatsz ki. Amit ott írsz, a Google-hoz kerül, ahol emberek is elolvashatják. Az RPG Engine nem a Google terméke.

Az OpenCode több ingyenes modellje felhasználhatja a saját fejlesztésére, amit írsz, és némelyik meg is őrzi: személyes dolgot ne írj oda. Hogy melyek ezek, azt az [OpenCode oldala](https://opencode.ai/docs/zen/) írja le.

### 2.5 Az első chat

Nyomd meg a **Csevegés megnyitása**, majd a **Kezdés** gombot. Az első válasz akár pár percig is eltarthat. Utána egy új kampány három lépésen megy végig:

1. **Beállítások**: a mesélő megkérdezi, hogyan szeretnél játszani, egyszerre néhány kérdéssel: milyen kemény a világ, meghalhat-e a karakter, mikor léphetsz vissza egy mentésre. Írd be: *Te döntesz*, és a mesélő választ. Minden megváltoztatható később.
2. **Nulladik alkalom**: a karakteredet a mesélővel együtt alkotod meg, mint az asztalnál. Az RPG Engine elvégzi a karakterlap számításait. Ha már van karaktered, csatold a karakterlapját a csevegésben a gemkapoccsal, vagy illeszd be.
3. **Játék**: a mesélő felállítja az első jelenetet.

---

## 3. Játék <!-- icon: chat -->

### 3.1 Beszélgetés a mesélővel

Írd le, mit tesz vagy mond a karaktered:

> Megkérdezem a fogadóst, ki járt még erre ma este.

Te azt mondod meg, mit próbálsz tenni; a mesélő azt, mi történik. A mesélő sosem dönt a karaktered helyett.

A történeten kívül nyomd meg az írómező melletti szaggatott vonalú buborékot, mielőtt írsz, vagy írd így: `[OOC: …]` (out of character): *[OOC: Hogyan működik a dulakodás?]* Megkérdezheted a mesélőt a szabályokról, vagy arról, hogyan működik az irányítópult.

**A fontos szereplők** a saját nevükben szólalnak meg. Mindegyik csak azt tudja, amit tud, és amit akkor hallott, amikor jelen volt. Lehet, hogy visszautasítanak, hazudnak vagy titkot tartanak. A **Beállítások** között te döntöd el, hogy ez csak a fontos pillanatokban történjen, vagy minden egyes megszólalásnál.

Amikor a mesélő kérdez tőled valamit, válaszolj a gombjaival vagy a saját szavaiddal. A karakterlapodról is cselekedhetsz: kattints egy fegyverre, varázslatra vagy tárgyra, és válaszd ki, mit teszel.

**Állandó parancsok**: mondj a társaidnak valamit, aminek tartósan érvényesnek kell lennie, például: *Mostantól mindig hagyjatok életben egyet*. A mesélő addig megtartja, amíg vissza nem vonod.

**A gyűrű** a mező alatt, a modell mellett azt mutatja, mennyit lát a mesélő a csevegésből. A határon túl a mesélő összefoglalja a csevegést, és megy tovább; amikor majdnem megtelt, az oldal új csevegést ajánl fel, és a mesélő a kampánytól kezdi újra.

### 3.2 Dobások

A mesélő csak akkor kér dobást, ha a kimenetel bizonytalan és számít. Egy sáv mutatja a dobást: kattints rá, és a kockák hullanak.

A kockák az RPG Engine-éi, nem a mesélőéi. Mindig megkérdezheted: *[Valódi volt az a dobás?]* Titkos dobásnál is bizonyítani tudja a mesélő, hogy a dobás azelőtt történt, hogy rákérdeztél.

Ha a **Kockák** beállítás fizikai, dobj a saját kockáiddal, és írd le az eredményt: *[14-et dobtam.]* A szórakozásból dobott dobások, a karakterlapról vagy a **Szabad dobás** gombbal, sosem számítanak.

### 3.3 Jelenetek, harcok és utazás

A történet **jelenetekben** zajlik: harc, beszélgetés, utazás, pihenés. Minden jelenet végén a játék magától ment, és a jelenet bekerül a naplódba.

Harcban a mesélő elmondja az összes kört, amely nem a tiéd, és megáll, amikor neked kell döntened.

Mondd meg, hová mész, *Az északi úton megyünk Roccába*: az RPG Engine kiszámolja a távolságot és a napokat, és megáll, ha történik valami az úton. Közben a gonoszok tervei haladnak tovább, és te látod a jeleiket.

### 3.4 Mentések

Az RPG Engine minden jelenet végén menti a kampányt. A **Mentések** beállítás dönti el, mikor léphetsz vissza:

- **Végleges halál**: soha.
- **Ellenőrzőpont**: az utolsó mentésre, csak ha a karaktered meghal.
- **szabad**: bármelyik mentésre, és mentesz, amikor akarsz.

Minden módban újrakezdheted a játékot, a csevegésben vagy a **Mentések** között.

Visszalépés után az irányítópult csevegése magától újat nyit, mert a régi emlékszik arra, ami visszacsinálódott, a mesélő pedig a mentéstől folytatja. Ha nincs megnyitva csevegés, a következő, amelyet megnyitsz, onnan kezdődik.

### 3.5 Abbahagyás és folytatás

Hagyd abba, amikor akarod: minden már el van mentve. Zárd be az irányítópult ablakát, és nem sokkal később a játék leáll. Semmi sem vész el.

A visszatéréshez nyisd meg az RPG Engine-t az ikonjáról, és kattints a kampányodra. Nyomd meg a **Csevegés folytatása** gombot, és írj a mesélőnek: a történet ott folytatódik, ahol abbahagytátok. Legközelebb másik AI-appot is választhatsz.

### 3.6 Korlátok és leállítás

A **határok** sosem jelennek meg a játékban; a **fátylak** csak a színfalak mögött történnek. A **Beállítások** között állíthatod be őket.

Bármikor írd be: *[stop]*: a mesélő elejti azt a tartalmat, és felveszi a határaid közé.

### 3.7 Képek

A mesélő képeket készíttethet helyszínekről, küldetésekről és szereplőkről, ahogy a **Képek** beállítás előírja, és a karaktered portréját is, ha kéred. Az AI-appod készíti őket, a te csomagodon; vagy ha a **Ki készíti őket** beállításnál másikat választasz, például az ElevenLabs-t, akkor az készíti őket, az ottani csomagodon. Ha egy sem jelenik meg, a **Beállítások** megmondja, hogy ez a számítógép tudja-e készíteni őket.

A karakterednek vagy a világ egy oldalának saját képet is adhatsz, magán az oldalon.

### 3.8 Parancsok a csevegésben

Írj egy `/` jelet az írómező elejére: a csevegés kilistázza a parancsait. Válassz egyet a nyilakkal és az Enterrel vagy a Tabbal, vagy írj tovább.

- `/roll 2d6+3`: dobj kockákkal szórakozásból; semmit sem számítanak.
- `/ooc szavak`: mondj valamit a játékon kívülről. A `/ooc` egyedül a szaggatott vonalú buborékot nyomja meg.
- `/save név`: mentsd el a játékot most; a név nem kötelező.
- `/load`: nyisd meg a mentéseket, hogy visszalépj egyikre.
- `/new`: indíts új csevegést, miután a mesélő leírta, mi van még nyitva.
- `/sheet`, `/map`, `/journal`, `/notes`: megnyitja az adott oldalt.
- `/help`: megnyitja az útmutató ezen részét.

A `/me` a szavaid előtt semmit sem változtat: amit írsz, az már a karaktered szavai. A parancsok sosem jutnak el a mesélőhöz; az a `/` jellel kezdődő szó, amelyet a csevegés nem ismer, szintén nem megy el.

---

## 4. A irányítópult <!-- icon: party -->

Az ablak, ahol a játékodat látod. Csak azt mutatja, amit a karaktered tud.

- **Szerepjáték**: a csevegés a mesélővel, amikor nem az oldal mellett áll.
- **Csapat**: a te karakterlapod, a társaidé és a dobások.
- **Jelenet**: hol vagy, ki van ott, és a térkép; harcban a körök.
- **Napló**: küldetések, a történet könyvként, a korábbi játékalkalmak (a mesélővel folytatott csevegéseid úgy, ahogy játék közben láttad őket), a társaid naplói és a jegyzeteid.
- **Világ**: a világtérkép, amit a karaktered tud, a megtalált dokumentumok és a naptár.
- **Paklik**: akkor jelenik meg, amikor a játékban előkerül egy kártyapakli. Itt zajlanak a kártyajátékok és a jóslások: ha a mesélő kéri, megérinted a kártyákat. Ha nincs folyamatban játék, keverhetsz és húzhatsz kedvedre. A pakli hátoldalát újrarajzoltathatod, vagy megadhatod a sajátodat.
- **Mentések**: visszalépés és újrakezdés.
- **Beállítások**: hogyan játszol, és hogyan néz ki az oldal.
- **Csomagok**: a játékrendszer, a bővítmények, a kézikönyveid és a frissítések: ha új RPG Engine jelenik meg, itt szól róla.

A **Világ** térképén a város messziről egy jelkép: nagyítsd, és kinyílik negyedekre, utcákra és háztömbökre, bennük a helyszínekkel. Csak azokat az utcákat és helyszíneket látod, amelyeket a karaktered ismer: az utcákat, amelyek ott vannak, ahol jártál, a teljes várost pedig akkor, ha megtalálod a térképét.

Ha az oldal azt írja, hogy nincs kapcsolat, nyomd meg a **Kampány újranyitása** gombot.

Ha otthon a telefonodról, a táblagépedről vagy egy másik számítógépről akarsz játszani: a **Beállítások** között az **Irányítópult** részben kapcsold be a **Telefonos hozzáférés** lehetőséget, és olvasd be a kódot az eszközzel, ugyanazon a Wi-Fi-n, mint a számítógép. Ezt csak egyszer kell megtenned: az eszköz párosítva marad, az oldalt pedig felveheted a könyvjelzőid közé. Ezután a hozzáférés minden játéknál magától megnyílik, amíg ki nem kapcsolod; az **Eszközök elfelejtése** gomb mindet leválasztja. A Windows megkérdezheti, hogy a Node.js használhatja-e a hálózatot: engedélyezd a magánhálózatokon, és állítsd a Wi-Fit magánhálózatnak. A játék titkosítatlanul utazik: csak megbízható hálózaton használd, például otthon; soha ne nyilvános, szállodai vagy irodai Wi-Fi-n. A játék a számítógép utolsó ablakával véget ér. Ha az útválasztó másik címet ad a számítógépnek, a könyvjelző már nem nyitja meg a játékot: olvasd be újra a kódot.

A **Téma** megváltoztatja, hogyan néz ki az oldal. Adj hozzá egyet a **Csomagok** között, aztán válaszd ki a **Beállítások** között az **Irányítópult** részben a **Téma** lehetőségnél. Ha sajátot szeretnél, írd be egy terminálban, abból a mappából, ahol létre akarod hozni: `rpg package new "My theme"`. Ez létrehozza a téma mappáját egy oldallal, amely elmondja a többit, és az irányítópult minden módosítást megmutat, amint mented.

Ha egy téma nehezen olvashatóvá teszi az oldalt, írd az oldal címének végére: `#/settings/page`, és válassz másikat a **Téma** lehetőségnél.

---

## 5. Szabályok, kézikönyvek és bővítmények <!-- icon: dice -->

A **Játékrendszer** egy játék adatait jelenti: a karakterlapot, a lényeket, a tárgyakat, a varázslatokat és a szabályokat. Az RPG Engine kiszámolja a karakterlapot. Azt, hogy egy szabály hogyan érvényesül, a mesélő olvassa el és dönti el, ahogy az asztalnál is szokás.

Az **ötödik kiadás** a System Reference Document 5.1 szabad szabályait tartalmazza. Egy saját könyv tartalmával is játszhatsz: a mesélő beleírja a kampányodba.

**Saját kézikönyveid**: told meg a mesélőnek, hol vannak, vagy add hozzá a mappájukat a **Csomagok** részben. A mesélő ezekben keresi meg a szabályokat, és megadja a könyv címét és az oldalszámot. Az RPG Engine soha nem módosítja őket, és nem másolja be őket a kampányba.

**Házi szabályok**: kérd meg a mesélőt, például így: *[House rule: a natural 1 on an attack means you drop your weapon.]* A mesélő megjegyzi a szabályt. Ha egyszer döntést hoz egy kérdésben, az legközelebb is érvényes marad.

A **Bővítmények** valamivel gazdagítják a játékot, például az időjárással. Válaszd ki őket kampány létrehozásakor a **Bővítsd a játékot** alatt, vagy később a **Csomagok** részben, vagy kérd meg a mesélőt.

---

## 6. Saját kalandod <!-- icon: world -->

Ha nincs megírt világ, a mesélő az alapötletedből épít egyet, és meg is őrzi.

Ha egy kész kalandot szeretnél lejátszani, nyomd meg az **Új kampány** gombot, majd a **Kész kaland** lehetőséget: válassz egyet a GitHubon közzétettek közül, vagy add meg a linkjét vagy a `.zip` fájlját. Látod, miről van szó, és mit telepít. Amit a kaland maga meghatároz, például a játékrendszert, azt nem kérdezi meg. Más nyelven is játszhatod: a mesélő a te nyelveden beszél, a kaland nevei pedig úgy maradnak, ahogy le vannak írva. **A szerző ajánlása** alatt bekapcsolhatod azokat a bővítményeket, amelyekkel a kaland jobb: mindegyik leírja, mit csinál, és mit érdemes előtte tudni, és már beállítva érkezik. Ha kikapcsolva hagyod őket, később a **Csomagok** részben találod meg.

Ha egy kalandot vagy egy saját könyvet szeretnél lejátszani, csatold a fájlját a csevegésben a gemkapoccsal, és kérd meg a mesélőt: *[Importáld ezt a kalandot a kampányunkba. Ne áruld el nekem, mi van benne.]* Vagy írd be az útvonalát, például így: `D:\Books\adventure.pdf`. A kampányon kívüli fájlt a mesélő csak akkor olvassa el, ha igent mondasz. Szövegként, EPUB-ként, Word-fájlként vagy olyan PDF-ként olvasható a legjobban, amelyben a szöveg kijelölhető.

A teljes dokumentum eljut az MI-t működtető céghez. Egy kampányt csak egyszer lehet végigjátszani: ha újra szeretnéd játszani ugyanazt a kalandot, hozz létre új kampányt.

### 6.1 Kaland írása

Írhatsz saját kalandot is, amelyet te vagy mások játszhatnak majd. Ebben egy MI a **társszerződ**. Kattints a **Kaland létrehozása** gombra, add meg a **Név**, a **Nyelv** és a **Játékrendszer** mezőt, majd kattints a **Létrehozás** gombra. A kaland a `RPG Engine` mappán belüli `Adventures` mappába kerül, az RPG Engine ablaka pedig a **Készülő kalandok** alatt listázza.

Itt nem játszol: a társszerző minden titkot ismer, és nyíltan beszél róluk. Nyisd meg a csevegést, és kattints a **Kezdés** gombra. Először megegyeztek a munkamódszerben: ki mennyit ír, és mit olvastok át, mielőtt bekerül a kalandba. Ezután a társszerző javaslatot tesz, megvárja az igenedet, megírja a szöveget, és elmondja, mit írt és hová. Csatold a jegyzeteidet, a térképeidet vagy akár egy egész mappát a gemkapoccsal: a társszerző elolvassa őket, és megkérdezi, mire valók.

A **Kaland** oldal a kalandot vezető személynek szóló dokumentum: a fejezetek, a szereplők és a frakciók, a titkok. Az írással együtt növekszik, és megmutatja, mi **Kell az exporthoz**. Ha egy sor mellett a **Kérdezd a társszerzőt** gombra kattintasz, a társszerző pótolja a hiányt.

Ha már semmi sem hiányzik, kérd meg a társszerzőt, hogy exportálja a kalandot, vagy nyomd meg az **Exportálás…** gombot a **Csomagok** részben. Kapsz egy `.zip` fájlt, amelyet megőrizhetsz vagy továbbadhatsz. A játékhoz indíts vele egy **Új kampányt**, és válaszd ki a `.zip` fájlt.

Ha papíron szeretnéd megkapni, kattints a **Nyomtatás…** gombra az **Exportálás…** mellett: a kaland könyvként nyílik meg, tartalomjegyzékkel, térképekkel, a használt játékrendszer értékeivel, a végén pedig azokkal a lapokkal együtt, amelyeket a játékosoknak adhatsz: mindegyik egy térkép vagy egy levél, titkok nélkül. Válaszd ki a papírt és a lapokat, majd nyomtasd ki, vagy mentsd el PDF-ként. A még befejezetlen kaland is kinyomtatható azzal, ami addig megvan benne.

---

## 7. Az adataid <!-- icon: lock -->

- A kampány egy mappa. Ebben vannak a kampány titkai, és a mesélővel folytatott beszélgetéseid is: soha nem kell megnyitnod.
- Az RPG Engine csak ebben a mappában olvas és ír. A kézikönyveidet csak olvassa; bármi mást a kampányon kívül csak akkor, ha igent mondasz a számítógéped egyik ablakában.
- Az irányítópult csevegésében a mesélő magától egyetlen fájlodat sem nyitja meg.
- Amit írsz, ahhoz a céghez kerül, amelynek a modellje a mesélőt játssza, a fiókodra vonatkozó feltételek szerint. Helyi modellnél a számítógépeden marad.
- Az olyan játékrendszer vagy bővítmény, amely nem tőlünk származik, a számítógépeden futó kód: csak akkor települ, ha igent mondasz. Csak olyan szerzőknek mondj igent, akikben megbízol.
- A **GitHub csatlakoztatása** a **Beállítások** között egy privát tárolóba menti a kampány másolatát, és helyetted commitol. A csevegéseidet csak addig engedd bele, amíg a tároló privát marad.
- Ha a **Telefonos hozzáférés** be van kapcsolva, a játék titkosítatlanul jut el a számítógépről a telefonra az otthoni hálózaton, külső szolgáltatás nélkül: aki ugyanazon a hálózaton van, elolvashatja.
- Egy valódi városnál a térképet küldő szolgáltatások látják az IP-címedet és a keresett helyszínt: a keresésnél az OpenStreetMap, az utcákhoz a Protomaps a Cloudflare-en keresztül, vagy ha az nem válaszol, a Source Cooperative, városonként egyszer. Azt, hogy melyik keresőszolgáltatást használja, az RPG Engine a projekt GitHubon lévő oldalától kérdezi le, legfeljebb naponta egyszer: ez csak az IP-címedet látja, mást semmit. Saját cím vagy fájl megadásakor csak az az egy.
- Az időjárás-bővítmény meg tudja mutatni egy város valódi időjárását. Ez ki van kapcsolva, amíg a **Beállítások** között ki nem választod: ekkor az Open-Meteo látja az IP-címedet és azt a várost. A szolgáltatása csak nem kereskedelmi célra ingyenes.
