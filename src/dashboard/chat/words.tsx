// The player's words to the master in the open chat, as an AI app has them: one rounded box with the words, which grows with them and then scrolls, and in
// its corner what sends them; Enter sends, Shift+Enter starts a new line. While the master answers, what stops them stands there, and the words wait in
// the field; while the master waits for an answer the player may give in words, the words are that answer, and go; while the chat holds back turns of a
// fight, they wait too (T-402). Under the box, small, what the chat plays
// with, and what disconnects its app; where the app lets the model change in an open chat, the model is a button that opens its list (T-290). The app's name is
// words: to play in another app the player disconnects this one, and chooses where one is opened (T-307). On a phone the box is a bar as wide as the window,
// and nothing stands under it: one button at its start opens the chat's own sheet, with what it plays with and what disconnects it (T-321); on a phone's
// keyboard Enter starts a new line and the button alone sends, and what is touched beside the field leaves the keyboard where it is. As the player types,
// `<<`, `>>` and `--` become the signs of a story's dialogue, «, » and —, which a keyboard lacks; Backspace right after gives the two keys back (T-326).
// Before the words, what attaches a file, a picture or a document, as a paste of one does; those attached stand over the box, and go with the words (D-589).
// Beside the model, how much of the chat the master keeps in mind; on a phone in the sheet, a dot on its button once almost full (D-618).
// After what attaches, a dashed bubble: pressed, the words go out of the game, in [OOC: …], and the box says so with the dashed edge of such words; once
// they go it lets go (T-420). On a phone what attaches is in the chat's sheet, to leave the bar to the words.
// A slash and a letter at the start are one of the chat's commands, which the page does and never sends (T-421): as they are typed, the commands that
// match stand over the box, arrows choose one, Enter or Tab takes it, Escape puts them away. /ooc and /me are words to the master, sent from here.
// Where more than one player character plays, the dashed bubble is the last of who speaks: each character's token before it, the words theirs (T-273).
import { useRef, useState } from "preact/hooks";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { t, tParts } from "../text.ts";
import { type Attached, droppedFiles, type FolderFile } from "./attach.ts";
import { useCommandChoice } from "./commands/choosing.ts";
import { type ChatCommand, type TypedCommand, typedCommand } from "./commands/list.ts";
import { CommandMenu, commandMenuId, commandOptionId } from "./commands/menu.tsx";
import { type Draft, useDraft } from "./draft.ts";
import { AttachedFiles, FilePickers } from "./files.tsx";
import { MemoryRing } from "./memory.tsx";
import { playerRuns } from "./ooc.ts";
import { useShades } from "./shades.ts";
import { ChatSheet, type PlayedWith } from "./sheet.tsx";
import { SpeakerChoice } from "./speaker-choice.tsx";
import type { Speakers } from "./speakers.ts";
import { useTypedSigns } from "./typed-signs.ts";
import { offGameWords, sendsWords, wordsToSend } from "./typing.ts";

// How many characters the player's words may have, as the table takes them.
const mostWords = 20_000;

/** A phone in the hand, as the style sheet has it: the page's phone width, and a finger for a pointer, which writes on a keyboard on the screen. */
export const touchPhone = "(pointer: coarse) and (max-width: 600px)";

