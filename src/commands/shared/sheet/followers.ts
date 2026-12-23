// The pages that change with a page written, since they derive from it, and the log lines for their counters
import type { Context } from "../../../core/context.ts";
import { appendLogEntry } from "../../../core/log.ts";
import { comparableText, valueNamed } from "../../../core/text.ts";
import { formatCounter, readCounter } from "../../../counters/index.ts";
import { type Coin, formatAmount, readAmount } from "../../../money/index.ts";
import {
    baseFieldOf,
    concernsPlayer,
    derivedPages,
    followersOf,
    inheritedFields,
    introductionFollowersOf,
    introductionText,
    isDeclaredUncounted,
    isStandardField,
    type Page,
    type PageType,
    sectionFollowersOf,
    textParts,
    type World,
} from "../../../pages/index.ts";
import { newDatedLogEntry } from "../time/time.ts";

/**
 * The pages that change with a page a write changed (INH-11): all those deriving from it when it is new or derives from another creature now;
 * else those that read a field it changed, or show the section it wrote.
 */
export function followersOfWrite(now: World, before: Page | undefined, after: Page): { pages: Page[]; why: string; }
{
    if (!isBaseType(after.type)) {
        return { pages: [], why: "" };
    }

    const changed = before === undefined ? [] : changedNames(before, after);

    if (before === undefined || changed.some((field) => comparableText(field) === baseFieldOf(after.type))) {
        return { pages: derivedPages(now, after), why: `since they derive from ${after.name}` };
    }

    const byField = changed.map((field) => ({ name: field, pages: followersOf(now, after, field) }));
    const bySection = changedParts(before.body, after.body).map((part) => ({ name: part === "" ? "a secret without a name" : `#${part}`, pages: part === "" ? derivedPages(now, after) : sectionFollowersOf(now, after, part) }));
    const byIntroduction = introductionText(before.body) === introductionText(after.body) ? [] : [{ name: "the introduction", pages: introductionFollowersOf(now, after) }];
    const reasons = [...byField, ...bySection, ...byIntroduction].filter((reason) => reason.pages.length > 0);
    const pages = new Set(reasons.flatMap((reason) => reason.pages));
    return { pages: now.pages.filter((page) => pages.has(page)), why: `since they read ${reasons.map((reason) => reason.name).join(", ")} from ${after.name}` };
}

/** The names of the sections and secrets that a text has with another text, gained or no longer has; "" when its secrets without a name changed, which every derived page shows. */
export function changedParts(before: string, after: string): string[]
{
    const texts = (body: string): Map<string, string> => new Map(textParts(body).filter((part) => part.name !== "").map((part) => [comparableText(part.name), part.text]));
    const unnamed = (body: string): string => textParts(body).filter((part) => part.name === "").map((part) => part.text).join("\n");
    const old = texts(before);
    const now = texts(after);
    const names = new Map(textParts(`${before}\n\n${after}`).filter((part) => part.name !== "").map((part) => [comparableText(part.name), part.name]));
    const named = [...names].filter(([key]) => old.get(key) !== now.get(key)).map(([, name]) => name);
    return unnamed(before) === unnamed(after) ? named : [...named, ""];
}

/**
 * One public line for each counter that a write changed through inheritance on a page that concerns the player: a page that follows the base written,
 * or the page itself when its creature changes. Its name, the field, before and after (INH-10, INH-11). Each page comes as it was and as it is.
 */
export function logCounterChanges(root: string, context: Context, world: World, now: World, pages: [Page, Page][], coins: Coin[] | undefined): void
{
    for (const [before, after] of pages.filter(([, page]) => concernsPlayer(now, page))) {
        const old = inheritedFields(world, before);

        for (const [field, value] of Object.entries(inheritedFields(now, after)).filter(([name]) => !isStandardField(after.type, name) && !isDeclaredUncounted(now, name))) {
            const was = countedText(valueNamed(old, field), coins);
            const is = countedText(value, coins);

            if (was !== undefined && is !== undefined && was !== is) {
                appendLogEntry(root, newDatedLogEntry(root, context, "counter-changed", "public", { page: after.name, field, before: was, after: is }));
            }
        }
    }
}

/** A counter or money as the log writes it; undefined for any other value. */
function countedText(value: unknown, coins: Coin[] | undefined): number | string | undefined
{
    const purse = coins === undefined ? undefined : readAmount(value, coins);
    const counter = readCounter(value);
    return purse !== undefined && coins !== undefined ? formatAmount(purse, coins) : counter === undefined ? undefined : formatCounter(counter);
}

/** The fields whose value a write changed on a page. */
export function changedNames(before: Page, after: Page): string[]
{
    return [...new Set([...Object.keys(before.fields), ...Object.keys(after.fields)])].filter((field) => JSON.stringify(before.fields[field]) !== JSON.stringify(after.fields[field]));
}

/** Whether pages of this type can be bases: creatures and items (INH-1). */
export function isBaseType(type: PageType | undefined): boolean
{
    return type === "creature" || type === "item";
}
