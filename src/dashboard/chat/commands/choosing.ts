// The chat's commands chosen from the menu as the player types a slash (T-421): which match, the one lit, and the keys that move among them, take one or put
// the menu away.
import { useState } from "preact/hooks";
import { writing } from "../../kind.ts";
import { sendsWords } from "../typing.ts";
import { type ChatCommand, commandsMatching } from "./list.ts";

/** The menu over the player's words. */
export interface CommandChoice
{
    /** The commands that match, and the one lit; none where the words are no command. */
    menu: ChatCommand[] | undefined;
    lit: ChatCommand | undefined;
    /** The first is lit again, as the words change. */
    restart(): void;
    /** Whether a key was the menu's, which it then does. */
    takesKey(event: KeyboardEvent): boolean;
}

/** The menu for the words now in the field; `pick` takes the command lit. */
export function useCommandChoice(text: string, pick: (command: ChatCommand) => void): CommandChoice
{
    // Escape put the menu away at these words.
    const [shut, setShut] = useState<string>();
    const [at, setAt] = useState(0);
    const matching = shut === text ? undefined : commandsMatching(text, writing());
    const menu = matching === undefined || matching.length === 0 ? undefined : matching;
    const lit = menu?.[Math.min(at, menu.length - 1)];

    const takesKey = (event: KeyboardEvent): boolean => {
        if (menu === undefined || lit === undefined) {
            return false;
        }

        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            setAt((menu.indexOf(lit) + (event.key === "ArrowDown" ? 1 : menu.length - 1)) % menu.length);
        } else if ((event.key === "Tab" && !event.shiftKey) || sendsWords(event)) {
            pick(lit);
        } else if (event.key === "Escape") {
            setShut(text);
        } else {
            return false;
        }

        event.preventDefault();
        return true;
    };

    return { menu, lit, restart: () => setAt(0), takesKey };
}
