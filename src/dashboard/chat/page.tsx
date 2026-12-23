// The Chat section (D-582), there only where the campaign's table keeps the chat with the master: its messages, with the master's questions and the rolls
// among them, then, while a chat is open, what the master is doing and the player's words, with what sends them or stops the master; with none open, where
// one is opened, or the line that says a chat opened by hand plays the campaign: never the messages of a chat that is not open (T-307). While the chat
// holds back turns of a fight, a line in place of what the master does says so, with what lets them through, and the words wait (T-402). Its place in
// the page is this section, the panel beside the page, and in the setup, which has no sections, beside its questions or under them. Once the master's
// memory is almost full, at a turn's end, that line offers a new chat; while the master closes this one, it says the new one is being prepared (D-618).
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ChatTrial, type TrialView } from "../adventure/trial-line.tsx";
import { trialOver } from "../adventure/trial.ts";
import type { MasterShown } from "../data.ts";
import { writing } from "../kind.ts";
import { useMedia } from "../parts/card.tsx";
import { Icon } from "../parts/icons.tsx";
import { LogFile } from "../parts/log-file.tsx";
import { sectionScroller } from "../shell/frame.ts";
import { PageHead } from "../shell/pages.tsx";
import { tableSection } from "../shell/table.tsx";
import { t } from "../text.ts";
import { dragsFiles, droppedEntries, folderFiles } from "./attach.ts";
import {
    chatApp,
    chatNews,
    chatOffer,
    type ChatPlace,
    chatRoom,
    type ChatView,
    chatView,
    choiceLine,
    drawsNow,
    effortsOf,
    endedLog,
    endedWords,
    firstAnswerDue,
    type HeldLine,
    heldLine,
    proposedEffort,
    turnDoing,
    type TurnMotion,
    turnMotion,
    turnWords,
    waitingQuestion,
} from "./chat.ts";
import { runCommand } from "./commands/run.ts";
import { MasterDie } from "./die/die.tsx";
import { type Draft, useDraft } from "./draft.ts";
import { type ChatGame, ChatLog } from "./log.tsx";
import { MemoryFigure, memoryOf, renewDue } from "./memory.tsx";
import { ModelPicker } from "./models.tsx";
import { ChatOffering } from "./offer.tsx";
import type { ChatAsking } from "./question.tsx";
import type { HeldTurns, MasterChat } from "./sending.ts";
import { chatSheetLabel, chatSheetNote } from "./sheet.tsx";
import { speakerNow, speakersOf } from "./speakers.ts";
import { ChatStart } from "./start.tsx";
import { ChatWords, touchPhone } from "./words.tsx";

/**
 * The chat in its place; `entering` when the page itself led here, as when the setup ends under an open chat: then the player's words take the focus.
 * `tools` are the place's own controls, at the end of the chat's head: where the chat stands. `asking` is the question the page is asked now and where it
 * is answered, for the one that waits among the messages; `game` what the rolls among them are drawn with.
 */
