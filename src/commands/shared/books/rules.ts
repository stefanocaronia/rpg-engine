// A rule by its title, as rules finds it (D-179, DAT-3, DAT-6): a house rule of the campaign first, else the game system's, with the table's precedents on it.
import { join } from "node:path";
import { houseRulesFolderName, readListSetting, readTextSetting } from "../../../campaign/index.ts";
import { translationFolder } from "../../../core/files.ts";
import { comparableText } from "../../../core/text.ts";
import { bookTitles, isTitled, readRuleBook, type RuleSection } from "../../../rules/index.ts";
import { type GameSystem, layeredSystemWords, systemContentFolders } from "../../../systems/index.ts";

/** The source of the campaign's own rules, in the campaign's rules folder. */
export const houseRules = "house rules";

/** What to do when a precedent and the book disagree (D-181). */
export const disagreementAdvice = "When the text and a precedent disagree, tell the player and ask whether to keep the precedent: if so, write it again saying it is a house rule, against the book; if not, remove it. Both with config.";

/** The line of status that names the campaign's house rules, for rules to read; empty when it has none. */
export function houseRulesLine(root: string): string
{
    const titles = bookTitles(readRuleBook(join(root, houseRulesFolderName), houseRules));
    return titles.length === 0 ? "" : `House rules (rules): ${titles.join(", ")}`;
}

/** A rule found by its title: where it comes from, "house rules" or the game system's name, its text, and the precedents about it. */
export interface TitledRule
{
    source: string;
    text: string;
    precedents: string[];
}

/**
 * The rule with this title: a house rule first, else the game system's, in the campaign's language where the system has its rules in it, by the title's word
 * there, Prono for Prone (D-542); undefined when neither has a section so titled.
 */
export function ruleTitled(root: string, system: GameSystem, title: string): TitledRule | undefined
{
    const titled = (section: RuleSection): boolean => isTitled(section, title);
    const language = readTextSetting(root, "language");
    const own = ownWord(system, language, title);
    const house = readRuleBook(join(root, houseRulesFolderName), houseRules).find(titled);
    const section = house ?? systemRuleBook(system, language).find((one) => titled(one) || (own !== undefined && isTitled(one, own))) ?? systemRuleBook(system).find(titled);

    if (section === undefined) {
        return undefined;
    }

    const precedents = readListSetting(root, "precedents").filter((precedent) => comparableText(precedentRule(precedent) ?? "") === comparableText(title));
    return { source: section.source, text: section.text, precedents };
}

/**
 * The rules of a game system, its own with those of the version of its rules (VER-3): a chapter of the version takes the place of a common one of its file.
 * In a language the system has its rules in, a chapter translated takes the place of its English one (D-542).
 */
export function systemRuleBook(system: GameSystem, language?: string): RuleSection[]
{
    const words = language === undefined ? undefined : systemWordsIn(system, language);
    const [own, version] = systemContentFolders(system).map((folder) => translatedBook(readRuleBook(join(folder, "rules"), system.name), translationFolder(folder, language), system.name, words));
    return version === undefined ? own : [...own.filter((section) => !version.some((other) => other.file === section.file)), ...version];
}

/** Whether a game system has its rules in a language, in one of its folders (D-542). */
export function hasTranslatedRules(system: GameSystem, language: string | undefined): boolean
{
    return systemContentFolders(system).some((folder) => {
        const translations = translationFolder(folder, language);
        return translations !== undefined && readRuleBook(join(translations, "rules"), system.name).length > 0;
    });
}

/** A word of the system in a language, by its English, as Prono for Prone; none without it, or when its words do not read, which validate says. */
function ownWord(system: GameSystem, language: string | undefined, english: string): string | undefined
{
    return language === undefined ? undefined : systemWordsIn(system, language)?.[english];
}

/** The system's words in a language, by their English; none when it has none, or they do not read, which validate says. */
function systemWordsIn(system: GameSystem, language: string): Record<string, string> | undefined
{
    try {
        return layeredSystemWords(systemContentFolders(system), language)?.words;
    } catch {
        return undefined;
    }
}

/**
 * A book with its chapters in a language in place of its own; each translated section that matches one of its own gets the path it has there, so that the
 * system's own titles, as its outputs name them, still find it (D-542).
 */