export function ChatWords({ draft, state, answers, sending, holds = false, played, sheet, attached, speakers, onSheet, onText, onAttach, onAttachFolders, onDetach, onSend, onCommand, onStop, onClose }: {
    draft: Draft;
    state: "idle" | "turn" | "ended";
    /** The master waits for an answer the player's own words may give. */
    answers: boolean;
    sending: boolean;
    /** The chat holds back turns of a fight: the words wait until they show. */
    holds?: boolean;
    /** What the chat plays with, and how much of it the master keeps in mind: under the box, or in the chat's sheet. */
    played: PlayedWith;
    /** On a phone's width, where what stands under the box is in the chat's sheet, which a button of the box opens: whether the sheet is open. */
    sheet?: boolean | undefined;
    /** The files attached to the words, which go with them. */
    attached: Attached[];
    /** Where more than one player character plays, those who may speak, who speaks now, by name, and what picks another (T-273); none with one. */
    speakers?: Speakers | undefined;
    onSheet?(open: boolean): void;
    onText(text: string): void;
    onAttach(files: File[]): void;
    /** Folders chosen whole, each with its files by their path in it. */
    onAttachFolders(folders: { name: string; files: FolderFile[]; }[]): void;
    onDetach(id: number): void;
    /** Sends the words, with the character who speaks them where more than one plays: whether they went. */
    onSend(words: string, speaker?: string): Promise<boolean>;
    /** Does one of the chat's commands, or says why not, as a slash word it does not know: whether it was done, and the field empties. */
    onCommand(typed: TypedCommand): Promise<boolean>;
    onStop(): void;
    onClose(): void;
})
{
    const text = useDraft(draft, (written) => written);
    const readyToGo = (said: string): string | undefined => (sending || holds ? undefined : wordsToSend(said, state, answers, attached.length));
    // The file picker, which the button before the words opens.
    const picker = useRef<HTMLInputElement>(null);
    const folderPicker = useRef<HTMLInputElement>(null);
    const turn = state === "turn";
    // Past its eight lines the field scrolls, with no bar: its box's shades say where there is more.
    const field = useRef<HTMLTextAreaElement>(null);
    const shades = useShades(field, text);
    const phone = sheet !== undefined;
    // The words to send go out of the game.
    const [offGame, setOffGame] = useState(false);
    // Words out of the game are the player's own, never a character's.
    const saidBy = (said: string, outOfGame: boolean): string | undefined => (outOfGame || playerRuns(said).whole ? undefined : speakers?.speaking);
    const signs = useTypedSigns((written) => {
        commands.restart();
        onText(written);
    });

    // Sends words as the player's own when they may go: in the game, or out of it.
    const say = (said: string, outOfGame: boolean): void => {
        const ready = readyToGo(said);

        if (ready !== undefined) {
            void onSend(outOfGame ? offGameWords(ready) : ready, saidBy(ready, outOfGame)).then((went) => went && setOffGame(false));
        }
    };

    const send = (event: Event): void => {
        event.preventDefault();
        const typed = typedCommand(text, writing());

        if (typed === undefined) {
            say(text, offGame);
        } else {
            command(typed);
        }
    };

    // /ooc and /me are words to the master; /ooc alone presses the bubble, for the words that follow. The page does every other command.
    const command = (typed: TypedCommand): void => {
        const name = typed.kind === "command" ? typed.command.name : undefined;

        if (typed.kind === "command" && name === "ooc" && typed.words === "") {
            setOffGame(true);
            onText("");
            field.current?.focus();
        } else if (typed.kind === "command" && (name === "ooc" || name === "me")) {
            say(typed.words, name === "ooc");
        } else {
            void onCommand(typed).then((done) => done && onText(""));
        }
    };

    // A command taken from the menu: one that takes words waits for them in the field; one alone is done at once.
    const pick = (chosen: ChatCommand): void => {
        if (chosen.words === undefined) {
            command({ kind: "command", command: chosen, words: "" });
        } else {
            onText(`/${chosen.name} `);
            field.current?.focus();
        }
    };

    const commands = useCommandChoice(text, pick);

    // Whoever speaks chosen with a click, the caret stays in the field, to write at once.
    const speakAs = (outOfGame: boolean, byKey = false): void => {
        setOffGame(outOfGame);

        if (!byKey) {
            field.current?.focus();
        }
    };

    // On a phone a touch on what sends or stops leaves the focus in the field: the keyboard stays, and nothing moves under the finger before its click.
    const keepKeyboard = (event: MouseEvent): void => {
        if (matchMedia(touchPhone).matches) {
            event.preventDefault();
        }
    };

    return (
        <form class="chat-words" onSubmit={send}>
            <label for="chat-words" class="visually-hidden">{writing() ? t("Your words to the co-author") : t("Your words to the master")}</label>
            <AttachedFiles files={attached} sending={sending} onDetach={onDetach} />
            {commands.menu !== undefined && <CommandMenu commands={commands.menu} lit={commands.lit === undefined ? 0 : commands.menu.indexOf(commands.lit)} onPick={pick} />}
            <div class={`chat-field-box retone ${shades}${offGame ? " off-game" : ""}`} style={speakers === undefined ? undefined : { "--speakers": String(speakers.list.length + 1) }}>
                {phone && (
                    <button
                        type="button"
                        class="icon-button chat-tune"
                        aria-label={played.memory?.full === true ? t("The chat: model, memory almost full, close") : t("The chat: model, close")}
                        aria-haspopup="dialog"
                        aria-expanded={sheet}
                        onClick={() => onSheet?.(true)}
                    >
                        <Icon name="tune" />
                        {played.memory?.full === true && <span class="chat-tune-due" />}
                    </button>
                )}
                {!phone && (
                    <button type="button" class="icon-button chat-attach" aria-label={t("Attach a file")} data-tip={t("Attach a file")} onClick={() => picker.current?.click()}>
                        <Icon name="attach" />
                    </button>
                )}
                {/* A whole folder of material, as an adventure's maps and notes, goes into the inbox as it is: only while an adventure is written. */}
                {!phone && writing() && (
                    <button type="button" class="icon-button chat-attach" aria-label={t("Attach a folder")} data-tip={t("Attach a folder")} onClick={() => folderPicker.current?.click()}>
                        <Icon name="folder" />
                    </button>
                )}
                {/* Where more than one character plays, who speaks, the player out of the game last. */}
                {!writing() && speakers !== undefined && (
                    <SpeakerChoice
                        speakers={speakers.list}
                        speaking={speakers.speaking}
                        offGame={offGame}
                        onMouseDown={keepKeyboard}
                        onSpeaker={(name, byKey) => {
                            speakers.onPick(name);
                            speakAs(false, byKey);
                        }}
                        onOffGame={(byKey) => speakAs(true, byKey)}
                    />
                )}
                {/* Where nothing is played every word is out of a game: no switch for it (AUT-6). */}
                {!writing() && speakers === undefined && (
                    <button
                        type="button"
                        class="icon-button chat-off-game"
                        aria-label={t("Out of the game")}
                        aria-pressed={offGame}
                        data-tip={t("Out of the game")}
                        onMouseDown={keepKeyboard}
                        onClick={() => speakAs(!offGame)}
                    >
                        <Icon name="offGame" />
                    </button>
                )}
                <FilePickers files={picker} folders={folderPicker} onAttach={onAttach} onAttachFolders={onAttachFolders} />
                <textarea
                    ref={field}
                    id="chat-words"
                    class="chat-field"
                    dir="auto"
                    rows={1}
                    maxLength={mostWords}
                    placeholder={fieldWords(offGame, speakers?.speaking, answers)}
                    value={text}
                    {...signs}
                    onPaste={(event) => {
                        const pasted = droppedFiles(event.clipboardData);

                        // A file pasted, as a picture copied: attached, in place of its name as words.
                        if (pasted.length > 0) {
                            event.preventDefault();
                            onAttach(pasted);
                        }
                    }}
                    aria-autocomplete="list"
                    aria-controls={commands.menu === undefined ? undefined : commandMenuId}
                    aria-activedescendant={commands.lit === undefined ? undefined : commandOptionId(commands.lit)}
                    onKeyDown={(event) => {
                        if (!commands.takesKey(event) && sendsWords(event, matchMedia(touchPhone).matches)) {
                            send(event);
                        }
                    }}
                />
                {/* The field's own controls, at its end: one more, as a microphone, goes before these. */}
                <div class="chat-field-tools">
                    {turn && (
                        <button type="button" class="icon-button chat-stop tip-left" aria-label={t("Stop")} data-tip={t("Stop")} onMouseDown={keepKeyboard} onClick={onStop}>
                            <Icon name="stop" />
                        </button>
                    )}
                    {(!turn || answers) && (
                        <button type="submit" class="icon-button chat-send tip-left" aria-label={t("Send")} data-tip={t("Send")} aria-disabled={readyToGo(text) === undefined} onMouseDown={keepKeyboard}>
                            <Icon name="send" />
                        </button>
                    )}
                </div>
            </div>
            {!phone && <ChatFoot played={played} onClose={onClose} />}
            {sheet === true && <ChatSheet played={played} turn={turn} onAttach={() => picker.current?.click()} onClose={() => onSheet?.(false)} onEnd={onClose} />}
        </form>
    );
}

