// The player's dashboard (D-269, D-272, D-276): the master and the campaign on top, the sections beside, what the master asks, the section the address names
// and the table beside it, the chat with the master, and the dice over all of it. What it shows is the game as last read (game/game.ts).
import { type ComponentChildren, render } from "preact";
import { useMemo } from "preact/hooks";
import { PlayerActsContext } from "./acts/names.tsx";
import { ActSheet } from "./acts/sheet.tsx";
import { ActStrip } from "./acts/strip.tsx";
import { sectionLabel } from "./address.ts";
import { useEntryLinks } from "./adventure/links.ts";
import { useTrial } from "./adventure/trial-line.tsx";
import { AskMasterContext, useWaysToMaster } from "./chat/ask-master.ts";
import { chatView } from "./chat/chat.ts";
import { logicalSide } from "./chat/dock.ts";
import type { ChatGame } from "./chat/log.tsx";
import { useChatNews } from "./chat/news.ts";
import { ChatPage } from "./chat/page.tsx";
import { ChatPanel, ChatPlaces, placeChat } from "./chat/panel.tsx";
import { chatStanding, useMasterChat } from "./chat/sending.ts";
import { useSheetThrow } from "./dice/sheet-throw.ts";
import { DiceTray } from "./dice/tray.tsx";
import { type Game, useGame } from "./game/game.ts";
import { newPagesText } from "./journal/diaries.tsx";
import { FollowedQuests, QuestEndings, useDiaryNews } from "./journal/journal.tsx";
import { useEngineNotice } from "./packages/engine.tsx";
import { ModulesProvider, ownKey, useNavPages } from "./packages/page-code.tsx";
import { PeopleContext } from "./packages/people.ts";
import { StopScreen } from "./packages/stops.tsx";
import { updatesText, usePackageUpdates } from "./packages/updates.ts";
import { Drawn, WidgetCards, WidgetsContext } from "./packages/widgets.tsx";
import { Icon } from "./parts/icons.tsx";
import { systemNameLabel } from "./parts/labels.ts";
import { AskedHere } from "./play/asked-here.tsx";
import { waits } from "./play/choices.tsx";
import { useFreeRolls } from "./play/free-rolls.ts";
import { type Question, questionNow } from "./play/question.ts";
import { RequestedRoll } from "./play/requested.ts";
import { TableCards, TableUnder } from "./play/table-cards.tsx";
import { QuestionWay, TurnWay } from "./play/ways.tsx";
import { SetupView, useSetup } from "./settings/setup.tsx";
import { PartyStrip, type Tokened } from "./sheet/party.tsx";
import { restoreAvatar } from "./shell/avatars.ts";
import { frameStyle } from "./shell/frame.ts";
import { useReopen } from "./shell/home.ts";
import { useLayout } from "./shell/layout.ts";
import { useLoadingGone } from "./shell/loading.ts";
import { useGameStyle } from "./shell/look.ts";
import { gameNotices, importNotices, Notices, pageNotices } from "./shell/notices.tsx";
import { PaneHead } from "./shell/pages.tsx";
import { takeSharedPrefs } from "./shell/prefs.ts";
import { productName, usePageTitle } from "./shell/product.ts";
import { useRedirects } from "./shell/redirects.ts";
import { GameSection, OpenSection, type SectionsAround } from "./shell/section.tsx";
import { Sidebar } from "./shell/sidebar.tsx";
import { restoreSystemStyle } from "./shell/system-style.ts";
import { TableColumn, TableSection } from "./shell/table.tsx";
import { restoreTheme } from "./shell/theme.ts";
import { startTooltips } from "./shell/tooltip.ts";
import { MasterHome, SetupCorner, Top, useHome } from "./shell/top.tsx";
import { noMenuOnHeldLinks } from "./shell/touch.ts";
import { fitOpenedWindow } from "./shell/window.ts";
import { pageDirection, t } from "./text.ts";

