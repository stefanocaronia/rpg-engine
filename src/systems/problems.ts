// What does not hold together in a system.yaml the schema takes: its keys name each other, and each name must be there.
import type { z } from "zod";
import type { FieldKind } from "../core/field-kind.ts";
import { absentValue, everyonesFields, fieldsNeeded, fieldsRead, type Formula, formulaOf, listsOpened, type SystemFormulas } from "../core/formula/index.ts";
import { pageTypeNames } from "../core/page-types.ts";
import { comparableText, valueNamed } from "../core/text.ts";
import { checkAtom, checkAtomProblem } from "./check-atom.ts";
import { actVerbs, type GameSystem, type SheetGroup } from "./game-system.ts";
import type { systemSchema } from "./schema.ts";

type SystemData = z.infer<typeof systemSchema>;

type KindOf = (field: string) => FieldKind | undefined;

// The lists of things, which hold only pages already (CON-13): a system never declares them among its page-lists.
const thingLists = ["inventory", "contains", "equipped"];

// What a formula reads besides the fields (FOR-2): the effects, the rigor, the load and its limit.
const formulaNames = ["effects", "rigor", "load", "load-limit"];

/** What is wrong between the keys of a system's data, the first problem first; a system with one cannot be read. */
export function* systemDataProblems(data: SystemData, formulas: SystemFormulas, sheet: SheetGroup[]): Generator<string>
{
    const kindOf = fieldKindOf(data.fields ?? {});
    const stray = strayOccasion(data, formulas) ?? ownerProblem(formulas, data.fields ?? {}, loadLimitOf(data.load?.limit));

    if (stray !== undefined) {
        yield stray;
    }

    yield* counterProblems(data, kindOf);
    yield* checkProblems(data, kindOf);
    yield* listProblems(data, kindOf);
    yield* sheetProblems(data, kindOf, sheet);

    const asking = settingsAsking(data.settings ?? {});

    if (asking !== undefined) {
        yield `settings.${asking}.`;
    }

    const experience = data.progression?.experience?.table;

    if (experience !== undefined && !named(Object.keys(formulas.tables), experience)) {
        yield `progression.experience.table: there is no table ${experience} in tables.`;
    }
}

/**
 * What keeps a system's page-lists from reading (SYS-14, FOR-9): a type of page that is none, a list of things, a list that fields does not declare as one or
 * whose entries are words, with values, entry-formulas or marks; a list its formulas or its keys open as pages without declaring it; and a deep list that is no
 * page list of items (SYS-15).
 */
export function pageListsProblem(system: GameSystem): string | undefined
{
    const kindOf = fieldKindOf(system.fields);
    const declared = Object.entries(system.pageLists);
    const typeless = declared.find(([, type]) => type !== "section" && !(pageTypeNames as readonly string[]).includes(type));
    const things = declared.find(([list]) => named(thingLists, list));
    const unlisted = declared.find(([list]) => kindOf(list) !== "list");
    const words = declared.find(([list]) => named([...Object.keys(system.values), ...Object.keys(system.sheetValues), ...Object.keys(system.entryFormulas), ...system.marks], list));
    const opened = openedLists(system).find((one) => !named(declared.map(([list]) => list), one.list) && !named(thingLists, one.list));
    const shallow = system.deepLists.find((list) => !declared.some(([name, type]) => comparableText(name) === comparableText(list) && type === "item"));

    if (shallow !== undefined) {
        return `deep-lists: ${shallow} is read through the containers of its items, so it must be a page list of items; declare it in page-lists as ${shallow}: item, or leave it out.`;
    }

    if (typeless !== undefined) {
        return `page-lists.${typeless[0]}: ${typeless[1]} is no type of page; give one of ${pageTypeNames.join(", ")}, or section for the sections of a page.`;
    }

    if (things !== undefined) {
        return `page-lists.${things[0]}: ${things[0]} is a list of things, which holds only pages already; leave it out.`;
    }

    if (unlisted !== undefined) {
        return `page-lists.${unlisted[0]}: ${unlisted[0]} is not declared as a list in fields; declare it so, or leave it out.`;
    }

    if (words !== undefined) {
        return `page-lists.${words[0]}: ${words[0]} has values, entry-formulas or marks, which make its entries words, not pages; leave it out, or take those away.`;
    }

    return opened === undefined ? undefined : `${opened.where}: ${opened.list} is read as pages; declare it in page-lists with the type of its pages, such as ${opened.list}: topic.`;
}

