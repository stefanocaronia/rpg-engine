// The chat's own commands (T-421): words that begin with a slash and a letter, as /roll 2d6+3, which the page does itself and never sends to the master.
// Their names are English in every language, as a player who comes from other chats writes them; what each does is said in the page's language. A slash
// word the page does not know is never sent either: the master's app would take it as one of its own commands.
import type { SheetRoll } from "../../data.ts";
import { trayDice } from "../../dice/pool.ts";
import { t } from "../../text.ts";

/** A command of the chat by its name. */
export type CommandName = "roll" | "save" | "load" | "new" | "sheet" | "notes" | "map" | "journal" | "help" | "ooc" | "me";

/** A command as the menu shows it: its name, whether words follow it, and what it does in the page's words. */
export interface ChatCommand
{
    name: CommandName;
    /** What follows the name, as the menu shows it: 2d6+3; none for a command alone. */
    words?: () => string;
    about(): string;
}

/** What the player typed: one of the commands, with the words after its name; or a slash word the page does not know, with the command it is nearest to. */
export type TypedCommand = { kind: "command"; command: ChatCommand; words: string; } | { kind: "unknown"; name: string; near?: ChatCommand | undefined; };

/** How many dice /roll throws at most. */
export const mostRolled = 20;

// Every command in the menu's order; /me is the player's own words as they are, and stays out of the menu.
const commands: ChatCommand[] = [
    { name: "roll", words: () => "2d6+3", about: () => t("Roll dice for fun: they count for nothing.") },
    { name: "ooc", words: () => t("words"), about: () => t("Say something out of the game.") },
    { name: "save", words: () => t("name"), about: () => t("Save the game now.") },
    { name: "load", about: () => t("Go back to a save: opens the saves.") },
    { name: "new", about: () => t("Start a new chat: the master first writes down what is open.") },
    { name: "sheet", about: () => t("Open your character's sheet.") },
    { name: "map", about: () => t("Open the map.") },
    { name: "journal", about: () => t("Open the journal.") },
    { name: "notes", about: () => t("Open your notes.") },
    { name: "help", about: () => t("The chat's commands, in the guide.") },
    { name: "me", words: () => t("words"), about: () => t("Your character's words, as you write them without it.") },
];

// The commands of a game alone: while an adventure is written nothing is rolled, saved or played, and every word is already out of a game.
const gameOnly: CommandName[] = ["roll", "ooc", "save", "load", "sheet", "me"];

/** The commands the chat has: a game's all; while an adventure is written, those that open a page or start a new chat. */
export function chatCommands(writing: boolean): ChatCommand[]
{
    return commands.filter((command) => !writing || !gameOnly.includes(command.name));
}

/** The commands the menu offers as the player types a command's name, as /ro: none once a space follows the name, or for words that are no command. */
export function commandsMatching(text: string, writing: boolean): ChatCommand[] | undefined
{
    const typed = /^\/([a-z]*)$/i.exec(text.trimStart());

    if (typed === null) {
        return undefined;
    }

    const start = (typed[1] ?? "").toLowerCase();
    return chatCommands(writing).filter((command) => command.name !== "me" && command.name.startsWith(start));
}

/** The command the player's words are, where they begin with a slash and a letter; none for any other words, as a smile :/ or a path. */
export function typedCommand(text: string, writing: boolean): TypedCommand | undefined
{
    const typed = /^\/([a-z][\w-]*)(?:\s+([\s\S]*))?$/i.exec(text.trim());

    if (typed === null) {
        return undefined;
    }

    const name = (typed[1] ?? "").toLowerCase();
    const known = chatCommands(writing);
    const command = known.find((candidate) => candidate.name === name);
    return command === undefined ? { kind: "unknown", name, near: nearest(name, known) } : { kind: "command", command, words: (typed[2] ?? "").trim() };
}

/**
 * The dice of /roll's words as the page throws a number of the sheet: dice of the tray's sides, added or taken away, and a number, as 2d6+3, d20, 1d8+1d6-1
 * or d%; none where the words are no such dice, or more than mostRolled.
 */
export function rollOf(words: string): SheetRoll | undefined
{
    const written = words.replace(/\s+/g, "").toLowerCase();
    const parts = /^[+-]?(\d*d(\d+|%)|\d+)([+-](\d*d(\d+|%)|\d+))*$/.test(written) ? written.match(/[+-]?(\d*d(\d+|%)|\d+)/g) ?? [] : [];
    const dice: number[] = [];
    let modifier = 0;

    for (const part of parts) {
        const die = /^([+-]?)(\d*)d(\d+|%)$/.exec(part);

        if (die === null) {
            modifier += Number(part);
            continue;
        }

        const sides = die[3] === "%" ? 100 : Number(die[3]);
        const count = die[2] === "" ? 1 : Number(die[2]);

        // A die taken away, or one the tray does not throw, is no roll of the tray's.
        if (die[1] === "-" || !trayDice.includes(sides) || count < 1) {
            return undefined;
        }

        dice.push(...Array.from({ length: Math.min(count, mostRolled + 1) }, () => sides));
    }

    if (dice.length === 0 || dice.length > mostRolled) {
        return undefined;
    }

    return { notation: notationOf(dice, modifier), dice, modifier };
}

/** The notation of dice thrown together and a number, as the tray writes it: 2d6+1d4+3. */
function notationOf(dice: number[], modifier: number): string
{
    const kinds = [...new Set(dice)].map((sides) => `${dice.filter((die) => die === sides).length}d${sides}`);
    return `${kinds.join("+")}${modifier === 0 ? "" : modifier > 0 ? `+${modifier}` : modifier}`;
}

/** The command a slash word the page does not know is likely a slip for: one it begins, or one a letter or two away; none when none is near. */
function nearest(name: string, known: ChatCommand[]): ChatCommand | undefined
{
    const listed = known.filter((command) => command.name !== "me");
    return listed.find((command) => name.length >= 2 && command.name.startsWith(name))
        ?? listed.map((command) => ({ command, distance: distance(name, command.name) })).filter((near) => near.distance <= 2).sort((a, b) => a.distance - b.distance)[0]?.command;
}

/** How many letters two words differ by: added, taken away or changed. */
function distance(first: string, second: string): number
{
    let row = Array.from({ length: second.length + 1 }, (_, index) => index);

    for (let i = 1; i <= first.length; i++) {
        const next = [i];

        for (let j = 1; j <= second.length; j++) {
            next.push(Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (first[i - 1] === second[j - 1] ? 0 : 1)));
        }

        row = next;
    }

    return row[second.length] ?? 0;
}
