<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: kompletní průvodce

**RPG Engine** ti umožní hrát stolní hru na hrdiny s **AI jako Pánem jeskyně**. Hraješ v **Přehledu**, v okně na počítači s deníkem postavy, kostkami, mapami, kronikou a **chatem** s Pánem jeskyně.

Tento průvodce ti říká, jak hrát. Stránka vysvětluje svá tlačítka sama: najeď na některé ukazatelem a uvidíš, co dělá.

## Rychlý start <!-- icon: send -->

1. Nainstaluj **Node.js** z [nodejs.org](https://nodejs.org) (verze LTS).
2. Otevři nový terminál a napiš `npm install -g rpg-engine`. Pokud Windows odpoví, že spouštění skriptů je zakázané, napiš `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, odpověz ano a zkus to znovu.
3. Napiš `rpg open`: na plochu se přidá ikona RPG Engine ([2.2](#22-installing)). Od té chvíle RPG Engine spouštíš z ikony.
4. Stiskni **Nová kampaň**, vyber **Nový příběh**, zadej jméno a stiskni **Vytvořit** ([2.3](#23-a-new-campaign)).
5. V chatu vyber svou AI aplikaci a její model ([2.4](#24-connect-your-ai)): Claude Code potřebuje placený tarif Claude, Codex účet ChatGPT, bezplatný nebo placený. Stiskni **Otevřít chat**, pak **Začít**.

První odpověď může trvat i pár minut. Pak se Pán jeskyně zeptá, jak chceš hrát, a postavu vytvoříte společně.

## 1. O hře RPG Engine <!-- icon: about -->

| Kdo | Co dělá |
|---|---|
| **Ty** | Hraješ svou postavu: co dělá, říká a zkouší. |
| **Pán jeskyně** (AI) | Vypráví příběh, hraje všechny ostatní, rozhoduje, co se stane, a žádá o hody. |
| **RPG Engine** | Drží svět v souborech, háže kostkami, počítá životy, peníze, čas a vzdálenosti a drží tajemství, dokud je neobjevíš. |

Svět tak zůstává stejný z jednoho večera na druhý, i v novém chatu, i s jinou AI:

- **Co bylo řečeno, platí.** Mrtvý padouch zůstane mrtvý.
- **Kostky jsou skutečné.** Pán jeskyně je nemůže změnit, kromě nejlehčí obtížnosti.
- **Tajemství zůstávají tajná.** Pán jeskyně ti nikdy neřekne, co tvá postava neví.
- **Svět se hýbe.** Hrozby postupují, zatímco odpočíváš nebo cestuješ.
- **Kampaň je složka** na tvém počítači: skonči, kdy chceš, a navaž později.

Hra přichází jako herní systém: dnes je náš **pátá edice** z volného dokumentu System Reference Document 5.1. Bez něj hraješ volně, příběh bez čísel.

---

## 2. Začínáme <!-- icon: path -->

### 2.1 Co potřebuješ

- Počítač s Windows, macOS nebo Linuxem.
- **Node.js 24** nebo novější, z [nodejs.org](https://nodejs.org).
- **Terminál**, jen kvůli instalaci: ve Windows Terminál nebo PowerShell, v macOS Terminál.
- **AI aplikace** pro Pána jeskyně, s tvým vlastním účtem ([2.4](#24-connect-your-ai)).

### 2.2 Instalace

```text
npm install -g rpg-engine
rpg open
```

První řádek nainstaluje RPG Engine. Pokud ti npm nabídne, že se aktualizuje, můžeš to ignorovat.

`rpg open` otevře okno RPG Engine. Poprvé také přidá ikonu na plochu a do nabídky: od té chvíle spouštíš z ikony. Pokud ji chceš odstranit, napiš `rpg icon --remove`.

Pokud instalace selže, zkontroluj, že `node --version` ukazuje 24 nebo víc. Pokud Windows odpoví, že spouštění skriptů je zakázané, napiš `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` a odpověz ano. Ve Windows nech RPG Engine i své kampaně mimo cesty, které obsahují `&`.

### 2.3 Nová kampaň

Stiskni **Nová kampaň** a vyber **Nový příběh**, nebo **Už napsané dobrodružství** ([6](#6-your-own-adventure)). Zadej **Jméno**, **Jazyk** a **Herní systém**. Zbytek s tebou vytvoří Pán jeskyně. Stiskni **Vytvořit**: kampaň se otevře ve vlastním okně.

Pán jeskyně i Přehled mluví jazykem kampaně. Text pravidel páté edice je v angličtině, francouzštině, němčině, italštině a španělštině; v jiném jazyce ho Pán jeskyně převypráví ve tvém.

Kampaň je složka se stejným názvem uvnitř složky `RPG Engine` ve tvé uživatelské složce. Příště klikni na její kartu.

### 2.4 Připojení AI

Pán jeskyně běží v **AI aplikaci** na tvém počítači, s tvým účtem. Nikdy ji neotevíráš sám(a): RPG Engine ji spustí a hraješ na její stránce. Webový chat jako claude.ai nebo ChatGPT nestačí: Pán jeskyně se musí dostat k souborům kampaně.

- **Claude Code**: placený tarif Claude (Pro nebo vyšší).
- **Codex**: účet ChatGPT, bezplatný nebo placený.
- **OpenCode**: bez účtu; několik modelů zdarma na omezenou dobu, nebo modely tvého vlastního poskytovatele, i lokální.
- **Antigravity**: účet Google; jeho bezplatné používání má týdenní limity.

V chatu vyber aplikaci, její **Model** a **Úvahy Pána jeskyně**. Pokud aplikace chybí nebo nejsi přihlášen(a), tlačítko ji nainstaluje, přihlásí tě nebo otevře její web. RPG Engine nikdy nevidí tvoje heslo.

Večer hraní je dlouhý chat: na nejmenších tarifech můžeš narazit na limit dřív, než večer skončí. Hraj s největším modelem, který máš: malý model se dá snáze přemluvit k prozrazení tajemství.

RPG Engine nejvíc hrajeme a testujeme s **Claude Code**. Antigravity je **ve zkušební verzi**: může vystoupit ze hry a uchovává tvoje chaty v paměti, kterou nejde vypnout. Co tam napíšeš, jde do Googlu, kde to mohou číst lidé. RPG Engine není produkt Googlu.

Několik bezplatných modelů OpenCode může to, co píšeš, využít ke svému zlepšování a některé si to uchovávají: nepiš tam nic osobního. Které to jsou, uvádí [stránka OpenCode](https://opencode.ai/docs/zen/).

### 2.5 První chat

Stiskni **Otevřít chat**, pak **Začít**. První odpověď může trvat i pár minut. Pak nová kampaň projde třemi kroky:

1. **Nastavení**: Pán jeskyně se zeptá, jak chceš hrát, vždy na několik otázek najednou: jak těžký je svět, jestli můžeš zemřít, kdy se můžeš vrátit k uložené hře. Napiš *Rozhoduješ ty* a Pán jeskyně vybere. Vše se dá později změnit.
2. **Nulté sezení**: postavu vytváříš s Pánem jeskyně, jako u stolu. RPG Engine spočítá čísla v deníku postavy. Pokud už postavu máš, připoj její deník do chatu sponkou, nebo ho vlož.
3. **Hra**: Pán jeskyně připraví první scénu.

---

## 3. Hraní <!-- icon: chat -->

### 3.1 Rozhovor s Pánem jeskyně

Napiš, co tvoje postava dělá nebo říká:

> Ptám se hostinského, kdo další tudy dnes večer procházel.

Ty říkáš, o co se pokoušíš, Pán jeskyně říká, co se stane. Nikdy nerozhoduje za tvou postavu.

Mimo příběh stiskni před psaním přerušovanou bublinu vedle políčka, nebo napiš `[OOC: …]` (out of character): *[OOC: Jak funguje zápas v držení?]* Pána jeskyně se můžeš ptát na pravidla nebo na to, jak funguje Přehled.

**Důležité postavy** mluví samy za sebe. Každá ví jen to, co sama zná a co slyšela, když u toho byla. Může tě odmítnout, lhát nebo si nechat tajemství. V **Nastavení** si vybereš, jestli se to děje ve chvílích, na kterých záleží, nebo při každé replice.

Když se tě Pán jeskyně na něco zeptá, odpověz jeho tlačítky nebo vlastními slovy. Jednat můžeš i z deníku postavy: klikni na zbraň, kouzlo nebo předmět a vyber, co s tím chceš dělat.

**Trvalé rozkazy**: řekni společníkům něco, co má platit dlouhodobě, třeba *Od teď vždycky jednoho nechte naživu*. Pán jeskyně to drží, dokud to nezrušíš.

**Kruh** pod políčkem, vedle modelu, ukazuje, kolik z chatu má Pán jeskyně před sebou. Za jeho hranicí Pán jeskyně chat shrne a pokračuje dál. Když je kruh skoro plný, stránka nabídne nový chat a Pán jeskyně začne znovu od kampaně.

### 3.2 Hody

Pán jeskyně žádá o hod, jen když je výsledek nejistý a záleží na něm. Nápis ukáže hod: klikni na něj a kostky padnou.

Kostky patří RPG Engine, ne Pánu jeskyně. Vždy se můžeš zeptat *[Byl ten hod skutečný?]*: i u tajného hodu Pán jeskyně dokáže, že proběhl dřív, než ses zeptal(a).

Když je nastavení **Kostky** na fyzické, hoď si vlastními kostkami a napiš výsledek: *[Padlo mi 14.]* Hody, které děláš pro zábavu, z deníku postavy nebo přes **Volný hod**, se nikdy nepočítají.

### 3.3 Scény, boje a cestování

Příběh běží ve **scénách**: boj, rozhovor, cesta, odpočinek. Na konci každé scény se hra sama uloží a scéna přejde do tvé kroniky.

V boji Pán jeskyně odehraje každý tah, který není tvůj, a zastaví se, když se máš rozhodnout.

Řekni, kam jdeš, *Vydáme se po cestě na sever k Rocce*: RPG Engine spočítá vzdálenost i dny a zastaví se, když se cestou něco stane. Mezitím plány padouchů pokračují a ty vidíš jejich znamení.

### 3.4 Uložené hry

RPG Engine ukládá kampaň na konci každé scény. O tom, kdy se můžeš vrátit, rozhoduje nastavení **Uložené hry**:

- **Trvalá smrt**: nikdy.
- **Checkpoint**: k poslední uložené hře, jen když tvá postava zemře.
- **Volné**: k jakékoli uložené hře a ukládat můžeš, kdy chceš.

V každém režimu můžeš začít znovu, v chatu nebo v **Uložené hry**.

Po návratu zpět se chat v Přehledu sám otevře nový, protože starý si pamatuje, co bylo zrušeno, a Pán jeskyně pokračuje od uložené hry. Pokud není otevřený žádný chat, začne tam další, který otevřeš.

### 3.5 Přestávka a návrat

Přestaň, kdy chceš: všechno je už uloženo. Zavři okno Přehledu a krátce poté se hra zastaví. Nic se neztratí.

Až se budeš chtít vrátit, otevři RPG Engine z jeho ikony a klikni na svou kampaň. Stiskni **Obnovit chat** a napiš Pánovi jeskyně: příběh pokračuje tam, kde jste skončili. Příště můžeš zvolit i jinou AI aplikaci.

### 3.6 Meze a stop

**Hranice** se ve hře nikdy neobjeví, **závoje** se odehrávají jen mimo scénu. Nastavuješ je v **Nastavení**.

Kdykoli napiš *[stop]*: Pán jeskyně ten obsah opustí a přidá ho do tvých hranic.

### 3.7 Obrázky

Pán jeskyně může nechat vytvořit obrázky míst, úkolů a postav, podle nastavení **Obrázky**, a také portrét tvé postavy, když o něj požádáš. Vytváří je tvoje AI aplikace, na tvém tarifu. Pokud v **Kdo je vytváří** zvolíš jinou službu, třeba ElevenLabs, vytváří je ta, na tvém tarifu u ní. Pokud se žádné neobjeví, **Nastavení** ukáže, jestli je tento počítač umí vytvořit.

Své postavě nebo stránce světa můžeš dát i vlastní obrázek, přímo na dané stránce.

### 3.8 Příkazy v chatu

Napiš `/` na začátek políčka: chat zobrazí své příkazy. Vyber jeden šipkami a klávesou Enter nebo Tab, nebo piš dál.

- `/roll 2d6+3`: hoď kostkami pro zábavu; nic se nepočítá.
- `/ooc slova`: řekni něco mimo hru. Samotné `/ooc` stiskne přerušovanou bublinu.
- `/save název`: ulož hru hned; název není povinný.
- `/load`: otevři uložené hry a vrať se k jedné z nich.
- `/new`: začni nový chat poté, co Pán jeskyně zapíše, co zůstává otevřené.
- `/sheet`, `/map`, `/journal`, `/notes`: otevři danou stránku.
- `/help`: otevři tuto část návodu.

`/me` před tvými slovy nic nemění: to, co napíšeš, je už řeč tvé postavy. Příkazy se k Pánovi jeskyně nikdy nedostanou; slovo s `/`, které chat nezná, se také neodešle.

---

## 4. Ovládací panel <!-- icon: party -->

Okno, kde vidíš svou hru. Ukazuje jen to, co tvá postava ví.

- **Hraní rolí**: chat s Pánem jeskyně, když není vedle stránky.
- **Družina**: tvůj deník postavy, deníky postav společníků a hody.
- **Scéna**: kde jsi, kdo tam je a mapa; v boji tahy.
- **Kronika**: úkoly, příběh jako kniha, minulá sezení (tvé chaty s Pánem jeskyně přesně tak, jak se odehrály ve hře), deníky společníků a tvé poznámky.
- **Svět**: mapa světa, co tvá postava ví, nalezené dokumenty a kalendář.
- **Balíčky**: objeví se, jakmile se ve hře objeví balíček karet. Hry a výklady se hrají tady: když o to Pán jeskyně požádá, dotkneš se karet. Když žádná hra neprobíhá, můžeš karty pro zábavu míchat a tahat. U balíčku můžeš nechat znovu nakreslit jeho rub nebo nahrát vlastní.
- **Uložené hry**: návrat zpět a nový začátek.
- **Nastavení**: jak hraješ a jak stránka vypadá.
- **Balíčky**: herní systém, rozšíření, tvé příručky a aktualizace: když vyjde nový RPG Engine, oznámí to tady.

Na mapě **Svět** je město zdálky jen symbol: přibliž ho a rozdělí se na čtvrti, ulice a bloky s místy uvnitř. Vidíš jen ty ulice a místa, které tvá postava zná: ulice vedle cest, kterými prošla, a celé město, jakmile najdeš jeho mapu.

Pokud stránka hlásí, že není připojená, stiskni **Znovu otevřít kampaň**.

Chceš-li hrát z telefonu, tabletu nebo jiného počítače doma: v **Nastavení** v části **Přehled** zapni **Přístup z telefonu** a nasnímej kód zařízením, které je ve stejné Wi-Fi jako počítač. Děláš to jen jednou: zařízení zůstane spárované a stránku si můžeš uložit do záložek. Od té chvíle se přístup otevře sám při každé hře, dokud ho nevypneš; **Zapomenout zařízení** zruší spárování všech zařízení. Windows se může zeptat, jestli Node.js smí používat síť: povol to v soukromých sítích a nastav Wi-Fi jako soukromou. Hra putuje nešifrovaně: používej to jen v síti, které důvěřuješ, třeba domácí, nikdy ve veřejné, hotelové nebo kancelářské Wi-Fi. Hra skončí s posledním oknem počítače. Pokud router přidělí počítači jinou adresu, záložka už hru neotevře: nasnímej kód znovu.

**Motiv** mění vzhled stránky. Přidej si ho v **Balíčcích**, pak ho vyber v **Nastavení**, v části **Přehled**, v položce **Motiv**. Chceš-li vytvořit vlastní, napiš v terminálu `rpg package new "Můj motiv"` ve složce, kde ho chceš mít: vytvoří se složka motivu se stránkou, která vysvětlí zbytek, a přehled ukáže každou změnu hned, jak ji uložíš.

Pokud je stránka kvůli motivu špatně čitelná, připiš na konec její adresy `#/settings/page` a v položce **Motiv** vyber jiný.

---

## 5. Pravidla, příručky a rozšíření <!-- icon: dice -->

**Herní systém** jsou data jedné hry: deník postavy, tvorové, předměty, kouzla a pravidla. RPG Engine počítá deník postavy. Jak se pravidlo použije, čte a rozhoduje Pán jeskyně, stejně jako u stolu.

**Pátá edice** obsahuje volná pravidla ze System Reference Document 5.1. Můžeš hrát i obsah z knihy, kterou vlastníš: Pán jeskyně ho zapíše do tvé kampaně.

**Tvé příručky**: řekni Pánu jeskyně, kde jsou, nebo přidej jejich složku v **Balíčky**. Pán jeskyně v nich vyhledává pravidla a uvádí knihu a stránku. RPG Engine je nikdy nemění a nikdy je nekopíruje do kampaně.

**Domácí pravidla**: požádej Pána jeskyně, *[House rule: a natural 1 on an attack means you drop your weapon.]* Pravidlo si zapamatuje. Rozhodnutí, které jednou udělá, platí i příště.

**Rozšíření** do hry něco přidávají, třeba počasí. Vyber je při vytváření kampaně v části **Přidej něco do hry**, nebo později v **Balíčcích**, nebo o ně požádej Pána jeskyně.

---

## 6. Tvé vlastní dobrodružství <!-- icon: world -->

Když nemáš napsaný svět, Pán jeskyně ho postaví z tvé předlohy a zapamatuje si ho.

Chceš-li hrát už napsané dobrodružství, stiskni **Nová kampaň** a potom **Už napsané dobrodružství**: vyber některé z těch, která jsou zveřejněná na GitHubu, nebo zadej jeho odkaz či soubor `.zip`. Uvidíš, co to je a co nainstaluje. Na to, co už určuje samo dobrodružství, například na herní systém, se tě nikdo neptá. Můžeš ho hrát i v jiném jazyce: Pán jeskyně mluví tvým jazykem, jména z dobrodružství zůstávají tak, jak jsou napsaná. V části **Autor doporučuje** můžeš zapnout rozšíření, se kterými je dobrodružství lepší: u každého stojí, co dělá a co je dobré vědět předem, a každé je už nastavené. Pokud je necháš vypnutá, najdeš je později v **Balíčcích**.

Chceš-li hrát dobrodružství nebo knihu, kterou vlastníš, připoj její soubor do chatu sponkou a požádej: *[Importuj toto dobrodružství jako naši kampaň. Nic z toho, co v něm je, mi neprozrazuj.]* Nebo napiš cestu k souboru, třeba `D:\Books\adventure.pdf`: soubor mimo kampaň se přečte až po tvém souhlasu. Nejlépe se čte jako text, EPUB, Word nebo PDF, ve kterém lze vybrat text.

Celý dokument jde společnosti, která provozuje AI, jež ho čte. Kampaň se hraje jen jednou: chceš-li hrát stejné dobrodružství znovu, vytvoř novou kampaň.

### 6.1 Psaní dobrodružství

Dobrodružství můžeš také napsat, ať už pro sebe, nebo pro ostatní, a to s AI jako **Spoluautorem**. Stiskni **Vytvořit dobrodružství**, zadej **Jméno**, **Jazyk** a **Herní systém** a stiskni **Vytvořit**. Dobrodružství se uloží do složky `Adventures` uvnitř složky `RPG Engine` a okno RPG Engine ho uvede v seznamu **Rozepsaná dobrodružství**.

Nic se tu nehraje: spoluautor zná každé tajemství a mluví o něm otevřeně. Otevři chat a stiskni **Začít**. Nejdřív se dohodnete, jak budete pracovat: kolik píše každý z vás a co si přečtete, než se něco zapíše. Pak spoluautor něco navrhne, počká na tvůj souhlas, napíše to a řekne ti, co napsal a kam to uložil. Poznámky, mapy nebo celou složku připoj sponkou: spoluautor je přečte a zeptá se, k čemu slouží.

Stránka **Dobrodružství** je dokument pro toho, kdo bude hru vést: jeho kapitoly, postavy a frakce, jeho tajemství. Roste s tím, jak píšeš, a říká, co ještě je **Nutné pro export**. Stiskni **Zeptat se spoluautora** vedle řádku a spoluautor tu mezeru doplní.

Když nic nechybí, požádej spoluautora o export, nebo stiskni **Exportovat…** v **Balíčcích**: dostaneš soubor `.zip`, který si můžeš nechat nebo dát ostatním. Chceš-li ho hrát, založ s ním přes **Nová kampaň** novou hru a vyber soubor `.zip`.

Chceš-li dobrodružství mít na papíře, stiskni **Tisk…** vedle **Exportovat…**: otevře se jako kniha s obsahem, mapami, hodnotami herního systému, který používá, a na konci s listy pro hráče, vždy s jednou mapou nebo jedním dopisem, bez jakýchkoli tajemství. Vyber papír a listy, pak dobrodružství vytiskni nebo ulož jako PDF. Tisknout jde i dobrodružství, které ještě není dopsané, s tím, co už obsahuje.

---

## 7. Tvá data <!-- icon: lock -->

- Kampaň je složka. Obsahuje tajemství kampaně i tvé rozhovory s Pánem jeskyně: nikdy ji nemusíš otevírat.
- RPG Engine čte a zapisuje jen v této složce. Tvé příručky jen čte. Cokoli jiného mimo kampaň až po tvém souhlasu, v okně tvého počítače.
- V chatu na dashboardu Pán jeskyně sám od sebe neotevírá žádné tvé soubory.
- Co napíšeš, jde společnosti, jejíž model hraje Pána jeskyně, podle podmínek tvého účtu. S lokálním modelem to zůstává na tvém počítači.
- Herní systém nebo rozšíření, které nejsou naše, jsou kód, který běží na tvém počítači: přijde jen s tvým souhlasem. Souhlas dej jen autorům, kterým důvěřuješ.
- **Připojit GitHub** v **Nastavení** uchovává kopii kampaně v tvém soukromém repozitáři a odevzdává (commit) ji za tebe. Své chaty tam pusť, jen dokud je repozitář soukromý.
- Když je zapnutý **Přístup z telefonu**, jde hra nešifrovaně z počítače do telefonu přes tvou domácí síť, bez jakékoli externí služby: kdokoli v této síti by ji mohl číst.
- U skutečného města vidí služby, které posílají jeho mapu, tvou IP adresu a místo, které vyhledáváš: služby OpenStreetMap při hledání a u ulic Protomaps přes Cloudflare, nebo když neodpovídá, Source Cooperative, jednou pro každé město. Kterou službu hledání použít, zjišťuje RPG Engine na webu projektu na GitHubu, nejvýše jednou denně: ten vidí tvou IP adresu a nic jiného. S vlastní adresou nebo souborem jen ta jedna.
- Rozšíření pro počasí umí ukázat skutečné počasí v nějakém městě. Je vypnuté, dokud ho nezvolíš v **Nastavení**: pak služba Open-Meteo vidí tvou IP adresu a to město. Její služba je zdarma jen pro nekomerční použití.
