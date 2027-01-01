// Reads and checks a system.yaml, with its version and layers, into a frozen GameSystem
import { join } from "node:path";
import type { z } from "zod";
import { type Formula, formulaOf, readFormulas } from "../core/formula/index.ts";
import { frozen } from "../core/frozen.ts";
import { readParts } from "../core/instruction-parts.ts";
import { readLength, readSpeed } from "../core/length.ts";
import { isObject } from "../core/objects.ts";
import { declaredWidgets, packagePartsIssues } from "../core/packages/declarations.ts";
import type { ProgressionRule } from "../core/progression-rule.ts";
import { comparableText, sameName } from "../core/text.ts";
import { readYamlValues } from "../core/yaml-file.ts";
import { type SystemLayer, withCampaignData } from "./campaign-data.ts";
import { checkAtom } from "./check-atom.ts";
import { systemApiProblem, systemHasCode } from "./code.ts";
import { type Down, type GameSystem, type GridRules, plainRoll, rulesetSetting, type SheetGroup, type SheetVerb, type SquareKind, systemFileName, type Travel } from "./game-system.ts";
import { pageListsProblem, systemDataProblems } from "./problems.ts";
import { type gridSchema, sheetEntryPattern, systemSchema, type travelSchema } from "./schema.ts";
import { chosenVersion, withVersion } from "./versions.ts";

type SystemData = z.infer<typeof systemSchema>;

export function readSystem(folder: string, name: string, layers: SystemLayer[] = [], ruleset?: string): GameSystem
{
    const file = join(folder, systemFileName);
    let own: unknown;

    // The YAML's own error names only system.yaml: the system and its folder are said, so that one played is found and fixed.
    try {
        own = readYamlValues(file, 'what the system is, such as "title: ..."');
    } catch (error) {
        throw new Error(`The game system ${name} cannot be read, because ${file} is not valid: ${error instanceof Error ? error.message : String(error)}`);
    }

    const version = chosenVersion(own, file, name, ruleset);
    const read = version === undefined ? file : `${file} with its version ${version.name}`;
    const path = layers.length === 0 ? read : `${read} with the additions of ${layers.map((layer) => layer.from).join(", ")}`;
    const raw = version === undefined || !isObject(own) ? own : withVersion(own, version.data);
    let system: GameSystem;

    try {
        system = systemOf(folder, name, checkedData(folder, layers.reduce((below: unknown, layer) => withCampaignData(below, layer.data), raw)), version);
        refuse(pageListsProblem(system));
    } catch (error) {
        throw new Error(`The game system ${name} cannot be read, because ${path} is not valid: ${error instanceof Error ? error.message : String(error)}`);
    }

    // A part of its version takes the place of its own of that name (VER-3).
    const parts = { ...readParts(folder, `The game system ${name}`), ...(version === undefined ? {} : readParts(version.folder, `The game system ${name}, its version ${version.name},`)) };
    return frozen({ ...system, parts });
}

/** What a system's files declare, as the schema takes it. */
function checkedData(folder: string, written: unknown): SystemData
{
    const parsed = systemSchema.safeParse(written);

    if (!parsed.success) {
        // One made for a newer API may declare what this engine does not know yet (D-515).
        const unread = systemApiProblem(folder);
        throw new Error(`${issuesText(parsed.error)}${unread === undefined ? "" : ` Besides, ${unread}.`}`);
    }

    const [parts] = packagePartsIssues(parsed.data, "a game system");
    refuse(parts === undefined ? undefined : `${[...parts.path, ""].join(".").replace(/\.$/, ": ")}${parts.message}.`);
    return parsed.data;
}

function refuse(problem: string | undefined): void
{
    if (problem !== undefined) {
        throw new Error(problem);
    }
}

