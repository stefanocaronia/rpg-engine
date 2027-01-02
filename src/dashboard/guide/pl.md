<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: pełny przewodnik

**RPG Engine** pozwala grać w tradycyjną grę fabularną z **AI w roli Mistrza Gry**. Grasz na **Pulpicie**, czyli w oknie na komputerze, z kartą postaci, kośćmi, mapami, dziennikiem i **czatem** z Mistrzem Gry.

Ten przewodnik mówi, jak grać. Strona sama objaśnia swoje przyciski: najedź wskaźnikiem na przycisk, żeby zobaczyć, co robi.

## Szybki start <!-- icon: send -->

1. Zainstaluj **Node.js** ze strony [nodejs.org](https://nodejs.org) (wersja LTS).
2. Otwórz nowy terminal i wpisz `npm install -g rpg-engine`. Jeśli Windows odpowie, że uruchamianie skryptów jest wyłączone, wpisz `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, odpowiedz tak i spróbuj ponownie.
3. Wpisz `rpg open`: na pulpicie komputera pojawi się ikona RPG Engine ([2.2](#22-installing)). Odtąd uruchamiasz RPG Engine z ikony.
4. Naciśnij **Nowa kampania**, wybierz **Nowa historia**, nadaj jej nazwę i naciśnij **Utwórz** ([2.3](#23-a-new-campaign)).
5. W czacie wybierz swoją aplikację AI i jej model ([2.4](#24-connect-your-ai)): Claude Code wymaga płatnego planu Claude, Codex konta ChatGPT, darmowego lub płatnego. Naciśnij **Otwórz czat**, a potem **Zaczynamy**.

Pierwsza odpowiedź może potrwać kilka minut. Potem Mistrz Gry zapyta, jak chcesz grać, i razem stworzycie Twoją postać.

## 1. Czym jest RPG Engine <!-- icon: about -->

| Kto | Co robi |
|---|---|
| **Ty** | Grasz swoją postacią: decydujesz, co robi, mówi i próbuje zrobić. |
| **Mistrz Gry** (AI) | Opowiada historię, gra wszystkich pozostałych, decyduje, co się dzieje, i prosi o rzuty. |
| **RPG Engine** | Przechowuje świat w plikach, rzuca kośćmi, liczy punkty życia, pieniądze, czas i odległości oraz strzeże sekretów, dopóki ich nie odkryjesz. |

Dzięki temu świat pozostaje taki sam z wieczoru na wieczór, nawet w nowym czacie, nawet z inną AI:

- **To, co zostało powiedziane, pozostaje prawdą.** Martwy złoczyńca pozostaje martwy.
- **Kości są prawdziwe.** Mistrz Gry nie może ich zmieniać, chyba że na najłatwiejszym poziomie trudności.
- **Sekrety pozostają sekretami.** Mistrz Gry nigdy nie zdradza tego, czego postać nie wie.
- **Świat się porusza.** Zagrożenia narastają, gdy odpoczywacie lub podróżujecie.
- **Kampania to folder** na komputerze: przerywasz, kiedy chcesz, i wracasz później.

Gra występuje jako system gry: obecnie nasz to **piąta edycja**, oparta na darmowym System Reference Document 5.1. Bez systemu gry grasz swobodnie, w historię bez liczb.

---

## 2. Pierwsze kroki <!-- icon: path -->

### 2.1 Co jest potrzebne

- Komputer z Windows, macOS lub Linuksem.
- **Node.js 24** lub nowszy, ze strony [nodejs.org](https://nodejs.org).
- **Terminal**, tylko do instalacji: w Windows Terminal lub PowerShell, w macOS Terminal.
- **Aplikacja AI** dla Mistrza Gry, z Twoim własnym kontem ([2.4](#24-connect-your-ai)).

### 2.2 Instalacja

```text
npm install -g rpg-engine
rpg open
```

Pierwsze polecenie instaluje RPG Engine. Jeśli npm zaproponuje aktualizację samego siebie, możesz ją pominąć.

`rpg open` otwiera okno RPG Engine. Za pierwszym razem dodaje też ikonę na pulpicie komputera i w menu: odtąd uruchamiasz grę z ikony. Aby ją usunąć, wpisz `rpg icon --remove`.

Jeśli instalacja się nie uda, sprawdź, czy `node --version` pokazuje 24 lub więcej. Jeśli Windows odpowie, że uruchamianie skryptów jest wyłączone, wpisz `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` i odpowiedz tak. W Windows trzymaj RPG Engine i swoje kampanie z dala od ścieżek zawierających `&`.

### 2.3 Nowa kampania

Naciśnij **Nowa kampania** i wybierz **Nowa historia** albo **Gotowa przygoda** ([6](#6-your-own-adventure)). Podaj **Nazwę**, **Język** i **System gry**. Resztę Mistrz Gry tworzy razem z Tobą. Naciśnij **Utwórz**: kampania otworzy się w osobnym oknie.

Mistrz Gry i Pulpit mówią w języku kampanii. Tekst zasad piątej edycji jest dostępny po angielsku, francusku, niemiecku, włosku i hiszpańsku. W innym języku Mistrz Gry opowiada go w Twoim.

Kampania to folder o jej nazwie, w folderze `RPG Engine` w Twoim folderze użytkownika. Następnym razem kliknij jej kartę.

### 2.4 Połącz swoją AI

Mistrz Gry działa w **aplikacji AI** na Twoim komputerze, z Twoim kontem. Nigdy nie otwierasz jej samodzielnie: RPG Engine uruchamia ją, a Ty grasz na jej stronie. Zwykły czat w przeglądarce, taki jak claude.ai lub ChatGPT, nie wystarczy: Mistrz Gry musi mieć dostęp do plików kampanii.

- **Claude Code**: płatny plan Claude (Pro lub wyższy).
- **Codex**: konto ChatGPT, darmowe lub płatne.
- **OpenCode**: bez konta; kilka darmowych modeli przez ograniczony czas albo modele Twojego dostawcy, także lokalne.
- **Antigravity**: konto Google; jego darmowe użycie ma tygodniowe limity.

W czacie wybierz aplikację, jej **Model** i **Przemyślenia Mistrza Gry**. Jeśli aplikacji brakuje albo nie jesteś zalogowany(-a), przycisk ją zainstaluje, zaloguje Cię lub otworzy jej stronę. RPG Engine nigdy nie widzi Twojego hasła.

Wieczór gry to długi czat: w najmniejszych planach można dojść do limitu przed końcem wieczoru. Graj z największym modelem, jaki masz: mały łatwiej namówić do ujawnienia sekretów.

Najwięcej gramy i testujemy z **Claude Code**. Antigravity jest **w wersji próbnej**: może wyjść z gry, a Twoje czaty zachowuje w pamięci, której nie da się wyłączyć. To, co tam piszesz, trafia do Google, który może pozwolić ludziom to czytać. RPG Engine nie jest produktem Google.

Kilka darmowych modeli OpenCode może używać tego, co piszesz, do ulepszania samych siebie, a niektóre to przechowują: nie pisz tam niczego osobistego. Które to modele, podaje [strona OpenCode](https://opencode.ai/docs/zen/).

### 2.5 Pierwszy czat

Naciśnij **Otwórz czat**, a potem **Zaczynamy**. Pierwsza odpowiedź może potrwać kilka minut. Potem nowa kampania przechodzi przez trzy etapy:

1. **Ustawienia**: Mistrz Gry pyta, jak chcesz grać, po kilka pytań naraz: jak trudny jest świat, czy postać może zginąć, kiedy można wrócić do zapisu. Napisz *Ty decydujesz*, a Mistrz Gry wybierze. Wszystko można zmienić później.
2. **Sesja zero**: tworzysz postać z Mistrzem Gry, jak przy stole. RPG Engine robi rachunki na karcie postaci. Jeśli masz już postać, załącz jej kartę w czacie za pomocą spinacza albo ją wklej.
3. **Gra**: Mistrz Gry ustawia pierwszą scenę.

---

## 3. Granie <!-- icon: chat -->

### 3.1 Rozmowa z Mistrzem Gry

Pisz, co robi lub mówi Twoja postać:

> Pytam karczmarza, kto jeszcze tu dzisiaj zaglądał.

Ty mówisz, czego próbujesz, a Mistrz Gry mówi, co się dzieje. Mistrz Gry nigdy nie decyduje za Twoją postać.

Żeby wyjść poza opowieść, naciśnij przerywaną bańkę obok pola, zanim zaczniesz pisać, albo wpisz `[OOC: …]` (poza postacią): *[OOC: Jak działa chwyt zapaśniczy?]* Możesz pytać Mistrza Gry o zasady albo o to, jak działa Pulpit.

**Postacie, które się liczą**, mówią własnym głosem. Każda wie tylko to, co sama wie, i to, co słyszy w swojej obecności. Może Ci odmówić, skłamać lub zachować coś w tajemnicy. W **Ustawieniach** wybierasz, czy dzieje się tak w ważnych momentach, czy przy każdej kwestii.

Gdy Mistrz Gry o coś pyta, odpowiedz jego przyciskami lub własnymi słowami. Możesz też działać z karty postaci: kliknij broń, zaklęcie lub przedmiot i wybierz, co chcesz zrobić.

**Stałe rozkazy**: powiedz towarzyszom coś, co ma obowiązywać dłużej, na przykład *Od teraz zawsze zostawiajcie jednego przy życiu*. Mistrz Gry pilnuje tego, dopóki tego nie odwołasz.

**Pierścień** pod polem, obok modelu, pokazuje, ile z czatu Mistrz Gry ma przed sobą. Gdy ta granica zostanie przekroczona, Mistrz Gry streszcza czat i prowadzi grę dalej. Gdy czat jest prawie pełny, strona proponuje nowy czat, a Mistrz Gry zaczyna od nowa od kampanii.

### 3.2 Rzuty

Mistrz Gry prosi o rzut tylko wtedy, gdy wynik jest niepewny i ma znaczenie. Baner pokazuje rzut: kliknij go, a kości spadną.

Kości należą do RPG Engine, nie do Mistrza Gry. Zawsze możesz zapytać *[Czy ten rzut był prawdziwy?]*: nawet przy tajnym rzucie Mistrz Gry może dowieść, że wykonano go, zanim padło pytanie.

Gdy ustawienie **Kości** jest na fizyczne, rzucaj własnymi kośćmi i wpisz wynik: *[OOC: Wyrzucono 14.]* Rzuty dla zabawy, z karty postaci lub ze **Swobodnego rzutu**, nigdy się nie liczą.

### 3.3 Sceny, walki i podróże

Opowieść toczy się w **scenach**: walka, rozmowa, podróż, odpoczynek. Na końcu każdej sceny gra zapisuje się sama, a scena trafia do Twojego dziennika.

W walce Mistrz Gry prowadzi każdą turę, która nie jest Twoja, i zatrzymuje się, gdy musisz zdecydować.

Powiedz, dokąd idziesz, *Ruszamy drogą na północ do Rocca*: RPG Engine obliczy dystans i liczbę dni, a zatrzyma się, gdy coś wydarzy się po drodze. Tymczasem plany złoczyńców idą dalej, a Ty widzisz ich znaki.

### 3.4 Zapisy

RPG Engine zapisuje kampanię na końcu każdej sceny. Ustawienie **Zapisy** decyduje, kiedy można wrócić:

- **Permanentna śmierć**: nigdy.
- **Punkt kontrolny**: do ostatniego zapisu, tylko gdy postać zginie.
- **Swobodny**: do dowolnego zapisu, a zapisać można, kiedy chcesz.

W każdym trybie możesz zacząć od nowa, w czacie lub w **Zapisach**.

Po powrocie do zapisu czat na Pulpicie otwiera nowy sam, bo stary pamięta to, co cofnięto, a Mistrz Gry prowadzi grę dalej od tego zapisu. Jeśli żaden czat nie jest otwarty, następny, który otworzysz, zacznie się od tego miejsca.

### 3.5 Przerwa i powrót

Przerwij, kiedy chcesz: wszystko jest już zapisane. Zamknij okno Pulpitu, a chwilę później gra się zatrzyma. Nic nie ginie.

Żeby wrócić, uruchom RPG Engine z ikony i kliknij swoją kampanię. Naciśnij **Wznów czat** i napisz do Mistrza Gry: historia toczy się dalej od miejsca, w którym skończyliście. Następnym razem możesz też wybrać inną aplikację AI.

### 3.6 Granice i stop

**Linie** nigdy nie pojawiają się w grze, a **zasłony** działają tylko poza ekranem. Ustawiasz je w **Ustawieniach**.

W każdej chwili napisz *[stop]*: Mistrz Gry porzuci tę treść i doda ją do Twoich linii.

### 3.7 Obrazy

Mistrz Gry może zlecić obrazy miejsc, zadań i osób, zgodnie z ustawieniem **Obrazy**, a także portret Twojej postaci na prośbę. Tworzy je Twoja aplikacja AI, w ramach Twojego planu. Jeśli wybierzesz inne narzędzie w **Kto je tworzy**, na przykład ElevenLabs, obrazy tworzy ono, w ramach Twojego planu w tym narzędziu. Jeśli żaden obraz się nie pojawia, **Ustawienia** pokażą, czy ten komputer może je tworzyć.

Możesz też dać swojej postaci albo stronie świata własny obraz, bezpośrednio na tej stronie.

### 3.8 Polecenia w czacie

Wpisz `/` na początku pola: czat pokaże listę swoich poleceń. Wybierz polecenie strzałkami i klawiszem Enter lub Tab albo pisz dalej.

- `/roll 2d6+3`: rzuć kośćmi dla zabawy; nic się nie liczą.
- `/ooc słowa`: powiedz coś poza grą. Samo `/ooc` naciska przerywaną bańkę.
- `/save nazwa`: zapisz grę teraz; nazwa jest opcjonalna.
- `/load`: otwórz zapisy, żeby wrócić do jednego z nich.
- `/new`: zacznij nowy czat, gdy Mistrz Gry zapisze to, co jest otwarte.
- `/sheet`, `/map`, `/journal`, `/notes`: otwórz tę stronę.
- `/help`: otwórz tę część przewodnika.

`/me` przed Twoimi słowami niczego nie zmienia: to, co piszesz, jest już słowami Twojej postaci. Polecenia nigdy nie trafiają do Mistrza Gry; słowo z `/`, którego czat nie zna, również nie jest wysyłane.

---

## 4. Pulpit <!-- icon: party -->

Okno, w którym widzisz swoją grę. Pokazuje tylko to, co wie Twoja postać.

- **Odgrywanie**: czat z Mistrzem Gry, gdy nie stoi obok strony.
- **Drużyna**: Twoja karta postaci, karty towarzyszy i rzuty.
- **Scena**: gdzie jesteś, kto tam jest i mapa; w walce tury.
- **Dziennik**: zadania, historia jako książka, minione sesje (Twoje czaty z Mistrzem Gry tak, jak widać je było w grze), dzienniki towarzyszy i Twoje notatki.
- **Świat**: mapa świata, to, co wie Twoja postać, znalezione dokumenty i kalendarz.
- **Talie**: pojawiają się, gdy w grze trafi się talia kart. Gry i wróżby rozgrywa się tutaj: gdy Mistrz Gry o to poprosi, dotykasz kart. Gdy nie trwa żadna gra, możesz dla zabawy tasować i dobierać karty. Rewers talii możesz narysować od nowa albo dodać własny.
- **Zapisy**: powroty i zaczynanie od nowa.
- **Ustawienia**: jak grasz i jak wygląda strona.
- **Pakiety**: system gry, rozszerzenia, Twoje podręczniki i aktualizacje: gdy pojawi się nowy RPG Engine, strona o tym informuje.

Na mapie w sekcji **Świat** miasto z daleka jest symbolem: przybliż widok, a rozwinie się na dzielnice, ulice i kwartały, z miejscami w środku. Widzisz tylko te ulice i miejsca, które zna Twoja postać: ulice obok tych, w których była, i całe miasto, gdy znajdzie jego mapę.

Jeśli strona pokazuje, że nie jest połączona, naciśnij **Wznów kampanię**.

Żeby grać z telefonu, tabletu lub innego komputera w domu: w **Ustawieniach**, w sekcji **Pulpit**, włącz **Dostęp z telefonu** i skieruj aparat urządzenia na kod, w tej samej sieci Wi-Fi co komputer. Robisz to raz: urządzenie pozostaje sparowane, a stronę możesz dodać do zakładek. Od tej pory dostęp włącza się sam przy każdej grze, dopóki go nie wyłączysz; **Zapomnij urządzenia** rozparowuje wszystkie urządzenia naraz. Windows może zapytać, czy Node.js może używać sieci: zezwól w sieciach prywatnych i ustaw Wi-Fi jako sieć prywatną. Gra jest przesyłana bez szyfrowania: używaj jej tylko w zaufanej sieci, takiej jak domowa, nigdy w publicznej, hotelowej ani biurowej sieci Wi-Fi. Gra kończy się razem z ostatnim oknem komputera. Jeśli router przydzieli komputerowi inny adres, zakładka przestanie otwierać grę: skieruj aparat na kod jeszcze raz.

**Motyw** zmienia wygląd strony. Dodaj go w **Pakietach**, a potem wybierz w **Ustawieniach**, w sekcji **Pulpit**, w polu **Motyw**. Żeby stworzyć własny, wpisz `rpg package new "Mój motyw"` w terminalu, w folderze, w którym ma powstać: tworzy to folder motywu ze stroną, która podpowiada resztę, a pulpit pokazuje każdą zmianę, gdy ją zapiszesz.

Jeśli motyw utrudnia czytanie strony, dopisz `#/settings/page` na końcu jej adresu i wybierz inny w polu **Motyw**.

---

## 5. Zasady, podręczniki i rozszerzenia <!-- icon: dice -->

**System gry** to dane jednej gry: karta postaci, stworzenia, przedmioty, zaklęcia i zasady. RPG Engine liczy kartę postaci. Jak zasada działa w danej sytuacji, czyta i rozstrzyga Mistrz Gry, tak jak przy stole.

**Piąta edycja** zawiera darmowe zasady z System Reference Document 5.1. Możesz też grać treścią z posiadanego podręcznika: Mistrz Gry zapisze ją w Twojej kampanii.

**Twoje podręczniki**: powiedz Mistrzowi Gry, gdzie są, albo dodaj ich folder w **Pakiety**. Mistrz Gry szuka w nich zasad i podaje książkę oraz stronę. RPG Engine nigdy ich nie zmienia i nie kopiuje do kampanii.

**Zasady własne**: poproś Mistrza Gry, *[House rule: a natural 1 on an attack means you drop your weapon.]* Mistrz Gry zapamięta zasadę. Rozstrzygnięcie podjęte raz obowiązuje też następnym razem.

**Rozszerzenia** dodają coś do gry, na przykład pogodę. Wybierz je przy tworzeniu kampanii, w sekcji **Dodaj coś do gry**, albo później w **Pakietach**. Możesz też poprosić o nie Mistrza Gry.

---

## 6. Twoja własna przygoda <!-- icon: world -->

Bez gotowego świata Mistrz Gry tworzy go na podstawie Twojego pomysłu i go pamięta.

Aby zagrać w gotową przygodę, naciśnij **Nowa kampania**, a potem **Gotowa przygoda**: wybierz jedną z opublikowanych na GitHubie albo podaj jej link lub plik `.zip`. Widzisz, czym jest i co instaluje. O to, o czym decyduje sama przygoda, na przykład o system gry, nie ma już pytań. Możesz w nią grać w innym języku: Mistrz Gry mówi w Twoim, a nazwy własne zostają w oryginalnym zapisie. W sekcji **Autor zaleca** możesz włączyć rozszerzenia, z którymi przygoda działa lepiej: każde mówi, co robi i co warto najpierw wiedzieć, i jest już ustawione. Wyłączone znajdziesz później w **Pakietach**.

Aby zagrać w przygodę albo w posiadany podręcznik, załącz plik w czacie za pomocą spinacza i napisz: *[Zaimportuj tę przygodę jako naszą kampanię. Nie mów mi nic z tego, co w niej jest.]* Albo wpisz ścieżkę pliku, na przykład `D:\Books\adventure.pdf`: plik spoza kampanii zostanie odczytany dopiero po Twojej zgodzie. Najlepiej czyta się tekst, EPUB, Word albo PDF z tekstem, który da się zaznaczyć.

Cały dokument trafia do firmy, której AI go czyta. Kampanię rozgrywa się raz: aby zagrać w tę samą przygodę jeszcze raz, utwórz nową kampanię.

### 6.1 Pisanie przygody

Możesz też napisać przygodę, żeby samemu w nią zagrać albo dać ją innym, razem z AI jako **Współautorem**. Naciśnij **Utwórz przygodę**, wpisz **Nazwę**, wybierz **Język** i **System gry**, a potem naciśnij **Utwórz**. Przygoda trafia do folderu `Adventures` wewnątrz `RPG Engine`, a okno RPG Engine pokazuje ją w sekcji **Przygody w pisaniu**.

Tutaj się nie gra: Współautor zna wszystkie sekrety i mówi o nich otwarcie. Otwórz czat i naciśnij **Zaczynamy**. Najpierw ustalacie, jak pracujecie: ile pisze każde z was i co czytacie, zanim coś zostanie dodane. Potem Współautor składa propozycję, czeka na Twoją zgodę, pisze i mówi Ci, co napisał i gdzie. Załącz swoje notatki, mapy albo cały folder za pomocą spinacza: Współautor je czyta i pyta, do czego służą.

Strona **Przygoda** to dokument dla osoby, która będzie prowadzić grę: jej rozdziały, postacie i frakcje, sekrety. Rośnie w miarę pisania i pokazuje, co jest jeszcze **Potrzebne do eksportu**. Naciśnij **Zapytaj współautora** przy danej linii, aby uzupełnił tę lukę.

Gdy niczego nie brakuje, poproś Współautora o eksport albo naciśnij **Eksportuj…** w **Pakietach**: dostajesz plik `.zip`, który możesz zachować lub dać innym. Aby zagrać w tę przygodę, użyj przycisku **Nowa kampania** i wybierz plik `.zip`.

Aby mieć przygodę na papierze, naciśnij **Drukuj…** obok **Eksportuj…**: otworzy się jako książka ze spisem treści, mapami, wartościami systemu gry, którego używa, a na końcu z kartkami do przekazania graczom, każda z mapą albo listem, bez żadnych sekretów. Wybierz papier i kartki, a potem wydrukuj przygodę albo zapisz ją jako PDF. Przygoda, którą jeszcze trzeba dokończyć, też się drukuje, z tym, co już ma.

---

## 7. Twoje dane <!-- icon: lock -->

- Kampania to folder. Zawiera sekrety kampanii, także Twoje rozmowy z Mistrzem Gry. Nie musisz go nigdy otwierać.
- RPG Engine czyta i zapisuje tylko w tym folderze. Twoje podręczniki tylko czyta. Cokolwiek innego poza kampanią rusza dopiero po Twojej zgodzie, w oknie na komputerze.
- W czacie na Pulpicie Mistrz Gry sam nie otwiera żadnych Twoich plików.
- To, co piszesz, trafia do firmy, której model gra Mistrza Gry, na warunkach Twojego konta. Przy modelu lokalnym zostaje na Twoim komputerze.
- System gry albo rozszerzenie, które nie pochodzi od nas, to kod uruchamiany na Twoim komputerze. Instaluje się go tylko za Twoją zgodą. Zgadzaj się wyłącznie na rozwiązania autorów, którym ufasz.
- **Połącz z GitHubem** w **Ustawieniach** zachowuje kopię kampanii w Twoim prywatnym repozytorium i zatwierdza zmiany za Ciebie. Włącz rozmowy tylko wtedy, gdy repozytorium pozostaje prywatne.
- Gdy **Dostęp z telefonu** jest włączony, gra idzie z komputera na telefon bez szyfrowania, przez Twoją sieć domową i bez żadnej zewnętrznej usługi: każdy w tej sieci mógłby ją czytać.
- Dla prawdziwego miasta usługi, które przesyłają jego mapę, widzą Twój adres IP i miejsce, którego szukasz: usługa OpenStreetMap przy wyszukiwaniu, a przy ulicach Protomaps przez Cloudflare albo, gdy ta nie odpowiada, Source Cooperative. Dzieje się to raz na miasto. Którą usługę wyszukiwania wybrać, RPG Engine pyta na stronie projektu na GitHubie, najwyżej raz dziennie: ta strona widzi Twój adres IP i nic więcej. Przy własnym adresie albo pliku widzi to tylko ta jedna usługa.
- Rozszerzenie pogodowe może pokazywać prawdziwą pogodę z wybranego miasta. Jest to wyłączone, dopóki nie wybierzesz tej opcji w **Ustawieniach**: wtedy Open-Meteo widzi Twój adres IP i to miasto. Ta usługa jest darmowa tylko do użytku niekomercyjnego.