/**
 * The lists a system reads as pages (SYS-14), each with where: those its formulas open, as count and sum with a field and a value, highest and lowest, and
 * those of item-formulas, item-columns, bonus-lists and progression.
 */
function openedLists(system: GameSystem): { list: string; where: string; }[]
{
    const counters = Object.entries(system.formulas.counters).flatMap(([counter, limits]): [string, Formula | undefined][] => [
        [`counters.${counter}.min`, limits.min],
        [`counters.${counter}.max`, limits.max],
        ...Object.entries(limits.refill ?? {}).map(([occasion, formula]): [string, Formula] => [`counters.${counter}.refill.${occasion}`, formula]),
    ]);
    const formulas: [string, Formula | undefined][] = [
        ...system.formulas.computed.map(([field, formula]): [string, Formula] => [`computed.${field}`, formula]),
        ...counters,
        ["load.limit", system.load?.limit],
        ...(system.load?.stages ?? []).map((stage): [string, Formula] => [`load.stages.${stage.name}`, stage.formula]),
        ...(system.sheetOdds?.when ?? []).flatMap((when): [string, Formula | undefined][] => [["sheet-odds.when", when.better], ["sheet-odds.when", when.worse]]),
        ...system.thresholds.map((threshold): [string, Formula | undefined] => [`thresholds.${threshold.field}`, threshold.at?.formula]),
        ...system.recipes.flatMap((recipe) =>
            [...Object.entries(recipe.regain), ...Object.entries(recipe.carried), ...Object.entries(recipe.lower), ...Object.entries(recipe.spend).map(([field, rule]): [string, Formula] => [field, rule.adds])].map((
                [field, formula],
            ): [string, Formula] => [`recipes.${recipe.name}.${field}`, formula])
        ),
        ...Object.entries(system.turnUses).flatMap(([use, rule]): [string, Formula | undefined][] => [[`turn-uses.${use}.most`, rule.most], [`turn-uses.${use}.needs`, rule.needs], [
            `turn-uses.${use}.note-when`,
            rule.noteWhen,
        ]]),
        ...Object.entries(system.atMost).map(([field, formula]): [string, Formula] => [`at-most.${field}`, formula]),
        ...Object.entries(system.capacity).map(([field, rule]): [string, Formula] => [`capacity.${field}.most`, rule.most]),
        ...(system.combat?.inWordsFor ?? []).map((kind, index): [string, Formula] => [`combat.in-words-for.${index + 1}.when`, kind.when]),
        ...Object.entries(system.entryFormulas).map(([list, formula]): [string, Formula] => [`entry-formulas.${list}`, formula]),
        ...system.checks.flatMap((check) => [check.when, check.needs]).flatMap((atom): [string, Formula][] => ("effect" in atom ? [] : [["checks", atom.left], ["checks", atom.right]])),
    ];
    const progression = system.progression;
    return [
        ...formulas.flatMap(([where, formula]) => (formula === undefined ? [] : listsOpened(formula).map((list) => ({ list, where })))),
        ...Object.keys(system.itemFormulas).map((list) => ({ list, where: "item-formulas" })),
        ...Object.keys(system.itemColumns).map((list) => ({ list, where: "item-columns" })),
        ...system.bonusLists.map((list) => ({ list, where: "bonus-lists" })),
        ...(progression === undefined ? [] : [{ list: progression.list, where: "progression.list" }]),
        ...(progression?.parts === undefined ? [] : [{ list: progression.parts.list, where: "progression.parts.list" }]),
    ];
}

