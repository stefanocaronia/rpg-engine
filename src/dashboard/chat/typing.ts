// The player's words as they type them and as they go: the key that sends, the signs of a story's dialogue in place of two keys, what makes them ready to send.
import { playerRuns } from "./ooc.ts";

/**
 * Whether a key pressed in the player's words sends them: Enter alone; with Shift it starts a new line, and an input method composing a word keeps it.
 * On a phone's keyboard (`touch`) Enter starts a new line too, as it has no Shift to hold: the button alone sends.
 */
export function sendsWords(event: { key: string; shiftKey: boolean; isComposing: boolean; }, touch = false): boolean
{
    return !touch && event.key === "Enter" && !event.shiftKey && !event.isComposing;
}

// The signs of a story's dialogue that a keyboard lacks, by the two keys typed for each.
const storySigns: Record<string, string> = { "<<": "«", ">>": "»", "--": "—" };

/**
 * A sign that took the place of the two keys typed for it: where it starts in the player's words, the sign, the keys, which Backspace gives back, and the
 * words with the sign in them.
 */
export interface TypedSign
{
    start: number;
    sign: string;
    keys: string;
    text: string;
}

/** Whether what entered the player's words is one key typed: never what is pasted, dropped or put by a keyboard's suggestion, nor a word an input method composes. */
export function typesKey(event: { inputType: string; data: string | null; isComposing: boolean; }): boolean
{
    return event.inputType === "insertText" && event.data?.length === 1 && !event.isComposing;
}

/**
 * The sign the player's words take as a key is typed in them, the caret right after that key: `<<` becomes «, `>>` » and `--` —, at the second key of
 * the two, wherever in the words. None where the two characters before the caret are no such pair.
 */
export function typedSign(text: string, caret: number): TypedSign | undefined
{
    const keys = text.slice(Math.max(0, caret - 2), caret);

    if (!Object.hasOwn(storySigns, keys)) {
        return undefined;
    }

    const start = caret - keys.length;
    const sign = storySigns[keys];
    return { start, sign, keys, text: text.slice(0, start) + sign + text.slice(caret) };
}

/** Whether Backspace gives back the two keys of a sign, as a writing program does: only right after it took their place, the words and the caret as it left them. */
export function takesSignBack(typed: TypedSign | undefined, text: string, caret: number): typed is TypedSign
{
    return typed !== undefined && text === typed.text && caret === typed.start + typed.sign.length;
}

/**
 * The player's words as they go: trimmed, none when they are empty, with no file attached (`files`), or the master cannot take them now. In the master's
 * turn they go only while they answer the question that waits (`answers`).
 */
export function wordsToSend(text: string, state: "idle" | "turn" | "ended" | undefined, answers = false, files = 0): string | undefined
{
    const words = text.trim();
    return (words === "" && files === 0) || !(state === "idle" || (state === "turn" && answers)) ? undefined : words;
}

/** The player's words out of the game, as the OOC button sends them (T-420): in [OOC: …], unless they are already all out of the game; none stay none. */
export function offGameWords(words: string): string
{
    return words === "" || playerRuns(words).whole ? words : `[OOC: ${words}]`;
}