export function ChatPage({ chat, place = "section", entering = false, tools, asking, game, trial, drawing }: {
    chat: MasterChat;
    place?: ChatPlace;
    entering?: boolean;
    tools?: ComponentChildren;
    asking?: ChatAsking | undefined;
    game: ChatGame;
    /** The adventure's trial, in a campaign for writing: drawn at the chat's end while it runs. */
    trial?: TrialView | undefined;
    /** While a picture asked from the page is being drawn: whether the master's turn that answers it still runs (T-328). */
    drawing?: { answering: boolean; } | undefined;
})
{
    const shown = chat.shown;
    const root = useRef<HTMLElement>(null);
    // What a screen reader is told, once, as the chat changes.
    const [told, setTold] = useState("");
    const before = useRef<MasterShown | undefined>(undefined);
    // What had the focus in the chat last: when it goes with its view, the focus goes to the view that comes, never to the page.
    const held = useRef<Element | null>(null);
    const view = shown === undefined ? undefined : chatView(shown);
    const state = shown?.chat?.state;
    const viewBefore = useRef<ChatView | undefined>(undefined);
    // On a phone's width what stands under the player's words is in the chat's own sheet, the model's button as wide as it; a model chosen there closes
    // the sheet, as what became of the change is a line among the messages.
    const phone = useMedia(tableSection);
    const [sheet, setSheet] = useState(false);
    // What the last of the chat's commands said, until the player writes again (T-421); and whether /new waits for the player's yes.
    const [commandSaid, setCommandSaid] = useState<{ text: string; problem: boolean; }>();
    const [askingNew, setAskingNew] = useState(false);
    useRoom(root, view === "open" && place !== "dock", place);
    // Files dragged over the open chat, which a drop attaches to the player's words (D-589 (4)).
    const [dropping, setDropping] = useState(false);
    const dropTarget = {
        onDragOver: (event: DragEvent) => {
            if (dragsFiles(event.dataTransfer)) {
                event.preventDefault();
                setDropping(true);
            }
        },
        onDragLeave: (event: DragEvent) => {
            if (!(event.relatedTarget instanceof Node && (event.currentTarget as HTMLElement).contains(event.relatedTarget))) {
                setDropping(false);
            }
        },
        // A folder dropped goes whole; its entries are read while the drop is there, their files after.
        onDrop: (event: DragEvent) => {
            const dropped = droppedEntries(event.dataTransfer);
            setDropping(false);

            if (dropped.files.length > 0 || dropped.folders.length > 0) {
                event.preventDefault();
            }

            if (dropped.files.length > 0) {
                void chat.attach(dropped.files);
            }

            if (dropped.folders.length > 0) {
                void Promise.all(dropped.folders.map(async (folder) => ({ name: folder.name, files: await folderFiles(folder) }))).then((folders) => chat.attachFolders(folders));
            }
        },
    };

    // The open chat of the section fills the window from the page's top: reached from a section read far down, the page goes back there. Under the setup's
    // questions it takes the window once the player opens it, never by itself as the page is read.
    useLayoutEffect(() => {
        const opened = viewBefore.current !== undefined && viewBefore.current !== "open" && view === "open";
        viewBefore.current = view;

        if (view === "open" && place === "section") {
            sectionScroller().scrollTo({ top: 0 });
        } else if (opened && place === "under") {
            root.current?.scrollIntoView({ block: "start" });
        }
    }, [view, place]);

    useEffect(() => {
        if (shown !== undefined) {
            const news = before.current === undefined ? undefined : chatNews(before.current, shown);
            before.current = shown;

            if (news !== undefined) {
                setTold(news);
            }
        }
    }, [shown]);

    useEffect(() => {
        if (entering) {
            root.current?.querySelector<HTMLElement>("#chat-words")?.focus({ preventScroll: true });
        }
    }, []);

    // The chat moved on: what went wrong before says nothing of it now.
    useEffect(() => chat.forget(), [state]);

    // What had the focus went away, as the button that opened the chat, Stop at the turn's end, or Open as the table said to sign in first: the focus goes
    // to the words, or to what opens a chat or sets its app up. Looked at after every change, as an app's state changes neither the view nor the chat's.
    // On a phone it goes to the messages in place of the words, which would call the keyboard over them.
    useEffect(() => {
        const gone = held.current !== null && !held.current.isConnected;

        if (gone && (document.activeElement === null || document.activeElement === document.body)) {
            const next = view !== "open" ? ".chat-start .button.gold" : matchMedia(touchPhone).matches ? ".chat-log" : "#chat-words";
            const taking = root.current?.querySelector<HTMLElement>(next) ?? root.current?.querySelector<HTMLElement>(".chat-log");
            // Into sight by the shortest way, clear of the dice's button: the browser's own way would put it in the window's middle, and why the chat ended out of it.
            taking?.focus({ preventScroll: true });
            taking?.scrollIntoView({ block: "nearest" });
        }
    });

    // A picture asked from the page is being drawn: in the turn that answers it, whatever the master's tool, and after it until it comes, a line of its own.
    const draws = shown !== undefined && drawsNow(shown.chat, waitingQuestion(shown.messages) !== undefined, drawing);
    // What the master does, each line standing its time before the next.
    const turn = useHeldLine(
        shown === undefined
            ? undefined
            : draws
            ? (writing() ? t("The co-author is drawing…") : t("The master is drawing…"))
            : shown.chat?.renewing === true
            ? (writing() ? t("The co-author is preparing the new chat…") : t("The master is preparing the new chat…"))
            : turnWords(shown.chat, waitingQuestion(shown.messages) !== undefined),
    );

    if (shown === undefined || view === undefined) {
        return <PageHead section="chat" id="chat-title" shown={place !== "section"} />;
    }

    const waiting = waitingQuestion(shown.messages) !== undefined;
    const holding = view === "open" ? chat.held : undefined;
    const memory = view === "open" ? memoryOf(shown.chat) : undefined;
    const renews = view === "open" && holding === undefined && renewDue(shown);
    const waits = turnDoing(shown.chat, waiting) === "asks";
    // What the open chat offers in place of writing; with messages it stands at their end, with none in their place.
    const offer = view === "open" ? chatOffer(shown) : undefined;
    const some = shown.messages.length > 0;
    const offering = offer === undefined ? undefined : <ChatOffering offer={offer} busy={chat.sending} alone={!some} onSend={(words) => void chat.say(words, true)} />;
    // A trial at work stands at the end, over what the chat offers, as a helper of the co-author's would: only while it runs, so that its coming brings the end in sight.
    const running = trial?.shown?.trial !== undefined && !trialOver(trial.shown.trial) ? trial : undefined;
    const foot = running !== undefined
        ? (
            <>
                <ChatTrial trial={running} />
                {offering}
            </>
        )
        : offering;
    const open = view === "open" ? shown.chat : undefined;
    const playing = open === undefined ? undefined : shown.hosts.find((one) => one.id === open.host);
    const log = endedLog(shown);
    // Where more than one character plays, who speaks the player's words: the one they picked, or the one the page calls (T-273).
    const voices = writing() ? [] : speakersOf(game.party);
    const speakers = voices.length === 0 ? undefined : { list: voices, speaking: speakerNow(voices, chat.picked, game.speaks)?.name, onPick: (name: string) => chat.pick({ name, over: game.speaks }) };
    // The model of the open chat changes from under its words, where the app lets it, between two turns: its levels of thinking as the app said them once
    // it was chosen, else as its list says. Another model is asked with its level: the one chosen where that model takes it, else the one proposed for it;
    // with none where its levels are not known until it is chosen. On a phone it changes from the chat's sheet, named and described by the sheet's lines.
    const switcher = open?.changes === true && playing !== undefined && playing.models.length > 0
        ? (
            <ModelPicker
                host={playing}
                id="chat-switch"
                foot={!phone}
                {...(phone ? { labelledBy: chatSheetLabel, describedBy: chatSheetNote } : {})}
                model={open.model}
                effort={open.effort}
                efforts={open.efforts}
                off={open.state === "turn" ? (writing() ? t("You can change it when the co-author has answered.") : t("You can change it when the master has answered.")) : undefined}
                author={writing()}
                onPick={(model) => {
                    setSheet(false);

                    if (model !== open.model) {
                        void chat.switchModel(model, proposedEffort(effortsOf(playing, model), open.effort));
                    }
                }}
                onEffort={(effort) => effort !== open.effort && void chat.switchModel(open.model, effort)}
            />
        )
        : undefined;
    return (
        <section
            ref={root}
            class={`chat-page view-${view} chat-${place}`}
            aria-labelledby="chat-title"
            onFocusIn={(event) => {
                held.current = event.target instanceof Element ? event.target : null;
            }}
            onFocusOut={(event) => {
                // The focus left for something else of the page; with nothing named it may be that its control is going away.
                if (event.relatedTarget instanceof Node && root.current?.contains(event.relatedTarget) !== true) {
                    held.current = null;
                }
            }}
        >
            {/* In its section its tab names the chat (T-490): the head only for its place's controls, if any. */}
            {place === "section" && tools === undefined
                ? <PageHead section="chat" id="chat-title" />
                : (
                    <div class="chat-head">
                        <PageHead section="chat" id="chat-title" shown={place !== "section"} />
                        {tools}
                    </div>
                )}
            <p class="visually-hidden" role="status">{told}</p>
            <div
                class={dropping ? "card chat-box retone dropping" : "card chat-box retone"}
                {...(view === "open" ? dropTarget : {})}
            >
                {/* The messages are the open chat's alone: a chat closed, ended or played elsewhere shows none. */}
                {some && view === "open" && <ChatLog messages={shown.messages} asking={asking} game={game} app={chatApp(shown)} foot={foot} />}
                {!some && view === "open" && <div class="chat-empty">{offering}</div>}
                {holding !== undefined && <HeldTurnsLine held={holding} />}
                {renews && memory !== undefined && <RenewLine share={memory.share} sending={chat.sending} onRenew={() => void chat.renew()} />}
                {askingNew && view === "open" && !renews && (
                    <AskNewLine
                        sending={chat.sending}
                        onNew={() => {
                            setAskingNew(false);
                            void chat.renew();
                        }}
                        onCancel={() => setAskingNew(false)}
                    />
                )}
                {holding === undefined && !renews && turn !== undefined && (
                    <p class={waits ? "chat-turn waits" : "chat-turn"}>
                        {/* The master's die, moving by what they do; waiting for the player it hops, and rests while they write. */}
                        <TurnDie motion={draws ? "draw" : (turnMotion(shown.chat, waiting) ?? "think")} waits={waits} draft={chat.draft} />
                        <span class="chat-turn-words">{turn}</span>
                    </p>
                )}
                <FirstAnswer due={firstAnswerDue(shown) && !waits} />
                {view === "ended" && (
                    <p class="chat-note problem" dir="auto">
                        <Icon name="alert" />
                        {endedWords(shown)}
                    </p>
                )}
                {view === "ended" && log !== undefined && <LogFile file={log} />}
                {view === "elsewhere" && (
                    <p class="chat-note">
                        <Icon name="info" />
                        {t("A chat you opened yourself is playing this campaign: go on there, or close it to play here.")}
                    </p>
                )}
                {chat.problem !== undefined && <p class="chat-problem" role="alert" dir="auto">{chat.problem}</p>}
                {commandSaid !== undefined && <p class={commandSaid.problem ? "chat-problem" : "chat-problem done"} role={commandSaid.problem ? "alert" : "status"} dir="auto">{commandSaid.text}</p>}
                {view === "open" && shown.chat !== undefined && (
                    <ChatWords
                        draft={chat.draft}
                        state={shown.chat.state}
                        answers={shown.chat.answers === true && asking?.words !== false && holding === undefined}
                        sending={chat.sending}
                        holds={holding !== undefined || shown.chat.renewing === true}
                        host={chatApp(shown) ?? shown.chat.host}
                        plays={choiceLine(shown, shown.chat)}
                        app={playing?.name}
                        model={switcher}
                        memory={memory}
                        sheet={phone ? sheet : undefined}
                        attached={chat.attached}
                        speakers={speakers}
                        onSheet={setSheet}
                        onText={(text) => {
                            // Writing again lets go of what a command said; the field emptied by a command done keeps it.
                            if (text !== "") {
                                setCommandSaid(undefined);
                            }

                            chat.draft.write(text);
                        }}
                        onAttach={(files) => void chat.attach(files)}
                        onAttachFolders={(folders) => chat.attachFolders(folders)}
                        onDetach={chat.detach}
                        onSend={async (words, speaker) => {
                            const went = await chat.say(words, false, undefined, speaker);

                            if (went) {
                                chat.draft.write("");
                                const field = root.current?.querySelector<HTMLElement>("#chat-words");

                                // The field keeps the focus for the next words; on a phone it lets go of it, so that the keyboard leaves the window to the answer.
                                if (matchMedia(touchPhone).matches) {
                                    field?.blur();
                                } else {
                                    field?.focus();
                                }
                            }

                            return went;
                        }}
                        onCommand={async (typed) => {
                            const ran = await runCommand(typed, { roll: game.roll, askNew: () => setAskingNew(true) });
                            setCommandSaid(ran.said);
                            return ran.done;
                        }}
                        onStop={() => void chat.stop()}
                        onClose={() => void chat.close()}
                    />
                )}
                {(view === "start" || view === "ended") && <ChatStart shown={shown} sending={chat.sending} closed={view === "start" && some} onOpen={(choice, fresh) => chat.open(choice, fresh)} onWish={(wish) => void chat.wish(wish)} />}
            </div>
        </section>
    );
}