/** The names closed for a field, and the keys that read a counter, a condition or a field of the map. */
function* counterProblems(data: SystemData, kindOf: KindOf): Generator<string>
{
    // Closed names for a list, as the skills, or for a text, as an alignment.
    const notList = [...Object.keys(data.values ?? {}), ...Object.keys(data["sheet-values"] ?? {})].find((field) => kindOf(field) !== "list" && kindOf(field) !== "text");

    if (notList !== undefined) {
        yield `values.${notList}: declare ${notList} as a list or a text in fields, or give no values to it.`;
    }

    const conditions = data.conditions ?? [];
    const unknownCondition = [
        ...(data.keeping?.conditions ?? []).map((condition) => ({ where: "keeping.conditions", condition })),
        ...(data.combat?.inactive ?? []).map((condition) => ({ where: "combat.inactive", condition })),
    ].find((entry) => !named(conditions, entry.condition));

    if (unknownCondition !== undefined) {
        const listed = conditions.length === 0 ? "" : ` (${conditions.join(", ")})`;
        yield `${unknownCondition.where}: ${unknownCondition.condition} is not one of its conditions${listed}; write it as one of them, or add it to conditions.`;
    }

    yield* undeclared("grid", [data.grid?.speed, data.grid?.size], kindOf);

    // A form takes its own counter first, without which it is none (DIE-9).
    const forms = data.down?.forms === "carry" ? undefined : data.down?.forms;
    yield* undeclared("down.forms", [...(forms?.takes ?? []), ...(forms?.best ?? [])], kindOf);
    const counter = data.down?.at.split(" ")[0] ?? "";

    if (forms !== undefined && !named(forms.takes, counter)) {
        yield `down.forms.takes: add ${counter}, the counter a form holds in place of one's own.`;
    }

    // What breaks what someone keeps, and what a counter shields, read counters (EFF-14, DAT-14).
    const uncounted = [
        ...(data.keeping === undefined ? [] : [{ where: "keeping.counter", field: data.keeping.counter }]),
        ...(data.damage === undefined ? [] : [{ where: "damage.counter", field: data.damage.counter }]),
        ...(data.combat === undefined ? [] : [{ where: "combat.track", field: data.combat.track }]),
        ...(data.down === undefined ? [] : [{ where: "down.at", field: data.down.at.split(" ")[0] }]),
        ...Object.entries(data.counters ?? {}).flatMap(([counter, limits]) => (limits.shields === undefined ? [] : [{ where: `counters.${counter}.shields`, field: limits.shields }])),
        ...Object.entries(data.counters ?? {}).flatMap(([counter, limits]) => (limits.figure === undefined ? [] : [{ where: `counters.${counter}.figure`, field: counter }])),
    ].find((entry) => kindOf(entry.field) !== "counter");

    if (uncounted !== undefined) {
        yield `${uncounted.where}: ${uncounted.field} is not declared as a counter in fields.`;
    }
}

/** A state check compares formulas of the fields the system declares, or names an effect, and its line names only the page and such fields (CHK-2); a use of a turn goes within another (TRN-3). */
function* checkProblems(data: SystemData, kindOf: KindOf): Generator<string>
{
    const checks = data.checks ?? [];
    const atoms = checks.flatMap((check) => [check.when, check.needs]);
    const atomProblem = atoms.map(checkAtomProblem).find((problem) => problem !== undefined);

    if (atomProblem !== undefined) {
        yield `checks: ${atomProblem}.`;
        return;
    }

    const readable = (field: string): boolean => kindOf(field) !== undefined || named([...Object.keys(data.computed ?? {}), ...formulaNames], field);
    const unread = atoms.map(checkAtom).flatMap((atom) => ("effect" in atom ? [] : [...fieldsRead(atom.left), ...fieldsRead(atom.right)])).find((field) => !readable(field));

    if (unread !== undefined) {
        yield `checks: ${unread} is not declared in fields nor computed: declare it, or write the name of one that is.`;
    }

    const placeholder = checks.flatMap((check) => namesInBraces(check.say)).find((name) => name !== "page" && !readable(name));

    if (placeholder !== undefined) {
        yield `checks: {${placeholder}} in say is neither {page} nor a field declared in fields or computed.`;
    }

    const turnUses = data["turn-uses"] ?? {};
    const looseUse = Object.entries(turnUses).find(([, rule]) => rule.within !== undefined && !named(Object.keys(turnUses), rule.within));

    if (looseUse !== undefined) {
        yield `turn-uses.${looseUse[0]}: ${looseUse[1].within} is not one of its turn-uses; name one, or add it.`;
    }
}

