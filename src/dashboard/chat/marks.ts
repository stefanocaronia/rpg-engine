// The engine's marks in the chat's words (D-585, D-586), read with no drawing. The master does not write the game's numbers: where the story needs them,
// they write a mark, [roll <id>] or [clock <page>]; the table writes [turns] at the head of each turn of a fight told in scene next. The page draws there what
// the engine told. A mark is square brackets with its word and what names its thing; anything else in brackets is the story's, left as written.
import type { ChatMessage, ChatSaid } from "../data.ts";

/** A roll's mark: the id of the roll, as the chat's roll has it. */
export interface RollMark
{
    kind: "roll";
    id: string;
}

/** A clock's mark: its event's page, as the mark names it. */
export interface ClockMark
{
    kind: "clock";
    page: string;
}

/** The mark of the order of the turns. */
export interface TurnsMark
{
    kind: "turns";
}

/** A mark of the engine's in the master's words. */
export type EngineMark = RollMark | ClockMark | TurnsMark;

// The marks by their word, each reading what follows the word in the brackets: its mark, or nothing where that is not how its thing is named, and the
// brackets are the story's. A roll is named by its id, the letters and digits of a hexadecimal number; a clock by its event's page, spaces and all; the turns
// by nothing.
const readers: Record<string, (named: string) => EngineMark | undefined> = {
    roll: (named) => (/^[0-9a-f]{4,16}$/i.test(named) ? { kind: "roll", id: named.toLowerCase() } : undefined),
    clock: (named) => (named === "" ? undefined : { kind: "clock", page: named }),
    turns: (named) => (named === "" ? { kind: "turns" } : undefined),
};

/**
 * A line of the master's words in pieces: the words as they are, and the engine's marks among them. A mark's word may be in capitals, with any space
 * around it and what it names. A mark still being written at the line's end, as the master's words come, is left out until it closes: the player never
 * sees a mark's own letters.
 */
export function masterMarks(words: string): (string | EngineMark)[]
{
    const parts: (string | EngineMark)[] = [];
    let from = 0;

    // As the table reads it: a colon after the word, and a backslash before each bracket, are a master's own ways of writing the same mark.
    for (const found of words.matchAll(/\\?\[\s*([a-z]+)(?:(?:\s*:\s*|\s+)([^[\]\\]*?))?\s*:?\s*\\?\]/gi)) {
        const mark = readers[found[1].toLowerCase()]?.((found[2] ?? "").replace(/\s+/g, " ").trim());

        if (mark !== undefined) {
            if (found.index > from) {
                parts.push(words.slice(from, found.index));
            }

            parts.push(mark);
            from = found.index + found[0].length;
        }
    }

    const rest = words.slice(from).replace(beingWritten, "");

    if (rest !== "") {
        parts.push(rest);
    }

    return parts;
}

/**
 * A line of the master's words with its marks drawn: the words as they are, each mark as `draw` draws it. A mark that draws nothing takes the space before
 * it along, so that no space is left before the stop after it; the words after it keep theirs. The turns' mark stands on a line of its own: the stop after
 * it goes to the words before it, or away with none.
 */
export function drawnMarks<Drawn>(words: string, draw: (mark: EngineMark) => Drawn | undefined): (string | { drawn: Drawn; })[]
{
    const pieces: (string | { drawn: Drawn; })[] = [];
    let afterTurns = false;

    for (const part of masterMarks(words)) {
        const drawn = typeof part === "string" ? undefined : draw(part);
        const before = pieces.at(-1);

        if (typeof part === "string") {
            const stop = afterTurns ? /^\s*([.,;:!?…]+)/.exec(part) : null;
            const ahead = pieces.at(-2);

            if (stop !== null && typeof ahead === "string") {
                pieces[pieces.length - 2] = ahead.trimEnd() + stop[1];
            }

            pieces.push(stop === null ? part : part.slice(stop[0].length));
        } else if (drawn !== undefined) {
            pieces.push({ drawn });
        } else if (typeof before === "string") {
            pieces[pieces.length - 1] = before.trimEnd();
        }

        afterTurns = typeof part !== "string" && part.kind === "turns" && drawn !== undefined;
    }

    return pieces.filter((piece) => piece !== "");
}