/** The system its data declares, still without its instructions' parts; data that does not hold together is refused. */
function systemOf(folder: string, name: string, data: SystemData, version: ReturnType<typeof chosenVersion>): GameSystem
{
    // What a counter shields is no limit of it: a counter with only that has none (DAT-14).
    const limited = Object.entries(data.counters ?? {}).flatMap(([counter, { min, max, refill }]) => min === undefined && max === undefined && refill === undefined ? [] : [[counter, { min, max, refill }] as const]);
    const formulas = readFormulas({ ...data, counters: Object.fromEntries(limited) });
    const sheet = sheetOf(data);
    const [problem] = systemDataProblems(data, formulas, sheet);
    refuse(problem);
    return {
        name,
        folder,
        ...(version === undefined ? {} : { version: { name: version.name, ...(version.title === undefined ? {} : { title: version.title }), folder: version.folder } }),
        code: systemHasCode(folder),
        title: data.title,
        language: data.language,
        attribution: data.attribution,
        ...(data.theme === undefined ? {} : { theme: data.theme }),
        ...(data.avatar === undefined ? {} : { avatar: data.avatar }),
        fields: data.fields ?? {},
        coins: data.coins,
        coinMetals: data["coin-metals"] ?? {},
        roundSeconds: data.round === undefined ? undefined : Number.parseInt(data.round, 10),
        ...(data.dawn === undefined ? {} : { dawn: minuteOfDay(data.dawn) }),
        ...(data.imperial === undefined ? {} : { imperial: { mile: readLength(data.imperial.mile) ?? 0, foot: readLength(data.imperial.foot) ?? 0 } }),
        ...(data.imperial?.pound === undefined ? {} : { pound: Number.parseFloat(data.imperial.pound) }),
        ...(data["length-unit"] === undefined ? {} : { lengthUnit: data["length-unit"] }),
        bonusLists: data["bonus-lists"] ?? [],
        bonusWhile: Object.fromEntries(Object.entries(data.bonds ?? {}).flatMap(([list, bond]) => (bond.while === undefined ? [] : [[list, bond.while]]))),
        ...(data.load === undefined ? {} : { load: loadOf(data.load) }),
        ...(data.travel === undefined ? {} : { travel: travelOf(data.travel) }),
        ...(data.grid === undefined ? {} : { grid: gridOf(data.grid) }),
        sheet,
        sheetDice: Object.fromEntries(Object.entries(data["sheet-dice"] ?? {}).flatMap(([dice, fields]) => fields.map((field) => [field, dice]))),
        sheetKnowledge: data["sheet-knowledge"] ?? [],
        ...(data["sheet-odds"] === undefined ? {} : {
            sheetOdds: {
                better: data["sheet-odds"].better,
                worse: data["sheet-odds"].worse,
                when: data["sheet-odds"].when.map((when) => ({
                    fields: when.fields,
                    ...(when.better === undefined ? {} : { better: formulaAt(when.better, "sheet-odds.when.better") }),
                    ...(when.worse === undefined ? {} : { worse: formulaAt(when.worse, "sheet-odds.when.worse") }),
                    ...(when.why === undefined ? {} : { why: when.why }),
                })),
            },
        }),
        rollNames: Object.fromEntries(Object.entries(data["roll-names"] ?? {}).map(([dice, names]) => [plainRoll(dice), typeof names === "string" ? { [data.language]: names } : names])),
        ...(data["sheet-headline"] === undefined ? {} : { sheetHeadline: data["sheet-headline"] }),
        ...(data["token-icons"] === undefined ? {} : { tokenIcons: data["token-icons"] }),
        valueIcons: data["value-icons"] ?? {},
        ...(data["sheet-actions"] === undefined ? {} : { sheetActions: data["sheet-actions"] }),
        sheetVerbs: Object.fromEntries(Object.entries(data["sheet-verbs"] ?? {}).map(([verb, words]) => [verb, sheetVerbOf(words)])),
        ...(data["sheet-cards"] === undefined
            ? {}
            : { sheetCards: { rail: data["sheet-cards"].rail ?? [], order: data["sheet-cards"].order ?? [], atHand: data["sheet-cards"]["at-hand"] ?? [], pages: linkedPages(data["sheet-cards"].pages ?? {}, sheet) } }),
        values: data.values ?? {},
        sheetValues: data["sheet-values"] ?? {},
        marks: data.marks ?? [],
        statusLine: (data["status-line"] ?? []).map((entry) => ({ field: entry.replace(/\?$/, ""), whenSet: entry.endsWith("?") })),
        thresholds: Object.entries(data.thresholds ?? {}).map(([key, rule]) => {
            const [field, ...rest] = key.split(" ");
            const at = rest.join(" ");
            return at === "" ? { field, rule } : /^-?\d+$/.test(at) ? { field, value: Number(at), rule } : { field, at: { text: at, formula: formulaAt(at, `thresholds.${key}`) }, rule };
        }),
        recipes: Object.entries(data.recipes ?? {}).map(([recipe, value]) => recipeOf(recipe, value)),
        conditions: data.conditions ?? [],
        conditionIcons: data["condition-icons"] ?? {},
        squareKinds: squareKindsOf(data["square-kinds"] ?? {}),
        icons: data.icons ?? {},
        widgets: declaredWidgets(data.widgets),
        figures: data.figures ?? {},
        bonds: data.bonds ?? {},
        ...(data.upkeep === undefined ? {} : { upkeep: data.upkeep }),
        expenses: Object.entries(data.expenses ?? {}).map(([field, expense]) => ({ field, costs: expense.costs, every: expense.every ?? "day", ...(expense.rules === undefined ? {} : { rules: expense.rules }) })),
        burning: data.burning ?? {},
        ...(data.immune === undefined ? {} : { immune: data.immune }),
        ...(data.oracle === undefined ? {} : { oracleYes: data.oracle.yes }),
        turnUses: Object.fromEntries(Object.entries(data["turn-uses"] ?? {}).map(([use, rule]) => [use, turnUseOf(use, rule)])),
        capacity: Object.fromEntries(Object.entries(data.capacity ?? {}).map(([field, rule]) => [field, { most: formulaAt(String(rule.most), `capacity.${field}.most`), each: rule.each }])),
        atMost: Object.fromEntries(Object.entries(data["at-most"] ?? {}).map(([field, most]) => [field, formulaAt(String(most), `at-most.${field}`)])),
        ...(data.damage === undefined ? {} : { damage: data.damage }),
        ...(data.keeping === undefined ? {} : { keeping: { counter: data.keeping.counter, conditions: data.keeping.conditions ?? [], rules: data.keeping.rules } }),
        ...(data.combat === undefined ? {} : {
            combat: {
                track: data.combat.track,
                inWords: data.combat["in-words"] ?? [],
                inWordsFor: (data.combat["in-words-for"] ?? []).map((kind, index) => ({
                    when: formulaAt(kind.when, `combat.in-words-for.${index + 1}.when`),
                    words: kind["in-words"],
                    ...(kind["down-icon"] === undefined ? {} : { downIcon: kind["down-icon"] }),
                })),
                ...(data.combat["in-words-below"] === true ? { inWordsBelow: true as const } : {}),
                inactive: data.combat.inactive ?? [],
            },
        }),
        ...(data.down === undefined ? {} : { down: { ...downRule(data.down.at), ...formsOf(data.down.forms) } }),
        checks: (data.checks ?? []).map((check) => ({ when: checkAtom(check.when), needs: checkAtom(check.needs), say: check.say })),
        shields: Object.fromEntries(Object.entries(data.counters ?? {}).flatMap(([counter, limits]) => (limits.shields === undefined ? [] : [[counter, limits.shields]]))),
        counterLooks: Object.fromEntries(Object.entries(data.counters ?? {}).flatMap(([counter, limits]) => (limits.look === undefined ? [] : [[counter, limits.look]]))),
        counterFigures: Object.fromEntries(Object.entries(data.counters ?? {}).flatMap(([counter, limits]) => (limits.figure === undefined ? [] : [[counter, limits.figure]]))),
        boosts: Object.fromEntries(Object.entries(data.counters ?? {}).flatMap(([counter, limits]) => (limits.boosts === undefined ? [] : [[counter, [limits.boosts].flat()]]))),
        formulas,
        ...(data.progression === undefined ? {} : { progression: progressionRule(data.progression) }),
        itemFormulas: data["item-formulas"] ?? {},
        itemColumns: data["item-columns"] ?? {},
        entryFormulas: Object.fromEntries(Object.entries(data["entry-formulas"] ?? {}).map(([list, formula]) => [list, formulaAt(formula, `entry-formulas.${list}`)])),
        alwaysIn: data["always-in"] ?? {},
        pageLists: data["page-lists"] ?? {},
        deepLists: data["deep-lists"] ?? [],
        uses: usesOf(data),
        settings: settingsOf(data),
        engineSettings: data["engine-settings"] ?? {},
        leftOut: [],
        rewards: Object.entries(data.rewards ?? {}).map(([field, reward]) => {
            const [counter, value] = reward.overcome.split(" ");
            return { field, from: reward.from, counter, value: Number(value) };
        }),
        parts: {},
    };
}