/** The keys that read a list, or what its items hold. */
function* listProblems(data: SystemData, kindOf: KindOf): Generator<string>
{
    // The lists whose types change damage are lists (DMG-1).
    const damageLists = data.damage === undefined ? [] : (["halves", "ignores", "doubles"] as const).map((key) => ({ where: `damage.${key}`, field: data.damage?.[key] ?? "" }));
    const notListed = damageLists.find((entry) => kindOf(entry.field) !== "list");

    if (notListed !== undefined) {
        yield `${notListed.where}: ${notListed.field} is not declared as a list in fields.`;
    }

    const notMarking = [...(data.marks ?? []), ...[data.progression?.list, data.progression?.parts?.list].filter((field) => field !== undefined)].find((field) => kindOf(field) !== "list");

    if (notMarking !== undefined) {
        yield `${notMarking} is not declared as a list in fields, as marks and progression need.`;
    }

    yield* undeclared("expenses", Object.keys(data.expenses ?? {}), kindOf);

    const unlisted = Object.keys(data["entry-formulas"] ?? {}).find((list) => kindOf(list) !== "list");

    if (unlisted !== undefined) {
        yield `entry-formulas: ${unlisted} is not declared as a list in fields.`;
    }

    // The items' own columns stand beside what a list of item-formulas gives, each a field the system declares.
    const itemColumns = data["item-columns"] ?? {};
    const columnList = Object.keys(itemColumns).find((list) => !named(Object.keys(data["item-formulas"] ?? {}), list));

    if (columnList !== undefined) {
        yield `item-columns: ${columnList} is no list of item-formulas; give the columns of a list whose items the sheet shows one by one.`;
    }

    yield* undeclared("item-columns", Object.values(itemColumns).flat(), kindOf);

    // A capacity is of a list of things (CON-1, CON-13), and each thing takes a field the system declares (LIM-3, LIM-4).
    const roomless = Object.keys(data.capacity ?? {}).find((field) => !named(thingLists, field));
    const unweighed = Object.values(data.capacity ?? {}).find((rule) => kindOf(rule.each) === undefined);

    if (roomless !== undefined) {
        yield `capacity.${roomless}: ${roomless} is no list of things; give contains, inventory or equipped.`;
    }

    if (unweighed !== undefined) {
        yield `capacity: ${unweighed.each} is not declared in fields; declare it as a number.`;
    }

    const figureProblem = counterFigureProblem(data);

    if (figureProblem !== undefined) {
        yield figureProblem;
    }
}

/** The keys that dress the sheet: its dice, its cards, what the player acts with, its headline and its icons. */
function* sheetProblems(data: SystemData, kindOf: KindOf, sheet: SheetGroup[]): Generator<string>
{
    // Each number rolled with dice is a declared field, and has one set of dice (D-280).
    const rolled = Object.entries(data["sheet-dice"] ?? {}).flatMap(([dice, fields]) => fields.map((field) => ({ field, dice })));
    const unrolled = rolled.find(({ field }) => kindOf(field) === undefined);
    const twice = rolled.find(({ field }, index) => named(rolled.slice(0, index).map((other) => other.field), field));

    if (unrolled !== undefined) {
        yield `sheet-dice.${unrolled.dice}: ${unrolled.field} is not declared in fields.`;
    }

    if (twice !== undefined) {
        yield `sheet-dice: ${twice.field} is listed twice; give each field one set of dice.`;
    }

    yield* undeclared("sheet-knowledge", data["sheet-knowledge"] ?? [], kindOf);

    // The cards the dashboard places are groups of the sheet (D-295); at hand in a fight, its fields too (D-315).
    const groups = sheet.map((group) => group.name);
    const sheetFields = sheet.flatMap((group) => group.entries.map((entry) => entry.field));

    for (const [key, listed] of Object.entries(data["sheet-cards"] ?? {})) {
        // The pages a card links to are by the group's name.
        const names = Array.isArray(listed) ? listed : Object.keys(listed ?? {});
        const stray = names.find((name) => !named(key === "at-hand" ? [...groups, ...sheetFields] : groups, name));

        if (stray !== undefined) {
            yield `sheet-cards.${key}: the sheet has no ${key === "at-hand" ? "group or field" : "group"} ${stray}; its groups are ${groups.join(", ")}.`;
        }
    }

    // The fields the player acts with are fields of the sheet (D-495).
    const actions = data["sheet-actions"] ?? {};
    const actless = Object.keys(actions).find((field) => !sheetFields.includes(field));

    if (actless !== undefined) {
        yield `sheet-actions: the sheet has no field ${actless}.`;
    }

    // Each verb is the engine's or one the system declares, never both (D-514).
    const ownVerbs = Object.keys(data["sheet-verbs"] ?? {});
    const taken = ownVerbs.find((verb) => (actVerbs as readonly string[]).includes(verb));
    const verbs = [...actVerbs, ...ownVerbs];
    const unknownVerb = Object.entries(actions).flatMap(([field, listed]) => listed.filter((verb) => !verbs.includes(verb)).map((verb) => `${field}: ${verb}`))[0];

    if (taken !== undefined) {
        yield `sheet-verbs: ${taken} is one of the engine's verbs, whose words the dashboard has; leave it out.`;
    }

    if (unknownVerb !== undefined) {
        yield `sheet-actions.${unknownVerb} is no verb: give one of ${verbs.join(", ")}, or declare it in sheet-verbs.`;
    }

    // Each field the headline names is a declared one (D-288), and so is the one the tokens' icons read (D-414).
    yield* undeclared("sheet-headline", namesInBraces(data["sheet-headline"] ?? ""), kindOf);
    yield* undeclared("token-icons.field", [data["token-icons"]?.field], kindOf);

    // The values' icons are for text fields; where the field's names are closed, for those names alone (D-643).
    for (const [field, icons] of Object.entries(data["value-icons"] ?? {})) {
        const closed = valueNamed(data.values, field);
        const stray = closed === undefined ? undefined : Object.keys(icons).find((value) => !named(closed, value));

        if (kindOf(field) !== "text") {
            yield `value-icons.${field}: declare ${field} as a text in fields, or give no icons to it.`;
        } else if (stray !== undefined) {
            yield `value-icons.${field}: "${stray}" is not one of the names ${field} takes in values: ${closed?.join(", ")}.`;
        }
    }
}