// The sections that stay open while packages stop the game (D-613): those that mend it, say what the page is, and the chat, where the master explains it.
const openWhileStopped = new Set(["packages", "settings", "help", "about", "chat"]);

function App()
{
    const master = useMasterChat();
    const game = useGame(master);
    const { shown, cast, live, address, rolls } = game;
    const author = shown.writing === true;
    const setup = useSetup(shown.version);
    // Packages that stop the game (D-613): in place of the game, and of the setup, a screen that says them and fixes them; the sections that mend it stay.
    const stops = shown.stops ?? [];
    const stopped = stops.length > 0;
    const blocked = stopped && !openWhileStopped.has(address.section);
    const layout = useLayout({ section: address.section, setup, stopped, author, chat: master.table === true });
    const { phone, framed, dock, dockSide } = layout;
    const inSetup = layout.inSetup && !stopped;
    const chatOpen = master.shown !== undefined && chatView(master.shown) === "open";
    const ledToChat = useRedirects(game, layout, { table: master.table, open: chatOpen }, setup !== undefined);
    const question = questionNow(game, master, layout.chatAt);
    const free = useFreeRolls(shown.campaign);
    const [sheetThrow, throwFromSheet] = useSheetThrow();
    // The robot's face when it or the campaign's name leads home: in the side bar and in the top out of a phone, both in the top on a phone.
    const [poke, home] = useHome();
    const ways = useWaysToMaster(master, author, dockSide !== undefined);
    // The adventure's trial (D-638): its end told to the co-author unseen, where the chat stays as it is, as the trial ends wherever the author is.
    const trial = useTrial({
        on: author,
        version: shown.version,
        campaign: shown.campaign,
        chat: master.table === true ? chatStanding(master) : "closed",
        say: (prompt) => void master.say(prompt, true),
    });
    // In a campaign for writing the pages the co-author names lead to their entries in the document (AUT-6).
    const links = useEntryLinks(shown.version, author);
    const chatGame: ChatGame = { party: shown.party, several: cast.several, speaks: (cast.turnOf ?? cast.lead)?.name, links, roll: throwFromSheet };
    const chat = { chat: master, asking: question.asking, game: chatGame, trial, drawing: ways.drawing };
    const updates = usePackageUpdates();
    const updatesSaid = updates.count > 0 ? updatesText(updates.count) : undefined;
    // Pages of the companions' diaries not opened yet: a dot on the Journal's link.
    const diaryNews = useDiaryNews(shown.version, shown.campaign);
    const chatNews = useChatNews(master, address.section === "chat" || dockSide !== undefined);
    // At a campaign's table alone, its table gone, the way to have the campaign opened again (D-582).
    const reopen = useReopen(master.table === true, live);
    const engineNotice = useEngineNotice(address.section, updates.engine);
    useLoadingGone(shown.readAt !== undefined || shown.problem !== undefined);
    useGameStyle();
    usePageTitle(shown.campaign, shown.asked);

    // The page's own messages, over it (D-298): a problem, the game away, a word to know; a newer RPG Engine last (T-219).
    const notices = [
        ...pageNotices(shown, live, reopen, layout.inSetup),
        // While packages stop the game its screen says what to fix: the campaign's problems, which count them too, wait until it goes on.
        ...gameNotices(stopped ? undefined : shown.problems, shown.textsTranslating),
        // In the setup an import under way is with the page's other notices, in the column of its card (D-491 (11)); in play under the player's turn, which counts more in a fight.
        ...(layout.inSetup ? importNotices(shown.importing) : []),
        ...engineNotice,
    ];

    // The packages' own pages, as tabs or in their menu (D-512); the one shown, as package/name, lit among the sections.
    const ownPages = useNavPages(game.packages.modules);
    const ownShown = address.section === "pkg" && address.tab !== undefined && address.name !== undefined ? ownKey({ package: address.tab, name: address.name }) : undefined;
    const shownPage = ownShown === undefined ? undefined : ownPages.find((page) => ownKey(page) === ownShown);
    // The section by the name of its tab: a sheet's choices are the Party's.
    const section = address.section === "choices" ? "party" : address.section;
    const asleep = !live && shown.readAt !== undefined;
    const tableCards = <TableCards game={game} free={free} />;
    const around: SectionsAround = { game, layout, master: master.shown, table: master.table === true, ways, chatGame, trial, updates, onRoll: throwFromSheet, ownWords: !question.wordsInChat };

    // The sections' bar, where the game is shown (not in the setup); out of a phone the first thing of the page, its robot leading the keys' way.
    const sidebar = !inSetup && (
        <Sidebar
            current={section}
            fight={cast.fight && !stopped}
            yourTurn={cast.turnOf !== undefined && !stopped}
            turnName={cast.turnName}
            ownPages={ownPages}
            ownShown={ownShown}
            choices={(shown.choices?.sets ?? []).some(waits)}
            journal={diaryNews > 0 && !author ? newPagesText(diaryNews) : undefined}
            packages={updatesSaid}
            decks={shown.asked?.pick !== undefined ? "asked" : shown.decks === true ? "there" : undefined}
            chat={master.table !== true || dockSide !== undefined ? undefined : chatNews ? "new" : "there"}
            table={phone && !author}
            rail={!layout.side.open}
            onOpen={layout.side.setOpen}
            end={layout.side.end}
            home={<MasterHome top={{ mood: shown.masterMood, moment: game.moment, asleep }} poke={poke} onHome={home} />}
        />
    );

    const pageClass = [
        live ? "page" : "page stale",
        framed && "framed",
        framed && layout.side.end && "side-end",
        dockSide !== undefined && `dock-${logicalSide(dockSide, pageDirection())}`,
    ].filter(Boolean).join(" ");

    return (
        <Provided game={game} question={question}>
            <div class={pageClass} style={{ ...(dockSide === undefined ? {} : { "--live-dock-width": `${layout.dockRoom}px` }), ...(framed ? frameStyle(layout.column?.width) : {}) }}>
                {framed && <SkipLink />}
                {/* Out of a phone the side bar first, its robot leading the keys' way; on a phone the top first, the sections in the bar at its foot. */}
                {framed && sidebar}
                {inSetup ? <SetupCorner /> : (
                    <Top
                        campaign={shown.campaign}
                        product={productName}
                        system={shown.system === undefined ? undefined : systemNameLabel(shown.system.name)}
                        now={shown.now}
                        calendar={shown.calendar}
                        real={shown.real}
                        mood={shown.masterMood}
                        moment={game.moment}
                        asleep={asleep}
                        section={section}
                        ownPages={ownPages}
                        ownShown={ownShown}
                        packages={updatesSaid}
                        path={shown.place === undefined ? undefined : [...shown.place.within, shown.place.name]}
                        poke={poke}
                        onHome={home}
                    />
                )}
                {!framed && sidebar}
                {/* The section's tabs over its pane, which they head (tabs.tsx); a package's own page by its title and icon. */}
                {framed && (
                    <PaneHead
                        name={shownPage?.title ?? sectionLabel(section)}
                        icon={shownPage === undefined ? <Icon name={section} /> : shownPage.icon === undefined ? <Icon name="packages" /> : <Drawn path={shownPage.icon} kind="icon" />}
                    >
                        {layout.chatPane && dock.width !== undefined && <ChatPlaces side="tab" onSide={(side) => placeChat(dock, side)} />}
                    </PaneHead>
                )}
                {/* The section shown, in its pane, which scrolls by itself; on a phone and in the setup the window scrolls it. */}
                <div class={layout.chatPane ? "main-pane chat-pane" : "main-pane"} id="main-pane" tabIndex={-1}>
                    {/* On a phone the section's tabs come first too, under the top, over the notices (tabs.tsx). */}
                    {!framed && <div class="phone-tabs" id="pane-tabs" />}
                    <Notices notices={notices} />
                    {live && !stopped && !question.held && <AskedHere game={game} question={question} />}
                    {layout.chatPane
                        ? (
                            <main class="chat-main">
                                <ChatPage {...chat} place="dock" entering={ledToChat.current} />
                            </main>
                        )
                        : inSetup && setup !== undefined
                        ? layout.setupChat === undefined ? <SetupView setup={setup} /> : (
                            <div class="setup-with-chat">
                                <SetupView setup={setup} />
                                <ChatPage {...chat} place={layout.setupChat} />
                            </div>
                        )
                        : (
                            <>
                                {/* The player's turn, seen from another section, once no question nor a package's card is there. */}
                                {live && !stopped && cast.turnOf !== undefined && address.section !== "scene" && shown.asked === undefined && shown.pack === undefined && <TurnWay scene={shown.openScene} name={cast.turnName} />}
                                {live && !stopped && question.at === "notice" && shown.asked !== undefined && !question.held && <QuestionWay asked={shown.asked} author={author} />}
                                <Notices notices={layout.inSetup ? [] : importNotices(shown.importing)} />
                                {/* A followed quest that ends is told here for a moment, beside the page over the quests' card when the table holds them. */}
                                {!stopped && layout.table === undefined && <QuestEndings version={shown.version} campaign={shown.campaign} />}
                                {/* The party's strip is the Party section's own (D-310): it leads to each one's sheet. */}
                                {!blocked && !author && address.section === "party" && (
                                    <PartyStrip
                                        party={shown.party}
                                        chosen={shown.chosen}
                                        scene={shown.openScene}
                                        waiting={new Map((shown.choices?.sets ?? []).filter(waits).map((set) => [set.who, set.title]))}
                                    />
                                )}
                                <div class="body">
                                    <AskMasterContext.Provider value={ways.askMaster}>
                                        <main>
                                            {blocked && <StopScreen stops={stops} version={shown.version} onChanged={() => void game.read()} />}
                                            <OpenSection {...around} />
                                            {!blocked && layout.table === "section" && <TableSection>{tableCards}</TableSection>}
                                            {!framed && address.section === "chat" && master.table === true && dockSide === undefined && (
                                                <ChatPage
                                                    {...chat}
                                                    entering={ledToChat.current}
                                                    tools={dock.width === undefined ? undefined : <ChatPlaces side="tab" onSide={(side) => placeChat(dock, side)} />}
                                                />
                                            )}
                                            {/* The quest the player follows, small, where the story goes on (D-367), on a phone, where the table is a section apart. */}
                                            {!blocked && phone && address.section === "scene" && <FollowedQuests version={shown.version} campaign={shown.campaign} />}
                                            {!blocked && <GameSection {...around} />}
                                        </main>
                                    </AskMasterContext.Provider>
                                    {!stopped && author && <WidgetCards place="side" />}
                                    {!stopped && !author && !phone && layout.column === undefined && <TableUnder game={game} free={free} />}
                                </div>
                            </>
                        )}
                </div>
                {layout.column !== undefined && !stopped && !author && <TableColumn column={layout.column}>{tableCards}</TableColumn>}
                <DiceTray
                    away={stopped || author || (phone && !layout.inSetup && layout.table !== "section")}
                    requested={rolls.thrown}
                    sheetThrow={sheetThrow}
                    party={shown.party}
                    {...(shown.campaign === undefined ? {} : { campaign: shown.campaign })}
                    onLanded={game.landed}
                    onShown={rolls.shown}
                    onFree={(roll) => {
                        free.add(roll);
                        rolls.add(roll.id);
                    }}
                />
                {/* In the chat a sentence the master heard is there as a message: its line here would only cover the player's words. */}
                <Acts game={game} heard={!(master.table === true && (address.section === "chat" || layout.inSetup || dockSide !== undefined))} />
                {/* The chat beside the page, at the side the player has it (D-582). */}
                {dockSide !== undefined && dock.width !== undefined && <ChatPanel {...chat} side={dockSide} width={dock.width} windowWidth={dock.windowWidth} onSide={(side) => placeChat(dock, side)} onWidth={dock.setWidth} />}
            </div>
        </Provided>
    );
}

