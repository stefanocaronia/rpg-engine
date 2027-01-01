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
import type { ChatHost, MasterShown } from "../data.ts";
import { writing } from "../kind.ts";
import { useMedia } from "../parts/card.tsx";
import { Icon } from "../parts/icons.tsx";
import { LogFile } from "../parts/log-file.tsx";
import { sectionScroller } from "../shell/frame.ts";
import { PageHead } from "../shell/pages.tsx";
import { tableSection } from "../shell/table.tsx";
import { t } from "../text.ts";
import { newerWhilePlaying } from "./apps.tsx";
import { chatApp, chatNews, chatOffer, type ChatPlace, type ChatView, chatView, choiceLine, endedLog, endedWords } from "./chat.ts";
import { effortsOf, proposedEffort } from "./choice.ts";
import { runCommand } from "./commands/run.ts";
import { useFileDrop } from "./dropping.ts";
import { useHeldFocus } from "./held-focus.ts";
import { AskNewLine, FirstAnswer, HeldTurnsLine, RenewLine, TurnLine } from "./lines.tsx";
import { type ChatGame, ChatLog } from "./log.tsx";
import { memoryOf, renewDue } from "./memory.tsx";
import { ModelPicker } from "./models.tsx";
import { ChatOffering } from "./offer.tsx";
import type { ChatAsking } from "./question.tsx";
import { useRoom } from "./room.ts";
import type { MasterChat } from "./sending.ts";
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
    const { dropping, dropTarget } = useFileDrop(chat);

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

    const heldFocus = useHeldFocus(root, view);

    if (shown === undefined || view === undefined) {
        return <PageHead section="chat" id="chat-title" shown={place !== "section"} />;
    }

    const holding = view === "open" ? chat.held : undefined;
    const memory = view === "open" ? memoryOf(shown.chat) : undefined;
    const renews = view === "open" && holding === undefined && renewDue(shown);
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
    const switcher = open?.changes === true && playing !== undefined && playing.models.length > 0
        ? <ModelSwitch chat={chat} open={open} host={playing} whole={choiceLine(shown, open)} phone={phone} onPicked={() => setSheet(false)} />
        : undefined;
    return (
        <section
            ref={root}
            class={`chat-page view-${view} chat-${place}`}
            aria-labelledby="chat-title"
            {...heldFocus}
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
                <TurnLine shown={shown} drawing={drawing} away={holding !== undefined || renews} draft={chat.draft} />
                <FirstAnswer shown={shown} />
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
                        played={{ host: chatApp(shown) ?? shown.chat.host, plays: choiceLine(shown, shown.chat), app: playing?.name, model: switcher, memory, newer: newerWhilePlaying(playing) }}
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

/**
 * The model of the open chat, changed from under its words, where the app lets it, between two turns: its levels of thinking as the app said them once it was
 * chosen, else as its list says. Another model is asked with its level: the one chosen where that model takes it, else the one proposed for it; with none where
 * its levels are not known until it is chosen. On a phone it changes from the chat's sheet, named and described by the sheet's lines.
 */
function ModelSwitch({ chat, open, host, whole, phone, onPicked }: {
    chat: MasterChat;
    open: NonNullable<MasterShown["chat"]>;
    host: ChatHost;
    /** The app, the model and its level in a line. */
    whole: string;
    phone: boolean;
    onPicked(): void;
})
{
    return (
        <ModelPicker
            host={host}
            id="chat-switch"
            foot={!phone}
            {...(phone ? { labelledBy: chatSheetLabel, describedBy: chatSheetNote } : { whole })}
            model={open.model}
            effort={open.effort}
            efforts={open.efforts}
            newer={newerWhilePlaying(host)}
            off={open.state === "turn" ? (writing() ? t("You can change it when the co-author has answered.") : t("You can change it when the master has answered.")) : undefined}
            author={writing()}
            onPick={(model) => {
                onPicked();

                if (model !== open.model) {
                    void chat.switchModel(model, proposedEffort(effortsOf(host, model), open.effort));
                }
            }}
            onEffort={(effort) => effort !== open.effort && void chat.switchModel(open.model, effort)}
        />
    );
}
