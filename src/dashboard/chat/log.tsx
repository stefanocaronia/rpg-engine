// The messages of the chat with the master, in order: the player's words at the end side, the master's as the text they write, with the engine's marks
// in them drawn, as a roll, a clock or the turns where the story tells them, a word of the table's as a notice, a question of the master's where it was asked, with its buttons
// while it waits, and the rolls the player may see, a line each until the master's words tell them. Words out of the game, the master's and the player's, stand apart from the story's, in a quieter look, without
// their brackets. The list scrolls with no bar in sight, a shade at its top or its foot where there is more; it follows what comes while its end is in
// sight; farther up the player is reading, and it stays, with a pill that leads back to now. What the chat offers the player, as to take up the story,
// stands at the list's end. In a past chat, what a load undid stands apart, greyed, under a word that says so. Where more than one player character plays,
// the player's words carry the small token of the one who said them, at the bubble's top start corner (T-273).
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import type { ChatMessage, ChatSaid, Member, SheetRoll, ShownRoll } from "../data.ts";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { InlineText, type LinkTo, Markdown, type OwnParts } from "../parts/markdown.tsx";
import { Token, type Tokened } from "../sheet/party.tsx";
import { isolated, t, tParts } from "../text.ts";
import { strangerWords } from "../world/known.ts";
import { aboutModel, answerShown, atEnd, speaker, tableWords, worded } from "./chat.ts";
import { marksDrawer } from "./drawn-marks.tsx";
import { SaidFiles } from "./files.tsx";
import { rollsFirstTold, rollsTold, turnsSaidAgain, withoutTurnsLine, workTogether } from "./marks.ts";
import { type ChatLinks, namesLinked } from "./names.ts";
import { type ChatRun, masterBlocks, playerRuns } from "./ooc.ts";
import { type ChatAsking, ChatQuestion } from "./question.tsx";
import { ChatRollLine } from "./roll.tsx";

/**
 * What the chat draws of the game: the party, for whom a roll is for, and whether more than one player character plays; in a campaign for writing, the
 * names of the pages its words link.
 */
export interface ChatGame
{
    party: Member[];
    several: boolean;
    /** Where more than one plays, the player character the page calls to speak: whose turn it is in a fight, else the one in the foreground (T-273). */
    speaks?: string | undefined;
    links?: ChatLinks | undefined;
    /** Throws dice for fun as the tray does, for the chat's /roll (T-421): none where the page has no dice. */
    roll?: ((roll: SheetRoll, label: string) => void) | undefined;
}

// The master's work marks no roll: words that tell one are story (src/server/table/chat/work.ts).
const noRolls: ReadonlyMap<string, ShownRoll> = new Map();

// How near its top or its end, in pixels, the list still counts as there: no shade for a pixel or two left.
const edge = 4;