/** The turns of a fight the chat holds back: why the player's words wait, in place of what the master does, and what lets the turns through (T-402). */
function HeldTurnsLine({ held }: { held: HeldTurns; })
{
    return (
        <div class="chat-turn chat-held">
            <Icon name="combat" />
            <span class="chat-turn-words">{t("The others' turns…")}</span>
            <span class="chat-held-buttons">
                {held.byHand && <button type="button" class="button gold chat-next" onClick={held.next}>{t("Next")}</button>}
                <button type="button" class="button quiet chat-all" onClick={held.all}>{t("Show all")}</button>
            </span>
        </div>
    );
}

/** The master's memory almost full, at a turn's end: what lets the story go on in a new chat, in place of what the master does (D-618). */
function RenewLine({ share, sending, onRenew }: { share: number; sending: boolean; onRenew(): void; })
{
    return (
        <div class="chat-turn chat-renew">
            <MemoryFigure share={share} />
            <span class="chat-turn-words">
                {writing()
                    ? t("The chat is nearly at its limit: the work goes on in a new chat, and the co-author starts again from the adventure.")
                    : t("The chat is nearly at its limit: the story goes on in a new chat, and the master starts again from the campaign.")}
            </span>
            <span class="chat-held-buttons">
                <button type="button" class="button gold chat-renew-button" aria-disabled={sending} onClick={() => !sending && onRenew()}>{t("New chat")}</button>
            </span>
        </div>
    );
}

