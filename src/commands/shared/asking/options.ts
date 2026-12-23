import { diceProblem } from "../../../dice/index.ts";
import { namesAsZero } from "../dice/sheet-numbers.ts";
import type { Option } from "./types.ts";

/** The options as buttons: a check ends with its dice, such as Atletica 1d20+5; anything else is an answer (ASK-2). */
export function readOptions(given: string | string[]): Option[]
{
    const options = (typeof given === "string" ? [given] : given).map((text) => text.trim()).filter((text) => text !== "").map(readOption);

    if (options.length === 0 || options.length > 4) {
        throw new Error(`Give from 1 to 4 options; ${options.length === 0 ? "none was given" : `${options.length} were given`}.`);
    }

    const repeated = options.find((option, index) => options.findIndex((other) => other.label.toLowerCase() === option.label.toLowerCase()) !== index);

    if (repeated !== undefined) {
        throw new Error(`${repeated.label} is given twice: each button needs its own words.`);
    }

    return options;
}

/** A button's words, as a check with its dice at the end, or an answer: Atletica 1d20+5 is a check, Sì an answer. */
export function readOption(text: string): Option
{
    // The dice from the first word that is a die, so that 1d20+athletics - 1 and 1d20 + athletics are dice too; else the last word.
    const spaced = /^(.+?)\s+(\d*d(?:\d+|%|F)\S*(?:\s*[+-]\s*\S+)*)$/i.exec(text);
    const last = /^(.+?)\s+(\S+)$/.exec(text);
    const match = [spaced, last].find((candidate) => candidate !== null && isCheckDice(candidate[2]));
    return match === undefined || match === null ? { label: text } : { label: match[1].trim(), notation: match[2] };
}

/** Whether a text is the dice of a check, as 1d20+5 or 1d20+athletics (ASK-2, ASK-12). */
export function isCheckDice(text: string): boolean
{
    return diceProblem(namesAsZero(text)) === undefined;
}

/**
 * A label with its dice in the middle written as a check, for a refusal: words after the dice go before them, as Danni radianti 1d8; a number in brackets, as
 * (CD 13), goes in target, other words in brackets in the question (D-518, ASK-16). A label without dice gets an example.
 */
export function diceAtTheEnd(label: string): string
{
    const found = /^(.*?)\s*(\d*d(?:\d+|%|F)\S*)\s+(.+)$/i.exec(label.trim());

    if (found === null) {
        return "Danni 1d8";
    }

    const [, name, dice, after] = found;
    const named = (...parts: string[]): string => parts.filter((part) => part !== "").join(" ");
    // A number in brackets is what the roll must reach: target says it (ASK-16).
    const number = /\d+/.exec(after)?.[0];
    const bracket = number === undefined ? `${after} goes in the question` : `what it must reach goes in target, such as target ">= ${number}"`;
    return after.startsWith("(") ? `${named(name, dice)}, and ${bracket}` : named(name, after, dice);
}
