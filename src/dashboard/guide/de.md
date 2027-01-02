<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: der komplette Leitfaden

**RPG Engine** lässt dich ein Pen-&-Paper-Rollenspiel mit einer **KI als Spielleitung** spielen. Du spielst im **Dashboard**, einem Fenster auf deinem Computer mit deinem Charakterbogen, den Würfeln, den Karten, deinem Tagebuch und dem **Chat** mit der Spielleitung.

Dieser Leitfaden erklärt dir, wie du spielst. Die Seite erklärt ihre Schaltflächen selbst: Halte den Mauszeiger auf eine, um zu sehen, was sie tut.

## Schnellstart <!-- icon: send -->

1. Installiere **Node.js** von [nodejs.org](https://nodejs.org) (die LTS-Version).
2. Öffne ein neues Terminal und schreibe `npm install -g rpg-engine`. Wenn Windows meldet, dass das Ausführen von Skripten deaktiviert ist, schreibe `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, antworte mit Ja und versuche es noch einmal.
3. Schreibe `rpg open`: Es legt das Symbol von RPG Engine auf deinem Desktop ab ([2.2](#22-installing)). Ab dann startest du RPG Engine über das Symbol.
4. Drücke auf **Neue Kampagne**, wähle **Eine neue Geschichte**, gib ihr einen Namen und drücke auf **Erstellen** ([2.3](#23-a-new-campaign)).
5. Wähle im Chat deine KI-App und ihr Modell ([2.4](#24-connect-your-ai)): Claude Code braucht einen bezahlten Claude-Tarif, Codex ein ChatGPT-Konto, kostenlos oder bezahlt. Drücke auf **Chat öffnen**, dann auf **Beginnen**.

Die erste Antwort kann ein paar Minuten dauern. Dann fragt die Spielleitung, wie du spielen möchtest, und ihr erschafft gemeinsam deinen Charakter.

## 1. Was RPG Engine ist <!-- icon: about -->

| Wer | Was sie tun |
|---|---|
| **Du** | Du spielst deinen Charakter: was er tut, sagt und versucht. |
| **Die Spielleitung** (die KI) | Erzählt die Geschichte, spielt alle anderen, entscheidet, was passiert, und verlangt Würfe. |
| **RPG Engine** | Hält die Welt in Dateien fest, würfelt, zählt Trefferpunkte, Geld, Zeit und Entfernungen und bewahrt Geheimnisse, bis du sie entdeckst. |

So bleibt die Welt von einem Abend zum nächsten gleich, auch in einem neuen Chat, auch mit einer anderen KI:

- **Was gesagt wurde, bleibt wahr.** Ein toter Schurke bleibt tot.
- **Die Würfel sind echt.** Die Spielleitung kann sie nicht ändern, außer bei der leichtesten Schwierigkeit.
- **Geheimnisse bleiben geheim.** Die Spielleitung verrät dir nie, was dein Charakter nicht weiß.
- **Die Welt bewegt sich.** Bedrohungen rücken vor, während ihr rastet oder reist.
- **Eine Kampagne ist ein Ordner** auf deinem Computer: Hör auf, wann du willst, und mach später weiter.

Ein Spiel kommt als Spielsystem: Heute ist unseres die **fünfte Edition** aus dem freien System Reference Document 5.1. Ohne Spielsystem spielst du frei, eine Geschichte ohne Zahlen.

---

## 2. Erste Schritte <!-- icon: path -->

### 2.1 Was du brauchst

- Ein Computer mit Windows, macOS oder Linux.
- **Node.js 24** oder neuer, von [nodejs.org](https://nodejs.org).
- Ein **Terminal**, nur zum Installieren: unter Windows Terminal oder PowerShell, unter macOS Terminal.
- Eine **KI-App** für die Spielleitung, mit deinem eigenen Konto ([2.4](#24-connect-your-ai)).

### 2.2 Installieren

```text
npm install -g rpg-engine
rpg open
```

Die erste Zeile installiert RPG Engine. Wenn npm anbietet, sich selbst zu aktualisieren, kannst du das ignorieren.

`rpg open` öffnet das Fenster von RPG Engine. Beim ersten Mal legt es außerdem ein Symbol auf deinem Desktop und in deinem Menü ab: Ab dann startest du über das Symbol. Um es zu entfernen, schreibe `rpg icon --remove`.

Wenn die Installation fehlschlägt, prüfe, dass `node --version` 24 oder mehr anzeigt. Wenn Windows meldet, dass das Ausführen von Skripten deaktiviert ist, schreibe `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` und antworte mit Ja. Lege RPG Engine und deine Kampagnen unter Windows nicht in Pfaden ab, die `&` enthalten.

### 2.3 Eine neue Kampagne

Drücke auf **Neue Kampagne** und wähle **Eine neue Geschichte** oder **Ein fertiges Abenteuer** ([6](#6-your-own-adventure)). Gib einen **Name**n, eine **Sprache** und ein **Spielsystem** an. Den Rest erschafft die Spielleitung mit dir. Drücke auf **Erstellen**: Die Kampagne öffnet sich in einem eigenen Fenster.

Die Spielleitung und das Dashboard sprechen die Sprache der Kampagne. Der Regeltext der fünften Edition liegt auf Englisch, Französisch, Deutsch, Italienisch und Spanisch vor. In einer anderen Sprache erzählt die Spielleitung ihn in deiner.

Die Kampagne ist ein Ordner mit ihrem Namen, im Ordner `RPG Engine` deines Benutzerordners. Beim nächsten Mal klickst du auf ihre Karte.

### 2.4 Deine KI verbinden

Die Spielleitung läuft in einer **KI-App** auf deinem Computer, mit deinem Konto. Du öffnest sie nie selbst: RPG Engine startet sie, und du spielst auf ihrer Seite. Ein Web-Chat wie claude.ai oder ChatGPT reicht nicht: Die Spielleitung muss die Dateien der Kampagne erreichen können.

- **Claude Code**: ein bezahlter Claude-Tarif (Pro oder höher).
- **Codex**: ein ChatGPT-Konto, kostenlos oder bezahlt.
- **OpenCode**: kein Konto; zeitweise einige kostenlose Modelle oder die deines eigenen Anbieters, auch lokale.
- **Antigravity**: ein Google-Konto; die kostenlose Nutzung hat Wochenlimits.

Wähle im Chat die App, ihr **Modell** und die **Überlegungen der Spielleitung**. Fehlt die App oder bist du nicht angemeldet, installiert eine Schaltfläche sie, meldet dich an oder öffnet ihre Website. RPG Engine sieht nie dein Passwort.

Ein Spielabend ist ein langer Chat: Bei den kleinsten Tarifen kannst du das Limit erreichen, bevor der Abend zu Ende ist. Spiele mit dem größten Modell, das du hast: Ein kleines lässt sich leichter dazu bringen, Geheimnisse zu verraten.

Wir spielen und testen RPG Engine am meisten mit **Claude Code**. Antigravity ist **in der Testphase**: Es kann aus dem Spiel aussteigen, und es behält deine Chats in einem Speicher, den du nicht ausschalten kannst. Was du dort schreibst, geht an Google, wo es unter Umständen von Menschen gelesen wird. RPG Engine ist kein Produkt von Google.

Mehrere der kostenlosen Modelle von OpenCode können das, was du schreibst, nutzen, um sich selbst zu verbessern, und manche speichern es: Schreibe dort nichts Persönliches. [Die Seite von OpenCode](https://opencode.ai/docs/zen/) sagt, welche das sind.

### 2.5 Der erste Chat

Drücke auf **Chat öffnen**, dann auf **Beginnen**. Die erste Antwort kann ein paar Minuten dauern. Dann durchläuft eine neue Kampagne drei Schritte:

1. **Einstellungen**: Die Spielleitung fragt, wie du spielen möchtest, ein paar Fragen auf einmal: wie hart die Welt ist, ob du sterben kannst, wann du zu einem Spielstand zurückgehen darfst. Schreibe *Du entscheidest*, damit die Spielleitung wählt. Alles lässt sich später ändern.
2. **Session Zero**: Du erschaffst deinen Charakter mit der Spielleitung, wie an einem Spieltisch. RPG Engine rechnet den Charakterbogen aus. Hast du schon einen Charakter, hänge seinen Charakterbogen mit der Büroklammer an den Chat an oder füge ihn ein.
3. **Spiel**: Die Spielleitung eröffnet die erste Szene.

---

## 3. Spielen <!-- icon: chat -->

### 3.1 Mit der Spielleitung sprechen

Schreib, was dein Charakter tut oder sagt:

> Ich frage die Wirtin, wer heute Nacht noch vorbeigekommen ist.

Du sagst, was du versuchst; die Spielleitung sagt, was passiert. Sie entscheidet nie für deinen Charakter.

Drücke außerhalb der Geschichte vor dem Schreiben auf die gestrichelte Sprechblase neben dem Feld oder schreibe `[OOC: …]` (out of character): *[OOC: Wie funktioniert das Ringen?]* Du kannst die Spielleitung nach den Regeln fragen oder danach, wie das Dashboard funktioniert.

**Die wichtigen Figuren** sprechen für sich selbst. Jede weiß nur, was sie weiß und was sie gehört hat, während sie dabei war; sie kann dir etwas verweigern, lügen oder ein Geheimnis für sich behalten. In den **Einstellungen** wählst du, ob das in den entscheidenden Momenten oder bei jedem Satz geschieht.

Wenn die Spielleitung dich etwas fragt, antworte mit ihren Schaltflächen oder in deinen eigenen Worten. Du kannst auch von deinem Charakterbogen aus handeln: Klicke auf eine Waffe, einen Zauber oder einen Gegenstand und wähle, was du tun willst.

**Dauerbefehle**: Sag deinen Begleitern etwas, das dauerhaft gelten soll, zum Beispiel *Ab jetzt lass immer einen am Leben*. Die Spielleitung behält es bei, bis du es aufhebst.

**Der Ring** unter dem Feld, neben dem Modell, zeigt, wie viel vom Chat die Spielleitung gerade im Blick hat. Darüber hinaus fasst die Spielleitung den Chat zusammen und macht weiter. Ist er fast voll, bietet die Seite einen neuen Chat an, und die Spielleitung beginnt wieder bei der Kampagne.

### 3.2 Würfe

Die Spielleitung verlangt nur dann einen Wurf, wenn der Ausgang unsicher ist und etwas davon abhängt. Ein Banner zeigt den Wurf: Klicke darauf, und die Würfel fallen.

Die Würfel gehören RPG Engine, nicht der Spielleitung. Du kannst jederzeit fragen: *[War dieser Wurf echt?]* Auch bei einem geheimen Wurf kann die Spielleitung beweisen, dass er vor deiner Frage gemacht wurde.

Steht die Einstellung **Würfel** auf „physisch“, würfle mit deinen eigenen Würfeln und schreibe das Ergebnis: *[Ich habe eine 14 gewürfelt.]* Die Würfe, die du zum Spaß machst, von deinem Charakterbogen aus oder mit **Freier Wurf**, zählen nie.

### 3.3 Szenen, Kämpfe und Reisen

Die Geschichte läuft in **Szenen**: ein Kampf, ein Gespräch, eine Reise, eine Rast. Am Ende jeder Szene speichert das Spiel von selbst, und die Szene kommt in dein Tagebuch.

In einem Kampf spielt die Spielleitung jeden Zug, der nicht deiner ist, und hält an, wenn du entscheiden musst.

Sag, wohin du gehst, *Wir nehmen die Straße nach Norden Richtung Rocca*: RPG Engine berechnet die Entfernung und die Tage und hält an, wenn unterwegs etwas passiert. Währenddessen gehen die Pläne der Schurken weiter, und du siehst ihre Zeichen.

### 3.4 Spielstände

RPG Engine speichert die Kampagne am Ende jeder Szene. Die Einstellung **Spielstände** entscheidet, wann du zurückgehen darfst:

- **Permadeath**: nie.
- **Checkpoint**: zum letzten Spielstand, nur wenn dein Charakter stirbt.
- **frei**: zu jedem Spielstand, und du kannst speichern, wann du willst.

In jedem Modus kannst du neu anfangen, im Chat oder unter **Spielstände**.

Nach dem Zurückgehen öffnet der Chat des Dashboards von selbst einen neuen, weil der alte sich an das erinnert, was rückgängig gemacht wurde, und die Spielleitung macht beim Spielstand weiter. Ist kein Chat geöffnet, beginnt der nächste, den du öffnest, dort.

### 3.5 Aufhören und weitermachen

Hör auf, wann du willst: Alles ist schon gespeichert. Schließe das Fenster des Dashboards, und kurz danach endet das Spiel. Nichts geht verloren.

Um zurückzukommen, öffne RPG Engine über sein Symbol und klicke auf deine Kampagne. Drücke auf **Chat fortsetzen** und schreib der Spielleitung: Die Geschichte geht dort weiter, wo ihr aufgehört habt. Beim nächsten Mal kannst du auch eine andere KI-App wählen.

### 3.6 Grenzen und Stopp

**Linien** erscheinen nie im Spiel; **Schleier** geschehen nur abseits der Bühne. Du legst sie in den **Einstellungen** fest.

Schreibe jederzeit *[stopp]*: Die Spielleitung lässt diesen Inhalt fallen und fügt ihn deinen Linien hinzu.

### 3.7 Bilder

Die Spielleitung kann Bilder von Orten, Quests und Personen erstellen lassen, so wie es die Einstellung **Bilder** festlegt, und auf Wunsch ein Porträt deines Charakters. Deine KI-App erstellt sie, in deinem Tarif. Oder, wenn du unter **Wer sie erstellt** eine andere wählst, zum Beispiel ElevenLabs, erstellt diese sie, in deinem Tarif dort. Erscheint keines, sagen die **Einstellungen**, ob dieser Computer sie erstellen kann.

Du kannst deinem Charakter oder einer Seite der Welt auch ein eigenes Bild geben, von der Seite selbst aus.

### 3.8 Befehle im Chat

Tippe `/` an den Anfang des Feldes: Der Chat listet seine Befehle auf. Wähle einen mit den Pfeiltasten und Enter oder Tab, oder tippe einfach weiter.

- `/roll 2d6+3`: zum Spaß würfeln; die Würfe zählen nicht.
- `/ooc Wörter`: etwas außerhalb des Spiels sagen. `/ooc` allein drückt die gestrichelte Sprechblase.
- `/save Name`: das Spiel jetzt speichern; der Name ist optional.
- `/load`: die Spielstände öffnen, um zu einem zurückzugehen.
- `/new`: einen neuen Chat beginnen, nachdem die Spielleitung aufgeschrieben hat, was noch offen ist.
- `/sheet`, `/map`, `/journal`, `/notes`: die jeweilige Seite öffnen.
- `/help`: diesen Teil der Anleitung öffnen.

`/me` vor deinen Worten ändert nichts: Was du schreibst, gehört schon zu deinem Charakter. Die Befehle erreichen die Spielleitung nie; ein mit `/` beginnendes Wort, das der Chat nicht kennt, wird ebenfalls nicht gesendet.

---

## 4. Das Dashboard <!-- icon: party -->

Das Fenster, in dem du dein Spiel siehst. Es zeigt nur, was dein Charakter weiß.

- **Rollenspiel**: der Chat mit der Spielleitung, wenn er nicht neben der Seite steht.
- **Gruppe**: dein Charakterbogen, die deiner Begleiter und die Würfe.
- **Szene**: wo du bist, wer da ist und die Karte; im Kampf die Züge.
- **Tagebuch**: Quests, die Geschichte als Buch, vergangene Sitzungen (deine Chats mit der Spielleitung, wie du sie im Spiel gesehen hast), die Tagebücher deiner Begleiter und deine Notizen.
- **Welt**: die Weltkarte, was dein Charakter weiß, die gefundenen Dokumente und der Kalender.
- **Decks**: sobald ein Kartendeck im Spiel auftaucht. Hier werden Spiele und Legungen gespielt: Wenn die Spielleitung fragt, berührst du die Karten. Ohne laufendes Spiel kannst du zum Spaß mischen und ziehen. Beim Deck kannst du die Rückseite neu zeichnen lassen oder eine eigene festlegen.
- **Spielstände**: zurückgehen und neu anfangen.
- **Einstellungen**: wie du spielst und wie die Seite aussieht.
- **Pakete**: das Spielsystem, Erweiterungen, deine Handbücher und Updates: Wenn ein neues RPG Engine erschienen ist, steht es hier.

Auf der Karte unter **Welt** ist eine Stadt aus der Ferne ein Symbol: Zoome hinein, und sie öffnet sich in ihre Viertel, Straßen und Häuserblöcke, mit den Orten darin. Du siehst nur die Straßen und Orte, die dein Charakter kennt: die Straßen neben den Stellen, an denen du warst, und die ganze Stadt, sobald du ihre Karte findest.

Wenn die Seite meldet, dass sie nicht verbunden ist, drücke auf **Kampagne erneut öffnen**.

Um zu Hause vom Smartphone, Tablet oder einem anderen Computer aus zu spielen, schalte in den **Einstellungen** unter **Dashboard** den **Smartphone-Zugriff** ein und erfasse den Code mit dem Gerät, im selben WLAN wie der Computer. Das machst du nur einmal: Das Gerät bleibt gekoppelt, und du kannst die Seite als Lesezeichen speichern. Ab dann öffnet sich der Zugriff bei jedem Spiel von selbst, bis du ihn ausschaltest; mit **Geräte entfernen** hebst du die Kopplung aller Geräte auf. Windows fragt eventuell, ob Node.js das Netzwerk nutzen darf: Erlaube es in privaten Netzwerken und stelle das WLAN als privates Netzwerk ein. Das Spiel wird unverschlüsselt übertragen: Nutze es nur in einem Netzwerk, dem du vertraust, etwa deinem Heimnetz, nie in einem öffentlichen WLAN, im Hotel oder im Büro. Das Spiel endet mit dem letzten Fenster des Computers. Wenn der Router dem Computer eine andere Adresse gibt, öffnet das Lesezeichen das Spiel nicht mehr: Erfasse den Code erneut.

Ein **Design** ändert, wie die Seite aussieht. Füge eines unter **Pakete** hinzu und wähle es dann unter **Einstellungen**, **Dashboard**, **Design** aus. Um ein eigenes zu erstellen, schreibe `rpg package new "Mein Design"` in ein Terminal, im Ordner, in dem du es haben möchtest: Das legt den Ordner des Designs an, mit einer Seite, die den Rest erklärt, und das Dashboard zeigt jede Änderung an, sobald du speicherst.

Wenn ein Design die Seite schwer lesbar macht, füge am Ende ihrer Adresse `#/settings/page` hinzu und wähle unter **Design** ein anderes aus.

---

## 5. Regeln, Handbücher und Erweiterungen <!-- icon: dice -->

Ein **Spielsystem** besteht aus den Daten eines Spiels: dem Charakterbogen, den Kreaturen, Gegenständen, Zaubern und Regeln. RPG Engine berechnet den Charakterbogen. Wie eine Regel gilt, liest und entscheidet die Spielleitung, wie an einem echten Spieltisch.

Die **Fünfte Edition** enthält die freien Regeln des System Reference Document 5.1. Du kannst auch Inhalte aus einem Buch spielen, das du besitzt: Die Spielleitung schreibt sie in deine Kampagne.

**Deine Handbücher**: Sag der Spielleitung, wo sie liegen, oder füge ihren Ordner unter **Pakete** hinzu. Die Spielleitung schlägt Regeln darin nach und nennt Buch und Seite. RPG Engine verändert die Handbücher nie und kopiert sie auch nie in eine Kampagne.

**Hausregeln**: Sag der Spielleitung zum Beispiel: *[House rule: a natural 1 on an attack means you drop your weapon.]* Sie merkt sich die Regel. Eine Entscheidung, die die Spielleitung einmal getroffen hat, gilt auch beim nächsten Mal.

**Erweiterungen** fügen dem Spiel etwas hinzu, zum Beispiel das Wetter. Wähle sie beim Erstellen einer Kampagne unter **Das Spiel ergänzen** aus, oder später unter **Pakete**, oder bitte die Spielleitung darum.

---

## 6. Dein eigenes Abenteuer <!-- icon: world -->

Gibt es noch keine geschriebene Welt, baut die Spielleitung aus deiner Ausgangsidee eine und behält sie bei.

Um ein fertiges Abenteuer zu spielen, drücke auf **Neue Kampagne**, dann auf **Ein fertiges Abenteuer**: Wähle eines der auf GitHub veröffentlichten aus oder gib seinen Link oder seine `.zip`-Datei an. Du siehst, was es ist und was es installiert. Was das Abenteuer selbst festlegt, etwa sein Spielsystem, wird nicht abgefragt. Du kannst es in einer anderen Sprache spielen: Die Spielleitung spricht deine, die Namen im Abenteuer bleiben, wie sie geschrieben sind. Unter **Autorenempfehlung** kannst du die Erweiterungen einschalten, mit denen es besser ist: Jede sagt, was sie tut und was du vorher wissen solltest, und ist schon fertig eingestellt. Lässt du sie ausgeschaltet, findest du sie später unter **Pakete**.

Du willst ein Abenteuer oder ein Buch spielen, das du besitzt? Hänge die Datei mit der Büroklammer an den Chat an und schreibe: *[Importiere dieses Abenteuer als unsere Kampagne. Verrate mir nichts von dem, was darin steht.]* Oder schreibe den Pfad, etwa `D:\Books\adventure.pdf`: Eine Datei außerhalb der Kampagne wird erst nach deinem Ja gelesen. Am besten eignet sich Text, EPUB, Word oder eine PDF, deren Text sich markieren lässt.

Das ganze Dokument geht an das Unternehmen der KI, die es liest. Eine Kampagne wird nur einmal gespielt: Willst du dasselbe Abenteuer noch einmal spielen, lege eine neue Kampagne an.

### 6.1 Ein Abenteuer schreiben

Du kannst auch selbst ein Abenteuer schreiben, zum Spielen für dich oder für andere, mit einer KI als **Co-Autorin**. Klicke auf **Abenteuer erstellen**, gib einen **Name**n, eine **Sprache** und ein **Spielsystem** an und klicke auf **Erstellen**. Das Abenteuer landet im Ordner `Adventures` innerhalb von `RPG Engine`. Im Fenster von RPG Engine steht es unter **Abenteuer in Arbeit**.

Hier wird nicht gespielt: Die Co-Autorin kennt jedes Geheimnis und spricht offen darüber. Öffne den Chat und klicke auf **Beginnen**. Zuerst legt ihr fest, wie ihr arbeitet: wie viel jede Seite schreibt und was du liest, bevor etwas übernommen wird. Dann macht die Co-Autorin Vorschläge, wartet auf dein Ja, schreibt und sagt dir, was sie geschrieben hat und wo. Hänge deine Notizen, Karten oder gleich einen ganzen Ordner mit der Büroklammer an: Die Co-Autorin liest sie und fragt, wofür sie gedacht sind.

Die Seite **Abenteuer** ist das Dokument für alle, die es später leiten: seine Kapitel, seine Figuren und Fraktionen, seine Geheimnisse. Sie wächst, während du schreibst, und zeigt, was für den Export noch fehlt: Das steht unter **Nötig für den Export**. Klicke neben einer Zeile auf **Die Co-Autorin fragen**, damit sie diese Lücke füllt.

Fehlt nichts mehr, bitte die Co-Autorin, das Abenteuer zu exportieren, oder drücke unter **Pakete** auf **Exportieren…**: Du erhältst eine `.zip`-Datei zum Aufbewahren oder Weitergeben. Um es zu spielen, starte damit eine **Neue Kampagne** und wähle die `.zip`-Datei aus.

Willst du es auf Papier haben, klicke neben **Exportieren…** auf **Drucken …**: Das Abenteuer öffnet sich wie ein Buch, mit Inhaltsverzeichnis, Karten, den Werten des verwendeten Spielsystems und am Ende den Blättern für die Spielenden, jeweils eine Karte oder ein Brief, ohne Geheimnisse. Wähle das Papier und die Blätter aus, dann drucke das Abenteuer oder speichere es als PDF. Auch ein Abenteuer, das noch nicht fertig ist, lässt sich drucken, mit dem, was es bis jetzt enthält.

---

## 7. Deine Daten <!-- icon: lock -->

- Eine Kampagne ist ein Ordner. Darin liegen die Geheimnisse der Kampagne und auch deine Chats mit der Spielleitung. Du musst ihn nie öffnen.
- RPG Engine liest und schreibt nur in diesem Ordner. Deine Handbücher liest es nur. Alles andere außerhalb der Kampagne gibt es erst nach deinem Ja, in einem Fenster deines Computers.
- Im Chat des Dashboards öffnet die Spielleitung von sich aus keine deiner Dateien.
- Was du schreibst, geht an das Unternehmen, dessen Modell die Spielleitung spielt, unter den Bedingungen deines Kontos. Bei einem lokalen Modell bleibt es auf deinem Computer.
- Ein Spielsystem oder eine Erweiterung, die nicht von uns stammt, ist Code, der auf deinem Computer läuft. Er kommt nur mit deinem Ja. Sag nur Ja zu Menschen, deren Code du vertraust.
- **GitHub verbinden** in den **Einstellungen** legt eine Kopie der Kampagne in einem privaten Repository von dir ab und committet sie für dich. Lass deine Chats nur hinein, solange das Repository privat bleibt.
- Ist **Smartphone-Zugriff** an, geht das Spiel unverschlüsselt vom Computer über dein Heimnetz zum Smartphone, ohne einen externen Dienst: Wer in diesem Netz ist, könnte es mitlesen.
- Bei einer echten Stadt sehen die Dienste, die ihre Karte liefern, deine IP-Adresse und den Ort, den du suchst: der von OpenStreetMap für die Suche, Protomaps über Cloudflare oder, wenn dieser nicht antwortet, Source Cooperative für die Straßen, einmal pro Stadt. Welchen Suchdienst RPG Engine nutzt, fragt es auf der Projektseite auf GitHub ab, höchstens einmal am Tag: Die Seite sieht deine IP-Adresse und sonst nichts. Bei einer eigenen Adresse oder Datei sieht nur dieser eine Dienst sie.
- Die Wetter-Erweiterung kann das echte Wetter einer Stadt anzeigen. Das ist aus, bis du es in den **Einstellungen** wählst: Dann sieht Open-Meteo deine IP-Adresse und diese Stadt. Der Dienst ist nur für nichtkommerzielle Nutzung kostenlos.