export function ChatLog({ messages, asking, game, app, foot, undone }: {
    messages: ChatMessage[];
    /** In a past chat, the messages a load undid, by id: drawn apart, greyed, under a word that says so (D-652). */
    undone?: ReadonlySet<number> | undefined;
    /** The name of the chat's app, which the table's lines about the master's model name. */
    app?: string | undefined;
    /** The question that waits, as the page is asked it now. */
    asking?: ChatAsking | undefined;
    game: ChatGame;
    /** What stands at the list's end, an item of it: what the chat offers the player. */
    foot?: ComponentChildren;
})
{
    const list = useRef<HTMLDivElement>(null);
    // Whether the list shows its end, and so follows.
    const following = useRef(true);
    // The list's height when it was last brought to its end.
    const room = useRef(0);
    // What the player sees of where they are: more over what is in sight, more under it, far enough from the end for the way back to now, and whether
    // something came there meanwhile.
    const [where, setWhere] = useState({ above: false, below: false, away: false });
    const [came, setCame] = useState(false);
    const last = messages.at(-1);
    // The chat's rolls by their id, for the marks the master's words hold of them; and those the words tell already, whose own line goes.
    const rolls = useMemo(() => new Map(messages.flatMap((message): [string, ShownRoll][] => (message.from === "roll" ? [[message.roll.id.toLowerCase(), message.roll]] : []))), [messages]);
    const told = useMemo(() => rollsTold(messages), [messages]);
    // Each roll's pill where it is told first, and the line of the turns once for the same name in a row (T-499).
    const firstTold = useMemo(() => rollsFirstTold(messages), [messages]);
    const turnsAgain = useMemo(() => turnsSaidAgain(messages), [messages]);
    const partyNames = useMemo(() => game.party.map((member) => member.name), [game.party]);
    const work = useMemo(() => workTogether(messages, told, undone), [messages, told, undone]);
    // A message as the list draws it.
    const item = (message: ChatMessage, index: number): ComponentChildren =>
        message.from === "master" && message.work === true
            ? work.has(message.id) && <Work key={message.id} notes={work.get(message.id)!} links={game.links} />
            : message.from === "asked"
            ? <ChatQuestion key={message.id} message={message} asking={message.state === "waiting" ? asking : undefined} answer={answerShown(messages, index)} />
            : message.from === "roll"
            ? !told.has(message.roll.id.toLowerCase()) && <ChatRollLine key={message.id} roll={message.roll} party={game.party} several={game.several} />
            : (
                <Said
                    key={message.id}
                    message={message}
                    rolls={rolls}
                    firstTold={firstTold}
                    turnsAgain={turnsAgain.has(message.id)}
                    app={app}
                    links={game.links}
                    party={partyNames}
                    by={game.several ? saidBy(message, game.party) : undefined}
                />
            );
    // How the questions stand, each drawn anew as it is answered or left.
    const questions = messages.map((message) => (message.from === "asked" ? message.state[0] : "")).join("");

    // Where the list stands, told again only when it changed.
    const look = (): void => {
        const element = list.current;

        if (element !== null) {
            const under = element.scrollHeight - element.scrollTop - element.clientHeight;
            const now = { above: element.scrollTop > edge, below: under > edge, away: !atEnd(element) };
            setWhere((before) => (before.above === now.above && before.below === now.below && before.away === now.away ? before : now));
        }
    };

    // At once, never smoothly: the end moves while the master writes, and a scroll on its way there would stop short of it.
    const toEnd = (): void => {
        const element = list.current;

        if (element !== null) {
            element.scrollTop = element.scrollHeight;
            room.current = element.clientHeight;
            look();
        }
    };

    // Back to now, by the pill: the list follows again, and the keyboard goes on from the list itself, as the pill goes.
    const follow = (): void => {
        following.current = true;
        setCame(false);
        toEnd();
        list.current?.focus({ preventScroll: true });
    };

    // A message comes, the last one grows, a question gets its buttons or ends: the player's own words always show, and so does a question that waits for
    // them; the rest only to who is at the end.
    useLayoutEffect(() => {
        if (following.current || last?.from === "player" || (last?.from === "asked" && last.state === "waiting")) {
            following.current = true;
            toEnd();
        } else {
            setCame(true);
            look();
        }
    }, [messages.length, last?.id, last?.text.length, questions, asking?.asked.id, asking?.here, foot !== undefined && foot !== null && foot !== false]);

    // The list's own room changes, as the window does or the player's words grow under it: its end stays in sight for who was there.
    useEffect(() => {
        const element = list.current;

        if (element === null) {
            return;
        }

        const sizes = new ResizeObserver(() => {
            if (following.current) {
                toEnd();
            } else {
                look();
            }
        });
        sizes.observe(element);
        return () => sizes.disconnect();
    }, []);

    const scrolled = (): void => {
        const element = list.current;

        // The list's room changed under who was at its end, as the page's question opens over the chat: not the player's scrolling, and the end stays.
        if (element !== null && following.current && element.clientHeight !== room.current) {
            toEnd();
            return;
        }

        following.current = element === null || atEnd(element);
        look();

        if (following.current) {
            setCame(false);
        }
    };

    return (
        <div class={["chat-log-frame", where.above ? "more-above" : "", where.below ? "more-below" : ""].filter((name) => name !== "").join(" ")}>
            {/* No live region: a screen reader hears once that the master answered, then reads the words here. */}
            <div ref={list} class="chat-log" role="log" aria-live="off" aria-label={writing() ? t("Chat with the co-author") : t("Chat with the master")} tabIndex={0} onScroll={scrolled}>
                <ol class={writing() ? "chat-messages writing" : "chat-messages"}>
                    {undoneRuns(messages, undone).map((run) =>
                        run.undone
                            ? (
                                <li key={`undone-${run.items[0]?.message.id}`} class="chat-undone">
                                    <p class="chat-undone-note">
                                        <Icon name="undo" />
                                        {t("Undone by a load")}
                                    </p>
                                    <ol class="chat-messages">{run.items.map(({ message, index }) => item(message, index))}</ol>
                                </li>
                            )
                            : run.items.map(({ message, index }) => item(message, index))
                    )}
                    {foot}
                </ol>
            </div>
            {/* Away from the end: the way back to now, in the middle of the list's foot, with a dot when something came there meanwhile. */}
            {where.away && (
                <button type="button" class={came ? "chat-to-now came" : "chat-to-now"} onClick={follow}>
                    <Icon name="arrowDown" />
                    {t("Go to now")}
                </button>
            )}
        </div>
    );
}

