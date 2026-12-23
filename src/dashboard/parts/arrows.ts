// A row of buttons, one stop of Tab: the arrows go along them as the page reads, Home and End to the first and the last, and each is chosen as it takes the focus.
import { arrowStep } from "../text.ts";

export function chooseAlong(row: HTMLElement | null, event: KeyboardEvent): void
{
    const buttons = [...row?.querySelectorAll("button") ?? []];
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    const step = arrowStep(event.key, true);
    const to = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : step === 0 ? -1 : (at + step + buttons.length) % buttons.length;

    if (to >= 0) {
        event.preventDefault();
        buttons[to]?.focus();
        buttons[to]?.click();
    }
}
