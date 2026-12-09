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
import type { ComponentChildren, TargetedInputEvent } from "preact";
import { useRef, useState } from "preact/hooks";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { t, tParts } from "../text.ts";
import { type Attached, attachedAccept, chosenFolders, droppedFiles, type FolderFile } from "./attach.ts";
import { offGameWords, sendsWords, takesSignBack, typedSign, typesKey, wordsToSend } from "./chat.ts";
import type { TypedSign } from "./chat.ts";
import { AttachedFiles } from "./files.tsx";
import { MemoryRing, type MemoryShown } from "./memory.tsx";
import { useShades } from "./shades.ts";
import { ChatSheet } from "./sheet.tsx";

// How many characters the player's words may have, as the table takes them.
const mostWords = 20_000;

/** A phone in the hand, as the style sheet has it: the page's phone width, and a finger for a pointer, which writes on a keyboard on the screen. */
export const touchPhone = "(pointer: coarse) and (max-width: 600px)";

export function ChatWords({ text, state, answers, sending, holds = false, host, plays, app, model, memory, sheet, attached, onSheet, onText, onAttach, onAttachFolders, onDetach, onSend, onStop, onClose }: {
    text: string;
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
    onSheet?(open: boolean): void;
    onText(text: string): void;
    onAttach(files: File[]): void;
    /** Folders chosen whole, each with its files by their path in it. */
    onAttachFolders(folders: { name: string; files: FolderFile[]; }[]): void;
    onDetach(id: number): void;
    /** Sends the words: whether they went. */
    onSend(words: string): Promise<boolean>;
    onStop(): void;
    onClose(): void;
})
{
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
    const what = writing() ? t("Write to the co-author…") : offGame ? t("Out of the game, to the master…") : answers ? t("Or write what you do…") : t("Write what you want to say or do…");
    // The sign that last took the place of two keys typed, while Backspace still gives them back.
    const sign = useRef<TypedSign | undefined>(undefined);

    // The second key of a sign's two leaves the sign in their place. Putting it is an input of its own, which comes here first and forgets the sign: it is
    // kept after.
    const write = (event: TargetedInputEvent<HTMLTextAreaElement>): void => {
        const box = event.currentTarget;
        const typed = typesKey(event) ? typedSign(box.value, box.selectionStart) : undefined;

        if (typed !== undefined) {
            putWords(box, typed.start, typed.start + typed.keys.length, typed.sign);
        }

        sign.current = typed;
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

        if (words !== undefined) {
            void onSend(offGame ? offGameWords(words) : words).then((went) => went && setOffGame(false));
        }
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
            <div class={`chat-field-box retone ${shades}${offGame ? " off-game" : ""}`}>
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
                {/* Where nothing is played every word is out of a game: no switch for it (AUT-6). */}
                {!writing() && (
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
                    onKeyDown={(event) => {
                        if (sendsWords(event, matchMedia(touchPhone).matches)) {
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