/**
 * What the master wrote with a call after it (T-511): their work, neither story nor aside. A quiet line says that they are at work, and opens on their words,
 * which may tell what comes of a roll before the story does (T-618); closed, no screen reader reads them.
 */
export function Work({ notes, links }: { notes: ChatSaid[]; links?: ChatLinks | undefined; })
{
    return (
        <li class="chat-message from-master work">
            <details class="chat-work">
                <summary>{writing() ? t("The co-author at work") : t("The master at work")}</summary>
                {notes.map((note) => (
                    <div key={note.id} dir="auto">
                        <Markdown text={links === undefined ? note.text : namesLinked(note.text, links.names)} link={links?.to} lines own={marksDrawer(noRolls, note.marks)} />
                    </div>
                ))}
            </details>
        </li>
    );
}

/** The player character who said the player's words, as the party has them; one no longer there by their name alone. */
function saidBy(message: ChatMessage, party: Member[]): Tokened | undefined
{
    const name = message.from === "player" ? message.speaker : undefined;
    return name === undefined ? undefined : party.find((member) => member.name === name) ?? { name, role: "pc" };
}

/** The messages in runs, those a load undid apart from the rest, each with its place in the list. */
function undoneRuns(messages: ChatMessage[], undone: ReadonlySet<number> | undefined): { undone: boolean; items: { message: ChatMessage; index: number; }[]; }[]
{
    return messages.reduce<{ undone: boolean; items: { message: ChatMessage; index: number; }[]; }[]>((runs, message, index) => {
        const gone = undone?.has(message.id) === true;
        const last = runs.at(-1);

        if (last?.undone === gone) {
            last.items.push({ message, index });
        } else {
            runs.push({ undone: gone, items: [{ message, index }] });
        }

        return runs;
    }, []);
}

/**
 * Words: the player's, the master's text in its blocks, with the engine's marks in it drawn from the chat's `rolls` and what the message's marks stood for,
 * or a word of the table's with its icon, quiet and in the page's words where it only says what became of the master's model; what is out of the game apart
 * in each. A roll's pill only where the chat tells it first, `firstTold`; no line of the turns where it names whom the one before named, `turnsAgain`. The
 * player's words said `by` a character, where more than one plays, with their token.
 */
export function Said({ message, rolls, firstTold, turnsAgain, app, links, party = [], by }: {
    message: ChatSaid;
    rolls: ReadonlyMap<string, ShownRoll>;
    firstTold: ReadonlyMap<string, number>;
    turnsAgain: boolean;
    app: string | undefined;
    links?: ChatLinks | undefined;
    /** The names of the party, whose pictures show on their sheets. */
    party?: readonly string[];
    by?: Tokened | undefined;
})
{
    if (message.from === "master") {
        // Punctuation alone, as a lone dash a model writes when told to say nothing, is no message: the table drops it once complete.
        if (!worded(message.text)) {
            return null;
        }

        const marks = marksDrawer(rolls, message.marks, (mark) => mark.kind !== "roll" || firstTold.get(mark.id) === message.id);
        // The pages the co-author names, each a link to its entry in the document.
        const linked = (text: string): string => (links === undefined ? text : namesLinked(text, links.names));

        return (
            <li class="chat-message from-master">
                <span class="visually-hidden">{message.voice?.shown === undefined ? speaker("master") : `${message.voice.shown}:`}</span>
                <div class="chat-prose" dir="auto">
                    {masterBlocks(turnsAgain ? withoutTurnsLine(message.text) : message.text).map((block, index) =>
                        block.kind === "text"
                            ? <Markdown key={index} text={linked(block.text)} link={links?.to} lines own={marks} />
                            : block.kind === "ooc"
                            ? (
                                <div key={index} class="chat-ooc" dir="auto">
                                    <OffGameMark />
                                    <OffGame text={block.text} marks={marks} block />
                                </div>
                            )
                            : (
                                <div key={index} class="markdown">
                                    <p class="md-lines" dir="auto">
                                        <Runs runs={block.runs.map((run) => (run.ooc ? run : { ...run, text: linked(run.text) }))} marks={marks} link={links?.to} />
                                    </p>
                                </div>
                            )
                    )}
                </div>
            </li>
        );
    }

    const said = message.from === "player" ? playerRuns(message.text) : { runs: [{ ooc: false, text: tableWords(message, app) }], whole: false };
    const quiet = aboutModel(message);
    const ready = pictureReady(message, party);
    return (
        <li class={said.whole ? "chat-message from-player off-game" : quiet ? "chat-message from-table about-model" : `chat-message from-${message.from}${by === undefined ? "" : " by-speaker"}`}>
            <span class="visually-hidden">{by === undefined ? speaker(message.from) : `${by.name}:`}</span>
            {by !== undefined && <Token member={by} />}
            {message.from === "table" && <Icon name={quiet ? "info" : "alert"} />}
            {said.whole && <OffGameMark />}
            {message.text !== "" && (
                <p class="chat-text" dir="auto">
                    {ready ?? (said.whole ? <OffGame text={said.runs.map((run) => run.text).join(" ")} plain /> : <Runs runs={said.runs} />)}
                </p>
            )}
            {message.from === "player" && message.files !== undefined && <SaidFiles files={message.files} />}
        </li>
    );
}

