<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: ghidul complet

**RPG Engine** îți permite să joci un joc de rol de masă cu o **IA în rolul de maestru de joc**. Joci în **tabloul de bord**, o fereastră pe calculatorul tău cu fișa ta, zarurile, hărțile, jurnalul și **chatul** cu maestrul de joc.

Acest ghid îți spune cum să joci. Pagina își explică singură butoanele: oprește cursorul pe unul ca să vezi ce face.

## Pornire rapidă <!-- icon: send -->

1. Instalează **Node.js** de pe [nodejs.org](https://nodejs.org) (versiunea LTS).
2. Deschide un terminal nou și scrie `npm install -g rpg-engine`. Dacă Windows spune că rularea scripturilor este dezactivată, scrie `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, răspunde da și încearcă din nou.
3. Scrie `rpg open`: se pune pictograma RPG Engine pe desktop ([2.2](#22-installing)). De atunci pornești RPG Engine din pictogramă.
4. Apasă **Campanie nouă**, alege **O poveste nouă**, dă-i un nume și apasă **Creează** ([2.3](#23-a-new-campaign)).
5. În chat, alege aplicația ta de AI și modelul ei ([2.4](#24-connect-your-ai)): Claude Code are nevoie de un abonament Claude cu plată, Codex de un cont ChatGPT, gratuit sau cu plată. Apasă **Deschide chatul**, apoi **Începe**.

Primul răspuns poate dura câteva minute. Apoi maestrul de joc te întreabă cum vrei să joci, iar voi doi creați personajul împreună.

## 1. Ce este RPG Engine <!-- icon: about -->

| Cine | Ce face |
|---|---|
| **Tu** | Îți joci personajul: ce face, ce spune și ce încearcă. |
| **Maestrul de joc** (AI-ul) | Spune povestea, joacă pe toți ceilalți, hotărăște ce se întâmplă, cere aruncări. |
| **RPG Engine** | Ține lumea în fișiere, aruncă zarurile, numără punctele de viață, banii, timpul și distanțele, păstrează secretele până le descoperi. |

Lumea rămâne aceeași de la o seară la alta, chiar și într-un chat nou, chiar și cu o altă IA:

- **Ce s-a spus rămâne adevărat.** Un răufăcător mort rămâne mort.
- **Zarurile sunt adevărate.** Maestrul de joc nu le poate schimba, în afară de dificultatea cea mai ușoară.
- **Secretele rămân secrete.** Maestrul de joc nu-ți spune niciodată ce nu știe personajul tău.
- **Lumea se mișcă.** Amenințările înaintează cât timp te odihnești sau călătorești.
- **O campanie este un folder** pe calculatorul tău: te poți opri oricând, poți continua mai târziu.

Un joc vine sub forma unui sistem de joc: azi al nostru este **a cincea ediție**, din System Reference Document 5.1, gratuit. Fără unul, joci liber, o poveste fără cifre.

---

## 2. Primii pași <!-- icon: path -->

### 2.1 Ce îți trebuie

- Un calculator cu Windows, macOS sau Linux.
- **Node.js 24** sau mai nou, de pe [nodejs.org](https://nodejs.org).
- Un **terminal**, doar pentru instalare: pe Windows, Terminal sau PowerShell; pe macOS, Terminal.
- O **aplicație de AI** pentru maestrul de joc, cu contul tău propriu ([2.4](#24-connect-your-ai)).

### 2.2 Instalare

```text
npm install -g rpg-engine
rpg open
```

Prima linie instalează RPG Engine. Dacă npm se oferă să se actualizeze singur, poți ignora oferta.

`rpg open` deschide fereastra RPG Engine. Prima dată, pune și o pictogramă pe desktop și în meniu: de atunci pornești din pictogramă. Ca s-o ștergi, scrie `rpg icon --remove`.

Dacă instalarea eșuează, verifică dacă `node --version` arată 24 sau mai mult. Dacă Windows spune că rularea scripturilor este dezactivată, scrie `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` și răspunde da. Pe Windows, ține RPG Engine și campaniile tale în afara căilor care conțin `&`.

### 2.3 O campanie nouă

Apasă **Campanie nouă** și alege **O poveste nouă** sau **O aventură deja scrisă** ([6](#6-your-own-adventure)). Completează **Nume**, **Limbă** și **Sistem de joc**. Restul îl faci împreună cu maestrul de joc. Apasă **Creează**: campania se deschide într-o fereastră proprie.

Maestrul de joc și tabloul de bord vorbesc în limba campaniei. Textul regulilor din a cincea ediție este în engleză, franceză, germană, italiană și spaniolă; într-o altă limbă, maestrul de joc ți-l spune în limba ta.

Campania este un folder cu numele ei, în folderul `RPG Engine` din folderul tău de utilizator. Data viitoare, dă clic pe cartonașul ei.

### 2.4 Conectarea AI-ului

Maestrul de joc rulează într-o **aplicație de AI** de pe calculatorul tău, cu contul tău. Tu nu o deschizi niciodată: RPG Engine o pornește, iar tu joci în pagina ei. Un chat web, precum claude.ai sau ChatGPT, nu ajunge: maestrul de joc trebuie să poată accesa fișierele campaniei.

- **Claude Code**: un abonament Claude cu plată (Pro sau superior).
- **Codex**: un cont ChatGPT, gratuit sau cu plată.
- **OpenCode**: fără cont; câteva modele gratuite pentru o perioadă limitată, sau cele ale furnizorului tău, inclusiv cele locale.
- **Antigravity**: un cont Google; utilizarea gratuită are limite săptămânale.

În chat, alege aplicația, **Model** și **Gândirea maestrului de joc**. Dacă aplicația lipsește sau nu ești conectat, un buton o instalează, te conectează sau deschide site-ul ei. RPG Engine nu îți vede niciodată parola.

O seară de joc este un chat lung: cu cele mai mici abonamente poți atinge limita înainte să se termine seara. Joacă cu cel mai mare model pe care îl ai: unul mic poate fi convins mai ușor să dezvăluie secrete.

Jucăm și testăm RPG Engine cel mai mult cu **Claude Code**. Antigravity este **în probă**: poate ieși din joc, iar chaturile tale rămân într-o memorie pe care nu o poți opri. Ce scrii acolo ajunge la Google, care poate pune oameni să citească. RPG Engine nu este un produs Google.

Mai multe dintre modelele gratuite din OpenCode pot folosi ce scrii ca să se îmbunătățească, iar unele chiar păstrează textele: nu scrie nimic personal acolo. [Pagina OpenCode](https://opencode.ai/docs/zen/) spune care sunt acestea.

### 2.5 Primul chat

Apasă **Deschide chatul**, apoi **Începe**. Primul răspuns poate dura câteva minute. Apoi o campanie nouă trece prin trei etape:

1. **Setări**: maestrul de joc te întreabă cum vrei să joci, câteva întrebări odată: cât de grea e lumea, dacă poți muri, când te poți întoarce la o salvare. Scrie *Decizi tu* ca să aleagă el. Totul poate fi schimbat mai târziu.
2. **Sesiunea zero**: îți creezi personajul împreună cu maestrul de joc, ca la o masă de joc. RPG Engine face socotelile fișei. Dacă ai deja un personaj, atașează fișa lui în chat cu agrafa sau lipește-o.
3. **Joc**: maestrul de joc pune prima scenă.

---

## 3. Cum se joacă <!-- icon: chat -->

### 3.1 Dialogul cu maestrul de joc

Scrie ce face sau ce spune personajul tău:

> Îl întreb pe hangiu cine a mai trecut pe aici în seara asta.

Tu spui ce încerci, iar maestrul de joc spune ce se întâmplă. Maestrul de joc nu decide niciodată pentru personajul tău.

Ca să ieși din poveste, apasă bula punctată de lângă câmpul de text înainte să scrii sau scrie `[OOC: …]` (out of character): *[OOC: Cum funcționează imobilizarea?]* Îl poți întreba pe maestrul de joc despre reguli sau despre cum funcționează tabloul de bord.

**Personajele care contează** vorbesc pentru ele însele. Fiecare știe doar ce știe și ce a auzit cât a fost de față; poate să te refuze, să mintă sau să păstreze un secret. În **Setări** alegi dacă se întâmplă în momentele care contează sau la fiecare replică.

Când maestrul de joc te întreabă ceva, răspunde cu butoanele lui sau cu cuvintele tale. Poți acționa și din fișă: dă clic pe o armă, o vrajă sau un obiect și alege ce faci.

**Ordine permanente**: spune-le însoțitorilor tăi ceva care să dureze, de exemplu *De acum încolo, lăsați mereu pe cineva în viață*. Maestrul de joc ține minte asta până când o anulezi.

**Inelul** de sub câmpul de text, lângă model, arată cât din chat are maestrul de joc în față. Dincolo de el, maestrul de joc rezumă chatul și merge mai departe. Când chatul este aproape plin, pagina îți propune un chat nou, iar maestrul de joc o ia de la capăt, pornind de la campanie.

### 3.2 Aruncări

Maestrul de joc cere o aruncare doar când rezultatul este incert și contează. Un banner arată aruncarea: dă clic pe el și zarurile cad.

Zarurile sunt ale RPG Engine, nu ale maestrului de joc. Poți întreba oricând *[A fost reală aruncarea aceea?]*: chiar și pentru o aruncare secretă, maestrul de joc poate dovedi că a fost făcută înainte să întrebi.

Cu setarea **Zaruri** pe fizice, aruncă-ți propriile zaruri și scrie rezultatul: *[Am aruncat 14.]* Aruncările pe care le faci de plăcere, din fișă sau cu **Aruncare liberă**, nu contează niciodată.

### 3.3 Scene, lupte și călătorii

Povestea se desfășoară în **scene**: o luptă, o conversație, o călătorie, un popas. La sfârșitul fiecărei scene jocul se salvează singur, iar scena intră în jurnalul tău.

Într-o luptă, maestrul de joc joacă fiecare tură care nu este a ta și se oprește când trebuie să decizi.

Spune încotro mergi, *Pornim pe drumul spre nord, către Rocca*: RPG Engine calculează distanța și zilele și se oprește dacă se întâmplă ceva pe drum. Între timp, planurile răufăcătorilor merg mai departe, iar tu le vezi semnele.

### 3.4 Salvări

RPG Engine salvează campania la sfârșitul fiecărei scene. Setarea **Salvări** decide când te poți întoarce:

- **moarte permanentă**: niciodată.
- **punct de control**: la ultima salvare, doar când personajul tău moare.
- **liber**: la orice salvare, iar tu poți salva când vrei.

În toate modurile poți începe de la capăt, în chat sau în **Salvări**.

După ce te-ai întors, chatul din tabloul de bord deschide singur unul nou, pentru că cel vechi își amintește ce a fost anulat, iar maestrul de joc o ia de la salvare. Dacă niciun chat nu este deschis, următorul pe care îl deschizi pornește de acolo.

### 3.5 Oprirea și reluarea

Oprește-te oricând vrei: totul este deja salvat. Închide fereastra tabloului de bord, iar la scurt timp jocul se oprește. Nu se pierde nimic.

Ca să revii, deschide RPG Engine din pictogramă și dă clic pe campania ta. Apasă **Reia chatul** și scrie-i maestrului de joc: povestea continuă de unde ați rămas. Data viitoare poți alege și altă aplicație de AI.

### 3.6 Limite și oprire

**Liniile** nu apar niciodată în joc; **vălurile** se petrec doar în afara scenei. Le stabilești în **Setări**.

În orice moment scrie *[stop]*: maestrul de joc renunță la acel conținut și îl adaugă la liniile tale.

### 3.7 Imagini

Maestrul de joc poate cere imagini cu locuri, misiuni și persoane, după cum hotărăște setarea **Imagini**, plus un portret al personajului tău când îl ceri. Aplicația ta de AI le creează, în abonamentul tău. Sau, dacă alegi altă variantă la **Cine le creează**, de exemplu ElevenLabs, atunci aceasta le creează, în abonamentul tău de acolo. Dacă nu apare nicio imagine, **Setări** arată dacă acest calculator le poate genera.

Poți oricând să dai personajului tău sau unei pagini din lume o imagine a ta, chiar din pagină.

### 3.8 Comenzi în chat

Scrie `/` la începutul câmpului de text: chatul listează comenzile lui. Alege una cu săgețile și Enter sau Tab, ori continuă să scrii.

- `/roll 2d6+3`: aruncă zaruri de plăcere; nu contează deloc.
- `/ooc cuvinte`: spune ceva în afara jocului. `/ooc` singur apasă bula punctată.
- `/save nume`: salvează jocul acum; numele este opțional.
- `/load`: deschide salvările, ca să te întorci la una.
- `/new`: începe un chat nou, după ce maestrul de joc notează ce a rămas deschis.
- `/sheet`, `/map`, `/journal`, `/notes`: deschide pagina respectivă.
- `/help`: deschide această parte a ghidului.

`/me` înaintea cuvintelor tale nu schimbă nimic: ce scrii este deja al personajului tău. Comenzile nu ajung niciodată la maestrul de joc; un cuvânt cu `/` pe care chatul nu îl cunoaște nu este trimis nici el.

---

## 4. Tabloul de comandă <!-- icon: party -->

Fereastra în care îți vezi jocul. Arată doar ce știe personajul tău.

- **Joc de rol**: chatul cu maestrul de joc, când nu este lângă pagină.
- **Grup**: fișa ta, fișele însoțitorilor tăi și aruncările.
- **Scenă**: unde te afli, cine este de față și harta; într-o luptă, turele.
- **Jurnal**: misiuni, povestea ca o carte, sesiunile trecute (chaturile tale cu maestrul de joc, așa cum le-ai văzut în joc), jurnalele însoțitorilor tăi și notițele tale.
- **Lume**: harta lumii, ce știe personajul tău, documentele găsite și calendarul.
- **Pachete**: apar când în joc apare un pachet de cărți. Aici se joacă jocurile și se fac citirile: când îți cere maestrul de joc, atingi cărțile. Dacă nu e niciun joc în desfășurare, amestecă și trage cărți de distracție. Pe pachet poți desena din nou spatele cărților sau poți pune unul al tău.
- **Salvări**: întoarcerea în timp și începutul de la capăt.
- **Setări**: cum joci și cum arată pagina.
- **Pachete**: sistemul de joc, extensiile, manualele tale și actualizările: când apare un RPG Engine nou, o spune aici.

Pe harta din **Lume**, un oraș apare de departe ca un simbol: mărește imaginea și se deschide în cartierele, străzile și cvartalele lui, cu locurile dinăuntru. Vezi doar străzile și locurile pe care le știe personajul tău: străzile de lângă locurile pe unde ai trecut și tot orașul, după ce găsești harta lui.

Dacă pagina spune că nu este conectată, apasă **Redeschide campania**.

Ca să joci de pe telefon, de pe o tabletă sau de pe alt calculator, acasă: în **Setări**, la **Tablou de bord**, pornește **Acces de pe telefon** și încadrează codul cu dispozitivul, în aceeași rețea Wi-Fi cu calculatorul. Faci asta o singură dată: dispozitivul rămâne asociat, iar pagina o poți păstra printre favorite. De atunci, accesul se deschide singur la fiecare joc, până îl oprești; **Uită dispozitivele** le dezasociază pe toate. Windows te poate întreba dacă Node.js are voie să folosească rețeaua: permite-i accesul în rețelele private și setează rețeaua Wi-Fi ca rețea privată. Jocul circulă necriptat: folosește-l doar într-o rețea de încredere, precum cea de acasă; niciodată într-un Wi-Fi public, de hotel sau de birou. Jocul se încheie odată cu ultima fereastră a calculatorului. Dacă routerul îi dă calculatorului altă adresă, favorita nu mai deschide jocul: încadrează din nou codul.

O **Temă** schimbă cum arată pagina. Adaug-o în **Pachete**, apoi alege-o în **Setări**, la **Tablou de bord**, la **Temă**. Ca să îți faci propria temă, scrie `rpg package new "Tema mea"` într-un terminal, din folderul în care o vrei: se creează folderul temei, cu o pagină care explică restul, iar tabloul de bord arată fiecare schimbare pe măsură ce o salvezi.

Dacă o temă face pagina greu de citit, adaugă `#/settings/page` la sfârșitul adresei ei și alege altă temă la **Temă**.

---

## 5. Reguli, manuale și extensii <!-- icon: dice -->

Un **Sistem de joc** reunește datele unui joc: fișa, creaturile, obiectele, vrăjile și regulile. RPG Engine calculează fișa; cum se aplică o regulă, citește și hotărăște maestrul de joc, ca la o masă de joc.

**A cincea ediție** conține regulile gratuite din System Reference Document 5.1. Poți juca și conținut dintr-o carte pe care o deții: maestrul de joc îl scrie în campania ta.

**Manualele tale**: spune-i maestrului de joc unde se află sau adaugă folderul lor în **Pachete**. Maestrul de joc caută regulile în ele și citează cartea și pagina. RPG Engine nu le modifică niciodată și nu le copiază în campanie.

**Reguli de casă**: cere-i maestrului de joc, *[House rule: un 1 natural la atac înseamnă că scapi arma.]* Maestrul de joc păstrează regula. O decizie luată o dată rămâne valabilă și data viitoare.

**Extensiile** adaugă ceva jocului, cum ar fi vremea. Alege-le când creezi o campanie, la **Adaugă ceva jocului**, sau mai târziu în **Pachete**, ori cere-le maestrului de joc.

---

## 6. Aventura ta <!-- icon: world -->

Dacă nu ai o lume scrisă, maestrul de joc construiește una pornind de la premisa ta și o ține minte.

Ca să joci o aventură deja scrisă, apasă **Campanie nouă**, apoi **O aventură deja scrisă**: alege una dintre cele publicate pe GitHub sau dă linkul ei ori fișierul ei `.zip`. Vezi ce este și ce instalează. Ce stabilește ea deja, cum ar fi sistemul de joc, nu ți se mai cere. O poți juca în altă limbă: maestrul de joc vorbește limba ta, iar numele din aventură rămân așa cum sunt scrise. La **Autorul recomandă** poți activa extensiile cu care aventura merge mai bine. Fiecare spune ce face și ce să știi înainte și vine gata configurată. Dacă le lași dezactivate, le găsești mai târziu în **Pachete**.

Ca să joci o aventură sau o carte pe care o deții, atașează fișierul ei în chat cu agrafa și cere: *[Import this adventure as our campaign. Don't tell me anything that's in it.]* Sau scrie calea fișierului, de exemplu `D:\Books\adventure.pdf`: un fișier din afara campaniei este citit doar după ce spui da. Se citește cel mai bine ca text, EPUB, Word sau PDF cu text selectabil.

Întregul document ajunge la compania AI-ului care îl citește. O campanie se joacă o singură dată: ca să joci din nou aceeași aventură, creează o campanie nouă.

### 6.1 Scrierea unei aventuri

Poți să scrii și o aventură, pentru tine sau pentru alții, cu o AI drept **coautor**. Apasă **Creează o aventură**, dă-i un **Nume**, o **Limbă** și un **Sistem de joc**, apoi apasă **Creează**. Aventura ajunge în dosarul `Adventures` din `RPG Engine`, iar fereastra RPG Engine o listează la **Aventuri în scriere**.

Aici nu se joacă nimic: coautorul cunoaște toate secretele și vorbește despre ele pe față. Deschide chatul și apasă **Începe**. Mai întâi vă înțelegeți cum lucrați: cât scrie fiecare și ce citești înainte ca ceva să fie trecut în aventură. Apoi coautorul face o propunere, așteaptă să spui da, scrie și îți spune ce a scris și unde. Atașează cu agrafa notițele tale, hărțile tale sau un dosar întreg: coautorul le citește și te întreabă la ce folosesc.

Pagina **Aventură** este documentul pentru cine va conduce jocul: capitolele, personajele și facțiunile, secretele aventurii. Crește pe măsură ce scrii și arată ce mai este **Necesar pentru export**. Apasă **Întreabă coautorul** lângă un rând, ca să completeze acel gol.

Când nu mai lipsește nimic, cere-i coautorului să exporte aventura sau apasă **Exportă…** în **Pachete**: primești un `.zip` pe care îl păstrezi sau îl dai altora. Ca să o joci, începe o **Campanie nouă** cu ea și alege fișierul `.zip`.

Ca să ai aventura pe hârtie, apasă **Tipărește…** lângă **Exportă…**: se deschide ca o carte, cu cuprinsul, hărțile ei, cifrele sistemului de joc pe care îl folosește și, la sfârșit, foile de dat jucătorilor, câte o hartă sau o scrisoare, fără secrete. Alege hârtia și foile, apoi tipărește aventura sau salveaz-o ca PDF. Se poate tipări și o aventură încă nefinalizată, cu ce are până acum.

---

## 7. Datele tale <!-- icon: lock -->

- O campanie este un folder. În el se află secretele campaniei, precum și conversațiile tale cu maestrul de joc: nu trebuie să îl deschizi niciodată.
- RPG Engine citește și scrie doar în acel folder. Manualele tale le citește doar; orice altceva din afara campaniei, doar după ce spui da, într-o fereastră a calculatorului tău.
- În chatul din tabloul de bord, maestrul de joc nu deschide niciun fișier de-al tău din proprie inițiativă.
- Ce scrii ajunge la compania al cărei model joacă rolul maestrului de joc, conform termenilor contului tău. Cu un model local, rămâne pe calculatorul tău.
- Un sistem de joc sau o extensie care nu e de la noi este cod care rulează pe calculatorul tău: vine doar cu acordul tău. Spune da doar autorilor în care ai încredere.
- Opțiunea **Conectează GitHub**, din **Setări**, păstrează o copie a campaniei într-un depozit privat al tău și face commit în locul tău. Include conversațiile tale doar cât timp depozitul rămâne privat.
- Cu **Acces de pe telefon** activat, jocul circulă necriptat de la calculator la telefon, prin rețeaua ta de acasă, fără niciun serviciu extern: oricine se află în rețeaua respectivă l-ar putea citi.
- Pentru un oraș real, serviciile care trimit harta lui văd adresa ta IP și locul pe care îl cauți: cel de la OpenStreetMap pentru căutare; cel de la Protomaps, prin Cloudflare, sau, dacă acesta nu răspunde, cel de la Source Cooperative, pentru străzi, o dată pe oraș. Ce serviciu de căutare să folosească, RPG Engine întreabă site-ul proiectului de pe GitHub, cel mult o dată pe zi: acesta vede adresa ta IP și nimic altceva. Dacă folosești propria adresă sau propriul fișier, doar serviciul respectiv.
- Extensia pentru vreme poate arăta vremea reală dintr-un oraș. Este dezactivată până când o alegi în **Setări**: atunci Open-Meteo vede adresa ta IP și acel oraș. Serviciul Open-Meteo este gratuit doar pentru uz necomercial.
