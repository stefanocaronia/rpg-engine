<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: la guida completa

**RPG Engine** ti permette di giocare a un gioco di ruolo da tavolo con una **IA come master**. Giochi nella **dashboard**, una finestra sul tuo computer con la tua scheda, i dadi, le mappe, il tuo diario e la **chat** con il master.

Questa guida spiega come si gioca. I pulsanti li spiega la pagina: fermati col puntatore su uno e ti dice cosa fa.

## Avvio rapido <!-- icon: send -->

1. Installa **Node.js** da [nodejs.org](https://nodejs.org) (la versione LTS).
2. Apri un terminale nuovo e scrivi `npm install -g rpg-engine`. Se Windows dice che l'esecuzione di script è disabilitata, scrivi `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, rispondi di sì e riprova.
3. Scrivi `rpg open`: mette l'icona di RPG Engine sul desktop ([2.2](#22-installing)). Da lì in poi avvii RPG Engine dall'icona.
4. Premi **Nuova campagna**, scegli **Una storia nuova**, dalle un nome e premi **Crea** ([2.3](#23-a-new-campaign)).
5. Nella chat scegli la tua app di IA e il modello ([2.4](#24-connect-your-ai)): Claude Code vuole un piano Claude a pagamento, Codex un account ChatGPT, anche gratuito. Premi **Apri la chat**, poi **Comincia**.

La prima risposta può volerci un paio di minuti. Poi il master ti chiede come vuoi giocare, e create insieme il tuo personaggio.

## 1. Cos'è RPG Engine <!-- icon: about -->

| Chi | Cosa fa |
|---|---|
| **Tu** | Giochi il tuo personaggio: cosa fa, dice e tenta. |
| **Il master** (l'IA) | Racconta la storia, interpreta tutti gli altri, decide cosa succede, chiede i tiri. |
| **RPG Engine** | Tiene il mondo nei file, tira i dadi, conta punti ferita, denaro, tempo e distanze, custodisce i segreti finché non li scopri. |

Così il mondo resta lo stesso da una sera all'altra, anche in una chat nuova, anche con un'altra IA:

- **Ciò che è stato detto resta vero.** Un cattivo morto resta morto.
- **I dadi sono veri.** Il master non può cambiarli, tranne alla difficoltà più facile.
- **I segreti restano segreti.** Il master non ti dice mai ciò che il tuo personaggio non sa.
- **Il mondo si muove.** Le minacce avanzano mentre riposi o viaggi.
- **Una campagna è una cartella** sul tuo computer: ti fermi quando vuoi, riprendi dopo.

Un gioco arriva come sistema di gioco: oggi il nostro è la **quinta edizione**, dal System Reference Document 5.1 gratuito. Senza, giochi libero: una storia senza numeri.

---

## 2. Per iniziare <!-- icon: path -->

### 2.1 Cosa ti serve

- Un computer con Windows, macOS o Linux.
- **Node.js 24** o più recente, da [nodejs.org](https://nodejs.org).
- Un **terminale**, solo per installare: su Windows, Terminale o PowerShell; su macOS, Terminale.
- Un'**app di IA** per il master, con il tuo account ([2.4](#24-connect-your-ai)).

### 2.2 Installare

```text
npm install -g rpg-engine
rpg open
```

La prima riga installa RPG Engine. Se npm propone di aggiornarsi, puoi ignorarlo.

`rpg open` apre la finestra di RPG Engine. La prima volta mette anche un'icona sul desktop e nel menu: da lì in poi parti dall'icona. Per toglierla, scrivi `rpg icon --remove`.

Se l'installazione non va, controlla che `node --version` dica 24 o più. Se Windows dice che l'esecuzione di script è disabilitata, scrivi `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` e rispondi di sì. Su Windows, tieni RPG Engine e le campagne fuori da percorsi che contengono `&`.

### 2.3 Una campagna nuova

Premi **Nuova campagna** e scegli **Una storia nuova**, o **Un'avventura già scritta** ([6](#6-your-own-adventure)). Dalle un **Nome**, una **Lingua** e un **Sistema di gioco**. Il resto lo crea il master con te. Premi **Crea**: la campagna si apre in una finestra tutta sua.

Il master e la dashboard parlano la lingua della campagna. Il testo delle regole della quinta edizione è in inglese, francese, tedesco, italiano e spagnolo; in un'altra lingua il master te lo racconta nella tua.

La campagna è una cartella col suo nome, dentro la cartella `RPG Engine` della tua cartella utente. La volta dopo, clicca la sua carta.

### 2.4 La tua app di IA

Il master gira in un'**app di IA** sul tuo computer, con il tuo account. Non la apri tu: la avvia RPG Engine, e giochi nella sua pagina. Una chat sul web come claude.ai o ChatGPT non basta: il master deve raggiungere i file della campagna.

- **Claude Code**: un piano Claude a pagamento (Pro o superiore).
- **Codex**: un account ChatGPT, gratuito o a pagamento.
- **OpenCode**: nessun account; alcuni modelli gratuiti per un periodo limitato, oppure quelli del tuo fornitore, anche locali.
- **Antigravity**: un account Google; l'uso gratuito ha limiti settimanali.

Nella chat scegli l'app, il suo **Modello** e il **Ragionamento del master**. Se l'app manca o non hai fatto l'accesso, un pulsante la installa, ti fa accedere o apre il suo sito. RPG Engine non vede mai la tua password.

Una serata di gioco è una chat lunga: con i piani più piccoli puoi arrivare al limite prima della fine della serata. Usa il modello più grande che hai: uno piccolo si lascia convincere più facilmente a rivelare i segreti.

Noi giochiamo e proviamo RPG Engine soprattutto con **Claude Code**. Antigravity è **in prova**: può uscire dal gioco, e tiene le tue chat in una memoria che non si può spegnere. Quello che ci scrivi va a Google, che potrebbe farlo leggere a delle persone. RPG Engine non è un prodotto Google.

Diversi modelli gratuiti di OpenCode possono usare quello che scrivi per migliorarsi, e alcuni lo conservano: non scriverci niente di personale. Quali sono lo dice [la pagina di OpenCode](https://opencode.ai/docs/zen/).

### 2.5 La prima chat

Premi **Apri la chat**, poi **Comincia**. La prima risposta può volerci un paio di minuti. Poi una campagna nuova passa per tre fasi:

1. **Impostazioni**: il master ti chiede come vuoi giocare, poche domande alla volta: quanto è duro il mondo, se puoi morire, quando puoi tornare a un salvataggio. Scrivi *Decidi tu* e sceglie lui. Tutto si può cambiare dopo.
2. **Sessione zero**: crei il tuo personaggio con il master, come al tavolo. I conti della scheda li fa RPG Engine. Se hai già un personaggio, allega la sua scheda in chat con la graffetta, oppure incollala.
3. **Gioco**: il master prepara la prima scena.

---

## 3. Giocare <!-- icon: chat -->

### 3.1 Parlare con il master

Scrivi cosa fa o cosa dice il tuo personaggio:

> Chiedo alla locandiera chi altro è passato di qui stanotte.

Tu dici cosa provi a fare; il master dice cosa succede. Il master non decide mai per il tuo personaggio.

Per parlare fuori dalla storia, premi il fumetto tratteggiato accanto al campo prima di scrivere, oppure scrivi `[OOC: …]` (out of character, cioè fuori dal personaggio): *[OOC: Come funziona la lotta?]* Puoi chiedere al master le regole, o come funziona la dashboard.

**I personaggi che contano** parlano da sé. Ognuno sa solo ciò che sa e ciò che ha sentito mentre era presente; può dirti di no, mentire o tenere un segreto. Nelle **Impostazioni** scegli se succede nei momenti che contano o a ogni battuta.

Quando il master ti chiede qualcosa, rispondi con i suoi pulsanti o con parole tue. Puoi anche agire dalla scheda: clicca su un'arma, un incantesimo o un oggetto e scegli cosa fare.

**Ordini permanenti**: dì ai tuoi compagni qualcosa che deve valere a lungo, per esempio *D'ora in poi, lascia sempre in vita qualcuno*. Il master lo ricorda finché non lo revochi.

**L'anello** sotto il campo, accanto al modello, mostra quanta parte della chat il master ha davanti. Oltre quel punto, il master riassume la chat e va avanti; quando è quasi piena, la pagina propone una nuova chat e il master riparte dalla campagna.

### 3.2 Tiri

Il master chiede un tiro solo quando l'esito è incerto e conta. Un banner mostra il tiro: cliccalo e i dadi cadono.

I dadi sono quelli di RPG Engine, non del master. Puoi sempre chiedere *[OOC: Quel tiro era vero?]*: anche per un tiro segreto, il master può dimostrare che è stato fatto prima che tu chiedessi.

Con l'impostazione **Dadi** su fisici, tira i tuoi dadi e scrivi il risultato: *[Ho tirato 14.]* I tiri che fai per gioco, dalla scheda o con **Tiro libero**, non contano mai.

### 3.3 Scene, scontri e viaggi

La storia procede per **scene**: uno scontro, un dialogo, un viaggio, un riposo. Alla fine di ogni scena il gioco salva da solo e la scena entra nel tuo diario.

In uno scontro il master gioca tutti i turni che non sono tuoi e si ferma quando devi decidere tu.

Di' dove vai, *Prendiamo la strada a nord verso Rocca*: RPG Engine calcola la distanza e i giorni, e si ferma se succede qualcosa lungo il cammino. Intanto i piani dei cattivi vanno avanti, e ne vedi i segni.

### 3.4 Salvataggi

RPG Engine salva la campagna alla fine di ogni scena. L'impostazione **Salvataggi** decide quando puoi tornare indietro:

- **Morte permanente**: mai.
- **Checkpoint**: all'ultimo salvataggio, solo quando il tuo personaggio muore.
- **libera**: a qualsiasi salvataggio, e puoi salvare quando vuoi.

In ogni modalità puoi ricominciare da capo, nella chat o in **Salvataggi**.

Dopo essere tornato indietro, la chat della dashboard ne apre una nuova da sola, perché la vecchia ricorda ciò che è stato annullato, e il master riprende dal salvataggio. Se non c'è nessuna chat aperta, la prossima che apri comincia da lì.

### 3.5 Fermarsi e riprendere

Fermati quando vuoi: è già tutto salvato. Chiudi la finestra della dashboard e poco dopo il gioco si ferma. Non si perde nulla.

Per tornare, apri RPG Engine dalla sua icona e clicca sulla tua campagna. Premi **Riprendi la chat** e scrivi al master: la storia riprende da dove l'avevi lasciata. La prossima volta puoi anche scegliere un'altra app AI.

### 3.6 Limiti e stop

Le **Mai nel gioco** (le linee) non compaiono mai nel gioco; i temi **Solo fuori scena** (i veli) accadono solo fuori scena. Li imposti in **Impostazioni**.

In qualsiasi momento scrivi *[stop]*: il master lascia quel contenuto e lo aggiunge alle tue linee.

### 3.7 Immagini

Il master può far creare immagini di luoghi, missioni e persone, come dice l'impostazione **Immagini**, e un ritratto del tuo personaggio quando lo chiedi. Le crea la tua app di IA, con il tuo piano; oppure, se sotto **Chi le fa** ne scegli un altro, come ElevenLabs, le crea quello, con il tuo piano lì. Se non ne compare nessuna, **Impostazioni** dice se questo computer può crearle.

Puoi anche dare al tuo personaggio, o a una pagina del mondo, un'immagine tua, dalla pagina stessa.

### 3.8 Comandi nella chat

Scrivi `/` all'inizio del campo: la chat elenca i suoi comandi. Scegline uno con le frecce e Invio o Tab, oppure continua a scrivere.

- `/roll 2d6+3`: tira i dadi per gioco; non contano.
- `/ooc parole`: di' qualcosa fuori gioco. `/ooc` da solo preme il fumetto tratteggiato.
- `/save nome`: salva la partita adesso; il nome è facoltativo.
- `/load`: apre i salvataggi, per tornare a uno.
- `/new`: apre una chat nuova, dopo che il master ha scritto ciò che è in sospeso.
- `/sheet`, `/map`, `/journal`, `/notes`: aprono quella pagina.
- `/help`: apre questa parte della guida.

`/me` prima delle tue parole non cambia nulla: ciò che scrivi è già del tuo personaggio. I comandi non arrivano mai al master; una parola con `/` che la chat non conosce non viene spedita.

---

## 4. La dashboard <!-- icon: party -->

La finestra in cui vedi la tua partita. Mostra solo ciò che il tuo personaggio sa.

- **Gioco**: la chat con il master, quando non è accanto alla pagina.
- **Gruppo**: la tua scheda, quelle dei tuoi compagni e i tiri.
- **Scena**: dove ti trovi, chi c'è e la mappa; in uno scontro, i turni.
- **Diario**: le missioni, la storia come un libro, le sessioni passate (le chat col master come le hai viste in gioco), i diari dei tuoi compagni e le tue note.
- **Mondo**: la mappa del mondo, ciò che il tuo personaggio sa, i documenti trovati e il calendario.
- **Mazzi**: compaiono quando nel gioco spunta un mazzo di carte. Qui si giocano le partite e si fanno le letture: quando il master lo chiede, tocchi tu le carte. Se non c'è una partita in corso, mescola e pesca per divertimento. Sopra il mazzo puoi farne ridisegnare il dorso, o darne uno tuo.
- **Salvataggi**: tornare indietro e ricominciare.
- **Impostazioni**: come giochi e come appare la pagina.
- **Pacchetti**: il sistema di gioco, le estensioni, i tuoi manuali e gli aggiornamenti: quando esce un nuovo RPG Engine, lo dice qui.

Sulla mappa del **Mondo** una città, da lontano, è un simbolo: ingrandisci e si apre nei suoi quartieri, nelle vie e negli isolati, coi luoghi che contiene. Vedi solo le vie e i luoghi che il tuo personaggio conosce: le vie accanto a dove è stato, e la città intera quando ne trova la mappa.

Se la pagina dice di non essere connessa, premi **Riapri la campagna**.

Per giocare dal telefono, da un tablet o da un altro computer, a casa: in **Impostazioni**, **Dashboard**, accendi **Accesso dal telefono** e inquadra il codice con il dispositivo, sulla stessa Wi-Fi del computer. Lo fai una volta sola: il dispositivo resta abbinato e puoi tenere la pagina nei preferiti. Da quel momento l'accesso si apre da solo a ogni partita, finché non lo spegni; **Dimentica i dispositivi** li scollega tutti. Windows può chiedere se Node.js può usare la rete: consentilo sulle reti private e imposta la Wi-Fi come rete privata. Il gioco viaggia in chiaro: usalo solo su una rete di cui ti fidi, come quella di casa; mai su una Wi-Fi pubblica, d'albergo o d'ufficio. Il gioco si chiude con l'ultima finestra del computer. Se il router assegna al computer un altro indirizzo, il preferito non apre più il gioco: inquadra di nuovo il codice.

Un **tema** cambia l'aspetto della pagina. Aggiungine uno in **Pacchetti**, poi sceglilo in **Impostazioni**, **Dashboard**, **Tema**. Per crearne uno tuo, scrivi `rpg package new "My theme"` in un terminale, dalla cartella in cui lo vuoi: crea la cartella del tema, con una pagina che spiega il resto, e la dashboard mostra ogni modifica man mano che salvi.

Se un tema rende la pagina difficile da leggere, aggiungi `#/settings/page` alla fine del suo indirizzo e scegline un altro sotto **Tema**.

---

## 5. Regole, manuali ed estensioni <!-- icon: dice -->

Un **sistema di gioco** sono i dati di un gioco: la scheda, le creature, gli oggetti, gli incantesimi e le regole. RPG Engine calcola la scheda; come si applica una regola, il master lo legge e decide, come al tavolo.

La **quinta edizione** contiene le regole gratuite del System Reference Document 5.1. Puoi giocare anche i contenuti di un manuale che hai: il master li scrive nella tua campagna.

**I tuoi manuali**: di' al master dove sono, o aggiungi la loro cartella in **Pacchetti**. Il master ci cerca le regole e cita il libro e la pagina. RPG Engine non li cambia mai e non li copia mai in una campagna.

**Regole della casa**: chiedile al master, *[Regola della casa: un 1 naturale in attacco ti fa cadere l'arma.]* Lui la tiene. Una decisione che prende una volta vale anche la volta dopo.

Le **estensioni** aggiungono qualcosa al gioco, come il meteo. Le scegli quando crei una campagna, in **Aggiungi qualcosa al gioco**, o dopo, in **Pacchetti**, o le chiedi al master.

---

## 6. Un'avventura tua <!-- icon: world -->

Se non c'è un mondo già scritto, il master lo costruisce dalla tua premessa, e lo conserva.

Per giocare un'avventura già scritta, premi **Nuova campagna**, poi **Un'avventura già scritta**: scegline una di quelle pubblicate su GitHub, o dai il suo link o il suo `.zip`. Vedi che cos'è e che cosa installa; ciò che decide lei, come il sistema di gioco, non ti viene chiesto. Puoi giocarla in un'altra lingua: il master parla la tua, i suoi nomi restano come sono scritti. Sotto **L'autore consiglia** puoi accendere le estensioni con cui è più bella: ognuna dice che cosa fa e che cosa sapere prima, e arriva già impostata. Se le lasci spente, le ritrovi dopo in **Pacchetti**.

Per giocare un'avventura o un libro che hai, allega il suo file in chat con la graffetta e chiedi: *[Importa questa avventura come nostra campagna. Non dirmi niente di ciò che contiene.]* Oppure scrivi il suo percorso, come `D:\Libri\avventura.pdf`: un file fuori dalla campagna si legge solo dopo il tuo sì. Si legge meglio come testo, EPUB, Word o PDF con il testo selezionabile.

Tutto il documento va all'azienda dell'IA che lo legge. Una campagna si gioca una volta: per rigiocare la stessa avventura, crea una campagna nuova.

### 6.1 Scrivere un'avventura

Puoi anche scrivere un'avventura, da giocare tu o altre persone, con un'IA come **coautore**. Premi **Crea un'avventura**, dagli un **Nome**, una **Lingua** e un **Sistema di gioco**, poi premi **Crea**. Si trova nella cartella `Adventures` dentro `RPG Engine`, e la finestra di RPG Engine la elenca sotto **Avventure in scrittura**.

Qui non si gioca: il coautore conosce ogni segreto e ne parla apertamente. Apri la chat e premi **Comincia**. Prima vi accordate su come lavorare: quanto scrive ciascuno e che cosa leggi prima che venga inserito. Poi il coautore propone, aspetta il tuo sì, scrive e ti dice che cosa ha scritto e dove. Allega con la graffetta le tue note, le mappe o un'intera cartella: il coautore le legge e ti chiede a che cosa servono.

La pagina **Avventura** è il documento per chi dovrà condurla: i capitoli, i personaggi e le fazioni, i segreti. Cresce man mano che scrivi e indica che cosa manca ancora: **Serve per esportarla**. Premi **Chiedi al coautore** accanto a una riga perché colmi quella lacuna.

Quando non manca più nulla, chiedi al coautore di esportarla, oppure premi **Esporta…** in **Pacchetti**: ottieni un file `.zip` da tenere o da dare ad altre persone. Per giocarla, comincia una **Nuova campagna** con lei e scegli il file `.zip`.

Per averla su carta, premi **Stampa…** accanto a **Esporta…**: si apre come un libro, con l'indice, le mappe, le statistiche del sistema di gioco che usa e, in fondo, i fogli da dare ai giocatori, una mappa o una lettera per foglio, senza segreti. Scegli la carta e i fogli, poi stampala o salvala in PDF. Si stampa anche un'avventura non ancora finita, con quello che c'è.

---

## 7. I tuoi dati <!-- icon: lock -->

- Una campagna è una cartella. Contiene i segreti della campagna, anche le tue chat col master: non devi mai aprirla.
- RPG Engine legge e scrive solo in quella cartella. I tuoi manuali li legge soltanto; qualsiasi altra cosa fuori dalla campagna, solo dopo il tuo sì in una finestra del computer.
- Nella chat della dashboard il master non apre da sé nessuno dei tuoi file.
- Quello che scrivi va all'azienda il cui modello fa da master, secondo i termini del tuo account. Con un modello locale resta sul tuo computer.
- Un sistema di gioco o un'estensione che non è nostra è codice che gira sul tuo computer: arriva solo col tuo sì. Di' sì solo ad autori di cui ti fidi.
- **Collega GitHub**, nelle **Impostazioni**, tiene una copia della campagna in un repository privato tuo e ne fa i commit per te. Fai entrare le chat solo finché il repository resta privato.
- Con **Accesso dal telefono** attivo, la partita passa in chiaro dal computer al telefono sulla rete di casa, senza servizi esterni: chi è sulla stessa rete potrebbe leggerla.
- Per una città reale, i servizi che ne mandano la mappa vedono il tuo indirizzo IP e il luogo che cerchi: quello di OpenStreetMap per la ricerca, Protomaps, tramite Cloudflare, oppure, se non risponde, Source Cooperative, per le strade, una volta per città. Quale servizio usare per la ricerca, RPG Engine lo chiede al sito del progetto su GitHub, al più una volta al giorno: il sito vede il tuo indirizzo IP e nient'altro. Con un indirizzo o un file tuo, solo quello.
- L'estensione del meteo può mostrare il tempo reale di una città, ed è spenta finché non la scegli nelle **Impostazioni**: a quel punto Open-Meteo vede il tuo indirizzo IP e quella città. Il suo servizio è gratuito solo per uso non commerciale.