/** The first of the fields a key names that the system does not declare. */
function* undeclared(where: string, fields: (string | undefined)[], kindOf: KindOf): Generator<string>
{
    const stray = fields.find((field) => field !== undefined && kindOf(field) === undefined);

    if (stray !== undefined) {
        yield `${where}: ${stray} is not declared in fields.`;
    }
}

/** Whether a name is one of these, as names are compared. */
function named(names: string[], name: string): boolean
{
    return names.some((one) => comparableText(one) === comparableText(name));
}

/** The names a text holds in braces, as {level} in the headline under a character's name (D-288). */
function namesInBraces(text: string): string[]
{
    return [...text.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]);
}

/** What is wrong in the settings a value asks, or in the value a setting suggests (DAT-17): "die.d6: asks die, which is its own setting"; undefined when nothing is. */
function settingsAsking(settings: Record<string, Record<string, string | number | { asks?: string[]; suggested?: true; default?: true; }>>): string | undefined
{
    const names = Object.keys(settings);

    for (const [setting, values] of Object.entries(settings)) {
        const shown = Object.entries(values).flatMap(([value, meaning]) => (typeof meaning !== "object" ? [] : [[value, meaning] as const]));

        if (shown.filter(([, meaning]) => meaning.suggested === true).length > 1) {
            return `${setting}: suggest one value at most`;
        }

        if (shown.filter(([, meaning]) => meaning.default === true).length > 1) {
            return `${setting}: give default to one value at most`;
        }

        for (const [value, meaning] of shown) {
            const stray = (meaning.asks ?? []).find((asked) => comparableText(asked) === comparableText(setting) || !names.some((name) => comparableText(name) === comparableText(asked)));

            if (stray !== undefined) {
                return `${setting}.${value}: asks ${stray}, which is ${comparableText(stray) === comparableText(setting) ? "its own setting" : "no setting of the system"}: name another of its settings`;
            }
        }
    }

    return undefined;
}

/**
 * What is wrong in a counter's figure: one the system does not declare in figures, or a counter in no list of item-columns, the one cell a figure draws a
 * counter in; undefined when nothing is.
 */