/** What the field is, said where it is empty: the words of whoever speaks, out of the game or not, or the answer in words to what the master asks. */
function fieldWords(offGame: boolean, speaker: string | undefined, answers: boolean): string
{
    if (writing()) {
        return t("Write to the co-author…");
    }

    if (offGame) {
        return t("Out of the game, to the master…");
    }

    if (speaker !== undefined) {
        return t("Write what {name} says or does…", { name: speaker });
    }

    return answers ? t("Or write what you do…") : t("Write what you want to say or do…");
}

/**
 * What stands under the box on a wide screen: what the chat plays with, with a quiet sign where a newer version of its app is out, the master's memory, and
 * what disconnects its app.
 */
function ChatFoot({ played: { host, plays, app, model, memory, newer }, onClose }: { played: PlayedWith; onClose(): void; })
{
    return (
        <div class="chat-foot">
            {model === undefined ? <span class="chat-plays" dir="ltr" title={plays}>{plays}</span> : (
                <span class="chat-plays changes" dir="ltr">
                    <span class="chat-plays-app">
                        {app}
                        <span aria-hidden="true">{" ·"}</span>
                    </span>
                    {model}
                </span>
            )}
            {newer !== undefined && (
                <span class="chat-newer" data-tip={newer}>
                    <Icon name="download" />
                    <span class="visually-hidden">{newer}</span>
                </span>
            )}
            {memory !== undefined && <MemoryRing memory={memory} />}
            {/* Where the foot is short for the memory's ring, the app's name, already at its start, leaves the button; never its spoken name. */}
            <button type="button" class="chat-close" aria-label={t("Disconnect {host}", { host })} onClick={onClose}>
                {tParts("Disconnect {host}", { host: <span class="chat-close-host">{host}</span> })}
            </button>
        </div>
    );
}
