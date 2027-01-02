<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: täydellinen opas

**RPG Engine** antaa sinun pelata pöytäroolipeliä, jossa **tekoäly toimii pelinjohtajana**. Pelaat **kojelaudassa**, tietokoneesi ikkunassa, jossa ovat hahmolomake, nopat, kartat, päiväkirja ja **keskustelu** pelinjohtajan kanssa.

Tämä opas kertoo, miten pelataan. Sivu selittää omat painikkeensa: vie osoitin painikkeen päälle, niin näet, mitä se tekee.

## Pika-aloitus <!-- icon: send -->

1. Asenna **Node.js** osoitteesta [nodejs.org](https://nodejs.org) (LTS-versio).
2. Avaa uusi pääte ja kirjoita `npm install -g rpg-engine`. Jos Windows ilmoittaa, että komentosarjojen suorittaminen on estetty, kirjoita `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, vastaa myöntävästi ja yritä uudelleen.
3. Kirjoita `rpg open`: se tuo RPG Enginen kuvakkeen työpöydällesi ([2.2](#22-installing)). Sen jälkeen käynnistät RPG Enginen kuvakkeesta.
4. Paina **Uusi kampanja**, valitse **Uusi tarina**, anna kampanjalle nimi ja paina **Luo** ([2.3](#23-a-new-campaign)).
5. Valitse keskustelussa tekoälysovelluksesi ja sen malli ([2.4](#24-connect-your-ai)): Claude Code vaatii maksullisen Claude-tilauksen, Codex ChatGPT-tilin, ilmaisen tai maksullisen. Paina **Avaa keskustelu** ja sitten **Aloita**.

Ensimmäinen vastaus voi kestää pari minuuttia. Sen jälkeen pelinjohtaja kysyy, miten haluat pelata, ja teette hahmosi yhdessä.

## 1. Mikä RPG Engine on <!-- icon: about -->

| Kuka | Mitä tekee |
|---|---|
| **Sinä** | Pelaat hahmoasi: mitä hahmo tekee, sanoo ja yrittää. |
| **Pelinjohtaja** (tekoäly) | Kertoo tarinan, esittää kaikkia muita, päättää, mitä tapahtuu, ja pyytää heittoja. |
| **RPG Engine** | Säilyttää maailman tiedostoissa, heittää nopat, laskee osumapisteet, rahat, ajan ja etäisyydet sekä pitää salaisuudet piilossa, kunnes ne paljastuvat. |

Maailma pysyy siis samana illasta toiseen, vaikka avaisit uuden keskustelun tai käyttäisit eri tekoälyä:

- **Mikä on sanottu, se pysyy totena.** Kuollut konna pysyy kuolleena.
- **Nopat ovat oikeat.** Pelinjohtaja ei voi muuttaa niitä, paitsi helpoimmalla vaikeustasolla.
- **Salaisuudet pysyvät salaisina.** Pelinjohtaja ei koskaan kerro sinulle sitä, mitä hahmosi ei tiedä.
- **Maailma liikkuu.** Uhat etenevät, kun lepäätte tai matkaatte.
- **Kampanja on kansio** tietokoneellasi: voit lopettaa milloin haluat ja jatkaa myöhemmin.

Peli tulee pelijärjestelmänä. Nykyinen järjestelmämme on **viides painos** ilmaisesta System Reference Document 5.1 -aineistosta. Ilman pelijärjestelmää pelaat vapaasti: tarinaa ilman lukuja.

---

## 2. Aloittaminen <!-- icon: path -->

### 2.1 Mitä tarvitset

- Tietokone, jossa on Windows, macOS tai Linux.
- **Node.js 24** tai uudempi, osoitteesta [nodejs.org](https://nodejs.org).
- **Pääte**, vain asennusta varten: Windowsissa Terminal tai PowerShell, macOS:ssä Terminal.
- Pelinjohtajalle **tekoälysovellus** omalla tilillä ([2.4](#24-connect-your-ai)).

### 2.2 Asennus

```text
npm install -g rpg-engine
rpg open
```

Ensimmäinen rivi asentaa RPG Enginen. Jos npm tarjoutuu päivittämään itsensä, voit ohittaa tarjouksen.

`rpg open` avaa RPG Enginen ikkunan. Ensimmäisellä kerralla se tuo kuvakkeen myös työpöydälle ja valikkoon: sen jälkeen käynnistät pelin kuvakkeesta. Jos haluat poistaa kuvakkeen, kirjoita `rpg icon --remove`.

Jos asennus epäonnistuu, tarkista, että `node --version` näyttää 24 tai suuremman luvun. Jos Windows ilmoittaa, että komentosarjojen suorittaminen on estetty, kirjoita `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` ja vastaa myöntävästi. Windowsissa pidä RPG Engine ja kampanjasi poissa poluista, joissa on `&`.

### 2.3 Uusi kampanja

Paina **Uusi kampanja** ja valitse **Uusi tarina** tai **Valmiiksi kirjoitettu seikkailu** ([6](#6-your-own-adventure)). Anna kampanjalle **Nimi**, **Kieli** ja **Pelijärjestelmä**. Loput pelinjohtaja tekee kanssasi. Paina **Luo**: kampanja avautuu omaan ikkunaansa.

Pelinjohtaja ja kojelauta puhuvat kampanjan kieltä. Viidennen editionin sääntöteksti on englanniksi, ranskaksi, saksaksi, italiaksi ja espanjaksi; muulla kielellä pelinjohtaja kertoo sen sinun kielelläsi.

Kampanja on nimensä mukainen kansio käyttäjäkansiosi `RPG Engine` -kansion sisällä. Seuraavalla kerralla napsauta sen korttia.

### 2.4 Tekoälyn yhdistäminen

Pelinjohtaja toimii tietokoneellasi **tekoälysovelluksessa**, sinun tililläsi. Et avaa sovellusta itse: RPG Engine käynnistää sen, ja sinä pelaat sen sivulla. Pelkkä verkkokeskustelu, kuten claude.ai tai ChatGPT, ei riitä: pelinjohtajan täytyy päästä käsiksi kampanjan tiedostoihin.

- **Claude Code**: maksullinen Claude-tilaus (Pro tai korkeampi).
- **Codex**: ChatGPT-tili, ilmainen tai maksullinen.
- **OpenCode**: ei tiliä; muutama ilmainen malli rajoitetun ajan, tai oman palveluntarjoajasi mallit, myös paikalliset.
- **Antigravity**: Google-tili; ilmaisessa käytössä on viikoittaiset rajat.

Valitse keskustelussa sovellus, sen **Malli** ja **Pelinjohtajan ajatukset**. Jos sovellus puuttuu tai et ole kirjautunut sisään, painike asentaa sovelluksen, kirjaa sinut sisään tai avaa sovelluksen sivuston. RPG Engine ei koskaan näe salasanaasi.

Pelilta on pitkä keskustelu: pienimmillä tilauksilla raja voi tulla vastaan ennen illan loppua. Pelaa suurimmalla mallilla, joka sinulla on: pienen mallin saa helpommin puhuttua paljastamaan salaisuuksia.

Pelaamme ja testaamme RPG Enginea eniten **Claude Codella**. Antigravity on **kokeilussa**: se voi astua ulos pelistä, ja se säilyttää keskustelusi muistissa, jota et voi poistaa käytöstä. Se, mitä siellä kirjoitat, menee Googlelle, joka voi antaa ihmisten lukea sen. RPG Engine ei ole Googlen tuote.

Useat OpenCoden ilmaisista malleista voivat käyttää kirjoittamaasi itsensä parantamiseen, ja jotkin säilyttävät sen: älä kirjoita niihin mitään henkilökohtaista. [OpenCoden sivu](https://opencode.ai/docs/zen/) kertoo, mitkä.

### 2.5 Ensimmäinen keskustelu

Paina **Avaa keskustelu** ja sitten **Aloita**. Ensimmäinen vastaus voi kestää pari minuuttia. Sen jälkeen uusi kampanja käy läpi kolme vaihetta:

1. **Asetukset**: pelinjohtaja kysyy, miten haluat pelata, muutaman kysymyksen kerrallaan: kuinka vaikea maailma on, voitko kuolla ja milloin voit palata tallennukseen. Kirjoita *Päätä sinä*, niin pelinjohtaja valitsee. Kaiken voi muuttaa myöhemmin.
2. **Nollasessio**: teet hahmosi pelinjohtajan kanssa, kuten pelipöydän ääressä. RPG Engine laskee hahmolomakkeen luvut. Jos sinulla on jo hahmo, liitä sen lomake keskusteluun klemmarilla tai liitä sen teksti suoraan.
3. **Peli**: pelinjohtaja avaa ensimmäisen kohtauksen.

---

## 3. Pelaaminen <!-- icon: chat -->

### 3.1 Keskustelu pelinjohtajan kanssa

Kirjoita, mitä hahmosi tekee tai sanoo:

> Kysyn majatalon isännältä, kuka muu kävi täällä tänä iltana.

Sinä kerrot, mitä yrität. Pelinjohtaja kertoo, mitä tapahtuu. Pelinjohtaja ei koskaan päätä hahmosi puolesta.

Jos haluat puhua tarinan ulkopuolelta, paina ennen kirjoittamista kentän vieressä olevaa katkoviivakuplaa tai kirjoita `[OOC: …]` (out of character, eli hahmon ulkopuolelta): *[OOC: Miten painiminen toimii?]* Voit kysyä pelinjohtajalta sääntöjä tai sitä, miten kojelauta toimii.

**Tärkeät hahmot** puhuvat omasta puolestaan. Kukin tietää vain sen, mitä itse tietää ja mitä kuuli ollessaan paikalla. He voivat kieltäytyä, valehdella tai pitää salaisuuden. Kohdassa **Asetukset** valitset, tapahtuuko näin vain tärkeissä hetkissä vai jokaisen repliikin kohdalla.

Kun pelinjohtaja kysyy sinulta jotain, vastaa sen painikkeilla tai omin sanoin. Voit toimia myös hahmolomakkeesta: klikkaa asetta, loitsua tai esinettä ja valitse, mitä teet.

**Pysyvät käskyt**: kerro seuralaisillesi jotain, minkä pitäisi pysyä voimassa, esimerkiksi *Tästä lähtien jätä aina yksi henkiin*. Pelinjohtaja pitää sen voimassa, kunnes perut sen.

**Rengas** kentän alla, mallin vieressä, näyttää, kuinka paljon keskustelusta pelinjohtajalla on edessään. Sen jälkeen pelinjohtaja tiivistää keskustelun ja jatkaa. Kun rengas on lähes täynnä, sivu ehdottaa uutta keskustelua, ja pelinjohtaja aloittaa alusta kampanjasta.

### 3.2 Heitot

Pelinjohtaja pyytää heiton vain, kun lopputulos on epävarma ja sillä on merkitystä. Ilmoituspalkki näyttää heiton: klikkaa sitä, niin nopat putoavat.

Nopat kuuluvat RPG Enginelle, eivät pelinjohtajalle. Voit aina kysyä *[Oliko tuo heitto oikea?]*: salaisestakin heitosta pelinjohtaja voi todistaa, että se tehtiin ennen kysymystäsi.

Kun **Nopat**-asetuksena on fyysiset, heitä omat noppasi ja kirjoita tulos: *[Heitin 14.]* Huvikseen tekemäsi heitot, hahmolomakkeelta tai **Vapaalla heitolla**, eivät koskaan lasketa.

### 3.3 Kohtaukset, taistelut ja matkustaminen

Tarina etenee **kohtauksina**: taistelu, keskustelu, matka, lepo. Jokaisen kohtauksen lopussa peli tallentaa itse, ja kohtaus siirtyy päiväkirjaasi.

Taistelussa pelinjohtaja pelaa jokaisen vuoron, joka ei ole sinun, ja pysähtyy, kun sinun pitää päättää.

Kerro, minne menet, *Lähdemme pohjoiseen vievälle tielle kohti Roccaa*: RPG Engine laskee matkan ja päivät ja pysähtyy, jos matkalla tapahtuu jotain. Sillä välin konnien suunnitelmat etenevät, ja näet niiden merkit.

### 3.4 Tallennukset

RPG Engine tallentaa kampanjan jokaisen kohtauksen lopussa. Asetus **Tallennukset** ratkaisee, milloin voit palata takaisin:

- **Pysyvä kuolema**: et koskaan.
- **Tallennuspiste**: viimeiseen tallennukseen, vain kun hahmosi kuolee.
- **Vapaa**: mihin tahansa tallennukseen, ja voit tallentaa milloin haluat.

Kaikissa tiloissa voit aloittaa alusta, keskustelussa tai kohdassa **Tallennukset**.

Kun olet palannut takaisin, kojelaudan keskustelu avaa uuden itse, koska vanha muistaa, mikä peruttiin. Pelinjohtaja jatkaa tallennuksesta. Jos mikään keskustelu ei ole auki, seuraava avaamasi alkaa siitä.

### 3.5 Lopettaminen ja jatkaminen

Lopeta, kun haluat: kaikki on jo tallennettu. Sulje kojelaudan ikkuna, ja hetken kuluttua peli pysähtyy. Mitään ei katoa.

Kun haluat palata, avaa RPG Engine kuvakkeesta ja klikkaa kampanjaasi. Paina **Jatka keskustelua** ja kirjoita pelinjohtajalle: tarina jatkuu siitä, mihin jäitte. Ensi kerralla voit valita myös toisen tekoälysovelluksen.

### 3.6 Rajoitukset ja stop

**Rajat** eivät koskaan esiinny pelissä; **verhot** tapahtuvat vain kuvan ulkopuolella. Ne asetat kohdassa **Asetukset**.

Kirjoita milloin tahansa *[stop]*: pelinjohtaja jättää sen sisällön pois ja lisää sen rajoihisi.

### 3.7 Kuvat

Pelinjohtaja voi teettää kuvia paikoista, tehtävistä ja ihmisistä **Kuvat**-asetuksen mukaan sekä hahmosi muotokuvan, kun pyydät. Tekoälysovelluksesi tekee ne sinun tilauksellasi. Jos valitset kohdassa **Kuka tekee ne** jonkin toisen, esimerkiksi ElevenLabsin, kuvat tekee se ja ne menevät siellä olevan tilauksesi piikkiin. Jos kuvia ei ilmesty, **Asetukset** kertoo, pystyykö tämä tietokone tekemään niitä.

Voit myös antaa hahmollesi tai maailman sivulle oman kuvasi, suoraan sivulta.

### 3.8 Komennot keskustelussa

Kirjoita `/` kentän alkuun: keskustelu listaa komentonsa. Valitse yksi nuolilla ja Enterillä tai Tabilla, tai jatka kirjoittamista.

- `/roll 2d6+3`: heitä noppia huvikseen; heitoilla ei ole mitään merkitystä.
- `/ooc sanat`: sano jotain pelin ulkopuolelta. Pelkkä `/ooc` painaa katkoviivakuplaa.
- `/save nimi`: tallenna peli nyt; nimi on valinnainen.
- `/load`: avaa tallennukset, jotta voit palata johonkin niistä.
- `/new`: aloita uusi keskustelu sen jälkeen, kun pelinjohtaja on kirjoittanut muistiin, mikä on kesken.
- `/sheet`, `/map`, `/journal`, `/notes`: avaa kyseinen sivu.
- `/help`: avaa tämä oppaan osa.

`/me` sanojesi edessä ei muuta mitään: se, mitä kirjoitat, on jo hahmosi sanomaa. Komennot eivät koskaan päädy pelinjohtajalle. Myöskään `/`-alkuista sanaa, jota keskustelu ei tunne, ei lähetetä.

---

## 4. Hallintanäkymä <!-- icon: party -->

Ikkuna, jossa näet pelisi. Se näyttää vain sen, minkä hahmosi tietää.

- **Roolipeli**: keskustelu pelinjohtajan kanssa, kun se ei ole sivun vieressä.
- **Seurue**: oma hahmolomakkeesi, seuralaistesi lomakkeet ja heitot.
- **Kohtaus**: missä olet, ketkä ovat paikalla ja kartta; taistelussa vuorot.
- **Päiväkirja**: tehtävät, tarina kirjana, menneet istunnot (keskustelusi pelinjohtajan kanssa sellaisina kuin näit ne pelatessasi), seuralaistesi päiväkirjat ja muistiinpanosi.
- **Maailma**: maailmankartta, se mitä hahmosi tietää, löydetyt asiakirjat ja kalenteri.
- **Pakat**: ilmestyy, kun peliin tulee korttipakka. Pelit ja ennustukset pelataan täällä: kun pelinjohtaja pyytää, kosketat kortteja. Kun peliä ei ole käynnissä, voit sekoittaa ja nostaa huvikseen. Pakalle voit piirtauttaa uuden kääntöpuolen tai antaa oman.
- **Tallennukset**: takaisin palaaminen ja alusta aloittaminen.
- **Asetukset**: miten pelaat ja miltä sivu näyttää.
- **Paketit**: pelijärjestelmä, laajennukset, omat käsikirjasi ja päivitykset: kun uusi RPG Engine on ilmestynyt, se kerrotaan täällä.

**Maailma**-kartalla kaupunki näkyy kaukaa symbolina: lähennä, niin se avautuu kaupunginosiksi, kaduiksi ja kortteleiksi, joiden sisällä ovat paikat. Näet vain ne kadut ja paikat, jotka hahmosi tuntee: kadut sieltä, missä olet käynyt, ja koko kaupungin, kun löydät sen kartan.

Jos sivu kertoo, ettei yhteyttä ole, paina **Avaa kampanja uudelleen**.

Jos haluat pelata puhelimella, tabletilla tai toisella tietokoneella kotona: ota kohdassa **Asetukset**, **Kojelauta**, käyttöön **Puhelinyhteys** ja kohdista laitteen kamera koodiin. Laitteen pitää olla samassa Wi-Fi-verkossa kuin tietokone. Tämä tehdään vain kerran: laite pysyy paritettuna, ja sivun voi tallentaa kirjanmerkkeihin. Tämän jälkeen yhteys avautuu itsestään jokaisessa pelissä, kunnes sen sammuttaa. **Unohda laitteet** poistaa kaikkien laitteiden parituksen. Windows voi kysyä, saako Node.js käyttää verkkoa: salli se yksityisissä verkoissa ja aseta Wi-Fi yksityiseksi verkoksi. Peli kulkee salaamattomana: käytä sitä vain luotettavassa verkossa, kuten kotonasi, ei koskaan julkisessa, hotellin tai työpaikan Wi-Fi-verkossa. Peli päättyy tietokoneen viimeisen ikkunan mukana. Jos reititin antaa tietokoneelle uuden osoitteen, kirjanmerkki ei enää avaa peliä: kohdista koodiin uudelleen.

**Teema** muuttaa sivun ulkoasua. Lisää teema kohdassa **Paketit** ja valitse se kohdassa **Asetukset**, **Kojelauta**, **Teema**. Jos haluat tehdä oman teeman, kirjoita päätteessä `rpg package new "My theme"` kansiossa, johon haluat sen: komento luo teeman kansion ja sivun, joka kertoo loput. Kojelauta näyttää jokaisen muutoksen, kun tallennat sen.

Jos teema tekee sivusta vaikealukuisen, lisää sivun osoitteen loppuun `#/settings/page` ja valitse kohdasta **Teema** toinen.

---

## 5. Säännöt, käsikirjat ja laajennukset <!-- icon: dice -->

**Pelijärjestelmä** on yhden pelin tiedot: hahmolomake, otukset, esineet, loitsut ja säännöt. RPG Engine laskee hahmolomakkeen luvut. Pelinjohtaja lukee, miten sääntöä sovelletaan, ja päättää siitä, kuten pöydän ääressä.

**Fifth edition** sisältää System Reference Document 5.1:n vapaat säännöt. Voit pelata myös omistamasi kirjan sisältöä: pelinjohtaja kirjoittaa sen kampanjaasi.

**Omat käsikirjasi**: kerro pelinjohtajalle, missä ne ovat, tai lisää niiden kansio kohdassa **Paketit**. Pelinjohtaja hakee säännöt niistä ja mainitsee kirjan ja sivun. RPG Engine ei koskaan muuta käsikirjoja eikä kopioi niitä kampanjaan.

**Kotisäännöt**: pyydä pelinjohtajaa, *[House rule: a natural 1 on an attack means you drop your weapon.]* Pelinjohtaja muistaa säännön. Kerran tehty ratkaisu pätee myös seuraavalla kerralla.

**Laajennukset** tuovat peliin jotain lisää, esimerkiksi sään. Valitse ne kampanjaa luodessasi kohdassa **Lisää peliin jotakin** tai myöhemmin kohdassa **Paketit**, tai pyydä pelinjohtajaa.

---

## 6. Oma seikkailusi <!-- icon: world -->

Jos kirjoitettua maailmaa ei ole, pelinjohtaja rakentaa sellaisen lähtökohtasi pohjalta ja pitää sen tallessa.

Jos haluat pelata valmiiksi kirjoitetun seikkailun, paina **Uusi kampanja** ja sitten **Valmiiksi kirjoitettu seikkailu**: valitse jokin GitHubissa julkaistuista tai anna seikkailun linkki tai `.zip`-tiedosto. Näet, mikä seikkailu on ja mitä se asentaa. Sitä, minkä seikkailu jo määrää, kuten pelijärjestelmää, ei kysytä. Voit pelata sen toisella kielellä: pelinjohtaja puhuu sinun kieltäsi, ja seikkailun nimet pysyvät kirjoitusasussaan. Kohdassa **Tekijä suosittelee** voit ottaa käyttöön laajennukset, joiden kanssa seikkailu on parempi. Jokaisesta kerrotaan, mitä se tekee ja mitä on hyvä tietää ensin, ja se on valmiiksi säädetty. Jos jätät laajennuksen pois, löydät sen myöhemmin kohdasta **Paketit**.

Jos haluat pelata seikkailun tai omistamasi kirjan, liitä sen tiedosto keskusteluun klemmarilla ja pyydä: *[OOC: Tuo tämä seikkailu kampanjaksemme. Älä kerro minulle mitään, mitä siinä on.]* Tai kirjoita sen polku, esimerkiksi `D:\Books\adventure.pdf`: kampanjan ulkopuolista tiedostoa luetaan vasta, kun olet sanonut kyllä. Se luetaan parhaiten tekstinä, EPUB-, Word- tai PDF-tiedostona, jonka teksti on valittavissa.

Koko asiakirja lähtee sen tekoälyn yritykselle, joka sen lukee. Kampanja pelataan vain kerran: jos haluat pelata saman seikkailun uudelleen, luo uusi kampanja.

### 6.1 Seikkailun kirjoittaminen

Voit myös kirjoittaa seikkailun itse tai muiden pelattavaksi, ja tekoäly toimii **kanssakirjoittajanasi**. Paina **Luo seikkailu**, anna sille **Nimi**, **Kieli** ja **Pelijärjestelmä** ja paina **Luo**. Seikkailu tallentuu `RPG Engine` -kansion sisällä olevaan `Adventures`-kansioon, ja RPG Enginen ikkuna luettelee sen kohdassa **Kirjoitettavat seikkailut**.

Täällä ei pelata mitään: kanssakirjoittaja tietää kaikki salaisuudet ja puhuu niistä avoimesti. Avaa keskustelu ja paina **Aloita**. Ensin sovitte työtavasta: kuinka paljon kumpikin kirjoittaa ja mitä luette ennen kuin mikään kirjataan mukaan. Sen jälkeen kanssakirjoittaja ehdottaa, odottaa sinun kyllääsi, kirjoittaa ja kertoo, mitä kirjoitti ja minne. Liitä muistiinpanosi, kartat tai vaikka kokonainen kansio klemmarilla: kanssakirjoittaja lukee ne ja kysyy, mihin niitä tarvitaan.

**Seikkailu**-sivu on asiakirja sille, joka seikkailua johtaa: sen luvut, henkilöt ja ryhmittymät sekä salaisuudet. Se kasvaa kirjoittaessasi ja kertoo, mitä vielä **tarvitaan vientiin**. Paina rivin vieressä **Kysy kanssakirjoittajalta**, niin kanssakirjoittaja täyttää aukon.

Kun mitään ei puutu, pyydä kanssakirjoittajaa viemään seikkailu tai paina **Vie…** kohdassa **Paketit**: saat `.zip`-tiedoston, jonka voit säilyttää tai antaa muille. Jos haluat pelata sen, luo sillä **Uusi kampanja** ja valitse `.zip`-tiedosto.

Jos haluat seikkailun paperille, paina **Tulosta…** kohdan **Vie…** vieressä: seikkailu avautuu kirjana, jossa on sisällysluettelo, kartat, käytetyn pelijärjestelmän arvot ja lopussa pelaajille annettavat monisteet, kussakin kartta tai kirje, ilman salaisuuksia. Valitse paperi ja monisteet, ja tulosta kirja tai tallenna se PDF-tiedostona. Myös keskeneräisen seikkailun voi tulostaa sellaisena kuin se on.

---

## 7. Tietosi <!-- icon: lock -->

- Kampanja on kansio. Siinä ovat kampanjan salaisuudet ja myös keskustelusi pelinjohtajan kanssa: sinun ei koskaan tarvitse avata sitä.
- RPG Engine lukee ja kirjoittaa vain tässä kansiossa. Käsikirjojasi se vain lukee. Kaikkea muuta kampanjan ulkopuolella se käyttää vasta, kun olet sanonut kyllä tietokoneesi ikkunassa.
- Kojelaudan keskustelussa pelinjohtaja ei avaa tiedostojasi omin päin.
- Kirjoittamasi menee sille yritykselle, jonka malli pelaa pelinjohtajaa, tilisi ehtojen mukaisesti. Paikallisella mallilla se pysyy tietokoneellasi.
- Pelijärjestelmä tai laajennus, joka ei ole meidän, on koodia, joka toimii tietokoneellasi. Se tulee käyttöön vain, kun olet sanonut kyllä. Sano kyllä vain tekijöille, joihin luotat.
- Kohdassa **Asetukset** oleva **Yhdistä GitHub** tallentaa kampanjasta kopion yksityiseen varastoosi ja kirjaa muutokset puolestasi. Päästä keskustelusi mukaan vain, jos varasto pysyy yksityisenä.
- Kun **Puhelinyhteys** on päällä, peli kulkee salaamattomana tietokoneelta puhelimeen kotiverkkosi kautta, ilman ulkopuolista palvelua. Kuka tahansa samassa verkossa voisi lukea sen.
- Oikean kaupungin kohdalla kartan lähettävät palvelut näkevät IP-osoitteesi ja hakemasi paikan: haussa OpenStreetMapin palvelu ja katujen osalta Protomaps Cloudflaren kautta tai, jos se ei vastaa, Source Cooperative, kerran kaupunkia kohden. Sen, mitä hakupalvelua käytetään, RPG Engine kysyy projektin sivustolta GitHubissa enintään kerran päivässä: sivusto näkee IP-osoitteesi eikä mitään muuta. Omalla osoitteella tai tiedostolla vain se yksi.
- Säälaajennus voi näyttää paikkakunnan todellisen sään. Se on pois päältä, kunnes valitset sen kohdassa **Asetukset**: silloin Open-Meteo näkee IP-osoitteesi ja kyseisen paikkakunnan. Sen palvelu on maksuton vain ei-kaupalliseen käyttöön.
