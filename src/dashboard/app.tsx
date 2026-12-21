// The player's dashboard (D-269, D-272, D-276): the master and the campaign on top, the party's strip, what the master asks, the sheet of whom the address
// names and the table beside it, the turns of a fight, the followed quest and the rolls (D-279), read again whenever the server says something changed.
import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { setSystemVerbs } from "./acts/acts.ts";
import { PlayerActsContext } from "./acts/names.tsx";
import { useActs } from "./acts/sending.ts";
import { ActSheet } from "./acts/sheet.tsx";
import { ActStrip } from "./acts/strip.tsx";
import { type Address, homeSection, readAddress, redirectCombat, sectionAddress, sectionLabel, sectionShown } from "./address.ts";
import { AdventureView } from "./adventure/adventure.tsx";
import type { AskCoauthor } from "./adventure/gaps.ts";
import { useEntryLinks } from "./adventure/links.ts";
import { useTrial } from "./adventure/trial-line.tsx";
import { answer, closeCard, readActs, readAsked, readAvatars, readChoices, readGameTheme, readModules, readPrefs, readView, readWidgets, sendSeen } from "./api.ts";
import { type AskMaster, AskMasterContext, useDrawings } from "./chat/ask-master.ts";
import { chatView, lastHeard, questionPlace, unseenWords, waitingQuestion } from "./chat/chat.ts";
import { type ChatSide, logicalSide } from "./chat/dock.ts";
import { rollsDue, rollsIn, type WaitingRoll, worldInSight } from "./chat/fight-turns.ts";
import type { ChatGame } from "./chat/log.tsx";
import { ChatPage } from "./chat/page.tsx";
import { ChatPanel, ChatPlaces, useChatDock } from "./chat/panel.tsx";
import type { ChatAsking } from "./chat/question.tsx";
import { useMasterChat } from "./chat/sending.ts";
import type { Asked, AskedNow, Member, Moment, ShownModule, ShownRoll, ShownWidget } from "./data.ts";
import { flies } from "./dice/pool.ts";
import { DiceTray, type SheetThrow } from "./dice/tray.tsx";
import { Help } from "./help/help.tsx";
import { newPagesText } from "./journal/diaries.tsx";
import { FollowedQuests, JournalView, QuestEndings, useDiaryNews } from "./journal/journal.tsx";
import { setWriting } from "./kind.ts";
import { AskCard } from "./packages/ask-card.tsx";
import { inCard, nextPackCard, type PackCard } from "./packages/card.ts";
import { useEngineNotice } from "./packages/engine.tsx";
import { PackagesPage } from "./packages/packages.tsx";
import { codeOfModule, ModulesProvider, ownKey, preloadModules, setSheetThrower, useNavPages } from "./packages/page-code.tsx";
import { PackagePage } from "./packages/page.tsx";
import { PeopleContext } from "./packages/people.ts";
import { StopScreen } from "./packages/stops.tsx";
import { updatesText, usePackageUpdates } from "./packages/updates.ts";
import { Drawn, WidgetCards, WidgetsContext } from "./packages/widgets.tsx";
import { useMedia } from "./parts/card.tsx";
import { setChangedPages } from "./parts/changed.tsx";
import { Icon } from "./parts/icons.tsx";
import { checkOf, systemNameLabel } from "./parts/labels.ts";
import { AskedDice } from "./play/asked-dice.tsx";
import { AskedBanner } from "./play/asked.tsx";
import { choicesOf, ChoicesPage, choicesWho, waits } from "./play/choices.tsx";
import { type PageRoll, readFree, withFree, writeFree } from "./play/free-rolls.ts";
import { placeFocus } from "./play/places.tsx";
import { rollReaction } from "./play/reactions.ts";
import { requestedOf, RequestedRoll } from "./play/requested.ts";
import { RollLog } from "./play/rolls.tsx";
import { SceneView } from "./play/scene.tsx";
import { hasTurns, TurnsCard, turnWords } from "./play/turns.tsx";
import { SavesView } from "./settings/saves.tsx";
import { SettingsView } from "./settings/settings.tsx";
import { SetupView, useSetup } from "./settings/setup.tsx";
import { PartyStrip, type Tokened } from "./sheet/party.tsx";
import { type FreeRoll, MemberSheet } from "./sheet/sheet.tsx";
import { restoreAvatar, takeAvatars } from "./shell/avatars.ts";
import { columnLimits, columnShown, frameStyle, sectionScroller, useColumnWidth, useSideEnd, useSideOpen } from "./shell/frame.ts";
import { useReopen } from "./shell/home.ts";
import { useLoadingGone } from "./shell/loading.ts";
import { gameNotices, importNotices, type Notice, Notices } from "./shell/notices.tsx";
import { About, PaneHead } from "./shell/pages.tsx";
import { takeSharedPrefs } from "./shell/prefs.ts";
import { productName } from "./shell/product.ts";
import { calledOf, playerNamed, type Shown, turnKey, withHeld } from "./shell/shown.ts";
import { Sidebar } from "./shell/sidebar.tsx";
import { applyGameStyle, gameStyleChanged, restoreSystemStyle, takeSystemStyle } from "./shell/system-style.ts";
import { ColumnEdge, ColumnHandle, foldTable, PlayTable, TableSection, tableSection, unfoldTable, useColumnHidden } from "./shell/table.tsx";
import { scrollToTabs } from "./shell/tabs.tsx";
import { restoreTheme, showPickedTheme } from "./shell/theme.ts";
import { startTooltips } from "./shell/tooltip.ts";
import { MasterHome, SetupCorner, Top, useHome } from "./shell/top.tsx";
import { noMenuOnHeldLinks } from "./shell/touch.ts";
import { fitOpenedWindow } from "./shell/window.ts";
import { browserLanguage, pageDirection, pageLocale, setLanguage, setSystemWords, t } from "./text.ts";
import { WorldView } from "./world/world.tsx";

// The sections that stay open while packages stop the game (D-613): those that mend it, say what the page is, and the chat, where the master explains it.
const openWhileStopped = new Set(["packages", "settings", "help", "about", "chat"]);

// How many of the last rolls the page reads at first, and how many more each time the player asks for older ones (D-302).
const firstRolls = 20;

// From this width the chat stands beside the setup's questions, as in the style sheet; under it, after them.
const chatBesideSetup = "(min-width: 1100px)";

// How long at most what a roll from a card or a die of a rest changed waits for its dice, when they never land.
const longestHold = 15_000;