/** The load a character carries, with its limit and its stages read as formulas (LOAD-1). */
function loadOf(load: NonNullable<SystemData["load"]>): NonNullable<GameSystem["load"]>
{
    return {
        field: load.field,
        // Formulas in order, the first with a value counts, as a computed field's (D-210).
        limit: Array.isArray(load.limit)
            ? { kind: "first", options: load.limit.map((option, index) => formulaAt(String(option), `load.limit.${index}`)) }
            : formulaAt(load.limit, "load.limit"),
        ...(load.coins === undefined ? {} : { coins: load.coins }),
        ...(load.weightless === undefined ? {} : { weightless: load.weightless }),
        ...(load.bundle === undefined ? {} : { bundle: load.bundle }),
        ...(load.stages === undefined ? {} : { stages: load.stages.map((stage) => ({ name: stage.name, formula: formulaAt(stage.when, `load.stages.${stage.name}`) })) }),
    };
}

/** A recipe of the system, its amounts read as formulas (FOR-9). */
function recipeOf(recipe: string, value: NonNullable<SystemData["recipes"]>[string]): GameSystem["recipes"][number]
{
    return {
        name: recipe,
        set: value.set ?? {},
        regain: amountsOf(value.regain ?? {}, `recipes.${recipe}.regain`),
        carried: amountsOf(value.carried ?? {}, `recipes.${recipe}.carried`),
        lower: Object.fromEntries(Object.entries(value.lower ?? {}).map(([field, amount]) => [field, formulaAt(String(amount), `recipes.${recipe}.lower.${field}`)])),
        ...(value.needs === undefined ? {} : { needs: value.needs }),
        ...(value["once-per"] === undefined ? {} : { oncePer: value["once-per"] }),
        ...(value.lasts === undefined ? {} : { lasts: value.lasts }),
        spend: Object.fromEntries(Object.entries(value.spend ?? {}).map(([field, rule]) => [field, { gives: rule.gives, adds: formulaAt(String(rule.adds ?? 0), `recipes.${recipe}.spend.${field}`) }])),
        ends: value.ends ?? [],
        rules: value.rules ?? [],
    };
}

