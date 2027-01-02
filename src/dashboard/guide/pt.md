<!-- Translated from en.md, paragraph by paragraph, by npm run translate: cdcc612c,399391de,b9b941d4 f2f35057,84d4ba93,3661674f 128c5761,5e6cbafc,cd16e5a6,df844d16,54eb7440,cb3f91d5 5faea867,7780116a,257e14ef,8b9540c8,e6bcc348,b21fdaf2,b215d13b,dc851a2f,4e73872a,e81a60e7,ca43d254,38b42932,07c079ea,07097f5a,5776f364,99bad4f2,b3bfa381,d81788dc,969f9c29,06d7d789,95f63083,762d8cc4,cb3f91d5 09eaf555,63d0c1fb,5a20c405,46692547,2429eeb8,6b9ce13c,c041b897,6e4bdfd4,84538436,e2bbbecf,b0846f60,d476cb45,5145bf8e,bdf76e0b,ed46bb4c,6b0f127a,dacddf54,f1889524,64f26156,26b982a6,9f64dfc4,d7cd4a76,3242ef0b,32cb68d5,25225259,26be1138,b639004d,f8693a91,6a5febbd,8f855240,3b069856,67f31729,abbef715,42a0e1fa,0be8176a,b3b2f076,cb3f91d5 ec2eeb06,d286e13a,21a947b9,539337ac,9df7b51c,f828b9c4,a68499ba,4c3296ed,cb3f91d5 5c9936b5,4cb1181b,c29efa25,6970b493,25f5a468,1520e8a9,cb3f91d5 7157db71,74001149,ed123372,ac5a03da,47fbf52f,7eb5985a,ac9efa50,e8375d12,24ec2f8b,91b6a1c9,51a9f54b,cb3f91d5 3cb2d6e9,6d7b1c2d. Change the English, then run it again. -->
# RPG Engine: o guia completo

**RPG Engine** permite que você jogue um jogo de RPG de mesa com uma **IA como mestre**. Você joga no **Painel**, uma janela no seu computador com sua ficha, os dados, os mapas, seu diário e o **chat** com o mestre.

Este guia explica como jogar. A própria página explica seus botões: deixe o ponteiro sobre um deles para ver o que ele faz.

## Início rápido <!-- icon: send -->