function App()
{
    // The page as last read; what it shows is `shown`, below.
    const [lastRead, setShown] = useState<Shown>({ party: [], sheet: [], text: "", rolls: [], rollsTotal: 0, version: 0 });
    const [live, setLive] = useState(false);
    // The served page's loading screen stays until the game was read once, or why it could not be.
    useLoadingGone(lastRead.readAt !== undefined || lastRead.problem !== undefined);
    // Whether the page has listened to the server's events once: from then on it reads the table's chat.
    const listening = useRef(false);
    // The section the address names, and whose sheet (D-276, D-309).
    const [address, setAddress] = useState<Address>(() => readAddress(window.location.hash));
    const reading = useRef(0);
    // Whose sheet the Party section opened by itself, kept until the address changes.
    const opened = useRef<string | undefined>(undefined);
    // Whose card the player chose at hand in a fight, with more than one player character (D-480 (7)): kept through that turn alone.
    const handed = useRef<{ who: string; turn: string; } | undefined>(undefined);
    // With the party split, outside turns (D-651): the one of the party whose place the player looks at from the Scene's tabs; the player character they last
    // chose, with more than one, whose place the Scene starts from; and the one whose place the Scene shows by itself, whose tab leads back.
    const looking = useRef<string | undefined>(undefined);
    const own = useRef<string | undefined>(undefined);
    const homeOne = useRef<string | undefined>(undefined);
    // The rolls already read, from the first reading on: a check rolled after it is thrown on the page; the rolls new since come into the list as new.
    const seen = useRef<Set<string> | undefined>(undefined);
    const [thrown, setThrown] = useState<ShownRoll>();
    // The roll whose dice are in the air: its line comes into the rolls only as they go (D-300).
    const [held, setHeld] = useState<string>();
    // The last roll whose dice landed: a roll thrown and not landed yet is in the air.
    const [landed, setLanded] = useState<string>();
    const [fresh, setFresh] = useState<Set<string>>(new Set());
    // The master's rolls read while the table's chat is open, which fly only once the chat shows them: never in a turn of the fight it holds (T-406).
    const [arriving, setArriving] = useState<WaitingRoll[]>([]);
    const chatGates = useRef(false);
    // How many of the last rolls the page reads: more when the player asks for older ones (D-302).
    const rollsAsked = useRef(firstRolls);
    // The robot's face for a moment (D-305): the master's last moment once it is new, or a new roll's reaction, whichever came last.
    const [moment, setMoment] = useState<Moment>();
    const toldMoment = useRef<string | undefined>(undefined);
    // A number of the sheet rolled for fun, from its explanation (D-280): each a throw of its own, even of the same number.
    const [sheetThrow, setSheetThrow] = useState<SheetThrow>();
    // The question answered from the sheet or the tray, while the engine rolls it (D-330); the free rolls, in this browser alone.
    const [answering, setAnswering] = useState<string>();
    // The roll that answers a card, or a die of a rest, while its dice fly: what it changes of the sheet waits for them (D-461).
    const holding = useRef<{ roll: ShownRoll; timer: number; } | undefined>(undefined);
    const [free, setFree] = useState<PageRoll[]>([]);
    // Out of a phone the table stands beside the page, unless the player put it under the page or it has no room there; there all of it stands under the
    // page, the turns in the Scene (D-654).
    // On a phone the table is a section of its own, the dice's button in it: nothing over the chat, nothing at every page's foot.
    const phone = useMedia(tableSection);
    const [columnHidden, setColumnHidden] = useColumnHidden();
    // The column closing: its handle says it hidden at once, and pressed again opens it back.
    const [closing, setClosing] = useState(false);
    const [sideOpen, setSideOpen] = useSideOpen();
    const [sideEnd] = useSideEnd();
    const [columnWanted, setColumnWanted] = useColumnWidth();
    // The robot's face when it or the campaign's name leads home: in the side bar and in the top out of a phone, both in the top on a phone.
    const [poke, home] = useHome();
    // Whether the player has just put the table beside the page, which slides it in; at the first reading it is simply there.
    const [tableMoved, setTableMoved] = useState(false);
    // The widgets of the campaign's extensions (D-502), read beside the rest and shown as they come, so that a slow hook never holds the page back; kept as they
    // were when a reading of them fails, and an answer older than one shown left out.
    const [widgets, setWidgets] = useState<ShownWidget[]>([]);
    const [modules, setModules] = useState<ShownModule[]>([]);
    // Whether the page modules were read once: before, a package's page cannot yet be told missing.
    const [modulesRead, setModulesRead] = useState(false);
    // The theme the page wears changed: every icon it draws anew is drawn again (D-528).
    const [, setStyled] = useState(0);

    useEffect(() => {
        const follow = (): void => setStyled((count) => count + 1);
        window.addEventListener(gameStyleChanged, follow);
        return () => window.removeEventListener(gameStyleChanged, follow);
    }, []);
    const widgetReading = useRef({ asked: 0, shown: 0 });
    const moduleReading = useRef({ asked: 0, shown: 0 });
    // The card of a package's question as last read, even while the dice that changed it fly; the attempts the player let go, with the question then (D-507).
    const packNow = useRef<PackCard | undefined>(undefined);
    const packsGone = useRef(new Map<string, string | undefined>());
    // In the card of a rest's dice, how many dice were rolled as the player pressed one, until its roll lands.
    const restSent = useRef<number | undefined>(undefined);
    // The widgets as read while a card's dice fly, which show only once they land, as the rest of what the roll changed: a panel on the party never tells the
    // outcome of a death save before its die (D-461).
    const widgetsHeld = useRef<ShownWidget[] | undefined>(undefined);

    // Reads view again for whom the address names, or the player character the master calls, and what the master asks; an answer that comes after a newer one
    // is left out.
    const read = async (): Promise<void> => {
        const number = ++reading.current;
        const widgetsAsked = ++widgetReading.current.asked;
        void readWidgets().then((read) => {
            if (widgetsAsked > widgetReading.current.shown) {
                widgetReading.current.shown = widgetsAsked;
                // Their extensions' page code comes before a card of a roll needs it (D-510).
                preloadModules(read);

                if (holding.current !== undefined || packNow.current?.sent !== undefined) {
                    widgetsHeld.current = read;
                } else {
                    widgetsHeld.current = undefined;
                    setWidgets(read);
                }
            }
        }, () => undefined);
        // The page modules of the system and the extensions, for their cards in the pages and their own pages (D-511).
        const modulesAsked = ++moduleReading.current.asked;
        const modulesNow = readModules();
        // The player's preferences, as another device may have changed them (D-605): what shows them at once shows them again.
        void readPrefs().then((given) => {
            if (takeSharedPrefs(given)) {
                showPickedTheme();
                applyGameStyle();
            }
        }, () => undefined);
        // The themes this computer has, and the system's default among them (D-639).
        void readGameTheme().then((theme) => takeSystemStyle(theme), () => undefined);
        // The master's avatars, and the one the system names (D-662).
        void readAvatars().then(takeAvatars, () => undefined);
        void modulesNow.then((read) => {
            if (modulesAsked <= moduleReading.current.shown) {
                return;
            }

            moduleReading.current.shown = modulesAsked;
            preloadModules(read.map(codeOfModule));
            setModules((before) => (JSON.stringify(before) === JSON.stringify(read) ? before : read));
            setModulesRead(true);
        }, () => undefined);

        // The table's chat with the master, where a table keeps one (D-582): read once the page listens, as the table takes up the campaign's last chat when
        // its first page does, and a reading before that would show where a chat is opened for a moment.
        if (listening.current) {
            void master.read();
        }

        try {
            const [first, askedNow, actsNow, choicesNow] = await Promise.all([
                readView(undefined, rollsAsked.current),
                readAsked().catch(() => undefined),
                readActs().catch(() => undefined),
                readChoices().catch(() => undefined),
            ]);
            const asked = askedNow === undefined ? undefined : askedNow.asked ?? undefined;
            // With more than one player character, a question for one elsewhere puts them in the foreground: the place, the map and the squares are theirs (VIEW-12).
            const here = first.kind === "overview" && (first.place?.here ?? []).some((one) => one.name === asked?.who);
            const askedFocus = first.kind === "overview" && first.foreground !== undefined && asked?.who !== first.foreground && !here ? playerNamed(first.party, asked?.who)?.name : undefined;
            // Outside turns, the place the player looks at, else their own character's; while the scene goes by turns, the engine's: whose turn it is (D-651).
            const chosenHere = readAddress(window.location.hash);

            if (first.kind === "overview" && first.foreground !== undefined && chosenHere.section === "party" && playerNamed(first.party, chosenHere.name) !== undefined) {
                own.current = chosenHere.name;
            }

            if (first.kind !== "overview" || first.split === undefined || hasTurns(first.openScene)) {
                looking.current = undefined;
            }

            homeOne.current = own.current ?? (first.kind === "overview" ? first.foreground ?? first.party.find((one) => one.role === "pc")?.name : undefined);
            const focus = askedFocus ?? placeFocus(first, looking.current, own.current);
            const overview = focus === undefined ? first : await readView(undefined, rollsAsked.current, focus).catch(() => first);
            const party = overview.kind === "overview" ? overview.party : [];
            const rolls = overview.kind === "overview" ? overview.rolls : [];
            const address = readAddress(window.location.hash);
            const scene = overview.kind === "overview" ? overview.openScene : undefined;
            const foreground = overview.kind === "overview" ? overview.foreground : undefined;
            // The sheet the Party section opens without a name stays while the player reads it, until they leave the section (D-480 (7)).
            const kept = address.section === "party" ? party.find((candidate) => candidate.name === opened.current) : undefined;

            // The card handed to another stays through that turn of that fight alone, while they are still in it; a fight reopened by the same title in the same minute counts as one.
            if (handed.current !== undefined && (handed.current.turn !== turnKey(scene) || !(scene?.fighters ?? []).some((one) => one.name === handed.current?.who))) {
                handed.current = undefined;
            }

            const atHand = address.section !== "party" ? playerNamed(party, handed.current?.who) : undefined;
            const member = (address.section === "party" ? party.find((candidate) => candidate.name === address.name) : undefined) ?? kept ?? atHand
                ?? calledOf(party, address.section, asked, scene, foreground);

            if (address.section === "party" && address.name === undefined) {
                opened.current = member?.name;
            }

            const page = member === undefined ? undefined : await readView(member.name);
            // The page's words in the campaign's language (D-394), its file read once; its dates and screen readers follow the language too.
            const language = (overview.kind === "overview" || overview.kind === "none" ? overview.language : undefined) ?? browserLanguage();

            // A reading a newer one overtook sets no language: the newer one's stays, with its words.
            if (number !== reading.current) {
                return;
            }

            await setLanguage(language);

            if (number !== reading.current) {
                return;
            }

            setSystemWords(overview.kind === "overview" || overview.kind === "none" ? overview.words : undefined);
            setSystemVerbs(overview.kind === "overview" ? overview.verbs : undefined);
            setChangedPages(overview.kind === "overview" ? overview.layers : undefined);
            // A campaign for writing has its author's sections (D-625), before anything is drawn with what was read.
            setWriting(overview.kind === "overview" && overview.writing === true);

            if (number === reading.current) {
                document.documentElement.lang = language ?? "en";
                document.documentElement.dir = pageDirection();
                setActs(actsNow);

                // The verbs come with the player character's page alone: another's sheet leaves them as they were.
                if (member?.role === "pc") {
                    setActions(page?.kind === "page" ? page.actions : undefined);
                }

                // New are only the rolls after the newest one read before: older ones read at a Load more are not (D-302).
                const newestSeen = rolls.findLastIndex((roll) => seen.current?.has(roll.id) === true);
                const added = seen.current === undefined ? [] : rolls.slice(newestSeen + 1);
                const asking = added.filter((roll) => roll.by === "player" && roll.check !== undefined && roll.toss === undefined).at(-1);
                // The master's wait for the chat, the rest come now.
                const later = chatGates.current ? added.filter((roll) => roll.by === "master") : [];
                const now = added.filter((roll) => !later.includes(roll));
                // A roll shown that the master throws in the tray, as a check's dice, a toss unless the master says not (VIEW-13).
                const throwing = asking ?? now.filter(flies).at(-1);
                seen.current = new Set(rolls.map((roll) => roll.id));
                // A roll stays new through the readings that come while its dice roll, until it shows (D-303); the list draws it new once.
                const addedIds = new Set(added.map((roll) => roll.id));
                setFresh((before) => new Set(rolls.map((roll) => roll.id).filter((id) => before.has(id) || addedIds.has(id))));
                // The robot reacts to a new roll as it comes in, to a check of the player's as its dice go; the master's own moment comes after it (D-305).
                const coming = now.filter((roll) => roll.id !== throwing?.id).at(-1);

                if (coming !== undefined) {
                    react(coming, party);
                }

                if (later.length > 0) {
                    const since = performance.now();
                    setArriving((before) => [...before, ...later.map((roll) => ({ roll, since }))]);
                }

                if (throwing !== undefined) {
                    setThrown(throwing);
                    setHeld(throwing.id);
                }

                // A roll from a package's card, as a death save, holds back what it changes until its dice land, its marks too (D-461, D-507); so does a die of a
                // rest the player spends (D-492).
                const spent = asked?.spend?.rolls.some((roll) => roll.id === asking?.id) === true;
                const packRolled = packNow.current?.sent !== undefined;
                const next = askedNow === undefined ? packNow.current : packOf(askedNow);
                // The roll that answers a card is its last, for its drawing to tell (D-510).
                const pack = packRolled && asking !== undefined && next !== undefined
                    ? { ...next, rolled: { total: asking.total, faces: asking.dice.map((die) => die.value), ...(asking.target === undefined ? {} : { target: asking.target }) } }
                    : next;
                packNow.current = pack;

                // A die of a rest's card whose roll came with none to wait for, as with no dice to throw: its buttons free at once.
                if (restSent.current !== undefined && (pack?.asked?.spend?.rolls.length ?? 0) > restSent.current && !spent) {
                    window.setTimeout(unpressRest);
                }

                if (asking !== undefined && (spent || packRolled) && holding.current === undefined) {
                    holding.current = { roll: asking, timer: window.setTimeout(() => land(asking.id), longestHold) };
                }

                setShown((before) =>
                    withHeld(before, {
                        campaign: overview.kind === "overview" ? overview.campaign : undefined,
                        system: overview.kind === "overview" ? overview.system : undefined,
                        now: overview.kind === "overview" ? overview.now : undefined,
                        calendar: overview.kind === "overview" ? overview.calendar : undefined,
                        party,
                        foreground,
                        chosen: member?.name,
                        headline: page?.kind === "page" ? page.headline : undefined,
                        headlineParts: page?.kind === "page" ? page.headlineParts : undefined,
                        layered: page?.kind === "page" ? page.layered : undefined,
                        sheet: page?.kind === "page" ? page.sheet : [],
                        cards: page?.kind === "page" ? page.cards : undefined,
                        text: page?.kind === "page" ? page.text : "",
                        knownBy: page?.kind === "page" ? page.knownBy : undefined,
                        story: page?.kind === "page" ? page.story : undefined,
                        rolls,
                        rollsTotal: overview.kind === "overview" ? overview.rollsTotal ?? rolls.length : 0,
                        masterMood: overview.kind === "overview" ? overview.master?.mood : undefined,
                        masterMoment: overview.kind === "overview" ? overview.master?.moment : undefined,
                        place: overview.kind === "overview" ? overview.place : undefined,
                        split: overview.kind === "overview" ? overview.split : undefined,
                        openScene: overview.kind === "overview" ? overview.openScene : undefined,
                        asked,
                        pack,
                        version: before.version + 1,
                        readAt: new Date(),
                        noCharacter: overview.kind === "none",
                        problems: overview.kind === "overview" ? overview.problems : undefined,
                        importing: overview.kind === "overview" || overview.kind === "none" ? overview.importing : undefined,
                        textsTranslating: overview.kind === "overview" ? overview.textsTranslating : undefined,
                        layers: overview.kind === "overview" ? overview.layers : undefined,
                        stops: overview.kind === "overview" || overview.kind === "none" ? overview.stops : undefined,
                        choices: choicesNow ?? before.choices,
                        writing: overview.kind === "overview" && overview.writing === true,
                    }, holding.current !== undefined)
                );
            }
        } catch (error) {
            if (number === reading.current) {
                setShown((before) => ({ ...before, problem: error instanceof Error ? error.message : String(error) }));
            }
        }
    };

    // The card of a package's question after a reading (D-507): an attempt asked again is no longer let go; one whose card went unanswered is.
    const packOf = (told: AskedNow): PackCard | undefined => {
        const key = told.asked?.card?.key;

        if (key !== undefined && packsGone.current.has(key) && packsGone.current.get(key) !== told.asked?.id) {
            packsGone.current.delete(key);
        }

        const next = nextPackCard(packNow.current, told, packsGone.current);

        if (next.let !== undefined) {
            packsGone.current.set(next.let, undefined);
        }

        packNow.current = next.card;
        return next.card;
    };

    // The card shown, and as last read, the same: pressed, closed.
    const setPack = (pack: PackCard | undefined): void => {
        packNow.current = pack;
        setShown((before) => ({ ...before, pack, ...(before.pending === undefined ? {} : { pending: { ...before.pending, pack } }) }));
    };

    // A button of a package's card (D-507): the card waits with it pressed while the answer goes; the core's change of mind takes the card away with it.
    const answerPack = async (index: number): Promise<void> => {
        const card = packNow.current;
        const asked = card?.asked;

        if (card === undefined || asked === undefined || card.ended === true || card.sent !== undefined) {
            return;
        }

        if (asked.spend !== undefined) {
            await spendFromCard(card, asked, index);
            return;
        }

        const leaves = checkOf(asked.labels[index] ?? "", asked.title) === undefined && (asked.buttons?.[index] ?? undefined) === undefined;

        if (leaves) {
            packsGone.current.set(card.key, asked.id);
        }

        setPack(leaves ? undefined : { ...card, sent: index });

        try {
            await answer(asked.id, index);
        } catch {
            packsGone.current.delete(card.key);
            setPack({ ...card, sent: undefined });
        }

        void read();
    };

    // A button of the card of a rest's dice (ASK-14): a die of a counter, which the question keeps; the last, the end, which takes the card away with it.
    const spendFromCard = async (card: PackCard, asked: Asked, index: number): Promise<void> => {
        const dice = asked.spend?.dice[index];

        // The die's button waits, pressed, until its roll lands (or the engine refuses it).
        if (dice !== undefined) {
            restSent.current = asked.spend?.rolls.length;
            setPack({ ...card, sent: index });

            if (!await answerSpend(asked.id, { spend: dice.field })) {
                restSent.current = undefined;
                setPack(packNow.current === undefined ? undefined : { ...packNow.current, sent: undefined });
            }

            return;
        }

        const focused = (document.activeElement?.closest(".ask-card") ?? null) !== null;
        packsGone.current.set(card.key, asked.id);
        setPack(undefined);

        if (await answerSpend(asked.id, 0)) {
            if (focused) {
                focusAfterCard();
            }

            return;
        }

        packsGone.current.delete(card.key);
        setPack(card);
    };

    // The player's own words in place of a button (ASK-10): taken, the card goes with its question, as the master hears them.
    const sayPack = async (text: string, focused: boolean): Promise<boolean> => {
        const card = packNow.current;
        const asked = card?.asked;

        if (card === undefined || asked === undefined || card.ended === true || card.sent !== undefined) {
            return false;
        }

        const taken = await answer(asked.id, text).catch(() => false);

        if (taken) {
            packsGone.current.set(card.key, asked.id);
            setPack(undefined);

            if (focused) {
                focusAfterCard();
            }
        }

        void read();
        return taken;
    };

    const closePack = (focused: boolean): void => {
        const key = packNow.current?.key;

        if (key !== undefined) {
            packsGone.current.set(key, undefined);
            // Closed for the server too: no reading, here or on another page, brings it back.
            void closeCard(key);
        }

        setPack(undefined);

        if (focused) {
            focusAfterCard();
        }
    };

    // The dice of a card's roll, or a rest's die, have landed: the card and the sheet as the roll left them (D-461, D-492).
    const land = (roll: string): void => {
        const held = holding.current;

        if (held === undefined || held.roll.id !== roll) {
            return;
        }

        window.clearTimeout(held.timer);
        holding.current = undefined;
        setShown((before) => (before.pending === undefined ? before : { ...before, ...before.pending, pending: undefined }));
        unpressRest();
    };

    // The card of a rest's dice, its die landed: its buttons free again, and the widgets read meanwhile shown.
    const unpressRest = (): void => {
        const card = packNow.current;
        restSent.current = undefined;
        showHeldWidgets();

        if (card?.asked?.spend !== undefined && card.sent !== undefined) {
            setPack({ ...card, sent: undefined });
        }
    };

    // The widgets read while a card's dice flew, once they have landed.
    const showHeldWidgets = (): void => {
        const held = widgetsHeld.current;
        widgetsHeld.current = undefined;

        if (held !== undefined) {
            setWidgets(held);
        }
    };

    // A card of the master's closed, the focus goes to the notice of the turn, or else to the page (D-461, D-492).
    const focusAfterCard = (): void => {
        requestAnimationFrame(() => {
            const page = document.querySelector<HTMLElement>("main");
            page?.setAttribute("tabindex", "-1");
            (document.querySelector<HTMLElement>(".turn-notice") ?? page)?.focus({ preventScroll: true });
        });
    };

    // A new roll's face on the robot, for a moment, when the roll is remarkable (D-305, 7).
    const react = (roll: ShownRoll, party: Member[]): void => {
        const reaction = rollReaction(roll, party.map((member) => member.name));

        if (reaction !== undefined) {
            setMoment(reaction);
        }
    };

    useEffect(() => {
        // This page's own id, so that the server knows whether it is seen, and a question on pages no one sees goes to the chat (D-455).
        const pageId = Math.random().toString(36).slice(2, 12);
        const events = new EventSource(`/events?page=${pageId}`);
        const tellSeen = (): void => void sendSeen(pageId, document.visibilityState === "visible");

        events.onopen = () => {
            listening.current = true;
            setLive(true);
            tellSeen();
            void read();
        };

        document.addEventListener("visibilitychange", tellSeen);

        events.addEventListener("changed", () => void read());
        // The master's prose as it comes: the chat alone is read again.
        events.addEventListener("chat", () => void master.read());
        events.onerror = () => setLive(false);

        const followAddress = (): void => {
            opened.current = undefined;
            redirectCombat();
            const next = readAddress(window.location.hash);
            // Another page starts at its top, as a new page does, and another of its tabs where its tabs stick under the top: the reader is never left halfway
            // down where they were.
            setAddress((before) => {
                if (before.section !== next.section) {
                    sectionScroller().scrollTo({ top: 0, behavior: "instant" });
                } else if (before.tab !== next.tab) {
                    scrollToTabs();
                }

                return next;
            });
            void read();
        };

        window.addEventListener("hashchange", followAddress);
        // Combat's old address leads to the Scene, which shows the turns now (D-444): the address says so too.
        redirectCombat();

        return () => {
            events.close();
            document.removeEventListener("visibilitychange", tellSeen);
            window.removeEventListener("hashchange", followAddress);
        };
    }, []);

    // The table's chat with the master (D-582); read() reads it again, by a function that never changes what it does.
    const master = useMasterChat();
    // While the chat holds turns of a fight, the page as the turn in sight left it: what the turns after it change shows only as the chat tells them (T-408).
    const shown = useMemo(() => worldInSight(lastRead, master.sight), [lastRead, master.sight]);
    // Whether a turn of a fight held what the page read since the master's last moment showed: their moment then shows as its turn does, however late.
    const momentHeld = useRef(false);
    momentHeld.current ||= master.sight !== undefined;

    // The master's last moment once it is new (D-305), after a new roll's reaction.
    useEffect(() => {
        const told = shown.masterMoment;
        const late = momentHeld.current;

        if (master.sight === undefined) {
            momentHeld.current = false;
        }

        if (told !== undefined && told.id !== toldMoment.current) {
            toldMoment.current = told.id;
            setMoment(late ? { id: told.id, mood: told.mood } : told);
        }
    }, [shown.masterMoment?.id, master.sight === undefined]);

    // Each campaign's free rolls, as this browser kept them.
    useEffect(() => setFree(readFree(shown.campaign)), [shown.campaign]);

    const member = shown.party.find((candidate) => candidate.name === shown.chosen);
    const players = shown.party.filter((candidate) => candidate.role === "pc");
    // With more than one living player character the page names each one, never "you" (D-480 (7)); the view gives the foreground then alone.
    const several = shown.foreground !== undefined;
    // What a dead one carried, knew or may be gone back from stays theirs: those pages name each player character, the dead too (D-480 (1), (2)).
    const many = players.length > 1;
    // The one in the foreground, whose place the page shows; and whose card is at hand in a fight, the one whose sheet was read.
    const lead = playerNamed(shown.party, shown.foreground) ?? players[0];
    const actor = member?.role === "pc" ? member : lead;
    // The player's sentences to the master (D-495); read() sets the acts and the verbs it reads, by setters that never change.
    const { setActs, setActions, playerActs, acting, actsElsewhere, actPlace, reply, strip, actProblem, sendAct, closeAct, withdraw, sayAgain, dismissAct, bell: actsBell } = useActs({
        read,
        live,
        asked: shown.asked,
        foreground: shown.foreground,
        version: shown.version,
        players,
        member,
        several,
    });
    const chatRolls = useMemo(() => rollsIn(master.shown?.messages ?? []), [master.shown?.messages]);
    const heldRolls = master.held?.rolls;

    // A roll of the master's that waited flies as the chat shows it, or once the chat let it be a while: as a roll read now would (VIEW-13).
    useEffect(() => {
        if (arriving.length === 0) {
            return undefined;
        }

        const { due, still, retry } = rollsDue(arriving, chatRolls, heldRolls ?? [], performance.now());

        if (due.length > 0) {
            setArriving(still);
            const throwing = due.filter(flies).at(-1);

            if (throwing !== undefined) {
                setThrown(throwing);
                setHeld(throwing.id);
            }

            const coming = due.filter((roll) => roll.id !== throwing?.id).at(-1);

            if (coming !== undefined) {
                react(coming, shown.party);
            }

            return undefined;
        }

        const timer = retry === undefined ? undefined : window.setTimeout(() => setArriving((list) => [...list]), retry);
        return () => window.clearTimeout(timer);
    }, [arriving, chatRolls, heldRolls]);

    // A section of play in a campaign for writing leads to the adventure's document, its first, as an address the page does not know (D-625); the document's
    // address in a campaign to play leads to the party (D-630). Only once the page knows which the campaign is.
    useEffect(() => {
        if (shown.readAt !== undefined && !sectionShown(address.section)) {
            window.location.replace(sectionAddress(homeSection()));
        }
    }, [shown.writing, shown.readAt !== undefined, address.section]);

    // Its address where no table keeps a chat leads to the party, as an address the page does not know.
    useEffect(() => {
        if (master.table === false && address.section === "chat") {
            window.location.replace(sectionAddress(homeSection()));
        }
    }, [master.table, address.section]);

    // A number of a sheet thrown for fun, each a throw of its own (D-280).
    const throwFromSheet: FreeRoll = (roll, label, who) => setSheetThrow((before) => ({ number: (before?.number ?? 0) + 1, roll, label, ...(who === undefined ? {} : { who }) }));
    // The packages' page code throws a number of the sheet as a click on it does (D-280).
    setSheetThrower(throwFromSheet);

    // A check answered from its row of the sheet or the tray's dice (D-330): as its button, the engine rolls it; the banner folds away meanwhile.
    const answerFrom = async (index: number): Promise<void> => {
        const asked = shown.asked;

        if (asked === undefined) {
            return;
        }

        setAnswering(asked.id);

        try {
            await answer(asked.id, index);
        } catch {
            setAnswering(undefined);
        }

        void read();
    };

    // A die of a rest spent, or the rest's question ended, from its card (D-492): whether the engine took it; the page read again.
    const answerSpend = async (id: string | undefined, reply: 0 | { spend: string; }): Promise<boolean> => {
        const taken = id === undefined ? false : await answer(id, reply).catch(() => false);
        void read();
        return taken;
    };

    // The packages' own pages, as tabs or in their menu (D-512).
    const ownPages = useNavPages(modules);
    // The package's page shown, as package/name, lit among the sections.
    const ownShown = address.section === "pkg" && address.tab !== undefined && address.name !== undefined ? ownKey({ package: address.tab, name: address.name }) : undefined;
    const shownPage = ownShown === undefined ? undefined : ownPages.find((page) => ownKey(page) === ownShown);
    // Whose portraits an extension's drawing may show (D-510): the party, then those at the place.
    const people: Tokened[] = [...shown.party, ...(shown.place?.here ?? []).filter((one) => !shown.party.some((member) => member.name === one.name))];
    // The master's question that waits among the turns of a fight the chat holds back, as a reaction in another's turn, is asked nowhere until its turn
    // shows (T-402).
    const askHeld = master.held?.asks === true;
    // A package's question is answered from its card alone (D-507).
    const requested = live && !askHeld ? requestedOf(answering === shown.asked?.id || inCard(shown.asked) ? undefined : shown.asked, (index) => void answerFrom(index)) : undefined;
    // The open scene goes by turns, as a fight, and whether the turn is a player character's (D-314, D-315, D-444); whose, by name, when there are more.
    const fight = hasTurns(shown.openScene);
    const turnOf = fight ? playerNamed(shown.party, shown.openScene?.turn) : undefined;
    const yourTurn = turnOf !== undefined;
    const turnName = several ? turnOf?.name : undefined;
    // The player character the master's question is for, named on it when there are more (D-480 (7)).
    const asker = several ? playerNamed(shown.party, shown.asked?.who) : undefined;

    // The tab's title: the campaign's name and the product's; a question that waits marks it, to be seen from another tab (D-455).
    useEffect(() => {
        const name = shown.campaign === undefined ? productName : `${shown.campaign} · ${productName}`;
        document.title = shown.asked === undefined ? name : `● ${shown.asked.title} · ${name}`;
    }, [shown.campaign, shown.asked?.id]);

    const setup = useSetup(shown.version);
    // While a package's card is there, its widget beside the page would show the same twice (D-507); the same list until either changes, as the cards that
    // read their widget's data read it again when it does.
    const packWidget = shown.pack?.widget;
    const pageWidgets = useMemo(() => (packWidget === undefined ? widgets : widgets.filter((widget) => widget.id !== packWidget)), [widgets, packWidget]);
    // While the campaign is in its setup, the page is its first configuration, as a portal's (D-370).
    const inSetup = setup?.mode === "setup";
    // The setup has no sections: where a table keeps the chat, it stands beside the questions on a wide screen, under them on a narrow one (D-582).
    const setupChat = inSetup && master.table === true;
    const chatBeside = useMedia(chatBesideSetup);
    // The chat beside the page (D-582), at a campaign's table, out of the setup and in a window wide enough: at the side the player has it.
    const dock = useChatDock(master.table === true && setup !== undefined && !inSetup);
    const dockSide = dock.docked && dock.side !== "tab" ? dock.side : undefined;
    const dockOpen = dockSide !== undefined;
    const dockRoom = dockSide === undefined ? 0 : dock.width ?? 0;
    // A campaign for writing has nothing for the table: no turns, quests followed nor rolls (D-625).
    const author = shown.writing === true;
    // Packages that stop the game (D-613): in place of the game, and of the setup, a screen that says them and fixes them; the sections that mend it stay.
    const stops = shown.stops ?? [];
    const stopped = stops.length > 0;
    // Out of a phone the frame (D-654), but in the setup, which has no sections: beside the chat's panel and the side bar, as the player keeps it, the column
    // stays while it fits, until the player hides it by its handle; where it does not fit its cards go back into the page.
    const framed = !phone && (!inSetup || stopped);
    const columnLimit = framed ? columnLimits(dock.windowWidth, dockRoom, sideOpen) : undefined;
    const columnWide = framed ? columnShown(dock.windowWidth, dockRoom, sideOpen, columnWanted) : undefined;
    const wide = columnWide !== undefined;
    const table = wide && !columnHidden && !author;
    // The chat in its tab, in the frame: the section's pane whole, as its panel beside the page.
    const chatPane = framed && address.section === "chat" && master.table === true && dockSide === undefined && !stopped;
    // What the pane's head names: the section, a sheet's choices as the Party, or a package's own page by its title and icon.
    const paneSection = address.section === "choices" ? "party" : address.section;
    // What the master said while the player was in another section, the chat in its own: a dot on its tab, until they go there; and while turns of a fight
    // wait there for the player's Next (T-408).
    const seenWords = useRef<number | undefined>(undefined);
    // Pages of the companions' diaries not opened yet: a dot on the Journal's link.
    const diaryNews = useDiaryNews(shown.version, shown.campaign);
    const inChatNow = address.section === "chat" || dockOpen;
    const words = unseenWords(master.shown === undefined ? undefined : seenWords.current, lastHeard(master.shown), inChatNow);
    seenWords.current = master.shown === undefined ? undefined : words.seen;
    const chatNews = words.unseen || (master.held?.byHand === true && !inChatNow);

    // The master's question that waits is answered in one place alone (D-582): in the table's chat while it keeps it and is in sight; from another section,
    // the chat in its tab, a notice leads there; on the page as ever with no such chat, and for the dice of a rest, a package's card and a square of the map.
    const waiting = askHeld ? undefined : shown.asked ?? shown.pack?.asked;
    const chatWaits = master.shown !== undefined && waitingQuestion(master.shown.messages) !== undefined;
    const chatShown = dockOpen || (inSetup ? setupChat && chatBeside : master.table === true && address.section === "chat");
    const askedAt = questionPlace(
        { own: shown.pack !== undefined || shown.asked?.spend !== undefined || shown.asked?.square === true || inCard(shown.asked), kept: chatWaits },
        chatShown ? "shown" : master.table === true && !inSetup ? "tab" : "away",
    );
    // The player's own words are written in the chat's field, where it is in sight and takes them: never in two places.
    const wordsInChat = chatWaits && chatShown && master.shown?.chat?.answers === true && waiting?.forced !== true;
    // What the chat draws of it, and of the game for its rolls.
    const asking: ChatAsking | undefined = live && waiting !== undefined && chatWaits
        ? { asked: waiting, here: askedAt === "chat", who: asker, answered: answering === waiting.id, words: waiting.forced !== true, onAnswered: () => void read() }
        : undefined;
    // In a campaign for writing the pages the co-author names lead to their entries in the document (AUT-6).
    const chatLinks = useEntryLinks(shown.version, author);
    const chatGame: ChatGame = { party: shown.party, several, speaks: (turnOf ?? lead)?.name, links: chatLinks, roll: throwFromSheet };

    // The chat's place as the player picks it: back in its tab, the page shows its section; the focus stays on the button picked, wherever the chat went.
    const placeChat = (side: ChatSide): void => {
        dock.setSide(side);

        if (side === "tab") {
            window.location.assign(sectionAddress("chat"));
        }

        window.setTimeout(() => document.querySelector<HTMLElement>(`.chat-places button[data-side="${side}"]`)?.focus(), 80);
    };

    // What the author asks the co-author for, from a line of what the adventure lacks (D-630): sent to them alone, as Begin's sentence, the author's words in
    // the field kept; the chat shows their answer, in the panel beside the page or in the chat's section. Not while the chat is closed or answering.
    const chatNow = master.shown?.chat;
    const chatClosed = chatNow === undefined || chatNow.state === "ended";
    const chatBusy = !chatClosed && (chatNow.state === "turn" || master.sending);
    const askCoauthor: AskCoauthor | undefined = master.table === true
        ? {
            waits: chatClosed
                ? t("The co-author answers here, in your AI app on this computer: open the chat to write.")
                : chatBusy
                ? t("The co-author is answering…")
                : undefined,
            send: (prompt, note) => {
                void master.say(prompt, true, note);

                if (dockSide === undefined) {
                    window.location.assign(sectionAddress("chat"));
                }
            },
        }
        : undefined;
    // What the page's own controls ask the master, as a new picture (T-328): sent to them alone, the player left where they are, the page saying in the chat
    // what was asked and showing the picture being drawn until it comes. Not while the chat is closed or answering; none without a chat on the page.
    const drawings = useDrawings(master.shown);
    const drawingNow = drawings.drawing.size === 0 ? undefined : { answering: drawings.answering };
    const askMaster: AskMaster | undefined = master.table === true
        ? {
            waits: chatClosed
                ? author
                    ? t("The co-author answers here, in your AI app on this computer: open the chat to write.")
                    : t("The master answers here, in your AI app on this computer: open the chat to play.")
                : chatBusy
                ? author ? t("The co-author is answering…") : t("The master is answering…")
                : undefined,
            send: (prompt, note) => master.say(prompt, true, note),
            asker: author ? "author" : "player",
            ...drawings,
        }
        : undefined;

    // The adventure's trial (D-638): its end told to the co-author unseen, where the chat stays as it is, as the trial ends wherever the author is.
    const trial = useTrial({
        on: author,
        version: shown.version,
        campaign: shown.campaign,
        chat: master.table !== true || chatClosed ? "closed" : chatBusy ? "busy" : "free",
        say: (prompt) => void master.say(prompt, true),
    });

    // Beside the page the chat has no section: its address gives its panel the focus, and leads to the party.
    useEffect(() => {
        if (dockSide !== undefined && address.section === "chat") {
            window.location.replace(sectionAddress(homeSection()));
            window.setTimeout(() => document.querySelector<HTMLElement>(".chat-panel #chat-words, .chat-panel .chat-start .button.gold")?.focus(), 80);
        }
    }, [dockSide, address.section]);

    const inChat = master.table === true && (address.section === "chat" || inSetup || dockOpen);
    const chatOpen = master.shown !== undefined && chatView(master.shown) === "open";
    chatGates.current = chatOpen;
    const leftSetup = useRef(false);
    // The page led to the chat's section as the setup ended: the player's words take the focus there, which went with the setup.
    const ledToChat = useRef(false);

    // The setup ends while the player talks with the master beside it: the page that comes shows the chat they were in, in its section.
    useEffect(() => {
        if (setupChat) {
            leftSetup.current = chatOpen;
        } else if (setup !== undefined && leftSetup.current) {
            leftSetup.current = false;
            ledToChat.current = true;
            window.location.replace(sectionAddress("chat"));
        }
    }, [setupChat, chatOpen, setup?.mode]);

    useEffect(() => {
        if (address.section !== "chat") {
            ledToChat.current = false;
        }
    }, [address.section]);
    const packageUpdates = usePackageUpdates();
    const engineNotice = useEngineNotice(address.section, packageUpdates.engine);
    const updatesSaid = packageUpdates.count > 0 ? updatesText(packageUpdates.count) : undefined;

    // The table's section is a phone's: a window that grows past it has the table beside the page, or under it, and the address leads to the party.
    useEffect(() => {
        if (address.section === "table" && !phone) {
            window.location.replace(sectionAddress(homeSection()));
        }
    }, [address.section, phone]);

    const tableShown = address.section === "table" && phone;
    const blocked = stopped && !openWhileStopped.has(address.section);

    // At a campaign's table alone, its table gone, the way to have the campaign opened again (D-582).
    const reopen = useReopen(master.table === true, live);
    // The page's own messages, over it (D-298): a problem, the game away, a word to know; a newer RPG Engine last (T-219).
    const notices: Notice[] = [
        ...(shown.problem === undefined ? [] : [{ kind: "problem" as const, text: shown.problem }]),
        ...(!live && shown.readAt !== undefined
            ? [{
                kind: "away" as const,
                key: "away",
                text: author
                    ? t("Not connected: the adventure as of {time}. It comes back when RPG Engine answers again.", { time: shown.readAt.toLocaleTimeString(pageLocale(), { hour: "2-digit", minute: "2-digit" }) })
                    : t("Not connected: the sheet as of {time}. It comes back when the game does.", { time: shown.readAt.toLocaleTimeString(pageLocale(), { hour: "2-digit", minute: "2-digit" }) }),
                // A table that ended does not come back by itself: the launcher opens the campaign again.
                ...(reopen === undefined ? {} : { link: { href: reopen, text: author ? t("Reopen the adventure") : t("Reopen the campaign") } }),
            }]
            : []),
        ...(shown.noCharacter && !inSetup ? [{ kind: "info" as const, text: t("There is no player character yet: the sheet comes when the master writes one.") }] : []),
        // While packages stop the game its screen says what to fix: the campaign's problems, which count them too, wait until it goes on.
        ...gameNotices(stopped ? undefined : shown.problems, shown.textsTranslating),
        // In the setup an import under way is with the page's other notices, in the column of its card (D-491 (11)).
        ...(inSetup ? importNotices(shown.importing) : []),
        ...engineNotice,
    ];
    // In play, under the player's turn, which counts more in a fight.
    const importing = inSetup ? [] : importNotices(shown.importing);
    // Each campaign's rolls as the player cleared them there: the list starts again when the campaign is known.
    const rolls = (
        <RollLog
            key={shown.campaign}
            rolls={shown.rolls.filter((roll) => roll.id !== held && !arriving.some((one) => one.roll.id === roll.id))}
            free={free}
            unread={shown.rollsTotal > shown.rolls.length}
            campaign={shown.campaign}
            party={shown.party}
            several={several}
            fresh={fresh}
            onMore={() => {
                rollsAsked.current += firstRolls;
                void read();
            }}
            onClearFree={() => {
                setFree([]);
                writeFree(shown.campaign, []);
            }}
        />
    );
    // What the table holds, beside the page or in its section on a phone.
    const tableCards = (
        <>
            {fight && <TurnsCard scene={shown.openScene} party={shown.party} several={several} beside />}
            <QuestEndings version={shown.version} campaign={shown.campaign} beside />
            <FollowedQuests version={shown.version} campaign={shown.campaign} beside />
            <WidgetCards place="side" />
            {rolls}
        </>
    );
    // The sections' bar, where the game is shown (not in the setup); out of a phone the first thing of the page, its robot leading the keys' way.
    const sidebar = (!inSetup || stopped) && (
        <Sidebar
            current={address.section === "choices" ? "party" : address.section}
            fight={fight && !stopped}
            yourTurn={yourTurn && !stopped}
            turnName={turnName}
            ownPages={ownPages}
            ownShown={ownShown}
            choices={(shown.choices?.sets ?? []).some(waits)}
            journal={diaryNews > 0 && !author ? newPagesText(diaryNews) : undefined}
            packages={updatesSaid}
            chat={master.table !== true || dockSide !== undefined ? undefined : chatNews ? "new" : "there"}
            table={phone && !author}
            rail={!sideOpen}
            onOpen={setSideOpen}
            end={sideEnd}
            home={<MasterHome top={{ mood: shown.masterMood, moment, asleep: !live && shown.readAt !== undefined }} poke={poke} onHome={home} />}
        />
    );

    return (
        <ModulesProvider modules={modules}>
            <PeopleContext.Provider value={people}>
                <RequestedRoll.Provider value={requested}>
                    <WidgetsContext.Provider value={pageWidgets}>
                        <PlayerActsContext.Provider value={playerActs}>
                            <div
                                class={[live ? "page" : "page stale", framed ? "framed" : "", framed && sideEnd ? "side-end" : "", dockSide === undefined ? "" : `dock-${logicalSide(dockSide, pageDirection())}`].filter((name) => name !== "")
                                    .join(" ")}
                                style={{
                                    ...(dockSide === undefined ? {} : { "--live-dock-width": `${dockRoom}px` }),
                                    ...(framed ? frameStyle(columnWide) : {}),
                                }}
                            >
                                {/* Past the bar and the sections, to the section shown: its pane takes the focus, and the keys that scroll it. */}
                                {framed && (
                                    <a
                                        class="skip-link"
                                        href="#main-pane"
                                        onClick={(event) => {
                                            event.preventDefault();
                                            document.getElementById("main-pane")?.focus();
                                        }}
                                    >
                                        {t("Skip to the page")}
                                    </a>
                                )}
                                {/* Out of a phone the side bar first, its robot leading the keys' way; on a phone the top first, the sections in the bar at its foot. */}
                                {framed && sidebar}
                                {(!inSetup || stopped) && (
                                    <Top
                                        campaign={shown.campaign}
                                        product={productName}
                                        system={shown.system === undefined ? undefined : systemNameLabel(shown.system.name)}
                                        now={shown.now}
                                        calendar={shown.calendar}
                                        mood={shown.masterMood}
                                        moment={moment}
                                        asleep={!live && shown.readAt !== undefined}
                                        section={address.section === "choices" ? "party" : address.section}
                                        ownPages={ownPages}
                                        ownShown={ownShown}
                                        packages={updatesSaid}
                                        path={shown.place === undefined ? undefined : [...shown.place.within, shown.place.name]}
                                        poke={poke}
                                        onHome={home}
                                    />
                                )}
                                {!framed && sidebar}
                                {inSetup && !stopped && <SetupCorner />}
                                {/* The section's tabs over its pane, which they head (tabs.tsx). */}
                                {framed && (
                                    <PaneHead
                                        name={shownPage?.title ?? sectionLabel(paneSection)}
                                        icon={shownPage === undefined ? <Icon name={paneSection} /> : shownPage.icon === undefined ? <Icon name="packages" /> : <Drawn path={shownPage.icon} kind="icon" />}
                                    >
                                        {chatPane && dock.width !== undefined && <ChatPlaces side="tab" onSide={placeChat} />}
                                    </PaneHead>
                                )}
                                {/* The section shown, in its pane, which scrolls by itself; on a phone and in the setup the window scrolls it. */}
                                <div class={chatPane ? "main-pane chat-pane" : "main-pane"} id="main-pane" tabIndex={-1}>
                                    {/* On a phone the section's tabs come first too, under the top, over the notices (tabs.tsx). */}
                                    {!framed && <div class="phone-tabs" id="pane-tabs" />}
                                    <Notices notices={notices} />
                                    {live && !stopped && shown.pack !== undefined && !askHeld && (
                                        <AskCard
                                            key={shown.pack.key}
                                            card={shown.pack}
                                            name={several ? playerNamed(shown.party, shown.pack.asked?.who)?.name ?? turnName : undefined}
                                            widget={widgets.find((widget) => widget.id === shown.pack?.widget)}
                                            ownWords={!wordsInChat}
                                            onAnswer={(index) => void answerPack(index)}
                                            onWords={sayPack}
                                            onClose={closePack}
                                        />
                                    )}
                                    {/* A package's question waits for its card, which comes a moment after it; the question alone when its widget gives none (D-507). */}
                                    {/* The dice of a rest asked with no card of a package: a button for each counter of dice, and the one that ends it (ASK-14). */}
                                    {live && !stopped && shown.pack === undefined && shown.asked?.spend !== undefined && !inCard(shown.asked) && !askHeld && (
                                        <AskedDice
                                            key={shown.asked.id}
                                            asked={shown.asked}
                                            spend={shown.asked.spend}
                                            flying={holding.current?.roll.id}
                                            onSpend={(field) => answerSpend(shown.asked?.id, { spend: field })}
                                            onDone={async (focused) => {
                                                const taken = await answerSpend(shown.asked?.id, 0);

                                                if (taken && focused) {
                                                    focusAfterCard();
                                                }

                                                return taken;
                                            }}
                                        />
                                    )}
                                    {live && !stopped && shown.pack === undefined && shown.asked && shown.asked.spend === undefined && !inCard(shown.asked) && askedAt === "page" && !askHeld && (
                                        <AskedBanner
                                            asked={shown.asked}
                                            yourTurn={yourTurn && (asker === undefined || asker.name === turnOf?.name)}
                                            who={asker}
                                            turnName={turnName}
                                            map={shown.place?.map}
                                            place={shown.place?.name}
                                            answered={answering === shown.asked.id}
                                            ownWords={!wordsInChat}
                                            onAnswered={() => void read()}
                                        />
                                    )}
                                    {chatPane
                                        ? (
                                            <main class="chat-main">
                                                <ChatPage
                                                    chat={master}
                                                    place="dock"
                                                    entering={ledToChat.current}
                                                    asking={asking}
                                                    game={chatGame}
                                                    trial={trial}
                                                    drawing={drawingNow}
                                                />
                                            </main>
                                        )
                                        : inSetup && !stopped
                                        ? setupChat
                                            ? (
                                                <div class="setup-with-chat">
                                                    <SetupView setup={setup} />
                                                    <ChatPage chat={master} place={chatBeside ? "beside" : "under"} asking={asking} game={chatGame} trial={trial} drawing={drawingNow} />
                                                </div>
                                            )
                                            : <SetupView setup={setup} />
                                        : (
                                            <>
                                                {
                                                    /* The player's turn, seen from another section (D-315, D-444): a notice that leads to the Scene, once no question nor a package's card
                                                is there; the page never goes there by itself. */
                                                }
                                                {live && !stopped && yourTurn && address.section !== "scene" && shown.asked === undefined && shown.pack === undefined && (
                                                    <a class="turn-notice" href={sectionAddress("scene")}>
                                                        <Icon name="combat" />
                                                        <span>
                                                            {turnWords(turnName)}
                                                            {/* The round whole, never broken from its number. */}
                                                            {shown.openScene?.round !== undefined && <span class="turn-notice-round">{` · ${t("Round {round}", { round: shown.openScene.round })}`}</span>}
                                                        </span>
                                                        <span class="turn-notice-go">{t("Go to the scene")}</span>
                                                    </a>
                                                )}
                                                {/* The master's question, the chat in its tab and another section in sight: a notice that leads to the chat, never the bar (D-582). */}
                                                {live && !stopped && askedAt === "notice" && shown.asked !== undefined && !askHeld && (
                                                    <a class="turn-notice asked-notice" href={sectionAddress("chat")}>
                                                        <Icon name="chat" />
                                                        <span>
                                                            {author ? t("The co-author asks you") : t("The master asks you")}
                                                            <span class="asked-notice-question" dir="auto">{` · ${shown.asked.question}`}</span>
                                                        </span>
                                                        <span class="turn-notice-go">{t("Go to the chat")}</span>
                                                    </a>
                                                )}
                                                <Notices notices={importing} />
                                                {/* A followed quest that ends is told here for a moment, beside the page over the quests' card when the table holds them. */}
                                                {!stopped && !table && !tableShown && <QuestEndings version={shown.version} campaign={shown.campaign} />}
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
                                                    <AskMasterContext.Provider value={askMaster}>
                                                        <main>
                                                            {blocked && <StopScreen stops={stops} version={shown.version} onChanged={() => void read()} />}
                                                            {address.section === "about" && <About product={productName} system={shown.system} />}
                                                            {address.section === "help" && <Help />}
                                                            {!blocked && tableShown && <TableSection>{tableCards}</TableSection>}
                                                            {address.section === "chat" && master.table === true && dockSide === undefined && !framed && (
                                                                <ChatPage
                                                                    chat={master}
                                                                    entering={ledToChat.current}
                                                                    asking={asking}
                                                                    game={chatGame}
                                                                    trial={trial}
                                                                    drawing={drawingNow}
                                                                    tools={dock.width === undefined ? undefined : <ChatPlaces side="tab" onSide={placeChat} />}
                                                                />
                                                            )}
                                                            {/* The quest the player follows, small, where the story goes on (D-367), on a phone, where the table is a section apart. */}
                                                            {!blocked && phone && address.section === "scene" && <FollowedQuests version={shown.version} campaign={shown.campaign} />}
                                                            {!blocked && address.section === "scene" && (
                                                                <SceneView
                                                                    place={shown.place}
                                                                    split={shown.split}
                                                                    onLook={(group) => {
                                                                        looking.current = group.who.includes(homeOne.current ?? "") ? undefined : group.who[0];
                                                                        void read();
                                                                    }}
                                                                    scene={shown.openScene}
                                                                    actor={actor}
                                                                    foreground={shown.foreground}
                                                                    several={several}
                                                                    party={shown.party}
                                                                    version={shown.version}
                                                                    turnsBeside={table}
                                                                    {...(phone ? { turnsWay: sectionAddress("table") } : {})}
                                                                    onShowCard={(name) => {
                                                                        handed.current = { who: name, turn: turnKey(shown.openScene) };
                                                                        own.current = playerNamed(shown.party, name)?.name ?? own.current;
                                                                        void read();
                                                                    }}
                                                                    own={{
                                                                        sheet: shown.chosen === actor?.name ? shown.sheet : [],
                                                                        cards: shown.cards,
                                                                        version: shown.version,
                                                                        onRoll: throwFromSheet,
                                                                    }}
                                                                />
                                                            )}
                                                            {!blocked && author && address.section === "adventure" && <AdventureView version={shown.version} chapter={address.tab} entry={address.name} ask={askCoauthor} trial={trial} />}
                                                            {!blocked && address.section === "world" && <WorldView version={shown.version} lead={lead} players={many ? players : undefined} tab={address.tab} item={address.name} />}
                                                            {address.section === "settings" && <SettingsView version={shown.version} tab={address.tab} several={many} master={master.shown} />}
                                                            {!blocked && address.section === "saves" && <SavesView version={shown.version} campaign={shown.campaign} several={many} />}
                                                            {address.section === "packages" && (
                                                                <PackagesPage
                                                                    version={shown.version}
                                                                    tab={address.tab}
                                                                    item={address.name}
                                                                    layers={shown.layers}
                                                                    sceneOpen={shown.openScene !== undefined}
                                                                    table={master.table === true}
                                                                    onChanged={() => void read()}
                                                                    onUpdates={packageUpdates.onCount}
                                                                />
                                                            )}
                                                            {!blocked && address.section === "pkg" && <PackagePage name={address.tab} page={address.name} who={address.who} modulesRead={modulesRead} />}
                                                            {!blocked && address.section === "choices" && (
                                                                <ChoicesPage
                                                                    who={choicesWho(address.tab, shown.choices, shown.party)}
                                                                    open={address.name}
                                                                    choices={shown.choices}
                                                                    member={shown.party.find((one) => one.name === choicesWho(address.tab, shown.choices, shown.party))}
                                                                    version={shown.version}
                                                                    flying={thrown !== undefined && thrown.id !== landed ? thrown : undefined}
                                                                    onChanged={(choices) => setShown((before) => ({ ...before, choices }))}
                                                                />
                                                            )}
                                                            {!blocked && address.section === "journal" && <JournalView version={shown.version} campaign={shown.campaign} tab={address.tab} item={address.name} game={chatGame} />}
                                                            {!blocked && address.section === "party" && member && (
                                                                // A companion's things are not the player's to act with: only the player character's sheet has its verbs (D-495).
                                                                <PlayerActsContext.Provider value={member.role === "pc" || playerActs === undefined ? playerActs : { ...playerActs, actions: {} }}>
                                                                    <MemberSheet
                                                                        key={member.name}
                                                                        member={member}
                                                                        headline={shown.headline}
                                                                        headlineParts={shown.headlineParts}
                                                                        layered={shown.layered === true}
                                                                        sheet={shown.sheet}
                                                                        cards={shown.cards}
                                                                        text={shown.text}
                                                                        knownBy={shown.knownBy}
                                                                        story={shown.story}
                                                                        version={shown.version}
                                                                        onRoll={throwFromSheet}
                                                                        scene={shown.openScene}
                                                                        choices={choicesOf(shown.choices, member.name)}
                                                                    />
                                                                </PlayerActsContext.Provider>
                                                            )}
                                                        </main>
                                                    </AskMasterContext.Provider>
                                                    {stopped || table
                                                        ? null
                                                        : author
                                                        ? <WidgetCards place="side" />
                                                        : phone || tableShown || wide
                                                        ? null
                                                        : (
                                                            // Under the page, all of it, where the column has no room: the turns in the Scene, which draws them there.
                                                            <div class="table-under">
                                                                {fight && address.section !== "scene" && <TurnsCard scene={shown.openScene} party={shown.party} several={several} beside />}
                                                                <FollowedQuests version={shown.version} campaign={shown.campaign} beside />
                                                                <WidgetCards place="side" />
                                                                {rolls}
                                                            </div>
                                                        )}
                                                </div>
                                            </>
                                        )}
                                </div>
                                {/* The column and its handle, which hides it or shows it again; the handle stays at the window's edge while it is hidden. */}
                                {wide && !stopped && !author && (
                                    <div class="column-frame">
                                        <ColumnHandle
                                            shown={table && !closing}
                                            onShow={(show) => {
                                                setTableMoved(show);
                                                setClosing(!show);

                                                if (show) {
                                                    unfoldTable();
                                                    setColumnHidden(false);
                                                } else {
                                                    foldTable(() => {
                                                        setClosing(false);
                                                        setColumnHidden(true);
                                                    });
                                                }
                                            }}
                                        />
                                        {table && <PlayTable entering={tableMoved}>{tableCards}</PlayTable>}
                                        {table && !closing && columnWide !== undefined && columnLimit !== undefined && <ColumnEdge width={columnWide} limits={columnLimit} onWidth={setColumnWanted} />}
                                    </div>
                                )}
                                <DiceTray
                                    away={stopped || author || (phone && !inSetup && !tableShown)}
                                    requested={thrown}
                                    sheetThrow={sheetThrow}
                                    party={shown.party}
                                    {...(shown.campaign === undefined ? {} : { campaign: shown.campaign })}
                                    onLanded={(roll) => {
                                        land(roll);
                                        setLanded(roll);
                                    }}
                                    onShown={(id) => {
                                        setHeld((now) => (now === id ? undefined : now));

                                        if (thrown?.id === id) {
                                            react(thrown, shown.party);
                                        }
                                    }}
                                    onFree={(roll) => {
                                        setFree((before) => withFree(shown.campaign, before, roll));
                                        setFresh((before) => new Set([...before, roll.id]));
                                    }}
                                />
                                {acting !== undefined && (
                                    <ActSheet
                                        start={acting.start}
                                        self={several ? member?.name : undefined}
                                        place={actsElsewhere === undefined ? shown.place : actPlace?.who === actsElsewhere ? actPlace.place : undefined}
                                        scene={shown.openScene}
                                        companions={shown.party.filter((one) => one.role === "companion").map((one) => one.name)}
                                        reply={reply}
                                        onSend={sendAct}
                                        onClose={closeAct}
                                    />
                                )}
                                {/* In the chat a sentence the master heard is there as a message: its line here would only cover the player's words. */}
                                <ActStrip
                                    entries={inChat ? strip.filter((entry) => entry.state !== "heard") : strip}
                                    problem={actProblem}
                                    onWithdraw={(id) => void withdraw(id)}
                                    bell={actsBell}
                                    live={live}
                                    onSayAgain={(id) => void sayAgain(id)}
                                    onDismiss={dismissAct}
                                />
                                {/* The chat beside the page, at the side the player has it (D-582). */}
                                {dockSide !== undefined && dock.width !== undefined && (
                                    <ChatPanel chat={master} asking={asking} game={chatGame} trial={trial} drawing={drawingNow} side={dockSide} width={dock.width} windowWidth={dock.windowWidth} onSide={placeChat} onWidth={dock.setWidth} />
                                )}
                            </div>
                        </PlayerActsContext.Provider>
                    </WidgetsContext.Provider>
                </RequestedRoll.Provider>
            </PeopleContext.Provider>
        </ModulesProvider>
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