/** A use of a turn, its conditions read as formulas (TRN-3). */
function turnUseOf(use: string, rule: NonNullable<SystemData["turn-uses"]>[string]): GameSystem["turnUses"][string]
{
    return {
        ...(rule.most === undefined ? {} : { most: formulaAt(String(rule.most), `turn-uses.${use}.most`) }),
        ...(rule.within === undefined ? {} : { within: rule.within }),
        ...(rule.needs === undefined ? {} : { needs: formulaAt(rule.needs, `turn-uses.${use}.needs`) }),
        anyTurn: rule["any-turn"] ?? false,
        resets: rule.resets ?? "own turn",
        ...(rule.note === undefined ? {} : { note: rule.note }),
        ...(rule["note-when"] === undefined ? {} : { noteWhen: formulaAt(rule["note-when"], `turn-uses.${use}.note-when`) }),
        shown: rule.shown ?? false,
    };
}

/** The value of a setting that holds until another is chosen (DAT-19). */
function standingOf(values: NonNullable<SystemData["settings"]>[string]): { standing?: string; }
{
    const found = Object.entries(values).find(([, meaning]) => typeof meaning === "object" && meaning.default === true);
    return found === undefined ? {} : { standing: found[0] };
}

/** The settings the setup asks, each with what its values mean. */
function settingsOf(data: SystemData): GameSystem["settings"]
{
    // The versions first, as the setup asks them before what they may change; one alone is no choice, and no setting (VER-1).
    const versions = Object.keys(data.versions ?? {}).filter((key) => key !== "about").length < 2 ? [] : [[rulesetSetting, data.versions ?? {}] as const];
    return [...versions, ...Object.entries(data.settings ?? {})].map(([setting, values]) => ({
        name: setting,
        ...(typeof values.about === "string" ? { about: values.about } : {}),
        ...(typeof values.text === "number" ? { text: values.text } : {}),
        ...standingOf(values),
        values: Object.entries(values).flatMap(([value, meaning]) =>
            typeof meaning !== "object" ? [] : [{
                value,
                means: meaning.means,
                ...(meaning.player === undefined ? {} : { player: meaning.player }),
                without: meaning.without ?? [],
                engineSettings: meaning["engine-settings"] ?? {},
                asks: meaning.asks ?? [],
                ...(meaning.suggested === true ? { suggested: true as const } : {}),
            }]
        ),
    }));
}

