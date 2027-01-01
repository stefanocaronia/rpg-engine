import type { Context } from "../../../../core/context.ts";
import { comparableText, standsFor } from "../../../../core/text.ts";
import { isEmptyField, type Page, type World } from "../../../../pages/index.ts";
import { fieldName } from "../../../../progression/index.ts";
import type { GameSystem } from "../../../../systems/index.ts";
import { firstInChat } from "../../campaign/parts.ts";
import { effectiveFields } from "../effect-layer.ts";
import { hasSheet } from "../system-fields.ts";
import { workedMaximum } from "../worked-out.ts";
import { entryFields, sheetFields } from "./fields.ts";

/** What status says of the sheet before there is a player character (DAT-2): what is written, what only when it applies, what the system works out, and the lists it names. */
export interface SheetSummary
{
    system: string;
    written: string[];
    whenTheyApply: string[];
    workedOut: string[];
    lists: string[];
}

/** The sheet of the game system as status gives it before there is a player character (DAT-2); undefined when the system has none. */
export function sheetSummary(system: GameSystem): SheetSummary | undefined
{
    if (system.sheet.length === 0) {
        return undefined;
    }

    const entries = system.sheet.flatMap((group) => group.entries);
    const workedOut = system.sheet.flatMap((group) => {
        const fields = entryFields(group.entries);
        // A group the system works out whole, but for what is written only when it applies, is named as a group, such as Saving Throws.
        const required = entryFields(group.entries.filter((entry) => !entry.optional));
        const whole = required.length > 0 && required.every((field) => isWorkedOut(system, field));
        return whole ? [group.name] : fields.filter((field) => isWorkedOut(system, field));
    });
    const onSheet = sheetFields(system);
    const lineOnly = system.statusLine.map((entry) => entry.field).filter((field) => !isWorkedOut(system, field) && !onSheet.has(comparableText(field)));
    return {
        system: system.name,
        written: remindedFields(system),
        // A use is written full by the engine (DAT-9): no one writes it by hand.
        whenTheyApply: [...entries.filter((entry) => entry.optional).flatMap((entry) => entryFields([entry]).filter((field) => !isWorkedOut(system, field) && !isSystemUse(system, field))), ...lineOnly],
        workedOut,
        // "save-proficiencies (str, dex, con…)": a few names whole, many by the first two, as the system writes them.
        lists: Object.entries({ ...system.values, ...system.sheetValues }).filter(([field]) => onSheet.has(comparableText(field))).map(([field, names]) =>
            `${field} (${names.length <= 6 ? names.join(", ") : `such as ${names.slice(0, 2).join(", ")}`})`
        ),
    };
}

/**
 * The fields of the system's character sheet that a page lacks (DAT-2): a player character's, or a companion's that does not derive from a creature; none for other
 * pages. Those written only when they apply are never missing (D-206), nor those the system works out (FOR-7).
 */
export function missingSheetFields(system: GameSystem | undefined, world: World, page: Page): string[]
{
    if (system === undefined || !hasSheet(world, page)) {
        return [];
    }

    const fields = effectiveFields(world, page);
    const written = new Set(Object.entries(fields).filter(([, value]) => !isEmptyField(value)).map(([field]) => comparableText(field)));
    // A counter whose most works out at 0 is not theirs to have, as the luck pool of who has no luck: nothing to write.
    return remindedFields(system).filter((field) => !written.has(comparableText(field)) && workedMaximum(world, fields, field)?.value !== 0);
}

/**
 * What write says once when a character joins the party (DAT-2): the fields its sheet still lacks, then the system's notes on the groups of the sheet, such as
 * that the personality is the player's (D-206); the notes once in a chat, the first character's to join (T-64).
 */
export function joiningNotes(system: GameSystem | undefined, world: World, page: Page, context: Context): string[]
{
    if (system === undefined || !hasSheet(world, page)) {
        return [];
    }

    const missing = missingSheetFields(system, world, page);
    const lacks = missing.length === 0 ? [] : [`${page.name}'s sheet of the system ${system.name} still lacks, by these names: ${missing.join(", ")}.`];
    const notes = context.told === undefined || firstInChat(context, "sheet-notes") ? system.sheet.flatMap((group) => (group.note === undefined ? [] : [`${group.name}: ${group.note}`])) : [];
    return [...lacks, ...notes];
}

/**
 * What the master is told as a roll of the player character recalls what they know, as History, by the fields the system declares (sheet-knowledge): its
 * outcome said as knowledge, never as an episode of their past the player did not tell (Elena's tests of 28 October, where a high roll brought one).
 */
export function knowledgeNote(system: GameSystem | undefined, fields: string[]): string | undefined
{
    const knowledge = new Set((system?.sheetKnowledge ?? []).map(comparableText));
    return fields.some((field) => knowledge.has(comparableText(field)))
        ? "What it reveals is what the world shows or their trade knows, said as knowledge: an episode of their past the player has not told is a question to them."
        : undefined;
}

/** The fields of the sheet a character writes and status reminds until they are (DAT-2): neither worked out by the system nor written only when they apply (D-206). */
function remindedFields(system: GameSystem): string[]
{
    return system.sheet.flatMap((group) => group.entries).filter((entry) => !entry.optional).flatMap((entry) => entryFields([entry]).filter((field) => !isWorkedOut(system, field)));
}

/** Whether the system gives a field as a use with its limits, which write puts on a character full when it has it (DAT-9), as hit dice and spell slots. */
function isSystemUse(system: GameSystem, field: string): boolean
{
    const counted = Object.keys(system.formulas.counters).some((name) => comparableText(name) === comparableText(field));
    return counted && system.uses.some((name) => standsFor(name, field));
}

function isWorkedOut(system: GameSystem, field: string): boolean
{
    const progression = system.progression;
    const given = [...(progression === undefined ? [] : [fieldName(progression.features)]), ...Object.values(system.itemFormulas).flat()];
    return [...system.formulas.computed.map(([name]) => name), ...given].some((name) => comparableText(name) === comparableText(field));
}
