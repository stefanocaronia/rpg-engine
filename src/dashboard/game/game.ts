// The game as the page keeps it: read again whenever the server says something changed, or the player goes to another address; what the page holds back until
// a card's dice land or the chat tells a turn of a fight; and what answers the master from the page.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { setSystemVerbs } from "../acts/acts.ts";
import { type PlayerSentences, useActs } from "../acts/sending.ts";
import { type Address, readAddress, redirectCombat } from "../address.ts";
import { answer, readActs, readAsked, readAsOfTurn, readChoices, readView, sendSeen } from "../api.ts";
import { worldInSight } from "../chat/fight-turns.ts";
import type { MasterChat } from "../chat/sending.ts";
import type { ChoicesNow, Moment, PartyPlace, View } from "../data.ts";
import { setWriting } from "../kind.ts";
import { type CardAnswers, useCardAnswers } from "../packages/answering.ts";
import type { PackCard } from "../packages/card.ts";
import { type PackagesShown, usePackagesShown } from "../packages/shown.ts";
import { setChangedPages } from "../parts/changed.tsx";
import { sectionScroller } from "../shell/frame.ts";
import { readLook } from "../shell/look.ts";
import { scrollToTabs } from "../shell/tabs.tsx";
import { browserLanguage, pageDirection, setLanguage, setSystemWords } from "../text.ts";
import { useFace } from "./face.ts";
import { makeFocus } from "./focus.ts";
import { oneAtATime } from "./following.ts";
import { type NewRolls, useNewRolls } from "./new-rolls.ts";
import { type Cast, castOf, nothingRead, type Shown, shownOf, withHeld } from "./shown.ts";

/** The game as the page shows it now, and what the page does with it. */
export interface Game
{
    shown: Shown;
    cast: Cast;
    /** The server answers: the page follows the game. */
    live: boolean;
    /** The section the address names, and whose sheet (D-276, D-309). */
    address: Address;
    read(): Promise<void>;
    /** The robot's face for a moment (D-305). */
    moment: Moment | undefined;
    rolls: NewRolls;
    /** Older rolls of the log are read too (D-302). */
    moreRolls(): void;
    packages: PackagesShown;
    card: CardAnswers;
    acts: PlayerSentences;
    /** The roll whose dice fly and hold back what it changed: one from a card, or a die of a rest. */
    holding: string | undefined;
    /** The dice of a roll landed: the card and the sheet show as the roll left them (D-461, D-492). */
    landed(roll: string): void;
    /** The question answered from the sheet or the tray, by its id, while the engine rolls it (D-330); and what answers one so. */
    answering: string | undefined;
    answerFrom(index: number): Promise<void>;
    /** The player looks at a place of the party's from the Scene's tabs. */
    look(group: PartyPlace): void;
    /** The player chooses whose card is at hand in a fight. */
    hand(name: string): void;
    setChoices(choices: ChoicesNow): void;
}

// How many of the last rolls the page reads at first, and how many more each time the player asks for older ones (D-302).
const firstRolls = 20;

// How long at most what a roll from a card or a die of a rest changed waits for its dice, when they never land.
const longestHold = 15_000;

