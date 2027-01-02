<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine : le guide complet

**RPG Engine** te permet de jouer à un jeu de rôle sur table avec une **IA comme MJ**. Tu joues dans le **Tableau de bord**, une fenêtre sur ton ordinateur avec ta fiche, les dés, les cartes, ton journal et le **chat** avec le MJ.

Ce guide t'explique comment jouer. La page explique ses propres boutons : laisse le pointeur sur l'un d'eux pour voir à quoi il sert.

## Démarrage rapide <!-- icon: send -->

1. Installe **Node.js** depuis [nodejs.org](https://nodejs.org) (la version LTS).
2. Ouvre un nouveau terminal et écris `npm install -g rpg-engine`. Si Windows répond que l'exécution de scripts est désactivée, écris `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, réponds oui et réessaie.
3. Écris `rpg open` : cela place l'icône de RPG Engine sur ton bureau ([2.2](#22-installing)). Ensuite, tu lances RPG Engine depuis l'icône.
4. Appuie sur **Nouvelle campagne**, choisis **Une nouvelle histoire**, donne-lui un nom et appuie sur **Créer** ([2.3](#23-a-new-campaign)).
5. Dans le chat, choisis ton appli d'IA et son modèle ([2.4](#24-connect-your-ai)) : Claude Code demande un abonnement Claude payant, Codex un compte ChatGPT, gratuit ou payant. Appuie sur **Ouvrir le chat**, puis sur **Commencer**.

La première réponse peut prendre quelques minutes. Ensuite, le MJ te demande comment tu veux jouer, et vous créez ton personnage ensemble.

## 1. Qu'est-ce que RPG Engine <!-- icon: about -->

| Qui | Ce qu'il fait |
|---|---|
| **Toi** | Tu joues ton personnage : ce qu'il fait, dit et tente. |
| **Le MJ** (l'IA) | Raconte l'histoire, joue tous les autres personnages, décide de ce qui arrive, demande des jets. |
| **RPG Engine** | Garde le monde dans des fichiers, lance les dés, compte les points de vie, l'argent, le temps et les distances, garde les secrets jusqu'à ce que tu les découvres. |

Le monde reste donc le même d'une soirée à l'autre, même dans un nouveau chat, même avec une autre IA :

- **Ce qui a été dit reste vrai.** Un méchant mort reste mort.
- **Les dés sont réels.** Le MJ ne peut pas les modifier, sauf à la difficulté la plus facile.
- **Les secrets restent secrets.** Le MJ ne te dit jamais ce que ton personnage ne sait pas.
- **Le monde bouge.** Les menaces avancent pendant que vous vous reposez ou voyagez.
- **Une campagne est un dossier** sur ton ordinateur : arrête-toi quand tu veux, reprends plus tard.

Un jeu prend la forme d'un système de jeu : aujourd'hui, le nôtre est la **cinquième édition**, tirée du System Reference Document 5.1, gratuit. Sans système de jeu, tu joues en mode libre, une histoire sans chiffres.

---

## 2. Pour commencer <!-- icon: path -->

### 2.1 Ce qu'il te faut

- Un ordinateur sous Windows, macOS ou Linux.
- **Node.js 24** ou plus récent, sur [nodejs.org](https://nodejs.org).
- Un **terminal**, seulement pour installer : sous Windows, Terminal ou PowerShell ; sous macOS, Terminal.
- Une **appli d'IA** pour le MJ, avec ton propre compte ([2.4](#24-connect-your-ai)).

### 2.2 Installer

```text
npm install -g rpg-engine
rpg open
```

La première ligne installe RPG Engine. Si npm propose de se mettre à jour, tu peux l'ignorer.

`rpg open` ouvre la fenêtre de RPG Engine. La première fois, il place aussi une icône sur ton bureau et dans ton menu : ensuite, tu lances RPG Engine depuis l'icône. Pour la retirer, écris `rpg icon --remove`.

Si l'installation échoue, vérifie que `node --version` indique 24 ou plus. Si Windows répond que l'exécution de scripts est désactivée, écris `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` et réponds oui. Sous Windows, garde RPG Engine et tes campagnes hors des chemins qui contiennent `&`.

### 2.3 Une nouvelle campagne

Appuie sur **Nouvelle campagne** et choisis **Une nouvelle histoire**, ou **Une aventure déjà écrite** ([6](#6-your-own-adventure)). Donne-lui un **Nom**, une **Langue** et un **Système de jeu**. Le MJ fait le reste avec toi. Appuie sur **Créer** : la campagne s'ouvre dans une fenêtre à part.

Le MJ et le tableau de bord parlent la langue de la campagne. Le texte des règles de la cinquième édition existe en anglais, en français, en allemand, en italien et en espagnol ; dans une autre langue, le MJ te le raconte dans la tienne.

La campagne est un dossier à son nom, dans le dossier `RPG Engine` de ton dossier personnel. La fois suivante, clique sur sa carte.

### 2.4 Connecter ton IA

Le MJ tourne dans une **appli d'IA** sur ton ordinateur, avec ton compte. Tu ne l'ouvres jamais toi-même : RPG Engine la lance, et tu joues dans sa page. Un chat web comme claude.ai ou ChatGPT ne suffit pas : le MJ doit pouvoir accéder aux fichiers de la campagne.

- **Claude Code** : un abonnement Claude payant (Pro ou supérieur).
- **Codex** : un compte ChatGPT, gratuit ou payant.
- **OpenCode** : aucun compte ; quelques modèles gratuits pour une durée limitée, ou ceux de ton propre fournisseur, y compris les modèles locaux.
- **Antigravity** : un compte Google ; son offre gratuite a des limites hebdomadaires.

Dans le chat, choisis l'appli, son **Modèle** et la **Réflexion du MJ**. Si l'appli manque ou si tu n'es pas connecté, un bouton l'installe, te connecte ou ouvre son site. RPG Engine ne voit jamais ton mot de passe.

Une soirée de jeu, c'est un long chat : avec les abonnements les plus modestes, tu peux atteindre la limite avant la fin de la soirée. Joue avec le plus grand modèle dont tu disposes : un petit modèle se laisse plus facilement convaincre de révéler des secrets.

Nous jouons et testons surtout RPG Engine avec **Claude Code**. Antigravity est **en test** : il peut sortir du jeu, et il garde tes chats dans une mémoire que tu ne peux pas désactiver. Ce que tu y écris part chez Google, qui peut le faire relire par des personnes. RPG Engine n'est pas un produit Google.

Plusieurs des modèles gratuits d'OpenCode peuvent utiliser ce que tu écris pour s'améliorer, et certains le conservent : n'y écris rien de personnel. [La page d'OpenCode](https://opencode.ai/docs/zen/) précise lesquels.

### 2.5 Le premier chat

Appuie sur **Ouvrir le chat**, puis sur **Commencer**. La première réponse peut prendre quelques minutes. Ensuite, une nouvelle campagne passe par trois étapes :

1. **Paramètres** : le MJ te demande comment tu veux jouer, quelques questions à la fois : la dureté du monde, la possibilité de mourir, le moment où tu peux revenir à une sauvegarde. Écris *À toi de décider* pour lui laisser le choix. Tout peut changer plus tard.
2. **Session zéro** : tu crées ton personnage avec le MJ, comme à une table. RPG Engine fait les calculs de la fiche. Si tu as déjà un personnage, joins sa fiche dans le chat avec le trombone, ou colle-la.
3. **Jeu** : le MJ installe la première scène.

---

## 3. Jouer <!-- icon: chat -->

### 3.1 Parler avec le MJ

Écris ce que fait ou dit ton personnage :

> Je demande à l'aubergiste qui d'autre est passé ce soir.

Tu dis ce que tu tentes ; le MJ dit ce qui arrive. Il ne décide jamais à la place de ton personnage.

Pour parler hors de l'histoire, appuie sur la bulle en pointillés à côté du champ avant d'écrire, ou écris `[OOC: …]` (hors personnage)&nbsp;: *[OOC: Comment fonctionne la lutte ?]* Tu peux interroger le MJ sur les règles, ou sur le fonctionnement du Tableau de bord.

**Les personnages importants** parlent pour eux-mêmes. Chacun ne sait que ce qu'il sait et ce qu'il a entendu en étant là ; il peut refuser de t'aider, mentir ou garder un secret. Dans **Paramètres**, tu choisis si cela arrive aux moments qui comptent ou à chaque réplique.

Quand le MJ te pose une question, réponds avec ses boutons ou avec tes propres mots. Tu peux aussi agir depuis ta fiche : clique sur une arme, un sort ou un objet, et choisis ce que tu en fais.

**Ordres permanents** : dis à tes compagnons quelque chose qui doit durer, par exemple *Désormais, laissez toujours un ennemi en vie*. Le MJ le garde jusqu'à ce que tu le retires.

**L'anneau** sous le champ, à côté du modèle, montre quelle part du chat le MJ a sous les yeux. Au-delà, le MJ résume le chat et continue ; quand il est presque plein, la page propose un nouveau chat, et le MJ repart de la campagne.

### 3.2 Jets

Le MJ ne demande un jet que lorsque l'issue est incertaine et compte. Une bannière affiche le jet : clique dessus et les dés tombent.

Les dés appartiennent à RPG Engine, pas au MJ. Tu peux toujours demander *[Ce jet était-il réel ?]* : même pour un jet secret, le MJ peut prouver qu'il a été fait avant ta question.

Quand le réglage **Dés** est sur physiques, lance tes propres dés et écris le résultat : *[J'ai fait 14.]* Les jets que tu fais pour le plaisir, depuis ta fiche ou avec **Jet libre**, ne comptent jamais.

### 3.3 Scènes, combats et voyages

L'histoire se déroule en **scènes** : un combat, une conversation, un voyage, un repos. À la fin de chaque scène, le jeu se sauvegarde tout seul, et la scène entre dans ton journal.

Dans un combat, le MJ joue chaque tour qui n'est pas le tien, et s'arrête quand tu dois décider.

Dis où tu vas, *On prend la route du nord vers Rocca* : RPG Engine calcule la distance et les jours, et s'arrête si quelque chose se passe en route. Pendant ce temps, les plans des méchants avancent, et tu en vois les signes.

### 3.4 Sauvegardes

RPG Engine sauvegarde la campagne à la fin de chaque scène. Le réglage **Sauvegardes** décide du moment où tu peux revenir en arrière :

- **Mort définitive** : jamais.
- **Point de sauvegarde** : à la dernière sauvegarde, seulement quand ton personnage meurt.
- **libre** : à n'importe quelle sauvegarde, et tu peux sauvegarder quand tu veux.

Dans tous les modes, tu peux recommencer, dans le chat ou dans **Sauvegardes**.

Après un retour en arrière, le chat du Tableau de bord en ouvre un nouveau tout seul, car l'ancien se souvient de ce qui a été annulé, et le MJ reprend à partir de la sauvegarde. Si aucun chat n'est ouvert, le prochain que tu ouvres commence là.

### 3.5 S'arrêter et reprendre

Arrête-toi quand tu veux : tout est déjà sauvegardé. Ferme la fenêtre du Tableau de bord, et peu après le jeu s'arrête. Rien n'est perdu.

Pour revenir, ouvre RPG Engine depuis son icône et clique sur ta campagne. Appuie sur **Reprendre le chat** et écris au MJ : l'histoire reprend là où vous l'aviez laissée. La fois suivante, tu peux aussi choisir une autre appli d'IA.

### 3.6 Limites et stop

Les **Lignes** n'apparaissent jamais dans le jeu ; les **Voiles** n'ont lieu que hors champ. Tu les règles dans **Paramètres**.

À tout moment, écris *[stop]* : le MJ abandonne ce contenu et l'ajoute à tes lignes.

### 3.7 Images

Le MJ peut faire créer des images des lieux, des quêtes et des personnes, selon le réglage **Images**, ainsi qu'un portrait de ton personnage quand tu le demandes. Ton appli d'IA les crée, sur ton abonnement. Si tu en choisis une autre sous **Qui les crée**, par exemple ElevenLabs, c'est elle qui les crée, sur ton abonnement chez elle. Si aucune image n'apparaît, **Paramètres** indique si cet ordinateur peut en créer.

Tu peux aussi donner à ton personnage, ou à une page du monde, une image à toi, depuis la page elle-même.

### 3.8 Commandes dans le chat

Tape `/` au début du champ : le chat liste ses commandes. Choisis-en une avec les flèches et Entrée ou Tab, ou continue à écrire.

- `/roll 2d6+3` : lancer des dés pour le plaisir ; ils ne comptent pour rien.
- `/ooc mots` : dire quelque chose hors du jeu. `/ooc` seul appuie sur la bulle en pointillés.
- `/save nom` : sauvegarder la partie maintenant ; le nom est facultatif.
- `/load` : ouvrir les sauvegardes, pour revenir à l'une d'elles.
- `/new` : commencer un nouveau chat, une fois que le MJ a noté ce qui est en cours.
- `/sheet`, `/map`, `/journal`, `/notes` : ouvrir cette page.
- `/help` : ouvrir cette partie du guide.

`/me` avant tes mots ne change rien : ce que tu écris est déjà dit par ton personnage. Les commandes n'arrivent jamais jusqu'au MJ ; un mot commençant par `/` que le chat ne connaît pas n'est pas envoyé non plus.

---

## 4. Le tableau de bord <!-- icon: party -->

La fenêtre où tu vois ta partie. Elle ne montre que ce que ton personnage sait.

- **Roleplay** : le chat avec le MJ, quand il n'est pas à côté de la page.
- **Groupe** : ta fiche, celles de tes compagnons et les jets.
- **Scène** : où tu es, qui est là et la carte ; pendant un combat, les tours.
- **Journal** : les quêtes, l'histoire comme un livre, les sessions passées (tes chats avec le MJ tels que tu les as vus en jeu), les journaux de tes compagnons et tes notes.
- **Monde** : la carte du monde, ce que sait ton personnage, les documents trouvés et le calendrier.
- **Paquets** : dès qu'un paquet de cartes apparaît dans la partie. Les jeux et les tirages se jouent ici : quand le MJ le demande, tu touches les cartes. Sans jeu en cours, mélange et tire pour le plaisir. Sur le paquet, tu peux faire redessiner son dos, ou donner le tien.
- **Sauvegardes** : revenir en arrière et recommencer.
- **Paramètres** : comment tu joues, et l'aspect de la page.
- **Paquets** : le système de jeu, les extensions, tes manuels, et les mises à jour : quand une nouvelle version de RPG Engine sort, elle est signalée ici.

Sur la carte du **Monde**, une ville est un symbole vu de loin : zoome, et elle s'ouvre en quartiers, rues et pâtés de maisons, avec les lieux qu'ils contiennent. Tu ne vois que les rues et les lieux que ton personnage connaît : les rues voisines de ceux où il est passé, et la ville entière une fois que tu trouves sa carte.

Si la page indique qu'elle n'est pas connectée, appuie sur **Rouvrir la campagne**.

Pour jouer depuis ton téléphone, une tablette ou un autre ordinateur, chez toi : dans **Paramètres**, **Tableau de bord**, active **Accès depuis le téléphone** et cadre le code avec l'appareil, sur le même Wi-Fi que l'ordinateur. Tu le fais une seule fois : l'appareil reste associé, et tu peux garder la page dans tes favoris. Ensuite, l'accès s'ouvre tout seul à chaque partie, jusqu'à ce que tu le désactives ; **Oublier les appareils** les dissocie tous. Windows peut demander si Node.js peut utiliser le réseau : autorise-le sur les réseaux privés, et règle le Wi-Fi comme réseau privé. Le jeu circule sans chiffrement : utilise-le seulement sur un réseau de confiance, comme celui de ta maison ; jamais sur un Wi-Fi public, d'hôtel ou de bureau. La partie se termine avec la dernière fenêtre de l'ordinateur. Si le routeur donne une autre adresse à l'ordinateur, le favori n'ouvre plus la partie : cadre à nouveau le code.

Un **Thème** change l'aspect de la page. Ajoutes-en un dans **Paquets**, puis choisis-le dans **Paramètres**, **Tableau de bord**, **Thème**. Pour créer le tien, écris `rpg package new "Mon thème"` dans un terminal, depuis le dossier où tu veux le mettre : cela crée le dossier du thème, avec une page qui explique la suite, et le tableau de bord montre chaque changement dès que tu l'enregistres.

Si un thème rend la page difficile à lire, ajoute `#/settings/page` à la fin de son adresse, puis choisis-en un autre sous **Thème**.

---

## 5. Règles, manuels et extensions <!-- icon: dice -->

Un **Système de jeu** réunit les données d'un jeu : la fiche, les créatures, les objets, les sorts et les règles. RPG Engine calcule la fiche. Pour l'application d'une règle, le MJ lit et décide, comme à une table.

La **cinquième édition** contient les règles libres du System Reference Document 5.1. Tu peux aussi jouer du contenu tiré d'un livre que tu possèdes : le MJ l'écrit dans ta campagne.

**Tes manuels** : indique au MJ où ils se trouvent, ou ajoute leur dossier dans **Paquets**. Le MJ y cherche les règles et cite le livre et la page. RPG Engine ne les modifie jamais et ne les copie jamais dans une campagne.

**Règles maison** : demande au MJ, *[House rule: a natural 1 on an attack means you drop your weapon.]* Il retient la règle. Une décision qu'il prend une fois vaut aussi les fois suivantes.

**Les extensions** ajoutent un élément au jeu, comme la météo. Choisis-les quand tu crées une campagne, sous **Ajouter quelque chose au jeu**, ou plus tard dans **Paquets**, ou demande au MJ.

---

## 6. Ta propre aventure <!-- icon: world -->

Sans monde écrit, le MJ en construit un à partir de ton point de départ, et le conserve.

Pour jouer une aventure déjà écrite, appuie sur **Nouvelle campagne**, puis sur **Une aventure déjà écrite** : choisis l'une de celles publiées sur GitHub, ou donne son lien ou son `.zip`. Tu vois ce qu'elle est et ce qu'elle installe ; ce qu'elle décide, comme son système de jeu, ne t'est pas demandé. Tu peux la jouer dans une autre langue : le MJ parle la tienne, les noms de l'aventure restent tels qu'ils sont écrits. Sous **L'auteur conseille**, tu peux activer les extensions avec lesquelles elle est meilleure : chacune dit ce qu'elle fait et ce qu'il faut savoir d'abord, et arrive déjà réglée. Si tu les laisses désactivées, tu les retrouves plus tard dans **Paquets**.

Pour jouer une aventure ou un livre que tu possèdes, joins son fichier dans le chat avec le trombone et demande : *[OOC : Importe cette aventure comme notre campagne. Ne me raconte rien de ce qu'elle contient.]* Ou écris son chemin, comme `D:\Books\adventure.pdf` : un fichier extérieur à la campagne n'est lu qu'après ton accord. Il se lit mieux en texte, en EPUB, en document Word ou en PDF dont le texte peut être sélectionné.

Le document entier est transmis à l'entreprise de l'IA qui le lit. Une campagne se joue une seule fois : pour rejouer la même aventure, crée une nouvelle campagne.

### 6.1 Écrire une aventure

Tu peux aussi écrire une aventure, pour toi ou pour d'autres joueurs, avec une IA comme **Coauteur**. Appuie sur **Créer une aventure**, donne-lui un **Nom**, une **Langue** et un **Système de jeu**, puis appuie sur **Créer**. Elle est placée dans le dossier `Adventures` à l'intérieur de `RPG Engine`, et la fenêtre de RPG Engine la liste sous **Aventures en cours d'écriture**.

Rien n'est joué ici : le coauteur connaît tous les secrets et en parle ouvertement. Ouvre le chat et appuie sur **Commencer**. Vous convenez d'abord de votre façon de travailler : la part d'écriture de chacun, et ce que tu relis avant que quelque chose soit ajouté. Ensuite, le coauteur propose, attend ton accord, écrit, et t'indique ce qu'il a écrit et où. Joins tes notes, tes cartes ou un dossier entier avec le trombone : le coauteur les lit et demande à quoi elles servent.

La page **Aventure** est le document destiné à la personne qui fera jouer l'aventure : ses chapitres, ses personnages et ses factions, ses secrets. Elle s'enrichit au fil de l'écriture et indique ce qui est encore **Requis pour l'export**. Appuie sur **Demander au coauteur** à côté d'une ligne pour qu'il comble ce manque.

Quand il ne manque plus rien, demande au coauteur de l'exporter, ou appuie sur **Exporter…** dans **Paquets** : tu obtiens un `.zip` à garder ou à donner à d'autres. Pour y jouer, commence une **Nouvelle campagne** avec cette aventure et choisis le `.zip`.

Pour l'avoir sur papier, appuie sur **Imprimer…** à côté de **Exporter…** : l'aventure s'ouvre comme un livre, avec son sommaire, ses cartes, les chiffres du système de jeu qu'elle utilise et, à la fin, les feuilles à remettre aux joueurs, une carte ou une lettre chacune, sans aucun secret. Choisis le papier et les feuilles, puis imprime-la ou enregistre-la en PDF. Une aventure encore inachevée s'imprime aussi, avec ce qu'elle contient.

---

## 7. Tes données <!-- icon: lock -->

- Une campagne est un dossier. Il contient les secrets de la campagne, ainsi que tes conversations avec le MJ : tu n'as jamais besoin de l'ouvrir.
- RPG Engine lit et écrit uniquement dans ce dossier. Tes manuels, il les lit seulement. Tout le reste en dehors de la campagne, il n'y touche qu'après ton accord, dans une fenêtre de ton ordinateur.
- Dans le chat du tableau de bord, le MJ n'ouvre aucun de tes fichiers de lui-même.
- Ce que tu écris est transmis à l'entreprise dont le modèle joue le MJ, selon les conditions de ton compte. Avec un modèle local, tout reste sur ton ordinateur.
- Un système de jeu ou une extension qui ne vient pas de nous est du code qui s'exécute sur ton ordinateur : il n'est installé qu'avec ton accord. Donne ton accord uniquement à des auteurs de confiance.
- **Connecter GitHub**, dans les **Paramètres**, garde une copie de la campagne dans un dépôt privé à toi et y fait les commits à ta place. N'y laisse entrer tes conversations que si le dépôt reste privé.
- Quand l'**Accès depuis le téléphone** est activé, le jeu circule sans chiffrement de l'ordinateur au téléphone, sur ton réseau domestique, sans passer par aucun service extérieur : toute personne présente sur ce réseau pourrait le lire.
- Pour une ville réelle, les services qui envoient sa carte voient ton adresse IP et le lieu que tu cherches : ceux d'OpenStreetMap pour la recherche ; ceux de Protomaps, via Cloudflare, ou, s'ils ne répondent pas, ceux de Source Cooperative, pour les rues, une seule fois par ville. Pour savoir quel service de recherche utiliser, RPG Engine interroge le site du projet sur GitHub, au plus une fois par jour : ce site voit ton adresse IP, et rien d'autre. Avec ta propre adresse ou ton propre fichier, seul celui-là les voit.
- L'extension météo peut montrer le temps qu'il fait vraiment dans une ville. Elle ne le fait que si tu le choisis dans **Paramètres** : Open-Meteo voit alors ton adresse IP et cette ville. Son service n'est gratuit que pour un usage non commercial.