/** What the page's parts read of the game wherever they are: the packages' modules and widgets, the people they may draw, the roll asked and the player's acts. */
function Provided({ game: { shown, packages: { modules, widgets }, acts }, question, children }: { game: Game; question: Question; children: ComponentChildren; })
{
    // Whose portraits an extension's drawing may show (D-510): the party, then those at the place.
    const people: Tokened[] = [...shown.party, ...(shown.place?.here ?? []).filter((one) => !shown.party.some((member) => member.name === one.name))];
    // While a package's card is there, its widget beside the page would show the same twice (D-507); the same list until either changes, as the cards that
    // read their widget's data read it again when it does.
    const packWidget = shown.pack?.widget;
    const pageWidgets = useMemo(() => (packWidget === undefined ? widgets : widgets.filter((widget) => widget.id !== packWidget)), [widgets, packWidget]);
    return (
        <ModulesProvider modules={modules}>
            <PeopleContext.Provider value={people}>
                <RequestedRoll.Provider value={question.requested}>
                    <WidgetsContext.Provider value={pageWidgets}>
                        <PlayerActsContext.Provider value={acts.playerActs}>{children}</PlayerActsContext.Provider>
                    </WidgetsContext.Provider>
                </RequestedRoll.Provider>
            </PeopleContext.Provider>
        </ModulesProvider>
    );
}