export function useGame(master: MasterChat): Game
{
    // The page as last read. While the chat holds turns of a fight, it shows as the turn in sight left it: what the turns after it change shows only as the chat
    // tells them (T-408).
    const [lastRead, setShown] = useState<Shown>(nothingRead);
    const shown = useMemo(() => worldInSight(lastRead, master.sight), [lastRead, master.sight]);
    const cast = castOf(shown);
    const [live, setLive] = useState(false);
    const [address, setAddress] = useState<Address>(() => readAddress(window.location.hash));
    const [answering, setAnswering] = useState<string>();
    const [focus] = useState(makeFocus);
    // Whether the page has listened to the server's events once: from then on it reads the table's chat.
    const listening = useRef(false);
    const reading = useRef(0);
    const rollsAsked = useRef(firstRolls);
    // The roll that answers a card, or a die of a rest, while its dice fly: what it changes of the sheet waits for them (D-461).
    const holding = useRef<{ roll: string; timer: number; } | undefined>(undefined);
    const { moment, react } = useFace(shown.masterMoment, master.sight !== undefined);
    const rolls = useNewRolls(master, shown.party, react);
    const packages = usePackagesShown();

    // Reads view again for whom the address names, or the player character the master calls, and what the master asks; an answer that comes after a newer one
    // is left out. The page's first drawing keeps this function for as long as it lives: it calls only what never changes what it does.
    const read = async (): Promise<void> => {
        const number = ++reading.current;
        const current = (): boolean => number === reading.current;
        packages.read(() => holding.current !== undefined || card.pressed());
        readLook();

        // The table's chat with the master, where a table keeps one (D-582): read once the page listens, as the table takes up the campaign's last chat when
        // its first page does, and a reading before that would show where a chat is opened for a moment.
        if (listening.current) {
            void master.read();
        }

        try {
            const [first, told, said, choices] = await Promise.all([
                readView(undefined, rollsAsked.current),
                readAsked().catch(() => undefined),
                readActs().catch(() => undefined),
                readChoices().catch(() => undefined),
            ]);
            const asked = told?.asked ?? undefined;
            const place = focus.placeOf(first, asked, readAddress(window.location.hash));
            const view = place === undefined ? first : await readView(undefined, rollsAsked.current, place).catch(() => first);
            const member = focus.sheetOf(view, asked, readAddress(window.location.hash));
            const page = member === undefined ? undefined : await readView(member.name);

            if (!await speak(view, current)) {
                return;
            }

            acts.setActs(said);

            // The verbs come with the player character's page alone: another's sheet leaves them as they were.
            if (member?.role === "pc") {
                acts.setActions(page?.kind === "page" ? page.actions : undefined);
            }

            const asking = view.kind === "overview" ? rolls.take(view.rolls, view.party) : rolls.take([], []);
            const pressed = card.pressed();
            const pack = card.take(told, asking);

            // A roll from a package's card, as a death save, holds back what it changes until its dice land, its marks too (D-461, D-507); so does a die of a
            // rest the player spends (D-492).
            if (asking !== undefined && (pressed || asked?.spend?.rolls.some((roll) => roll.id === asking.id) === true)) {
                holding.current ??= { roll: asking.id, timer: window.setTimeout(() => land(asking.id), longestHold) };
            }

            setShown((before) => withHeld(before, shownOf({ view, member, page, asked, pack, choices }, before), holding.current !== undefined));
        } catch (error) {
            if (current()) {
                setShown((before) => ({ ...before, problem: error instanceof Error ? error.message : String(error) }));
            }
        }
    };

    const card = useCardAnswers({
        show: (pack: PackCard | undefined) => setShown((before) => ({ ...before, pack, ...(before.pending === undefined ? {} : { pending: { ...before.pending, pack } }) })),
        read,
        letGo: packages.letGo,
    });
    const acts = useActs({ read, live, asked: shown.asked, foreground: shown.foreground, version: shown.version, players: cast.players, member: cast.member, several: cast.several });

    const land = (roll: string): void => {
        if (holding.current?.roll !== roll) {
            return;
        }

        window.clearTimeout(holding.current.timer);
        holding.current = undefined;
        setShown((before) => (before.pending === undefined ? before : { ...before, ...before.pending, pending: undefined }));
        card.landed();
    };

    // Another turn in sight: what the page reads, but for the rolls, is read again as it left it, so that nothing says how the fight goes on (T-644).
    const turn = master.sight?.turn;
    const turnRead = useRef(turn);

    useLayoutEffect(() => {
        readAsOfTurn(turn);

        if (turnRead.current !== turn) {
            turnRead.current = turn;
            void read();
        }
    }, [turn]);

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

        const follow = oneAtATime(read);
        events.addEventListener("changed", () => {
            // A reading reads the chat too; the chat never waits for one under way.
            if (!follow()) {
                void master.read();
            }
        });
        // The master's prose as it comes: the chat alone is read again.
        events.addEventListener("chat", () => void master.read());
        events.onerror = () => setLive(false);

        const followAddress = (): void => {
            focus.leave();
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

    return {
        shown,
        cast,
        live,
        address,
        read,
        moment,
        rolls,
        moreRolls: () => {
            rollsAsked.current += firstRolls;
            void read();
        },
        packages,
        card,
        acts,
        holding: holding.current?.roll,
        landed: (roll) => {
            land(roll);
            rolls.landed(roll);
        },
        answering,
        answerFrom: async (index) => {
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
        },
        look: (group) => {
            focus.look(group);
            void read();
        },
        hand: (name) => {
            focus.hand(name, shown.party, shown.openScene);
            void read();
        },
        setChoices: (choices) => setShown((before) => ({ ...before, choices })),
    };
}

/**
 * The page speaks as the game just read does (D-394): the campaign's language, its file read once, the system's words, and whether the campaign is for writing
 * (D-625), before anything is drawn with what was read. False when a newer reading overtook this one, whose language and words stay.
 */
async function speak(view: View, current: () => boolean): Promise<boolean>
{
    const told = view.kind === "overview" || view.kind === "none" ? view : undefined;
    const played = view.kind === "overview" ? view : undefined;
    const language = told?.language ?? browserLanguage();

    if (!current()) {
        return false;
    }

    await setLanguage(language);

    if (!current()) {
        return false;
    }

    setSystemWords(told?.words);
    setSystemVerbs(played?.verbs);
    setChangedPages(played?.layers);
    setWriting(played?.writing === true);
    // The dates and the screen readers follow the language too.
    document.documentElement.lang = language ?? "en";
    document.documentElement.dir = pageDirection();
    return true;
}
