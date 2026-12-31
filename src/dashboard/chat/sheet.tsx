// The open chat's own sheet on a phone: what stands under the player's words on a wide screen, here one touch away, so that nothing stands between the
// field and the keyboard. What the master plays with, whole: the app in words, then the model and its thinking, a button that opens the list of the
// models where the app lets them change, else words; why it cannot change now, written, as a phone shows no tooltip; how much of the chat the master
// keeps in mind, its numbers written beside its ring (D-618); what attaches a file to the words, which the bar leaves to them (T-420); and what disconnects
// the app.
import type { ComponentChildren } from "preact";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { PhoneSheet } from "../parts/phone-sheet.tsx";
import { t } from "../text.ts";
import { MemoryRing, type MemoryShown } from "./memory.tsx";

/** The line under what the master plays with, which says how it changes: the model's button is described by it. */
export const chatSheetNote = "chat-sheet-note";

/** The label over what the master plays with: the model's button is named by it, then by the model. */
export const chatSheetLabel = "chat-sheet-label";

/** What the open chat plays with, as its foot and its sheet say it. */
export interface PlayedWith
{
    /** The name of the app the chat plays in. */
    host: string;
    /** The app, model and effort the chat plays with, in a line. */
    plays: string;
    /** Where the model can change: the app's name, and the model's button after it. */
    app: string | undefined;
    model: ComponentChildren;
    /** How much of the chat the master keeps in mind, where the table says. */
    memory: MemoryShown | undefined;
    /** That a newer version of the app is out, and how it updates (T-663). */
    newer?: string | undefined;
}

export function ChatSheet({ played: { host, plays, app, model, memory, newer }, turn, onAttach, onClose, onEnd }: {
    played: PlayedWith;
    /** The master answers: the model changes once they have. */
    turn: boolean;
    /** Opens the file picker: the sheet closes, the files chosen stand over the words. */
    onAttach(): void;
    onClose(): void;
    /** Disconnects the app: the chat closes, the story stays. */
    onEnd(): void;
})
{
    return (
        <PhoneSheet title={t("The chat")} kind="chat-sheet" onClose={onClose}>
            <div class="chat-sheet-body">
                <p id={chatSheetLabel} class="eyebrow">{writing() ? t("The co-author writes with") : t("The master plays with")}</p>
                {model === undefined
                    ? (
                        <p class="chat-sheet-plays">
                            <bdi dir="ltr">{plays}</bdi>
                        </p>
                    )
                    : (
                        <>
                            <p class="chat-sheet-app">
                                <bdi>{app}</bdi>
                            </p>
                            {model}
                        </>
                    )}
                <p id={chatSheetNote} class="chat-hint">
                    {model === undefined
                        ? t("To play with another app or model, disconnect {host}: the story stays.", { host })
                        : turn
                        ? writing() ? t("You can change it when the co-author has answered.") : t("You can change it when the master has answered.")
                        : t("Touch the model above to change it. To play with another app, disconnect {host}: the story stays.", { host })}
                </p>
                {newer !== undefined && (
                    <p class="chat-hint chat-sheet-newer">
                        <Icon name="download" />
                        {newer}
                    </p>
                )}
                {memory !== undefined && (
                    <div class="chat-sheet-memory">
                        <p class="eyebrow">{writing() ? t("The co-author's memory") : t("The master's memory")}</p>
                        <MemoryRing memory={memory} written />
                    </div>
                )}
                <button
                    type="button"
                    class="button chat-sheet-attach"
                    onClick={(event) => {
                        event.currentTarget.closest("dialog")?.close();
                        onAttach();
                    }}
                >
                    <Icon name="attach" />
                    {t("Attach a file")}
                </button>
                {/* The sheet tells what the master plays with: Close, quiet, before what disconnects the app. */}
                <div class="act-buttons chat-sheet-buttons">
                    <button type="button" class="act-cancel" onClick={(event) => event.currentTarget.closest("dialog")?.close()}>{t("Close")}</button>
                    <button
                        type="button"
                        class="button danger chat-sheet-end"
                        onClick={(event) => {
                            // The sheet first, so that the focus goes back to its button and not to the field, which would call the keyboard.
                            event.currentTarget.closest("dialog")?.close();
                            onEnd();
                        }}
                    >
                        {t("Disconnect {host}", { host })}
                    </button>
                </div>
            </div>
        </PhoneSheet>
    );
}