/**
 * "counters.bulwark-dice: unknown key "Bulwark)", a formula with commas goes in quotes": the problems of a system's data, one after the other on
 * a line, each at its place.
 */
function issuesText(error: z.ZodError): string
{
    return error.issues.map((issue) => {
        const place = issue.path.map(String).join(".");
        const keys = issue.code === "unrecognized_keys" ? issue.keys : [];
        const quotes = keys.some((key) => /[()]/.test(key)) ? ": a formula with commas goes in quotes" : "";
        const vague = issue.message === "Invalid input" ? "not a value it takes, as system.yaml writes it" : issue.message;
        const message = keys.length > 0 ? `unknown ${keys.length === 1 ? "key" : "keys"} ${keys.map((key) => `"${key}"`).join(", ")}${quotes}` : vague;
        return place === "" ? `${message}.` : `${place}: ${message}.`;
    }).join(" ");
}

/** The progression as the system declares it (PRO-1–PRO-4, PRO-6). */
function progressionRule(data: NonNullable<SystemData["progression"]>): ProgressionRule
{
    const { skip, ...rule } = data;
    return { ...rule, skip: skip ?? [] };
}

/** The system's pages its cards link to, by each group's name as the sheet writes it, whatever case sheet-cards gives it; a group is checked before. */
function linkedPages(pages: Record<string, string>, sheet: SheetGroup[]): Record<string, string>
{
    return Object.fromEntries(Object.entries(pages).map(([group, page]) => [sheet.find((declared) => comparableText(declared.name) === comparableText(group))?.name ?? group, page]));
}

/** The groups of a system's sheet, each with its note and its icon; a note or an icon for a group the sheet does not have is refused. */
function sheetOf(data: SystemData): SheetGroup[]
{
    const groups = Object.entries(data.sheet ?? {});
    const notes = Object.entries(data["sheet-notes"] ?? {});
    const icons = Object.entries(data["sheet-icons"] ?? {});
    const byGroup = (pairs: [string, string][], group: string): string | undefined => pairs.find(([other]) => comparableText(other) === comparableText(group))?.[1];

    for (const [key, pairs] of [["sheet-notes", notes], ["sheet-icons", icons]] as const) {
        const stray = pairs.find(([group]) => !groups.some(([other]) => comparableText(other) === comparableText(group)));

        if (stray !== undefined) {
            throw new Error(`${key}.${stray[0]}: the sheet has no group ${stray[0]}; its groups are ${groups.map(([group]) => group).join(", ")}.`);
        }
    }

    return groups.map(([group, entries]) => {
        const note = byGroup(notes, group);
        const icon = byGroup(icons, group);
        return {
            name: group,
            entries: entries.map((entry) => {
                const [, field, optional, beside] = sheetEntryPattern.exec(entry) ?? [];
                return { field, optional: optional === "?", ...(beside === undefined ? {} : { beside }) };
            }),
            ...(note === undefined ? {} : { note }),
            ...(icon === undefined ? {} : { icon }),
        };
    });
}

/** A verb of the system as the dashboard reads it (D-514): with its sentences on someone, at a square and on oneself only when it lets the player choose. */
function sheetVerbOf(words: { label: string; title: string; says: string; "says-on"?: string; "says-at"?: string; "says-self"?: string; }): SheetVerb
{
    const choosing = words["says-on"] === undefined ? {} : { on: words["says-on"], at: words["says-at"], self: words["says-self"] };
    return { label: words.label, title: words.title, says: words.says, ...choosing };
}

/** How the system's map of a place counts, as the engine reads it (GRD-4): the square in metres. */
function gridOf(data: z.infer<typeof gridSchema>): GridRules
{
    const { square, size, footprints, leaving, difficult, ...rest } = data;
    // A game without difficult ground counts every square alike.
    return { ...rest, difficult: difficult ?? 1, square: readLength(square) ?? 0, ...(size === undefined ? {} : { size }), footprints: footprints ?? {}, ...(leaving === undefined ? {} : { leaving }) };
}