/**
 * Where the line that a picture is ready leads (T-243): one of the party's to their sheet, a quest to the journal's, one known by sight alone to their page in
 * the world's by its id there, any other page to the world's.
 */
export function readyAddress(page: string, values: Record<string, string>, party: readonly string[]): string
{
    if (values.seen !== undefined) {
        return sectionAddress("world", "lore", values.seen);
    }

    return party.includes(page) ? sectionAddress("party", page) : values.type === "quest" ? sectionAddress("journal", "quests", page) : sectionAddress("world", "lore", page);
}

// The table's line that a picture is ready, its page's name a link to where the picture shows, as the chat's other links: one known by sight alone named as
// World names them; none for another line.
function pictureReady(message: ChatSaid, party: readonly string[]): ComponentChildren
{
    const values = message.from === "table" && message.code === "picture-ready" ? message.values : undefined;

    if (values?.page === undefined) {
        return undefined;
    }

    const name = values.seen === undefined ? values.page : strangerWords(values.page);
    return tParts("The picture of {page} is ready.", { page: <a class="md-link" href={readyAddress(values.page, values, party)}>{isolated(name)}</a> });
}

/**
 * The runs of a line: the story's words as they are, the master's, which come with what draws their marks, with their bold and italics too; those out of the
 * game in their own look.
 */
function Runs({ runs, marks, link }: { runs: ChatRun[]; marks?: OwnParts; link?: LinkTo | undefined; })
{
    const markdown = marks !== undefined;
    return (
        <>
            {runs.map((run, index) =>
                run.ooc
                    ? (
                        <span key={index} class="chat-ooc">
                            <OffGame text={run.text} marks={marks} plain={!markdown} />
                        </span>
                    )
                    : markdown
                    ? <InlineText key={index} text={run.text} link={link} own={marks} />
                    : run.text
            )}
        </>
    );
}

/**
 * Words out of the game, without their brackets: the look says so, and a screen reader hears it said before them. What it hears has a direction of its own,
 * so that it never gives one to the words it stands before. The master's, with their bold and italics and the engine's marks drawn, as a roll told in an
 * aside (T-499), and a `block` of theirs as markdown, its paragraphs and lists as written; the player's, `plain`, as written.
 */
function OffGame({ text, marks, plain = false, block = false }: { text: string; marks?: OwnParts | undefined; plain?: boolean; block?: boolean; })
{
    return (
        <>
            <span class="visually-hidden" dir="auto">{`${t("Out of the game")}: `}</span>
            {plain ? text : block ? <Markdown text={text} lines own={marks} /> : <InlineText text={text} own={marks} />}
        </>
    );
}

/**
 * The mark of a whole block out of the game, on its dashed edge at the start corner, as a fieldset's legend: the letters the master writes there, OOC, the
 * same in every language. For who sees: a screen reader hears the words said before the block.
 */
function OffGameMark()
{
    return <span class="chat-ooc-mark" dir="ltr" title={t("Out of the game")} aria-hidden="true">OOC</span>;
}