/** Past the bar and the sections, to the section shown: its pane takes the focus, and the keys that scroll it. */
function SkipLink()
{
    const skip = (event: Event): void => {
        event.preventDefault();
        document.getElementById("main-pane")?.focus();
    };

    return <a class="skip-link" href="#main-pane" onClick={skip}>{t("Skip to the page")}</a>;
}

/** The sentence the player writes to the master from a thing or a person, and the strip of those said; `heard`, whether the strip keeps those the master heard. */
function Acts({ game: { shown, cast, live, acts }, heard }: { game: Game; heard: boolean; })
{
    return (
        <>
            {acts.acting !== undefined && (
                <ActSheet
                    start={acts.acting.start}
                    self={cast.several ? cast.member?.name : undefined}
                    place={acts.actsElsewhere === undefined ? shown.place : acts.actPlace?.who === acts.actsElsewhere ? acts.actPlace.place : undefined}
                    scene={shown.openScene}
                    companions={shown.party.filter((one) => one.role === "companion").map((one) => one.name)}
                    reply={acts.reply}
                    onSend={acts.sendAct}
                    onClose={acts.closeAct}
                />
            )}
            <ActStrip
                entries={heard ? acts.strip : acts.strip.filter((entry) => entry.state !== "heard")}
                problem={acts.actProblem}
                onWithdraw={(id) => void acts.withdraw(id)}
                bell={acts.bell}
                live={live}
                onSayAgain={(id) => void acts.sayAgain(id)}
                onDismiss={acts.dismissAct}
            />
        </>
    );
}

// The theme the player picked before, from the start (D-300); the tooltips over everything (T-228); the window the launcher sent here, large and centred; on
// a phone the whole screen at the first touch, and no menu of the browser's over a link of the page's held down.
fitOpenedWindow("campaign");
// The preferences the computer keeps for every device, which the page's head took already, and those of this browser the computer lacks offered to it (D-605).
takeSharedPrefs(window.rpgEnginePrefs ?? { shared: [], prefs: {} });
restoreTheme();
// The theme as this browser last showed it, before the first drawing: the server's answer takes its place where it differs.
restoreSystemStyle();
// The master's avatar as this browser last showed it, so that it shows at once.
restoreAvatar();
startTooltips();
noMenuOnHeldLinks();

const root = document.getElementById("app");

if (root !== null) {
    render(<App />, root);
}
