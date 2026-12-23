// The signs of a story's dialogue as the player types their words (T-326): the second key of a sign's two leaves the sign in their place, and Backspace right
// after gives the two keys back.
import type { TargetedInputEvent } from "preact";
import { useRef } from "preact/hooks";
import { takesSignBack, type TypedSign, typedSign, typesKey } from "./typing.ts";

/** What the player's field listens to; `onText` is told its words, the sign in them. */
export function useTypedSigns(onText: (text: string) => void): { onInput(event: TargetedInputEvent<HTMLTextAreaElement>): void; onBeforeInput(event: TargetedInputEvent<HTMLTextAreaElement>): void; }
{
    // The sign that last took the place of two keys typed, while Backspace still gives them back.
    const sign = useRef<TypedSign | undefined>(undefined);
    return {
        onInput: (event) => {
            const box = event.currentTarget;
            const typed = typesKey(event) ? typedSign(box.value, box.selectionStart) : undefined;

            if (typed !== undefined) {
                putWords(box, typed.start, typed.start + typed.keys.length, typed.sign);
            }

            // Putting the sign is an input of its own, which comes here first and forgets it: it is kept after.
            sign.current = typed;
            onText(box.value);
        },
        onBeforeInput: (event) => {
            const box = event.currentTarget;
            const typed = sign.current;

            if (event.inputType === "deleteContentBackward" && box.selectionStart === box.selectionEnd && takesSignBack(typed, box.value, box.selectionStart)) {
                event.preventDefault();
                putWords(box, typed.start, typed.start + typed.sign.length, typed.keys);
                sign.current = undefined;
                onText(box.value);
            }
        },
    };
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