/** /new asks first (T-421): the chat goes on in a new one, where the master starts again from the campaign, once they wrote down what is open. */
function AskNewLine({ sending, onNew, onCancel }: { sending: boolean; onNew(): void; onCancel(): void; })
{
    return (
        <div class="chat-turn chat-renew">
            <span class="chat-turn-words">
                {writing()
                    ? t("Start a new chat? The co-author first writes into the adventure what is open, then starts again from it.")
                    : t("Start a new chat? The master first writes into the campaign what is open, then starts again from it.")}
            </span>
            <span class="chat-held-buttons">
                <button type="button" class="button" onClick={onCancel}>{t("Cancel")}</button>
                <button type="button" class="button gold chat-renew-button" aria-disabled={sending} onClick={() => !sending && onNew()}>{t("New chat")}</button>
            </span>
        </div>
    );
}

// How long the master's first answer takes before the page says that a long one is normal.
const firstAnswerWait = 8000;

/**
 * While the master's first answer of a chat is due: after some seconds, a quiet line that says a long wait is normal, as the app starts and the master sets
 * the scene. No count, no bar: the turn's line says the master is at work.
 */
/** The line of what the master does that the chat shows: the one wanted, once the one shown has stood its time (heldLine). */
function useHeldLine(wanted: string | undefined): string | undefined
{
    const [line, setLine] = useState<HeldLine>();
    const next = heldLine(line, wanted, performance.now());

    useEffect(() => {
        if (next.line !== line) {
            setLine(next.line);
        }

        // Shown before its time is up: looked at once more when it is, for the last line wanted then.
        if (next.again === undefined) {
            return undefined;
        }

        const timer = setTimeout(() => setLine((now) => heldLine(now, wanted, performance.now()).line), next.again);
        return () => clearTimeout(timer);
    }, [wanted, line]);

    return next.line?.words;
}

