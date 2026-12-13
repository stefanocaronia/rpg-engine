// What each of the chat's commands does (T-421), with what the page lends it: a roll for fun as the tray throws one, a save, a new chat asked first, and
// the page's own places, as the sheet or the map. /ooc and /me are the player's words to the master, which the field itself sends.
import { sectionAddress } from "../../address.ts";
import { changeSaves, readSaves } from "../../api.ts";
import type { SheetRoll } from "../../data.ts";
import { anchorOf } from "../../help/blocks.ts";
import { t } from "../../text.ts";
import { type CommandName, mostRolled, rollOf, type TypedCommand } from "./list.ts";

/** The guide's part on the chat's commands, by its English heading, which /help opens. */
export const commandsHeading = "3.8 Commands in the chat";

/** What the page lends the commands: a roll thrown for fun, where it has dice; a new chat, which it asks the player first. */
export interface CommandHands
{
    roll?: ((roll: SheetRoll, label: string) => void) | undefined;
    askNew(): void;
}

/** How a command went: `done`, the field empties; `said`, a line for the player, a problem or what was done. */
export interface CommandDone
{
    done: boolean;
    said?: { text: string; problem: boolean; };
}

/** Does the command the player typed, but /ooc and /me, which the field sends as words. */
export async function runCommand(typed: TypedCommand, hands: CommandHands): Promise<CommandDone>
{
    if (typed.kind === "unknown") {
        const text = typed.near === undefined
            ? t("/{name} is not a command of the chat: type / to see them.", { name: typed.name })
            : t("/{name} is not a command of the chat: did you mean /{near}?", { name: typed.name, near: typed.near.name });
        return { done: false, said: { text, problem: true } };
    }

    const { command, words } = typed;

    if (command.name === "roll") {
        const roll = rollOf(words);

        if (roll === undefined || hands.roll === undefined) {
            return { done: false, said: { text: t("Write the dice to roll, as /roll 2d6+3: d4, d6, d8, d10, d12, d20 or d100, {most} at most.", { most: mostRolled }), problem: true } };
        }

        hands.roll(roll, t("Free roll"));
        return { done: true };
    }

    if (command.name === "save") {
        // Where the saves are the game's own, at each scene's end, the page has no Save now either: said in the player's words, nothing asked.
        const saves = await readSaves().catch(() => undefined);

        if (saves?.make !== true) {
            return { done: false, said: { text: t("In this campaign the game saves by itself at the end of each scene: Saves says how."), problem: true } };
        }

        const problem = await changeSaves({ action: "make", ...(words === "" ? {} : { label: words }) });
        return problem === undefined ? { done: true, said: { text: t("Saved."), problem: false } } : { done: false, said: { text: problem, problem: true } };
    }

    if (command.name === "new") {
        hands.askNew();
        return { done: true };
    }

    const place = placeOf(command.name);

    if (place !== undefined) {
        window.location.hash = place;
    }

    return { done: true };
}

/** The page's place a command opens: none for one that opens none. */
function placeOf(name: CommandName): string | undefined
{
    const places: Partial<Record<CommandName, string>> = {
        load: sectionAddress("saves"),
        sheet: sectionAddress("party"),
        map: sectionAddress("world", "map"),
        journal: sectionAddress("journal"),
        notes: sectionAddress("journal", "notes"),
        help: sectionAddress("help", anchorOf(commandsHeading)),
    };
    return places[name];
}