function translatedBook(book: RuleSection[], translations: string | undefined, system: string, words: Record<string, string> | undefined): RuleSection[]
{
    const translated = translations === undefined ? [] : readRuleBook(join(translations, "rules"), system);
    const files = [...new Set(translated.map((section) => section.file))];

    if (files.length === 0) {
        return book;
    }

    const aliased = files.flatMap((file) => {
        const own = book.filter((section) => section.file === file);
        const other = translated.filter((section) => section.file === file);
        const aliases = aliasesOf(own, other, words);
        // A chapter whose sections do not match still has its own title: the system's outputs name it so.
        aliases[0] ??= own.length > 0 && other[0].level === own[0].level ? own[0].path : undefined;
        return other.map((section, index) => (aliases[index] === undefined ? section : { ...section, alias: aliases[index] }));
    });
    return [...book.filter((section) => !files.includes(section.file)), ...aliased].sort((first, second) => (first.file < second.file ? -1 : first.file > second.file ? 1 : 0));
}

/**
 * The path in its own chapter of each section of a translated one, matched under matched parents: first by the title the system's words give, in whatever
 * order, then the rest by order where as many are left; none for a section that does not match, or whose word names it otherwise.
 */
function aliasesOf(own: RuleSection[], other: RuleSection[], words: Record<string, string> | undefined): (string[] | undefined)[]
{
    const aliases: (string[] | undefined)[] = other.map(() => undefined);
    const ownParents = parentsOf(own);
    const otherParents = parentsOf(other);
    const wordOf = (section: RuleSection): string | undefined => words?.[section.path.at(-1) ?? ""];
    const titleOf = (section: RuleSection): string => comparableText(section.path.at(-1) ?? "");

    const match = (ownParent: number | undefined, otherParent: number | undefined): void => {
        const ownLeft = own.flatMap((_, index) => (ownParents[index] === ownParent ? [index] : []));
        const otherLeft = other.flatMap((_, index) => (otherParents[index] === otherParent ? [index] : []));
        const pairs: [number, number][] = [];

        for (const ownIndex of [...ownLeft]) {
            const word = wordOf(own[ownIndex]);
            const otherIndex = otherLeft.find((index) => word !== undefined && other[index].level === own[ownIndex].level && titleOf(other[index]) === comparableText(word));

            if (otherIndex !== undefined) {
                pairs.push([ownIndex, otherIndex]);
                ownLeft.splice(ownLeft.indexOf(ownIndex), 1);
                otherLeft.splice(otherLeft.indexOf(otherIndex), 1);
            }
        }

        if (ownLeft.length === otherLeft.length && !(sortedByName(own, ownLeft) && sortedByName(other, otherLeft))) {
            pairs.push(...ownLeft.map((ownIndex, index): [number, number] => [ownIndex, otherLeft[index]]).filter(([ownIndex, otherIndex]) => own[ownIndex].level === other[otherIndex].level));
        }

        for (const [ownIndex, otherIndex] of pairs) {
            // A section its word names otherwise has no alias, but its parts may still match.
            const word = wordOf(own[ownIndex]);
            aliases[otherIndex] = word === undefined || comparableText(word) === titleOf(other[otherIndex]) ? own[ownIndex].path : undefined;
            match(ownIndex, otherIndex);
        }
    };

    match(undefined, undefined);
    return aliases;
}

/**
 * Whether three or more sections are in the order of their titles, all of them or, past five, all but one step in five: a list so in both languages, as
 * damage types or a table's rows with a heading or two after them, is sorted by name, each by its own alphabet, and its order does not tell which is which.
 */
function sortedByName(sections: RuleSection[], indexes: number[]): boolean
{
    const titles = indexes.map((index) => sections[index].path.at(-1) ?? "");
    const steps = titles.length - 1;
    const ascending = titles.filter((title, position) => position > 0 && titles[position - 1].localeCompare(title, "en") <= 0).length;
    return steps > 1 && (ascending === steps || (steps > 4 && ascending >= steps * 0.8));
}

/** The index of each section's parent in its chapter: the last section before it one title shorter. */
function parentsOf(sections: RuleSection[]): (number | undefined)[]
{
    const lastByDepth: number[] = [];
    return sections.map((section, index) => {
        lastByDepth[section.path.length] = index;
        return lastByDepth[section.path.length - 1];
    });
}

/** "Poisoned is a condition of the system 5e, by a house rule:" and the text, then the precedents on it, with what to do when they disagree with the book. */
export function ruleBlock(rule: TitledRule): string
{
    const precedents = rule.precedents.length === 0 ? "" : `\n\nPrecedents of the table: ${rule.precedents.join(" · ")}`;
    const advice = rule.precedents.length > 0 && rule.source !== houseRules ? `\n${disagreementAdvice}` : "";
    return `${rule.text}${precedents}${advice}`;
}

/** The rule a precedent is about: the name before its colon, as in "Poisoned: …" (D-179); undefined when it has none. */
export function precedentRule(precedent: string): string | undefined
{
    return precedent.includes(":") ? precedent.split(":")[0].trim() : undefined;
}
