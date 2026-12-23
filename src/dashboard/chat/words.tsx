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
import type { ComponentChildren, TargetedInputEvent } from "preact";
import { useRef, useState } from "preact/hooks";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { t, tParts } from "../text.ts";
import { type Attached, attachedAccept, chosenFolders, droppedFiles, type FolderFile } from "./attach.ts";
import { offGameWords, sendsWords, takesSignBack, typedSign, typesKey, wordsToSend } from "./chat.ts";
import type { TypedSign } from "./chat.ts";
import { type ChatCommand, commandsMatching, type TypedCommand, typedCommand } from "./commands/list.ts";
import { CommandMenu, commandMenuId, commandOptionId } from "./commands/menu.tsx";
import { type Draft, useDraft } from "./draft.ts";
import { AttachedFiles } from "./files.tsx";
import { MemoryRing, type MemoryShown } from "./memory.tsx";
import { playerRuns } from "./ooc.ts";
import { useShades } from "./shades.ts";
import { ChatSheet } from "./sheet.tsx";
import { SpeakerChoice } from "./speaker-choice.tsx";
import type { Speakers } from "./speakers.ts";

// How many characters the player's words may have, as the table takes them.
const mostWords = 20_000;

/** A phone in the hand, as the style sheet has it: the page's phone width, and a finger for a pointer, which writes on a keyboard on the screen. */
export const touchPhone = "(pointer: coarse) and (max-width: 600px)";

