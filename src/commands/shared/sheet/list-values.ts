import { listItemNames } from "../../../core/formula/index.ts";
import type { Problem } from "../../../core/problem.ts";
import { comparableText, valueNamed } from "../../../core/text.ts";
import { isEmptyField, kindIn, type World } from "../../../pages/index.ts";
import type { GameSystem } from "../../../systems/index.ts";
import { hasSheet } from "./system-fields.ts";

/**
 * Refuses items given to a list that the game system does not take, with the names it takes, and links in place of its names (SYS-8); and text with commas for a
 * list the system declares without names, which would be one item, as "simple weapons, martial weapons".
 */
export function checkListValues(system: GameSystem | undefined, lists: Record<string, unknown>, onSheet = false): void
{
    for (const [field, value] of Object.entries(lists)) {
        // A map where a list goes, as {"[[Fighter]]": 1}, would read as nothing: the sheet would come out at level 0 (D-246).
        if (system !== undefined && isListField(system, field) && value !== null && typeof value === "object" && !Array.isArray(value)) {
            const example = Object.entries(value).map(([key, number]) => `${key} ${String(number)}`).join(", ");
            throw new Error(`${field} is a list in the system ${system.name}: give it as one, such as ${field}=[${example}]. Nothing changed.`);
        }

        if (system !== undefined && isOpenList(system, field) && isCommaText(value)) {
            // A name with a link quoted, so that it never reads as a list inside the list (T-167).
            const names = String(value).split(",").map((name) => (name.includes("[[") ? JSON.stringify(name.trim()) : name.trim())).join(", ");
            throw new Error(`${field} is a list in the system ${system.name}: write its names apart, as ${field}=[${names}]. Nothing changed.`);
        }

        const wrong = wrongValues(system, field, value, onSheet);
        const links = allowedValues(system, field, onSheet) === undefined ? [] : (Array.isArray(value) ? value : [value]).filter((item) => /\[\[/.test(String(item)));

        if (system !== undefined && wrong.length > 0) {
            throw new Error(`${wrongText(system, field, wrong, onSheet)} Nothing changed.`);
        }

        if (links.length > 0) {
            throw new Error(`${field} takes the system's names, not links: ${listItemNames(links).join(", ")}. Nothing changed.`);
        }
    }
}

/**
 * The lists written on the campaign's pages with names the game system does not take, or as text with commas, which reads as one name (SYS-8), such as one
 * written by hand.
 */
export function listValueProblems(world: World, system: GameSystem | undefined): Problem[]
{
    if (system === undefined) {
        return [];
    }

    return world.pages.filter((page) => page.system === undefined).flatMap((page) => {
        const sheet = hasSheet(world, page);
        return Object.entries(page.fields).flatMap(([field, value]): Problem[] => {
            if (isOpenList(system, field) && isCommaText(value)) {
                return [{ path: page.path, message: `${field} on ${page.name} is text with commas, read as one name: a list is written [a, b].`, fix: `write ${page.name}, set ${field}=[${String(value)}]` }];
            }

            const wrong = wrongValues(system, field, value, sheet);
            return wrong.length === 0 ? [] : [{ path: page.path, message: `On ${page.name}: ${wrongText(system, field, wrong, sheet)}`, fix: `write ${page.name}, remove ${field}=${wrong[0]}, then add the right name` }];
        });
    });
}

/** Text with commas outside links and parentheses, as "simple weapons, martial weapons": several names that a list holds apart. */
function isCommaText(value: unknown): boolean
{
    return typeof value === "string" && value.replace(/\[\[[^\]]*\]\]/g, "").replace(/\([^)]*\)/g, "").includes(",");
}

/** A field the system declares as a list, such as classes. */
function isListField(system: GameSystem, field: string): boolean
{
    return kindIn(system.fields, field) === "list";
}

/** A list the system declares without the names it takes, which are checked by name, as weapon-proficiencies (SYS-8). */
function isOpenList(system: GameSystem, field: string): boolean
{
    return isListField(system, field) && allowedValues(system, field, false) === undefined;
}

/** The items of a list that the game system does not take, by the names they are read as (SYS-8); none for a field without values. */
function wrongValues(system: GameSystem | undefined, field: string, value: unknown, onSheet: boolean): string[]
{
    const allowed = allowedValues(system, field, onSheet);

    if (allowed === undefined) {
        return [];
    }

    // A text with closed names, as an alignment, is one name whole, commas and all.
    const names = isTextField(system, field) ? (isEmptyField(value) ? [] : [String(value).trim()]) : listItemNames(value);
    return names.filter((name) => !allowed.some((item) => comparableText(item) === comparableText(name)));
}

/** A field the system declares as text, such as alignment. */
function isTextField(system: GameSystem | undefined, field: string): boolean
{
    return kindIn(system?.fields, field) === "text";
}

/** The names a list field takes in the game system (SYS-8), and on a page that keeps the sheet those it closes there (D-435); undefined for a field without values. */
function allowedValues(system: GameSystem | undefined, field: string, onSheet: boolean): string[] | undefined
{
    const named = (values: Record<string, string[]>): string[] | undefined => valueNamed(values, field);
    return named(system?.values ?? {}) ?? (onSheet ? named(system?.sheetValues ?? {}) : undefined);
}

/** "Stealthh is not one of the names skill-proficiencies takes in the system 5e: Acrobatics, …": with how to write a list, when a name holds a comma. */
function wrongText(system: GameSystem, field: string, wrong: string[], onSheet: boolean): string
{
    const allowed = allowedValues(system, field, onSheet) ?? [];
    // A sheet's list the campaign may widen, as a language of its own world (D-435).
    const own = Object.keys(system.sheetValues).some((name) => comparableText(name) === comparableText(field))
        ? ` A name of the campaign's own world joins them with config values "${field}: [${wrong[0] ?? ""}]".`
        : "";
    const list = wrong.some((name) => /[,;]/.test(name)) ? " A list is written [a, b]." : "";
    const names = wrong.map((name) => `"${name}"`).join(", ");
    return `${names} ${wrong.length === 1 ? "is not one of the names" : "are not names"} ${field} takes in the system ${system.name}: ${allowed.join(", ")}.${list}${own}`;
}