/** The kinds of square the system adds or redraws, as the engine reads them (GRD-7): a size in metres. */
function squareKindsOf(data: NonNullable<SystemData["square-kinds"]>): Record<string, SquareKind>
{
    return Object.fromEntries(
        Object.entries(data).map(([name, kind]) => [name, {
            ...(kind.like === undefined ? {} : { like: kind.like }),
            ...(kind.draw === undefined ? {} : { draw: kind.draw }),
            ...(kind.size === undefined ? {} : { size: { width: readLength(kind.size.width) ?? 0, length: readLength(kind.size.length) ?? 0 } }),
        }]),
    );
}

/** The system's travel as the engine reads it (TRV-1–TRV-3): speeds in metres an hour, factors as numbers. */
function travelOf(data: z.infer<typeof travelSchema>): Travel
{
    const paces = Object.fromEntries(Object.entries(data.paces ?? {}).map(([name, speed]) => [name, readSpeed(speed) ?? 0]));
    return {
        paces,
        pace: data.pace === undefined ? Object.keys(paces)[0] : sameName(Object.keys(paces), data.pace),
        hours: data.hours,
        rule: data.rule,
        beyond: data.beyond,
        terrain: Object.fromEntries(Object.entries(data.terrain ?? {}).map(([value, factor]) => [value, factorOf(factor)])),
        vehicles: Object.entries(data.vehicles ?? {}).flatMap(([field, values]) => [values].flat().map((value) => ({ field, value }))),
        kinds: Object.entries(data.kinds ?? {}).map(([name, kind]) => {
            const [field, value] = Object.entries(kind.vehicle ?? {})[0] ?? [];
            return {
                name,
                ...(field === undefined || value === undefined || kind.speed === undefined ? {} : { vehicle: { field, value, speed: kind.speed } }),
                hours: kind.hours,
                current: kind.current === undefined ? undefined : readSpeed(kind.current),
            };
        }),
    };
}

/** A factor of speed as a number: 1/2 is 0.5. */
function factorOf(factor: number | string): number
{
    if (typeof factor === "number") {
        return factor;
    }

    const [numerator, denominator] = factor.split("/").map(Number);
    return numerator / denominator;
}

/** The counters that come back with a rest (DAT-9): those with a refill, and those a recipe sets or regains. */
function usesOf(data: SystemData): string[]
{
    const names = [
        ...Object.entries(data.counters ?? {}).filter(([, limits]) => limits.refill !== undefined).map(([name]) => name),
        ...Object.values(data.recipes ?? {}).flatMap((recipe) => [...Object.keys(recipe.set ?? {}), ...Object.keys(recipe.regain ?? {})]),
    ];
    return names.filter((name, index) => names.findIndex((other) => comparableText(other) === comparableText(name)) === index);
}

/** The formulas of what a recipe brings back, by field, each read at its place (FOR-9). */
function amountsOf(amounts: Record<string, number | string>, place: string): Record<string, Formula>
{
    return Object.fromEntries(Object.entries(amounts).map(([field, amount]) => [field, formulaAt(amount, `${place}.${field}`)]));
}

/** A formula of a system's file, refused with the key it stands at (FOR-9). */
function formulaAt(written: number | string, place: string): Formula
{
    try {
        return formulaOf(written);
    } catch (error) {
        throw new Error(`${place}: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/** Whether the system has forms, and what one takes from a creature's page. */
function formsOf(forms: NonNullable<SystemData["down"]>["forms"]): Pick<Down, "forms" | "takes" | "best">
{
    return forms === undefined ? {} : forms === "carry" ? { forms } : { forms: "carry", takes: forms.takes, ...(forms.best === undefined ? {} : { best: forms.best }) };
}

/** When one is down as the system writes it: "hp 0" read as a field and a number. */
function downRule(at: string): Down
{
    const [field, value] = at.split(" ");
    return { field, value: Number(value) };
}

/** An hour as the schema took it, as 06:00, in minutes since midnight. */
function minuteOfDay(hour: string): number
{
    const [hours, minutes] = hour.split(":").map(Number);
    return (hours ?? 0) * 60 + (minutes ?? 0);
}