export function ChatWords({ draft, state, answers, sending, holds = false, host, plays, app, model, memory, sheet, attached, speakers, onSheet, onText, onAttach, onAttachFolders, onDetach, onSend, onCommand, onStop, onClose }: {
    draft: Draft;
    state: "idle" | "turn" | "ended";
    /** The master waits for an answer the player's own words may give. */
    answers: boolean;
    sending: boolean;
    /** The chat holds back turns of a fight: the words wait until they show. */
    holds?: boolean;
    /** The name of the app the chat plays in. */
    host: string;
    /** The app, model and effort the chat plays with, in a line. */
    plays: string;
    /** Where the model can change: the app's name, and the model's button after it. */
    app?: string | undefined;
    model?: ComponentChildren;
    /** How much of the chat the master keeps in mind, where the table says. */
    memory?: MemoryShown | undefined;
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
    const words = sending || holds ? undefined : wordsToSend(text, state, answers, attached.length);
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
    // What the field is, said where it is empty: the player's words, out of the game or not, or the answer in words to what the master asks.
    // Where more than one character plays, who speaks is named.
    const speaker = offGame ? undefined : speakers?.speaking;
    const what = writing()
        ? t("Write to the co-author…")
        : offGame
        ? t("Out of the game, to the master…")
        : speaker !== undefined
        ? t("Write what {name} says or does…", { name: speaker })
        : answers
        ? t("Or write what you do…")
        : t("Write what you want to say or do…");
    // Words out of the game are the player's own, never a character's.
    const saidBy = (said: string, outOfGame: boolean): string | undefined => (outOfGame || playerRuns(said).whole ? undefined : speakers?.speaking);
    // The sign that last took the place of two keys typed, while Backspace still gives them back.
    const sign = useRef<TypedSign | undefined>(undefined);
    // The commands that match the words, unless Escape put them away at these words; the one lit, which Enter or Tab takes.
    const [shut, setShut] = useState<string>();
    const [lit, setLit] = useState(0);
    const matching = shut === text ? undefined : commandsMatching(text, writing());
    const menu = matching === undefined || matching.length === 0 ? undefined : matching;
    const litCommand = menu?.[Math.min(lit, menu.length - 1)];

    // The second key of a sign's two leaves the sign in their place. Putting it is an input of its own, which comes here first and forgets the sign: it is
    // kept after.
    const write = (event: TargetedInputEvent<HTMLTextAreaElement>): void => {
        const box = event.currentTarget;
        const typed = typesKey(event) ? typedSign(box.value, box.selectionStart) : undefined;

        if (typed !== undefined) {
            putWords(box, typed.start, typed.start + typed.keys.length, typed.sign);
        }

        sign.current = typed;
        setLit(0);
        onText(box.value);
    };

    // Backspace right after a sign gives its two keys back in place of erasing it.
    const erase = (event: TargetedInputEvent<HTMLTextAreaElement>): void => {
        const box = event.currentTarget;
        const typed = sign.current;

        if (event.inputType === "deleteContentBackward" && box.selectionStart === box.selectionEnd && takesSignBack(typed, box.value, box.selectionStart)) {
            event.preventDefault();
            putWords(box, typed.start, typed.start + typed.sign.length, typed.keys);
            sign.current = undefined;
            onText(box.value);
        }
    };

    const send = (event: Event): void => {
        event.preventDefault();
        const typed = typedCommand(text, writing());

        if (typed !== undefined) {
            command(typed);
        } else if (words !== undefined) {
            void onSend(offGame ? offGameWords(words) : words, saidBy(words, offGame)).then((went) => went && setOffGame(false));
        }
    };

    // Words to the master that a command gives, sent as the player's own when they may be: in the game, or out of it.
    const say = (said: string, outOfGame: boolean): void => {
        const ready = sending || holds ? undefined : wordsToSend(said, state, answers, attached.length);

        if (ready !== undefined) {
            void onSend(outOfGame ? offGameWords(ready) : ready, saidBy(ready, outOfGame)).then((went) => went && setOffGame(false));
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

    // While the menu stands, the arrows choose among its commands, Enter or Tab takes one, Escape puts it away; whether the key was the menu's.
    const menuKey = (event: KeyboardEvent): boolean => {
        if (menu === undefined || litCommand === undefined) {
            return false;
        }

        const index = menu.indexOf(litCommand);

        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            setLit((index + (event.key === "ArrowDown" ? 1 : menu.length - 1)) % menu.length);
        } else if ((event.key === "Tab" && !event.shiftKey) || sendsWords(event)) {
            pick(litCommand);
        } else if (event.key === "Escape") {
            setShut(text);
        } else {
            return false;
        }

        event.preventDefault();
        return true;
    };

    // Pressed, OOC leaves the caret in the field, to write at once.
    const toggleOffGame = (): void => {
        setOffGame(!offGame);
        field.current?.focus();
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
            {menu !== undefined && <CommandMenu commands={menu} lit={litCommand === undefined ? 0 : menu.indexOf(litCommand)} onPick={pick} />}
            <div class={`chat-field-box retone ${shades}${offGame ? " off-game" : ""}`} style={speakers === undefined ? undefined : { "--speakers": String(speakers.list.length + 1) }}>
                {phone && (
                    <button
                        type="button"
                        class="icon-button chat-tune"
                        aria-label={memory?.full === true ? t("The chat: model, memory almost full, close") : t("The chat: model, close")}
                        aria-haspopup="dialog"
                        aria-expanded={sheet}
                        onClick={() => onSheet?.(true)}
                    >
                        <Icon name="tune" />
                        {memory?.full === true && <span class="chat-tune-due" />}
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
                            setOffGame(false);
                            speakers.onPick(name);

                            if (!byKey) {
                                field.current?.focus();
                            }
                        }}
                        onOffGame={(byKey) => {
                            setOffGame(true);

                            if (!byKey) {
                                field.current?.focus();
                            }
                        }}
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
                        onClick={toggleOffGame}
                    >
                        <Icon name="offGame" />
                    </button>
                )}
                <input
                    ref={picker}
                    type="file"
                    class="chat-picker"
                    multiple
                    accept={attachedAccept}
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(event) => {
                        const chosen = [...(event.currentTarget.files ?? [])];
                        // Chosen again, the same file comes again.
                        event.currentTarget.value = "";

                        if (chosen.length > 0) {
                            onAttach(chosen);
                        }
                    }}
                />
                {/* webkitdirectory true, never "": Preact sets the property, where "" is false and the picker would pick files. */}
                <input
                    ref={folderPicker}
                    type="file"
                    class="chat-picker"
                    {...{ webkitdirectory: true }}
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(event) => {
                        const chosen = chosenFolders([...(event.currentTarget.files ?? [])]);
                        event.currentTarget.value = "";

                        if (chosen.length > 0) {
                            onAttachFolders(chosen);
                        }
                    }}
                />
                <textarea
                    ref={field}
                    id="chat-words"
                    class="chat-field"
                    dir="auto"
                    rows={1}
                    maxLength={mostWords}
                    placeholder={what}
                    value={text}
                    onInput={write}
                    onBeforeInput={erase}
                    onPaste={(event) => {
                        const pasted = droppedFiles(event.clipboardData);

                        // A file pasted, as a picture copied: attached, in place of its name as words.
                        if (pasted.length > 0) {
                            event.preventDefault();
                            onAttach(pasted);
                        }
                    }}
                    aria-autocomplete="list"
                    aria-controls={menu === undefined ? undefined : commandMenuId}
                    aria-activedescendant={litCommand === undefined ? undefined : commandOptionId(litCommand)}
                    onKeyDown={(event) => {
                        if (!menuKey(event) && sendsWords(event, matchMedia(touchPhone).matches)) {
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
                        <button type="submit" class="icon-button chat-send tip-left" aria-label={t("Send")} data-tip={t("Send")} aria-disabled={words === undefined} onMouseDown={keepKeyboard}>
                            <Icon name="send" />
                        </button>
                    )}
                </div>
            </div>
            {!phone && (
                <div class="chat-foot">
                    {model === undefined ? <span class="chat-plays" dir="ltr" title={plays}>{plays}</span> : (
                        <span class="chat-plays changes" dir="ltr">
                            <span class="chat-plays-app">{app}</span>
                            <span aria-hidden="true">·</span>
                            {model}
                        </span>
                    )}
                    {memory !== undefined && <MemoryRing memory={memory} />}
                    {/* Where the foot is short for the memory's ring, the app's name, already at its start, leaves the button; never its spoken name. */}
                    <button type="button" class="chat-close" aria-label={t("Disconnect {host}", { host })} onClick={onClose}>
                        {tParts("Disconnect {host}", { host: <span class="chat-close-host">{host}</span> })}
                    </button>
                </div>
            )}
            {sheet === true && (
                <ChatSheet
                    host={host}
                    plays={plays}
                    app={app}
                    model={model}
                    memory={memory}
                    turn={turn}
                    onAttach={() => picker.current?.click()}
                    onClose={() => onSheet?.(false)}
                    onEnd={onClose}
                />
            )}
        </form>
    );
}

// Puts words in a field in place of those from `start` to `end`, the caret after them, as if typed: so the field's own undo takes them back, and keeps
// what was written before. Where a browser will not, they are set, and the undo starts again from there.
function putWords(box: HTMLTextAreaElement, start: number, end: number, words: string): void
{
    box.setSelectionRange(start, end);

    if (!document.execCommand("insertText", false, words)) {
        box.setRangeText(words, start, end, "end");
    }
}