function FirstAnswer({ due }: { due: boolean; })
{
    const [long, setLong] = useState(false);

    useEffect(() => {
        setLong(false);

        if (!due) {
            return;
        }

        const timer = setTimeout(() => setLong(true), firstAnswerWait);
        return () => clearTimeout(timer);
    }, [due]);

    return due && long
        ? <p class="chat-turn-note">{writing() ? t("The co-author is reading the adventure: the first answer can take a couple of minutes.") : t("The master is setting the scene: the first answer can take a couple of minutes.")}</p>
        : null;
}

/** The die of the master's turn: waiting for the player, quiet while they write. */
function TurnDie({ motion, waits, draft }: { motion: TurnMotion; waits: boolean; draft: Draft; })
{
    const written = useDraft(draft, (words) => words.trim() !== "");
    return <MasterDie motion={motion} quiet={waits && written} />;
}

/**
 * The open chat as tall as the window leaves it, from where it starts to the window's foot, or to the bar of the sections on a phone: its messages scroll
 * inside it, and the player's words stay in sight. Under the setup's questions, far down the page, as tall as the window with its title, for the player
 * who scrolls to it. Measured when the window or what stands over it changes, never as the page scrolls. On a phone, while the player writes in it, the bar
 * steps aside and the chat takes the whole window over the keyboard, the page scrolled up to its top; then the page goes back where it was.
 */