1. Instale o **Node.js** em [nodejs.org](https://nodejs.org) (a versão LTS).
2. Abra um terminal novo e escreva `npm install -g rpg-engine`. Se o Windows disser que a execução de scripts está desabilitada, escreva `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, responda sim e tente de novo.
3. Escreva `rpg open`: ele coloca o ícone do RPG Engine na sua área de trabalho ([2.2](#22-installing)). Daí em diante, você inicia o RPG Engine pelo ícone.
4. Clique em **Nova campanha**, escolha **Uma história nova**, dê um nome a ela e clique em **Criar** ([2.3](#23-a-new-campaign)).
5. No chat, escolha seu app de IA e o modelo dele ([2.4](#24-connect-your-ai)): o Claude Code exige um plano pago do Claude; o Codex, uma conta do ChatGPT, gratuita ou paga. Clique em **Abrir o chat** e depois em **Começar**.

A primeira resposta pode levar alguns minutos. Depois, o mestre pergunta como você quer jogar, e vocês criam seu personagem juntos.

## 1. O que é o RPG Engine <!-- icon: about -->

| Quem | O que faz |
|---|---|
| **Você** | Interpreta seu personagem: o que ele faz, diz e tenta. |
| **O mestre** (a IA) | Conta a história, interpreta todas as outras pessoas, decide o que acontece e pede rolagens. |
| **RPG Engine** | Guarda o mundo em arquivos, rola os dados, conta pontos de vida, dinheiro, tempo e distâncias, e mantém os segredos até você descobri-los. |

Assim, o mundo continua o mesmo de uma noite para a outra, mesmo em um novo chat, mesmo com outra IA:

- **O que foi dito continua valendo.** Um vilão morto continua morto.
- **Os dados são de verdade.** O mestre não pode alterá-los, exceto na dificuldade mais fácil.
- **Segredos continuam secretos.** O mestre nunca conta o que seu personagem não sabe.
- **O mundo se move.** As ameaças avançam enquanto você descansa ou viaja.
- **Uma campanha é uma pasta** no seu computador: pare quando quiser e continue depois.

Um jogo vem como um sistema de jogo: hoje o nosso é a **quinta edição**, do System Reference Document 5.1, gratuito. Sem um sistema, você joga de forma livre, uma história sem números.

---

## 2. Primeiros passos <!-- icon: path -->

### 2.1 O que você precisa

- Um computador com Windows, macOS ou Linux.
- **Node.js 24** ou mais recente, de [nodejs.org](https://nodejs.org).
- Um **terminal**, só para instalar: no Windows, Terminal ou PowerShell; no macOS, Terminal.
- Um **app de IA** para o mestre, com sua própria conta ([2.4](#24-connect-your-ai)).

### 2.2 Instalação

```text
npm install -g rpg-engine
rpg open
```

A primeira linha instala o RPG Engine. Se o npm se oferecer para se atualizar, você pode ignorar.

O `rpg open` abre a janela do RPG Engine. Na primeira vez, ele também coloca um ícone na sua área de trabalho e no seu menu: daí em diante, você inicia pelo ícone. Para tirá-lo, escreva `rpg icon --remove`.

Se a instalação falhar, confira se `node --version` mostra 24 ou mais. Se o Windows disser que a execução de scripts está desabilitada, escreva `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` e responda sim. No Windows, mantenha o RPG Engine e suas campanhas fora de caminhos que contenham `&`.

### 2.3 Uma nova campanha

Clique em **Nova campanha** e escolha **Uma história nova** ou **Uma aventura pronta** ([6](#6-your-own-adventure)). Informe o **Nome**, o **Idioma** e o **Sistema de jogo**. O mestre faz o resto com você. Clique em **Criar**: a campanha abre em uma janela própria.

O mestre e a página falam o idioma da campanha. O texto das regras da quinta edição está em inglês, francês, alemão, italiano e espanhol; em outro idioma, o mestre o conta no seu.

A campanha é uma pasta com o nome dela, dentro da pasta `RPG Engine` da sua pasta de usuário. Da próxima vez, clique no cartão dela.

### 2.4 Conectar sua IA

O mestre roda em um **app de IA** no seu computador, com sua conta. Você nunca o abre por conta própria: o RPG Engine o inicia, e você joga na página dele. Um chat da web, como o claude.ai ou o ChatGPT, não basta: o mestre precisa acessar os arquivos da campanha.

- **Claude Code**: um plano pago do Claude (Pro ou superior).
- **Codex**: uma conta do ChatGPT, gratuita ou paga.
- **OpenCode**: sem conta; alguns modelos gratuitos por tempo limitado, ou os do seu próprio provedor, inclusive locais.
- **Antigravity**: uma conta Google; o uso gratuito tem limites semanais.

No chat, escolha o app, o **Modelo** e o **Raciocínio do mestre**. Se o app não estiver instalado ou você não tiver entrado na conta, um botão o instala, faz o login ou abre o site dele. O RPG Engine nunca vê sua senha.

Uma noite de jogo é um chat longo: nos planos menores, você pode chegar ao limite antes de a noite acabar. Jogue com o maior modelo que você tiver: é mais fácil convencer um modelo pequeno a revelar segredos.

Nós jogamos e testamos o RPG Engine mais com o **Claude Code**. O Antigravity está **em teste**: ele pode sair do jogo e guarda seus chats em uma memória que não pode ser desligada. O que você escreve ali vai para o Google, que pode pedir a pessoas que leiam. O RPG Engine não é um produto do Google.

Vários dos modelos gratuitos do OpenCode podem usar o que você escreve para se aprimorar, e alguns guardam esse conteúdo: não escreva nada pessoal ali. A [página do OpenCode](https://opencode.ai/docs/zen/) diz quais são.

### 2.5 O primeiro chat

Clique em **Abrir o chat** e depois em **Começar**. A primeira resposta pode levar alguns minutos. Depois, uma campanha nova passa por três etapas:

1. **Configurações**: o mestre pergunta como você quer jogar, algumas perguntas por vez: quão difícil é o mundo, se o personagem pode morrer, quando é possível voltar a um jogo salvo. Escreva *Você decide* para deixar que o mestre escolha. Tudo pode mudar depois.
2. **Sessão zero**: você cria seu personagem com o mestre, como em uma mesa. O RPG Engine faz as contas da ficha. Se você já tem um personagem, anexe a ficha dele no chat com o clipe de papel, ou cole.
3. **Jogar**: o mestre monta a primeira cena.

---

## 3. Jogando <!-- icon: chat -->

### 3.1 Conversando com o mestre

Escreva o que seu personagem faz ou diz:

> Pergunto ao estalajadeiro quem mais passou por aqui esta noite.

Você diz o que tenta; o mestre diz o que acontece. O mestre nunca decide pelo seu personagem.

Para falar fora da história, clique no balão tracejado ao lado do campo antes de escrever, ou escreva `[OOC: …]` (out of character, ou "fora do personagem"): *[OOC: Como funciona a agarrada?]* Você pode perguntar ao mestre sobre as regras ou sobre como o painel funciona.

**Os personagens importantes** falam por si. Cada um sabe apenas o que sabe e o que ouviu enquanto estava presente; podem recusar um pedido seu, mentir ou guardar um segredo. Em **Configurações**, você escolhe se isso acontece nos momentos decisivos ou a cada fala.

Quando o mestre perguntar algo a você, responda com os botões dele ou com suas próprias palavras. Você também pode agir pela ficha: clique em uma arma, uma magia ou um item e escolha o que fazer.

**Ordens permanentes**: diga aos seus companheiros algo que deva durar, como *De agora em diante, deixem sempre um vivo*. O mestre mantém essa ordem até você cancelá-la.

**O anel** abaixo do campo, ao lado do modelo, mostra quanto do chat o mestre tem diante de si. Passado esse limite, o mestre resume o chat e segue em frente; quando o chat está quase cheio, a página oferece um novo chat, e o mestre recomeça a partir da campanha.

### 3.2 Rolagens

O mestre só pede uma rolagem quando o resultado é incerto e importa. Um aviso mostra a rolagem: clique nele e os dados caem.

Os dados são do RPG Engine, não do mestre. Você sempre pode perguntar *[Essa rolagem foi de verdade?]*: mesmo no caso de uma rolagem secreta, o mestre pode provar que ela foi feita antes de você perguntar.

Com a configuração **Dados** em físicos, role seus próprios dados e escreva o resultado: *[Tirei 14.]* As rolagens que você faz por diversão, pela ficha ou com a **Rolagem livre**, nunca contam.

### 3.3 Cenas, combates e viagens

A história se desenrola em **cenas**: um combate, uma conversa, uma viagem, um descanso. No fim de cada cena, o jogo é salvo automaticamente e a cena entra no seu diário.

Em um combate, o mestre joga todos os turnos que não são seus e para quando você precisa decidir.

Diga para onde vai, *Pegamos a estrada ao norte, rumo a Rocca*: o RPG Engine calcula a distância e os dias, e para se algo acontecer no caminho. Enquanto isso, os planos dos vilões continuam, e você vê os sinais deles.

### 3.4 Jogos salvos

O RPG Engine salva a campanha no fim de cada cena. A configuração **Jogos salvos** decide quando você pode voltar atrás:

- **Morte permanente**: nunca.
- **Checkpoint**: ao último jogo salvo, só quando seu personagem morre.
- **Livre**: a qualquer jogo salvo, e você pode salvar quando quiser.

Em todos os modos você pode recomeçar, no chat ou em **Jogos salvos**.

Depois de voltar atrás, o chat do painel abre um novo sozinho, porque o antigo se lembra do que foi desfeito, e o mestre segue a partir do jogo salvo. Se nenhum chat estiver aberto, o próximo que você abrir começa ali.

### 3.5 Parar e retomar

Pare quando quiser: tudo já está salvo. Feche a janela do Painel e, pouco depois, o jogo para. Nada se perde.

Para voltar, abra o RPG Engine pelo ícone e clique na sua campanha. Clique em **Retomar o chat** e escreva para o mestre: a história continua de onde vocês pararam. Da próxima vez, você também pode escolher outro app de IA.

### 3.6 Limites e parar

As **Linhas** nunca aparecem no jogo; os **Véus** acontecem apenas fora de cena. Você os define em **Configurações**.

A qualquer momento, escreva *[parar]*: o mestre abandona esse conteúdo e o acrescenta às suas linhas.

### 3.7 Imagens

O mestre pode pedir imagens de locais, missões e pessoas, conforme a configuração **Imagens**, e um retrato do seu personagem quando você pedir. Seu app de IA as faz, no seu plano. Se você escolher outro em **Quem faz**, como o ElevenLabs, é ele que as faz, no seu plano lá. Se nenhuma aparecer, **Configurações** diz se este computador pode gerá-las.

Você também pode dar ao seu personagem, ou a uma página do mundo, uma imagem sua, pela própria página.

### 3.8 Comandos no chat

Digite `/` no início do campo: o chat lista seus comandos. Escolha um com as setas e Enter ou Tab, ou continue digitando.

- `/roll 2d6+3`: rola dados por diversão; eles não contam para nada.
- `/ooc palavras`: diz algo fora do jogo. `/ooc` sozinho clica no balão tracejado.
- `/save nome`: salva o jogo agora; o nome é opcional.
- `/load`: abre os jogos salvos, para voltar a um deles.
- `/new`: inicia um novo chat, depois que o mestre anotar o que está em aberto.
- `/sheet`, `/map`, `/journal`, `/notes`: abre essa página.
- `/help`: abre esta parte do guia.

`/me` antes das suas palavras não muda nada: o que você escreve já é do seu personagem. Os comandos nunca chegam ao mestre; uma palavra com `/` que o chat não conhece também não é enviada.

---

## 4. O painel <!-- icon: party -->

A janela onde você vê seu jogo. Ela mostra apenas o que seu personagem sabe.

- **Roleplay**: o chat com o mestre, quando não está ao lado da página.
- **Grupo**: sua ficha, a dos seus companheiros e as rolagens.
- **Cena**: onde você está, quem está presente e o mapa; em um combate, os turnos.
- **Diário**: missões, a história como um livro, sessões passadas (seus chats com o mestre como você os viu durante o jogo), os diários dos seus companheiros e suas notas.
- **Mundo**: o mapa do mundo, o que seu personagem sabe, os documentos encontrados e o calendário.
- **Baralhos**: aparece quando um baralho de cartas surge no jogo. Os jogos e as leituras são feitos aqui: quando o mestre pedir, você toca nas cartas. Sem nenhum jogo em andamento, embaralhe e compre cartas por diversão. Sobre o baralho, você pode mandar desenhar o verso de novo ou colocar o seu.
- **Jogos salvos**: voltar atrás e recomeçar.
- **Configurações**: como você joga e como a página se parece.
- **Pacotes**: o sistema de jogo, as extensões, seus manuais e as atualizações: quando sai um RPG Engine novo, ele avisa aqui.

No mapa de **Mundo**, uma cidade aparece de longe como um símbolo: aproxime o zoom e ela se abre em bairros, ruas e quarteirões, com os locais dentro. Você vê apenas as ruas e os locais que seu personagem conhece: as ruas ao lado de onde esteve e a cidade inteira quando encontrar o mapa dela.

Se a página disser que não está conectada, clique em **Reabrir a campanha**.

Para jogar pelo celular, por um tablet ou por outro computador, em casa: em **Configurações**, **Painel**, ative **Acesso pelo celular** e enquadre o código com o dispositivo, na mesma rede Wi-Fi do computador. Você faz isso uma vez só: o dispositivo continua pareado, e você pode guardar a página entre os favoritos. A partir daí, o acesso abre sozinho a cada jogo, até você desativá-lo; **Esquecer os dispositivos** desfaz o pareamento de todos. O Windows pode perguntar se o Node.js pode usar a rede: permita em redes privadas e defina o Wi-Fi como rede privada. O jogo trafega sem criptografia: use-o apenas em uma rede de confiança, como a da sua casa; nunca em um Wi-Fi público, de hotel ou de escritório. O jogo termina com a última janela do computador. Se o roteador der outro endereço ao computador, o favorito não abre mais o jogo: enquadre o código de novo.

Um **Tema** muda a aparência da página. Adicione um em **Pacotes** e depois escolha-o em **Configurações**, **Painel**, **Tema**. Para criar o seu, escreva `rpg package new "My theme"` em um terminal, a partir da pasta onde você quer o tema: ele cria a pasta do tema, com uma página que explica o resto, e o painel mostra cada mudança conforme você salva.

Se um tema deixar a página difícil de ler, acrescente `#/settings/page` ao fim do endereço dela e escolha outro em **Tema**.

---

## 5. Regras, manuais e extensões <!-- icon: dice -->

Um **Sistema de jogo** é o conjunto de dados de um jogo: a ficha, as criaturas, os itens, as magias e as regras. O RPG Engine calcula a ficha. Como uma regra se aplica, o mestre lê e decide, como numa mesa de jogo.

A **Quinta edição** traz as regras gratuitas do System Reference Document 5.1. Você também pode jogar com o conteúdo de um livro que você tem: o mestre o escreve na sua campanha.

**Seus manuais**: diga ao mestre onde eles estão, ou adicione a pasta deles em **Pacotes**. O mestre consulta as regras neles e cita o livro e a página. O RPG Engine nunca altera os manuais e nunca os copia para uma campanha.

**Regras da casa**: peça ao mestre, *[Regra da casa: um 1 natural em um ataque faz você largar a arma.]* Ele guarda a regra. Uma decisão que o mestre toma uma vez vale também nas próximas vezes.

As **Extensões** acrescentam algo ao jogo, como o clima. Escolha-as ao criar uma campanha, em **Adicionar algo ao jogo**, ou depois em **Pacotes**, ou peça ao mestre.

---

## 6. Sua própria aventura <!-- icon: world -->

Sem um mundo escrito, o mestre cria um a partir da sua premissa e o mantém.

Para jogar uma aventura pronta, clique em **Nova campanha** e depois em **Uma aventura pronta**: escolha uma das publicadas no GitHub, ou informe o link ou o `.zip` dela. Você vê o que ela é e o que ela instala; o que ela já define, como o sistema de jogo, não é perguntado. Você pode jogá-la em outro idioma: o mestre fala o seu, e os nomes da aventura continuam como estão escritos. Em **Sugestões de quem criou**, você pode ativar as extensões com as quais ela fica melhor: cada uma diz o que faz e o que saber antes, e já vem configurada. Se ficarem desativadas, você as encontra depois em **Pacotes**.

Para jogar uma aventura ou um livro que você tem, anexe o arquivo no chat com o clipe de papel e peça: *[OOC: Importe esta aventura como nossa campanha. Não me conte nada do que está nela.]* Ou escreva o caminho do arquivo, como `D:\Books\adventure.pdf`: um arquivo fora da campanha só é lido depois do seu sim. Ele é lido melhor como texto, EPUB, Word ou PDF cujo texto possa ser selecionado.

O documento inteiro vai para a empresa da IA que o lê. Uma campanha é jogada uma única vez: para jogar a mesma aventura de novo, crie uma nova campanha.

### 6.1 Escrevendo uma aventura

Você também pode escrever uma aventura, para você ou para outras pessoas jogarem, com uma IA como **Coautor**. Pressione **Criar uma aventura**, dê a ela um **Nome**, um **Idioma** e um **Sistema de jogo**, e pressione **Criar**. Ela vai para a pasta `Adventures` dentro de `RPG Engine`, e a janela do RPG Engine a lista em **Aventuras em escrita**.

Aqui nada é jogado: o coautor conhece todos os segredos e fala deles abertamente. Abra o chat e pressione **Começar**. Primeiro vocês combinam como vão trabalhar: quanto cada um escreve e o que você lê antes de algo entrar. Depois o coautor propõe, espera o seu sim, escreve e conta o que escreveu e onde. Anexe suas notas, mapas ou uma pasta inteira com o clipe de papel: o coautor lê tudo e pergunta para que servem.

A página **Aventura** é o documento para quem vai conduzir o jogo: seus capítulos, suas pessoas e facções, seus segredos. Ela cresce conforme você escreve e diz o que ainda é **Necessário para exportar**. Pressione **Pedir ao coautor** ao lado de uma linha para que ele preencha essa lacuna.

Quando nada estiver faltando, peça ao coautor que exporte a aventura, ou clique em **Exportar…** em **Pacotes**: você recebe um `.zip` para guardar ou dar a outras pessoas. Para jogá-la, comece uma **Nova campanha** com ela e escolha o `.zip`.

Para tê-la no papel, pressione **Imprimir…** ao lado de **Exportar…**: ela abre como um livro, com o sumário, os mapas, os números do sistema de jogo que ela usa e, no fim, as folhas para entregar aos jogadores, um mapa ou uma carta cada, sem segredos. Escolha o papel e as folhas, depois imprima ou salve como PDF. Uma aventura ainda por terminar também pode ser impressa, com o que já tem.

---

## 7. Seus dados <!-- icon: lock -->

- Uma campanha é uma pasta. Ela guarda os segredos da campanha e também as suas conversas com o mestre: você nunca precisa abri-la.
- O RPG Engine lê e escreve apenas nessa pasta. Seus manuais ele só lê. Qualquer outra coisa fora da campanha, só depois do seu sim, em uma janela do seu computador.
- No chat do Painel, o mestre não abre nenhum dos seus arquivos por conta própria.
- O que você escreve vai para a empresa cujo modelo faz o papel de mestre, sob os termos da sua conta. Com um modelo local, fica no seu computador.
- Um sistema de jogo ou uma extensão que não seja nossa é código que roda no seu computador: só chega com o seu sim. Diga sim apenas a autores em quem você confia.
- **Conectar ao GitHub**, em **Configurações**, guarda uma cópia da campanha em um repositório privado seu e faz o commit por você. Permita a entrada das suas conversas só enquanto o repositório continuar privado.
- Com o **Acesso pelo celular** ligado, o jogo vai sem criptografia do computador para o celular pela sua rede doméstica, sem passar por nenhum serviço externo: quem estiver nessa rede poderia lê-lo.
- Para uma cidade real, os serviços que enviam o mapa dela veem o seu endereço IP e o local que você pesquisa: o do OpenStreetMap, na busca, e o do Protomaps, por meio da Cloudflare, ou, quando ele não responde, o do Source Cooperative, nas ruas, uma vez por cidade. Para saber qual serviço de busca usar, o RPG Engine consulta o site do projeto no GitHub, no máximo uma vez por dia: ele vê o seu endereço IP e mais nada. Com um endereço ou arquivo seu, só esse.
- A extensão de clima pode mostrar o tempo real de uma cidade. Ela fica desligada até você escolhê-la em **Configurações**: aí o Open-Meteo vê o seu endereço IP e essa cidade. O serviço dele é gratuito apenas para uso não comercial.
