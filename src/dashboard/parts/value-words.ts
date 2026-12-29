// A value the game system's pages write, as a cost, a range or a skill's bonus, in its words of the campaign's language: whole, or part by part around its numbers.
import { isolated, systemWord, systemWordAnyCase } from "../text.ts";

// A length as a value writes it, in metric or in imperial: 4.5 m, 60 feet, 15-foot, 10-foot-radius.
const lengths = /(\d[\d.,/]*)(?:(?:-|\s)(foot|feet|ft\.?|miles?)|\s(km|m))(?![\p{L}.])-?/giu;
// What stays as it is in every language: a number with its sign and a short unit after it, as +4, 20/60, 1d8, 18 m.
const numberAlone = /^[+−×-]?\d\S*(?:\s\p{L}{1,2}\.?)?$/u;

/** A value in the system's words, undefined where one of its parts has none: 50 gp (common), Stealth +4, Self ({length} cone), thrown (range 6/18 m). */
export function valueInWords(text: string): string | undefined
{
    const whole = systemWord("words", text);
    const parts = whole === undefined ? aroundLengths(text) ?? withNote(text) ?? beforeNumber(text) ?? afterNumber(text) : undefined;
    // Set apart as its numbers are, so that a language written from right to left reads it in its own order: the price, then its coin.
    return whole ?? (parts === undefined ? undefined : isolated(parts));
}

/** A phrase that says where its lengths go, in their order, as each language writes it: Self ({length} cone), {length} or {length} while deafened. */
function aroundLengths(text: string): string | undefined
{
    const found = [...text.matchAll(lengths)].map(([, number, imperial, metric]) => isolated(`${number} ${metric ?? imperialUnit(number, imperial)}`));
    const phrase = text.replace(lengths, (whole) => `{length}${whole.endsWith("-") ? " " : ""}`);
    return found.length === 0 ? undefined : systemWord("words", phrase)?.replace(/\{length\}/g, () => found.shift() ?? "");
}

/** The unit after an imperial length: ft, or the system's word for a mile or miles. */
function imperialUnit(number: string, unit: string): string
{
    // One, or a part of one: 1 mile, 1/2 mile.
    const miles = /^(?:1|\d\/\d)$/.test(number) ? "mile" : "miles";
    return /^mile/i.test(unit) ? systemWord("words", miles) ?? miles : "ft";
}

/** A value and its note in brackets, each in its own words. */
function withNote(text: string): string | undefined
{
    const [, value, note] = /^([^()]*\S)\s*\(([^()]+)\)$/.exec(text) ?? [];
    const [told, noted] = value === undefined ? [] : [part(value), part(note)];
    return told === undefined || noted === undefined ? undefined : `${told} (${noted})`;
}

/** A word then its number, as a skill and its bonus. */
function beforeNumber(text: string): string | undefined
{
    const [, word, number] = /^(\D*\p{L})\s+([+−-]?\d.*)$/u.exec(text) ?? [];
    const told = word === undefined ? undefined : wordOf(word);
    const counted = told === undefined ? undefined : part(number);
    return counted === undefined ? undefined : `${told} ${counted}`;
}

/** A number then a word, as a weapon's 1d6+2 bludgeoning. */
function afterNumber(text: string): string | undefined
{
    const [, number, word] = /^(.*\d)\s+(\D+)$/.exec(text) ?? [];
    const told = word === undefined ? undefined : systemWord("words", word);
    return told === undefined ? undefined : `${ownNumber(number)} ${told}`;
}

function part(text: string): string | undefined
{
    return valueInWords(text) ?? wordOf(text) ?? (numberAlone.test(text) ? ownNumber(text) : undefined);
}

/** A number as it stands among words: +4, 6/18 m or −1, its sign before it whichever way the language is written. */
function ownNumber(text: string): string
{
    return isolated(text.replace(/^-(?=\d)/, "−"));
}

/** A word of the system or the name of one of its fields, in any case. */
function wordOf(text: string): string | undefined
{
    return systemWord("words", text) ?? systemWord("fields", text) ?? systemWordAnyCase("words", text) ?? systemWordAnyCase("fields", text);
}