function counterFigureProblem(data: SystemData): string | undefined
{
    const figures = Object.keys(data.figures ?? {});
    const columns = Object.values(data["item-columns"] ?? {}).flat();

    for (const [counter, { figure }] of Object.entries(data.counters ?? {})) {
        if (figure !== undefined && !figures.includes(figure)) {
            const declared = figures.length === 0 ? "it declares none" : `it declares ${figures.join(", ")}`;
            return `counters.${counter}.figure: ${figure} is not one of its figures (${declared}): declare it in figures, with its width and height, or name one there.`;
        }

        if (figure !== undefined && !columns.some((column) => comparableText(column) === comparableText(counter))) {
            return `counters.${counter}.figure: ${counter} is in no list of item-columns, the one place a figure draws a counter: give it a column there, or leave figure out.`;
        }
    }

    return undefined;
}

/**
 * A recipe that sets kept rolls (KEP-4), or a refill on an occasion that no recipe ends, which would never bring the use back (DAT-9): where it is and why;
 * undefined when there is none.
 */
function strayOccasion(data: SystemData, formulas: SystemFormulas): string | undefined
{
    const occasions = Object.values(data.recipes ?? {}).flatMap((recipe) => recipe.ends ?? []).filter((occasion, index, all) => all.findIndex((other) => comparableText(other) === comparableText(occasion)) === index);

    // Kept rolls come back as the player rolls them again (KEP-4), never at a value a recipe gives.
    for (const [recipe, value] of Object.entries(data.recipes ?? {})) {
        const rolls = Object.keys(value.set ?? {}).find((field) => Object.entries(data.fields ?? {}).some(([declared, kind]) => kind === "rolls" && comparableText(declared) === comparableText(field)));

        if (rolls !== undefined) {
            return `recipes.${recipe}.set.${rolls}: ${rolls} keeps rolls, which come back as they are rolled again with roll and keep, not at a value.`;
        }
    }

    for (const [counter, limits] of Object.entries(formulas.counters)) {
        const occasion = Object.keys(limits.refill ?? {}).find((candidate) => !occasions.some((other) => comparableText(other) === comparableText(candidate)));

        if (occasion !== undefined) {
            const known = occasions.length === 0 ? "no recipe ends one yet: give a recipe its ends" : `the occasions are ${occasions.join(", ")}`;
            return `counters.${counter}.refill: ${occasion} is no occasion a recipe ends, so it would never come back; ${known}.`;
        }
    }

    return undefined;
}

/**
 * Why a computed field says not whose it is (FOR-11): it needs a field every page has, a bonus or a factor, or it has a value on a page with no fields; undefined
 * when each says it.
 */
function ownerProblem(formulas: SystemFormulas, fields: Record<string, FieldKind>, loadLimit: Formula | undefined): string | undefined
{
    const kindOf = fieldKindOf(fields);
    // A field of who has a sheet, for the example: its first counter.
    const example = Object.entries(fields).find(([, kind]) => kind === "counter")?.[0] ?? "a field";

    for (const [field, formula] of formulas.computed) {
        const optional = fieldsNeeded(formula).find((needed) => absentValue(needed, kindOf(needed), undefined) !== undefined);

        if (optional !== undefined) {
            return `computed.${field}: it needs ${optional}, a ${kindOf(optional)} field, which every page has: name in needs a field only who has it writes, such as ${example}.`;
        }
    }

    const [everyones] = everyonesFields(formulas, kindOf, loadLimit);
    return everyones === undefined
        ? undefined
        : `computed.${everyones}: it has a value on a page with no fields, so every page would show it, places and items too: read a field of who has it, or name one with needs, `
            + `as {needs: ${example}, formula: …}.`;
}

/** The formula of the load's limit as the check of FOR-11 reads it; none when the system has no load, or when it does not read, which is said where the load is read. */
function loadLimitOf(limit: string | number | (string | number)[] | undefined): Formula | undefined
{
    try {
        return limit === undefined ? undefined : Array.isArray(limit) ? { kind: "first", options: limit.map((option) => formulaOf(String(option))) } : formulaOf(String(limit));
    } catch {
        return undefined;
    }
}

/** The kind of a declared field by its name, however written; indexed once, as the checks ask it for every field they read. */
function fieldKindOf(fields: Record<string, FieldKind>): KindOf
{
    const kinds = new Map<string, FieldKind>();

    for (const [declared, kind] of Object.entries(fields)) {
        if (!kinds.has(comparableText(declared))) {
            kinds.set(comparableText(declared), kind);
        }
    }

    return (field) => kinds.get(comparableText(field));
}