/** A page's name as two marks of the same clock compare it: any case, any spaces. */
export function samePage(one: string, other: string): boolean
{
    const comparable = (name: string): string => name.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
    return comparable(one) === comparable(other);
}

/**
 * The rolls of the chat that the master's words tell: those whose mark stands in a message of the master's that comes after them. Their own line goes,
 * as the roll is in the story now; a roll no word of the master's marks keeps its line.
 */
export function rollsTold(messages: readonly ChatMessage[]): Set<string>
{
    const told = new Set<string>();
    const rolled = new Set<string>();

    for (const message of messages) {
        if (message.from === "roll") {
            rolled.add(message.roll.id.toLowerCase());
        } else if (message.from === "master") {
            for (const part of masterMarks(message.text)) {
                if (typeof part !== "string" && part.kind === "roll" && rolled.has(part.id)) {
                    told.add(part.id);
                }
            }
        }
    }

    return told;
}

/**
 * Where each roll is told first: by its id, the master's first message that marks it. A roll is one, and so is its pill: the same mark in a later message,
 * as the master tells in their closing words an outcome the turn told already, draws nothing there.
 */
export function rollsFirstTold(messages: readonly ChatMessage[]): Map<string, number>
{
    const first = new Map<string, number>();

    for (const message of messages.filter((one) => one.from === "master")) {
        for (const part of masterMarks(message.text)) {
            if (typeof part !== "string" && part.kind === "roll" && !first.has(part.id)) {
                first.set(part.id, message.id);
            }
        }
    }

    return first;
}

/**
 * The master's messages whose line of the turns names again whom the line before named, with no words of the player's between them: as a turn told and
 * the hand-back of the next to the same character, one line says it (T-499).
 */
export function turnsSaidAgain(messages: readonly ChatMessage[]): Set<number>
{
    const again = new Set<number>();
    let named: string | undefined;

    for (const message of messages) {
        if (message.from === "player") {
            named = undefined;
        } else if (message.from === "master" && message.marks?.turns !== undefined && masterMarks(message.text).some((part) => typeof part !== "string" && part.kind === "turns")) {
            if (message.marks.turns.turn === named) {
                again.add(message.id);
            }

            named = message.marks.turns.turn;
        }
    }

    return again;
}

/**
 * The master's work between calls (T-511) in one line for each run of it: by the first message of a run, all of its messages. A roll the words tell, `told`,
 * has no line of its own and parts no run; what a load undid, `undone`, stands apart from the rest.
 */
export function workTogether(messages: readonly ChatMessage[], told: ReadonlySet<string>, undone?: ReadonlySet<number>): Map<number, ChatSaid[]>
{
    const runs = new Map<number, ChatSaid[]>();
    let run: ChatSaid[] | undefined;

    for (const message of messages) {
        if (message.from === "master" && message.work === true) {
            if (run === undefined || undone?.has(run[0]!.id) !== undone?.has(message.id)) {
                run = [];
                runs.set(message.id, run);
            }

            run.push(message);
        } else if (message.from !== "roll" || !told.has(message.roll.id.toLowerCase())) {
            run = undefined;
        }
    }

    return runs;
}

/** The master's words without the line of the turns the table opens them with, for a message whose line says nothing new: no empty paragraph left. */
export function withoutTurnsLine(words: string): string
{
    return words.replace(/^\s*\\?\[\s*turns\s*:?\s*\\?\]\s*/i, "");
}

// A mark not closed yet at the end of the words: an open bracket, then as much of a mark's word, and of what it names, as has come.
const beingWritten = new RegExp(`\\\\?\\[\\s*(?:${Object.keys(readers).map(startOf).join("|")})?\\s*$`, "i");

/** What matches a word from its first letter to any length of it, and what it names after it: r, ro, rol, roll, roll 3c; c, clock, clock Fuga dal. */
function startOf(word: string): string
{
    return `${[...word].reduceRight((rest, letter) => `${letter}(?:${rest})?`, "(?:(?:\\s*:\\s*|\\s+)[^\\[\\]\\\\]*\\\\?|\\s*:)?")}`;
}