function useRoom(root: { current: HTMLElement | null; }, open: boolean, place: ChatPlace): void
{
    useLayoutEffect(() => {
        const box = root.current?.querySelector<HTMLElement>(".chat-box") ?? null;

        if (box === null || !open) {
            return;
        }

        let asked = 0;
        // Where the page stood before the player started writing, to go back there, and whether the chat took the window for it.
        let before: number | undefined;
        let typed = false;
        // In its section on a phone the chat is the window's own, down to the bar or the keyboard.
        const flush = (): boolean => place === "section" && matchMedia(tableSection).matches;

        const measure = (): void => {
            asked = 0;
            // The bar of the sections, where it stands at the window's foot; stepped aside, on a phone, for the keyboard of a field the player writes in.
            const bar = document.querySelector<HTMLElement>(".main-nav");
            const barShown = bar !== null && bar.getClientRects().length > 0 && getComputedStyle(bar).position === "fixed";
            const typing = place === "section" && bar !== null && !barShown && box.contains(document.activeElement);
            const foot = Math.min(barShown ? bar.getBoundingClientRect().top : window.innerHeight, keyboardTop());
            // Where the box starts in the page, how far under its own title, and what the page keeps clear at its foot for a field that takes the focus.
            const top = box.getBoundingClientRect().top + sectionScroller().scrollTop;
            const title = box.getBoundingClientRect().top - (root.current?.getBoundingClientRect().top ?? 0);
            const clear = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
            // Writing, the chat starts right under the page's top, which stays over the page.
            const under = document.querySelector(".top")?.getBoundingClientRect().bottom ?? 0;
            box.style.setProperty("--live-chat-room", `${chatRoom(place, { foot, top: typing ? under : top, title, clear, typing, flush: flush() })}px`);

            if (typing) {
                typed = true;
                sectionScroller().scrollTo({ top: top - under, behavior: "instant" });
            } else {
                if (typed && before !== undefined) {
                    sectionScroller().scrollTo({ top: before, behavior: "instant" });
                }

                typed = false;
                before = undefined;
            }
        };

        const update = (): void => {
            asked ||= requestAnimationFrame(measure);
        };

        // What stands over the chat comes and goes: the master's question, a notice, the top as it is measured.
        const sizes = new ResizeObserver(update);
        sizes.observe(document.body);

        // In its section on a phone the page is as tall as the window whatever it holds, and the body keeps its size: there each part of the page is
        // watched, as it comes, goes and changes size.
        const page = root.current?.closest(".page") ?? null;

        const phoneUpdate = (): void => {
            if (flush()) {
                update();
            }
        };

        const parts = new ResizeObserver(phoneUpdate);

        const coming = new MutationObserver(() => {
            [...(page?.children ?? [])].forEach((part) => parts.observe(part));
            phoneUpdate();
        });

        if (page !== null) {
            [...page.children].forEach((part) => parts.observe(part));
            coming.observe(page, { childList: true });
        }

        window.addEventListener("resize", update);
        window.visualViewport?.addEventListener("resize", update);

        // A field that takes or leaves the focus moves the bar aside or back; where the page stood is taken as the focus comes, before anything scrolls.
        const focused = (event: FocusEvent): void => {
            if (before === undefined && event.target instanceof Node && box.contains(event.target)) {
                before = sectionScroller().scrollTop;
            }

            update();
        };

        document.addEventListener("focusin", focused);
        document.addEventListener("focusout", update);
        measure();

        return () => {
            cancelAnimationFrame(asked);
            sizes.disconnect();
            parts.disconnect();
            coming.disconnect();
            window.removeEventListener("resize", update);
            window.visualViewport?.removeEventListener("resize", update);
            document.removeEventListener("focusin", focused);
            document.removeEventListener("focusout", update);
            box.style.removeProperty("--live-chat-room");
        };
    }, [open, place]);
}

/**
 * Where a phone's keyboard starts, in the window: the foot of what the window shows, which a keyboard laid over the page shortens, as Safari's does; past the
 * window's foot where nothing covers it, or the page is zoomed in, which shortens it too.
 */
function keyboardTop(): number
{
    const seen = window.visualViewport;
    return seen === null || seen.scale > 1.01 ? window.innerHeight : seen.height;
}
