import { z } from "zod";
import { requireCampaign } from "../campaign/index.ts";
import { factorOf, numberOf } from "../core/formula/index.ts";
import { appendLogEntry } from "../core/log.ts";
import { defineCommand } from "../core/registry.ts";
import { comparableText, sameName, sameWord, valueNamed } from "../core/text.ts";
import { readCounter } from "../counters/index.ts";
import { type Effect, type EffectEnd, effectNamed, formatEffect, formatEnd, isSceneDuration, readEffect, readRounds, withEffect } from "../effects/index.ts";
import { concernsPlayer, declaredKind, environmentAt, isDeclaredUncounted, isKind, isNeverInherited, isStandardField, type Page, parsePageReference, readFieldValue, textsIn, type World } from "../pages/index.ts";
import type { Scene } from "../scene/index.ts";
import type { GameSystem } from "../systems/index.ts";
import { addDuration, formatGameDate, readDuration } from "../time/index.ts";
import { houseRules, ruleBlock, ruleTitled } from "./shared/books/rules.ts";
import { campaignSystem, campaignWorld, missingSystemHint, occasionsOf } from "./shared/campaign/world.ts";
import { fieldValues } from "./shared/inputs.ts";
import { allSaid, packagesEffectAdded } from "./shared/packages/hooks.ts";
import { checkEffectsReadable, type EffectHolder, endEffects, keptBy, saveEffects, systemNamed } from "./shared/scene/effects.ts";
import { stillToCome } from "./shared/scene/foes.ts";
import { keepingConditionNote, secondKeptNote } from "./shared/scene/reminders.ts";
import { checkNotSystemPage, pageOrCopy, readOpenScene } from "./shared/scene/scene.ts";
import { effectGiving, effectiveFields, effectsOf, formField, formOf, isForm, valuesChanged, withEffects } from "./shared/sheet/effect-layer.ts";
import { formCreature, formLacks, formValues, listText, takesForms } from "./shared/sheet/form.ts";
import { isUse } from "./shared/sheet/system-fields.ts";
import { aloneNote, computedField, counterLimits, directBonuses, itemSource, maximumSources } from "./shared/sheet/worked-out.ts";
import { newDatedLogEntry, presentDate } from "./shared/time/time.ts";
import { burning, burnOne } from "./shared/time/upkeep.ts";

const actions = ["add", "end"] as const;

/** What effect did: on whom, which effect, and what changed, with what the master should know. */
interface EffectResult
{
    action: (typeof actions)[number];
    page?: string;
    effect?: string;
    end?: string;
    values: string[];
    /** For end with by: the effects that someone kept alive, as they ended. */
    ended: string[];
    notes: string[];
}

export const effect = defineCommand({
    name: "effect",
    description: "Put a condition or an effect on a character, a place or a copy in the open scene, or end one: frightened, prone, a spell, a form. "
        + "On a place, such as rain or magical darkness, it holds for all inside by its name, and its values are the place's own. "
        + "Beyond the values it gives, what it does in play is yours to rule. It ends by itself, and advance or scene says so; end takes it away sooner. "
        + 'Example: action add, page Ennio, name "Protezione", for 10m, by [[Lena]], set {{bonus}}=2.',
    group: "game",
    allOrNothing: true,
    playOnly: true,
    positionals: ["action", "page", "name"],
    input: z.object({
        action: z.enum(actions).describe("add or end"),
        page: z.string().optional().describe("who has it: a page, or a copy in the open scene such as Annegato 2"),
        name: z.string().optional().describe("the effect's name, such as Benedizione; a condition of the game system by its name there, such as Frightened, or by the system's word for it in the campaign's language, such as Spaventato"),
        for: z.string().optional().describe(
            "add: how long it lasts: 10m, 1h, 1d 6h; in a scene with turns, rounds from the current turn, such as 1 round; scene, until it ends; or an occasion of the game system its recipe brings, such as {{rest}}. "
                + "Left out, until it is ended: so for one that ends with something in the story, such as breathing clean air; end it then",
        ),
        until: z.string().optional().describe("add, in a scene with turns: whose next turn ends it when it starts, such as Ennio, instead of for"),
        by: z.string().optional().describe("add: who keeps it alive, if someone must (concentration), such as [[Lena]]; end: take away every effect they keep, on everyone"),
        set: fieldValues.optional().describe(
            "add: the values it gives while it lasts, field=value, repeatable, such as speed=20; for a field the game system declares a bonus, what it adds, such as {{bonus}}=2. "
                + "Where the game has forms, a creature's: creature=[[Wolf]] gives what its page has. What must outlive it, such as hit points it adds, change on the page instead",
        ),
        why: z.string().optional().describe("what caused it, or ended it"),
    }),

    run(input, context): EffectResult
    {
        const root = requireCampaign(context.folder);
        const world = campaignWorld(root, context);
        const open = readOpenScene(root);
        const why = input.why?.trim() === "" ? undefined : input.why;

        if (input.action === "end" && input.by !== undefined && input.page === undefined && input.name === undefined) {
            const keeper = parsePageReference(input.by).name;
            const ended = endEffects(root, context, world, open.scene, (effect) => keptBy(effect, keeper), why ?? `${keeper} stopped keeping them`);

            if (ended.length === 0) {
                throw new Error(`${keeper} keeps no effect alive.`);
            }

            return { action: "end", values: [], ended, notes: [] };
        }

        if (input.page === undefined || input.name === undefined || input.name.trim() === "") {
            throw new Error(`Give the page and the effect's name, such as page Ennio, name Benedizione${input.action === "end" ? "; or only by, to end every effect someone keeps alive" : ""}.`);
        }

        const found = pageOrCopy(world, open, input.page, (page) => `effects are on the whole page, such as page ${page}`);

        // An effect goes on one thing, never on a kind counted in stacks (STK-5).
        if (found.copy === undefined && isKind(world, found.page)) {
            const kind = found.page.name;
            throw new Error(
                `${kind} is a kind, counted in stacks: an effect goes on one thing, an item of the campaign derived from it. Take one from its stack, change <who has it>, ${kind}, spend 1; `
                    + `create it, write "<name>", type item, set item=[[${kind}]]; then move, page "<name>", to <who has it>. What lasts a short while on a few pieces, as a poison's `
                    + `minute on some arrows, is an effect on who holds them. Nothing changed.`,
            );
        }

        checkNotSystemPage(world, open, found.page);
        const holder: EffectHolder = { page: found.page, copy: found.copy !== undefined };
        checkEffectsReadable(holder.page);
        const current = effectsOf(holder.page);
        const visibility = !holder.copy && concernsPlayer(world, holder.page) ? "public" : "hidden";

        if (input.action === "end") {
            if (input.for !== undefined || input.until !== undefined || input.set !== undefined || input.by !== undefined) {
                throw new Error("end takes the page and the effect's name, or by alone: nothing else.");
            }

            const ended = effectNamed(current, input.name, world.words);

            if (ended === undefined) {
                const held = current.length === 0 ? `${holder.page.name} has no effects.` : `Its effects: ${current.map((effect) => effect.name).join(", ")}.`;
                throw new Error(`${holder.page.name} has no effect named ${input.name.trim()}. ${held}`);
            }

            const remaining = current.filter((effect) => effect !== ended);
            const values = valuesChanged(world, holder.page, withEffects(holder.page, remaining), ended);
            saveEffects(root, context, world, holder, remaining);
            appendLogEntry(root, newDatedLogEntry(root, context, "effect-ended", visibility, { page: holder.page.name, copy: holder.copy ? true : undefined, effect: ended.name, why }));
            return { action: "end", page: holder.page.name, effect: ended.name, values, ended: [], notes: [] };
        }

        const name = input.name.trim();

        // An end first: "until day 1, 18:10" in parentheses is no value.
        if (/\buntil\b/i.test(name)) {
            throw new Error(`The name ${name} has "until" in it: give the end with for or until, not in the name.`);
        }

        const inName = /\(([^()]*:[^()]*)\)/.exec(name);

        if (inName !== null) {
            const values = inName[1].split(",").map((value) => value.trim().replace(/\s*:\s*/, "="));
            throw new Error(`Give the values with set, not in the name, such as name ${name.replace(/\s*\(.*$/, "")}, set ${values.join(", set ")}.`);
        }

        const { values, creature } = readValues(world, holder.page, input.set);
        checkPlaceValues(world, holder, values);
        const keeper = input.by === undefined ? undefined : keeperLink(world, open.scene, input.by);
        const system = campaignSystem(root, context);
        const words = world.words;
        checkNotCounter(world, system, holder.page, name);
        checkNotImmune(world, system, holder.page, name, words);
        // Something that burns, as a torch, spends one of what the holder carries and lasts as long as it burns, unless told otherwise (UPK-3).
        const lit = holder.copy ? undefined : burning(system, world, holder.page, name);
        const lasting = input.for ?? (input.until === undefined ? lit?.lasts : undefined);
        const added: Effect = { name, ...(keeper === undefined ? {} : { by: keeper }), values, ...withEnd(root, open.scene, lasting, input.until, system, inScene(open.scene, holder), missingSystemHint(world)) };
        checkLine(added);
        const replaced = effectNamed(current, name, words);
        const effects = withEffect(current, added, words);
        const changed = valuesChanged(world, holder.page, withEffects(holder.page, effects), added);
        // What the condition may break that the holder keeps alive, and what the keeper already keeps, read before the effect is written (EFF-14).
        const keeping = [keepingConditionNote(world, open.scene, system, holder.page.name, name, words), secondKeptNote(world, open.scene, system, added)].filter((note) => note !== "");
        const notes = [...addNotes(world, holder.page, current, added, open.scene, system, creature), ...conditionNote(root, system, name, words), ...roundsNote(input.for, added.end, system), ...keeping];
        saveEffects(root, context, world, holder, effects);
        appendLogEntry(root, newDatedLogEntry(root, context, "effect-added", visibility, { page: holder.page.name, copy: holder.copy ? true : undefined, effect: formatEffect(added), why }));
        const burnt = lit === undefined ? [] : [burnOne(root, context, holder.page.name, lit.kind)].filter((note) => note !== "");
        // One dying made stable, as by a companion's Medicine: its death saves end (DIE-6).
        const stable = holder.copy ? [] : allSaid(packagesEffectAdded(root, context, { page: holder.page.name, effect: name }));
        const instead = [...(replaced === undefined ? [] : [`It takes the place of ${formatEffect(replaced)}.`]), ...burnt, ...stable];
        return { action: "add", page: holder.page.name, effect: added.name, end: added.end === undefined ? undefined : formatEnd(added.end), values: changed, ended: [], notes: [...instead, ...notes] };
    },

    format(result)
    {
        const values = result.values.length === 0 ? "" : `; ${result.values.join(", ")}`;

        if (result.action === "end") {
            return result.effect === undefined ? `Ended: ${result.ended.join(" · ")}.` : `${result.page}: ${result.effect} ended${values}.`;
        }

        const line = `${result.page}: ${result.effect}${result.end === undefined ? ", until it is ended" : ` until ${result.end}`}${values}.`;
        // A note of several lines, such as the text of a condition, goes on lines of its own.
        const short = result.notes.filter((note) => !note.includes("\n"));
        const long = result.notes.filter((note) => note.includes("\n"));
        return [[line, ...short].join(" "), ...long].join("\n\n");
    },
});

/**
 * An effect on a place holds for all inside by its name and its end; its values are the place's own (ENV-3, D-157). One named as an entry of the environment
 * that holds there would seem to change it, and would not: refused.
 */
function checkPlaceValues(world: World, holder: EffectHolder, values: [string, string][]): void
{
    if (holder.copy || holder.page.type !== "place") {
        return;
    }

    const entries = environmentAt(world, holder.page);
    const clash = values.find(([field]) => entries.some(({ entry }) => comparableText(entry.name) === comparableText(field)));

    if (clash !== undefined) {
        const where = entries.find(({ entry }) => comparableText(entry.name) === comparableText(clash[0]))?.place.name ?? holder.page.name;
        throw new Error(
            `${clash[0]} is in the environment of ${where}: an effect on a place holds for all inside by its name and end, and its values are the place's own. Leave ${clash[0]} out and let the name say it, such as Magical darkness.`,
        );
    }
}

/**
 * An effect never bears the name of a counter of the game system, such as exhaustion: the counter is kept on the page, with change (DAT-6); nor its word in the
 * campaign's language, Indebolimento, or the name with its level, exhaustion 2 (T-675). The word of a use, as Forma Selvatica for wild-shape, is free: it is
 * what the effect it pays for is called.
 */
function checkNotCounter(world: World, system: GameSystem | undefined, page: Page, name: string): void
{
    const plain = name.replace(/\s+\d+$/, "");
    const counters = Object.entries(system?.fields ?? {}).filter(([, kind]) => kind === "counter").map(([field]) => field);
    const field = sameName(counters, plain) ?? systemNamed(counters.filter((counter) => !isUse(world, counter)), plain, world.words);

    if (system !== undefined && field !== undefined) {
        const called = comparableText(field) === comparableText(plain) ? `${field} is` : `${plain} is ${field},`;
        throw new Error(`${called} a counter of the system ${system.name}, kept on the page: change it, such as page ${page.name}, field ${field}, by 1. Nothing changed.`);
    }
}

/**
 * Refuses a condition of the system that the page's list of immunities names, as poisoned on a zombie (D-454, EFF-17); before anything is written. Either may be
 * in the campaign's language, Avvelenato for Poisoned (D-403).
 */
function checkNotImmune(world: World, system: GameSystem | undefined, page: Page, name: string, words: Record<string, string> | undefined): void
{
    const condition = systemNamed(system?.conditions ?? [], name, words);
    const list = system?.immune;
    const immune = condition !== undefined && list !== undefined && textsIn(valueNamed(effectiveFields(world, page), list)).some((item) => systemNamed([condition], item, words) !== undefined);

    if (immune) {
        throw new Error(`${page.name} is immune to ${condition}, in its ${list}: it does not take it. Nothing changed.`);
    }
}

/** Whether the holder of an effect is in the open scene: a copy in it, or a character it is with. */
function inScene(scene: Scene | undefined, holder: EffectHolder): boolean
{
    return scene !== undefined && (holder.copy || scene.with.some((link) => comparableText(parsePageReference(link).name) === comparableText(holder.page.name)));
}

/**
 * When the effect ends (EFF-4): a duration in game time from now; rounds from the current turn, or the next turn of someone, in a scene with turns;
 * the end of the scene; an occasion of the game system; or nothing. `member` says whether its holder is in the open scene, and `hint` what a missing
 * game system means, for a duration that does not read.
 */
function withEnd(
    root: string,
    scene: Scene | undefined,
    duration: string | undefined,
    until: string | undefined,
    system: GameSystem | undefined,
    member: boolean,
    hint: string,
): { end?: EffectEnd; }
{
    if (duration !== undefined && until !== undefined) {
        throw new Error("Give for or until, not both.");
    }

    if (until !== undefined) {
        return { end: untilTurn(scene, until) };
    }

    if (duration === undefined || duration.trim() === "") {
        return {};
    }

    if (isSceneDuration(duration)) {
        if (scene === undefined) {
            throw new Error("No scene is open: an effect that lasts the scene needs one. Open it with scene open, or give a duration such as 10m.");
        }

        return { end: { scene: true } };
    }

    const rounds = readRounds(duration);

    if (rounds !== undefined) {
        const turns = sceneTurns(scene);
        return { end: { round: turns.round + rounds, turn: turns.turn } };
    }

    const occasion = occasionsOf(system).find((candidate) => comparableText(candidate) === comparableText(duration.trim()));

    if (occasion !== undefined) {
        return { end: { occasion } };
    }

    const minutes = readDuration(duration);

    if (minutes === undefined) {
        const occasions = occasionsOf(system);
        const named = occasions.length === 0 ? "" : `, or an occasion of the system ${system?.name ?? ""}: ${occasions.join(", ")}`;
        throw new Error(`"${duration}" is not a duration: write it as 10m, 1h or 1d 6h, as rounds such as 1 round or 10 rounds, or scene${named}.${hint}`);
    }

    // In a scene with turns, time does not pass with the rounds: a duration of up to a minute, on someone in the scene, becomes rounds as long as the system's
    // round; a longer one stays in game time and outlasts the scene (DAT-7).
    if (member && minutes <= 1 && scene?.order !== undefined && system?.roundSeconds !== undefined) {
        const turns = sceneTurns(scene);
        return { end: { round: turns.round + Math.ceil((minutes * 60) / system.roundSeconds), turn: turns.turn } };
    }

    const now = presentDate(root);

    if (now === undefined) {
        throw new Error('The game has no date yet, so a duration in time cannot end: set the date with advance to, such as "day 1, 18:00", or count the effect in rounds.');
    }

    return { end: { date: formatGameDate(addDuration(now, minutes)) } };
}

/** The start of someone's next turn: in this round, if their turn is still to come, else in the next (EFF-4); who acted in it is done (SCN-6, T-564). */
function untilTurn(scene: Scene | undefined, name: string): EffectEnd
{
    const turns = sceneTurns(scene);
    const who = sameName(turns.order, parsePageReference(name).name);

    if (who === undefined) {
        throw new Error(`${name} takes no turn in this scene. The order: ${turns.order.join(", ")}.`);
    }

    const later = scene !== undefined && stillToCome(scene).includes(who);
    return { round: later ? turns.round : turns.round + 1, turn: who };
}

/** The order, round and turn of the open scene; refused, with how to set them, when it has none. */
function sceneTurns(scene: Scene | undefined): { order: string[]; round: number; turn: string; }
{
    if (scene?.order === undefined || scene.turn === undefined) {
        throw new Error(`Rounds are counted in a scene with turns: ${scene === undefined ? "open one with scene open, then set the order" : "set the order with scene order"}, or give a duration in time, such as 1m.`);
    }

    return { order: scene.order, round: scene.round ?? 1, turn: scene.turn };
}

/** Who keeps the effect alive, as the line writes it: a link to a page, or the name of a copy in the open scene (D-138). */
function keeperLink(world: World, scene: Scene | undefined, name: string): string
{
    const found = pageOrCopy(world, { scene }, name, (page) => `who keeps an effect alive is a whole page, such as ${page}`);
    return found.copy ?? `[[${found.page.name}]]`;
}

/**
 * The values an effect gives (EFF-3, EFF-4): counters and free fields, never a fixed field or a relation; one value for each field; a counter stays a counter.
 * As text, the way the line writes them. Where the system says what a form takes, `creature` stands for all of it, but what is given beside it (DIE-9).
 */
function readValues(world: World, page: Page, set: string[] | Record<string, unknown> | undefined): { values: [string, string][]; creature?: Page; }
{
    const asked = Array.isArray(set)
        ? set.map((assignment): [string, unknown] => {
            const separator = assignment.indexOf("=");

            if (separator <= 0 || assignment.slice(separator + 1).trim() === "") {
                throw new Error(`Write a value as field=value, such as speed=20, not "${assignment}".`);
            }

            return [assignment.slice(0, separator).trim(), assignment.slice(separator + 1).trim()];
        })
        : Object.entries(set ?? {});
    const fields = effectiveFields(world, page);
    const named = takesForms(world) ? asked.find(([field]) => comparableText(field) === "creature") : undefined;
    const creature = named === undefined ? undefined : formCreature(world, String(named[1]));
    const taken = creature === undefined ? [] : formValues(world, page, creature).filter(([field]) => !asked.some(([other]) => comparableText(other) === comparableText(field)));
    const pairs: [string, unknown][] = [...taken, ...asked.filter((pair) => pair !== named)];
    // A form gives its own maximum and what the system works out, as a beast's hit points and armor class (DIE-8).
    const form = isForm(world, pairs.map(([field, value]): [string, string] => [field, String(value)]));

    const values = pairs.map(([field, value], index): [string, string] => {
        if (isStandardField(page.type, field) || isNeverInherited(field) || comparableText(field) === "by") {
            throw new Error(`An effect gives values to counters and free fields, such as speed=20, not to ${field}.`);
        }

        if (pairs.findIndex(([other]) => comparableText(other) === comparableText(field)) !== index) {
            throw new Error(`${field} is given twice: give each value once.`);
        }

        if (value === null || value === undefined || String(value).trim() === "") {
            throw new Error(`Give ${field} a value, such as ${field}=15.`);
        }

        if (Array.isArray(value) || typeof value === "object") {
            checkFieldKnown(world, page, fields, field, Array.isArray(value));

            if (!Array.isArray(value) || (declaredKind(world, field) !== "list" && !Array.isArray(valueNamed(fields, field)))) {
                throw new Error(`Give ${field} one value, such as ${field}=15: it is no list.`);
            }
        }

        const text = Array.isArray(value) ? listText(value.map(String)) : String(value).trim();
        checkValue(world, page, fields, field, text, form);
        checkFieldKnown(world, page, fields, field, text.startsWith("["));
        return [field, text];
    });
    return { values, ...(creature === undefined ? {} : { creature }) };
}

/**
 * On a character or a creature of a system that declares bonuses, a value for a field neither the page nor the system has changes nothing: refused, with the
 * fields an effect adds to (D-518). A place, and a game without bonuses, keep any value.
 */
function checkFieldKnown(world: World, page: Page, fields: Record<string, unknown>, field: string, listed = false): void
{
    const system = world.system;
    const bonuses = Object.keys(system?.fields ?? {}).filter((name) => declaredKind(world, name) === "bonus");
    const known = declaredKind(world, field) !== undefined || valueNamed(fields, field) !== undefined || computedField(world, field, fields) !== undefined;

    if (system !== undefined && bonuses.length > 0 && (page.type === "character" || page.type === "creature") && !known) {
        const near = fieldsNamed(system.fields, field).filter((name) => (listed ? declaredKind(world, name) === "list" : declaredKind(world, name) !== "bonus"));
        throw new Error(
            `${field} is no field of ${page.name} nor of the system ${system.name}, so the effect would change nothing.${near.length === 0 ? "" : ` Give ${near.join(" or ")} instead.`} The fields an effect adds to in ${system.name}: ${
                bonuses.join(", ")
            }. `
                + "A field of the story alone goes on the page first, with write. Nothing changed.",
        );
    }
}

/** The fields whose names hold all the words of this one, in the plural or not, as damage-resistances for resistances (T-687); none for more than three. */
function fieldsNamed(fields: Record<string, unknown>, field: string): string[]
{
    const words = (name: string): string[] => comparableText(name).split(/[\s-]+/).map((word) => word.replace(/s$/, ""));
    const wanted = words(field);
    const found = Object.keys(fields).filter((name) => wanted.every((word) => words(name).includes(word)));
    return found.length > 3 ? [] : found;
}

/** A value reads as a page would hold it, and a field the page reads as a counter gets a counter: the value it reads, not a bonus. */
function checkValue(world: World, page: Page, fields: Record<string, unknown>, field: string, text: string, form: boolean): void
{
    let value: unknown;

    try {
        value = readFieldValue(text);
    } catch (error) {
        throw new Error(`${error instanceof Error ? error.message : String(error)} Nothing changed.`);
    }

    const current = valueNamed(fields, field);
    const computed = form ? undefined : computedField(world, field, fields);

    // An effect changes what a computed field comes from, never the field (FOR-7, D-200).
    // What the tables of a character's classes give comes from its lists alone, which no effect gives (PRO-2).
    if (computed !== undefined && computed.from.length > 0 && computed.from.every((name) => declaredKind(world, name) === "list" || computedField(world, name, fields) !== undefined)) {
        throw new Error(`${computed.name} on ${page.name} is what its ${computed.from.join(" and ")} give, from the tables of their pages: an effect cannot change it. Nothing changed.`);
    }

    if (computed !== undefined && computed.from.length === 0) {
        throw new Error(`${computed.name} on ${page.name} is ${String(computed.value)}, a fixed value of the game data (system ${world.system?.name ?? ""} or campaign.yaml): an effect cannot change it. Nothing changed.`);
    }

    // What an item of a list gives, as a shield's armor-class-bonus, changes with an effect on the item, through what its formula reads of it (PRO-5).
    const source = computed === undefined || directBonuses(world, computed).length > 0 ? undefined : itemSource(world, fields, computed.name);

    if (computed !== undefined && source !== undefined) {
        const through = source.own.length === 0 ? "" : `, through ${source.own.join(" or ")}, such as effect add, page ${source.item}, set ${source.own[0]}=1`;
        throw new Error(`${computed.name} on ${page.name} is what ${source.item} in its ${source.list} gives, by the formula of its page: an effect on ${source.item} changes it${through}. Nothing changed.`);
    }

    if (computed !== undefined) {
        // A bonus field of the page first, which is what an effect is for; else a field the page writes.
        const from = [...directBonuses(world, computed), ...computed.from.filter((name) => computedField(world, name, fields) === undefined)];
        throw new Error(
            `${computed.name} on ${page.name} is worked out by the system ${world.system?.name ?? ""} from ${computed.from.join(", ")}: give the effect one of the fields it comes from instead, such as ${from[0] ?? computed.from[0]}${
                aloneNote(world, computed.name, directBonuses(world, computed))
            }. Nothing changed.`,
        );
    }

    // A factor is what the effect multiplies by: 2, 0.5, 1/2 or ½ (FOR-5).
    if (declaredKind(world, field) === "factor" && factorOf(text) === undefined) {
        throw new Error(`${field} on ${page.name} is a factor: give what the effect multiplies by, such as ${field}=2 or ${field}=1/2, not "${text}". Nothing changed.`);
    }

    // A bonus is what the effect adds, with its sign or without (FOR-5).
    if (declaredKind(world, field) === "bonus" && numberOf(text) === undefined) {
        throw new Error(`${field} on ${page.name} is a bonus: give what the effect adds, such as ${field}=1, not "${text}". Nothing changed.`);
    }

    // A field the game system declares as a number takes a number; a counter stays a counter (SYS-8, EFF-3).
    if (["number", "at-least", "modifier"].includes(declaredKind(world, field) ?? "") && typeof value !== "number" && !(declaredKind(world, field) === "modifier" && numberOf(text) !== undefined)) {
        throw new Error(`${field} on ${page.name} is a number, ${String(current ?? "none")}: give the value it reads while the effect lasts, such as ${field}=${exampleValue(current, text)}, not "${text}". Nothing changed.`);
    }

    // The maximum of a counter the system works out comes from what the formula reads, as hp from hp-base (FOR-6, FOR-7).
    const limits = form || readCounter(value)?.max === undefined ? {} : counterLimits(world, fields, field);

    if (limits.max !== undefined && readCounter(value)?.max !== limits.max) {
        const from = maximumSources(world, field, fields);
        throw new Error(
            `The maximum of ${field} on ${page.name} is worked out by the system ${world.system?.name ?? ""}: ${limits.max}, from ${from.join(", ")}. Give the effect the current value alone, such as ${field}=${
                readCounter(value)?.value ?? 0
            }, or one of those fields, such as ${from[0] ?? field}. Nothing changed.`,
        );
    }

    // A current above the maximum would read as the maximum: the maximum comes from what it is made of (FOR-6).
    const above = !form && readCounter(value)?.max === undefined ? counterLimits(world, fields, field).max : undefined;
    const given = readCounter(value)?.value;

    if (above !== undefined && given !== undefined && given > above) {
        // An effect gives no list, such as the classes (PRO-2).
        const from = maximumSources(world, field, fields).filter((name) => declaredKind(world, name) !== "list");

        if (from.length === 0) {
            throw new Error(`${field}=${given} on ${page.name} is above its maximum, ${above}, which the system ${world.system?.name ?? ""} works out from what the character's lists give: an effect cannot raise it. Nothing changed.`);
        }

        throw new Error(
            `${field}=${given} on ${page.name} is above its maximum, ${above}, which the system ${world.system?.name ?? ""} works out from ${
                from.join(", ")
            }: to raise the maximum while the effect lasts, give the effect one of those, such as ${from[0] ?? field}. Nothing changed.`,
        );
    }

    if (!isDeclaredUncounted(world, field) && readCounter(current) !== undefined && readCounter(value) === undefined) {
        throw new Error(`${field} on ${page.name} is a counter, ${String(current)}: give the value it reads while the effect lasts, such as ${field}=${exampleValue(current, text)}, not "${text}". Nothing changed.`);
    }
}

/** The effect must read back from its line as it is. */
function checkLine(added: Effect): void
{
    const read = readEffect(formatEffect(added));

    if ("problem" in read) {
        throw new Error(`${read.problem} Nothing changed.`);
    }

    if (JSON.stringify(read.effect) !== JSON.stringify(added)) {
        throw new Error(`"${formatEffect(added)}" would not read back as written: give values without commas. Nothing changed.`);
    }
}

/**
 * What the master should know about an effect just added: a current/max counter in it changes there and is lost at its end; a value it gives over another
 * effect's; a duration in time in a scene whose turns do not move time (EFF-3, EFF-4).
 */
function addNotes(world: World, page: Page, current: Effect[], added: Effect, scene: Scene | undefined, system: GameSystem | undefined, creature?: Page): string[]
{
    const others = withEffects(page, current.filter((effect) => !sameWord(effect.name, added.name, world.words)));
    const fields = effectiveFields(world, others);
    const read = (field: string): string => String(valueNamed(fields, field) ?? "none");
    const counters = added.values.filter(([field, value]) => !isDeclaredUncounted(world, field) && readCounter(value)?.max !== undefined).map(([field]) => field);
    // A form goes over another whole, said once.
    const form = isForm(world, added.values);
    const before = form ? formOf(world, others) : undefined;
    // A bonus field adds up the effects that give it, so none goes over another (FOR-5).
    const over = added.values.filter(([field]) => declaredKind(world, field) !== "bonus").flatMap(([field]) => {
        const other = effectGiving(others, field);
        return other === undefined || (form && isForm(world, other.values)) ? [] : [`${field} goes over ${other.name} (${field} ${read(field)})`];
    });
    // With a round, a short duration became rounds and a long one outlasts the scene on purpose (DAT-7): only a system without one needs the warning.
    const timed = scene?.order !== undefined && added.end !== undefined && "date" in added.end && system?.roundSeconds === undefined;
    return [
        form ? formNote(world, page, fields, added, creature) : "",
        before === undefined ? "" : `${before.name}, the form before, is still on ${page.name}: end it if this one takes its place.`,
        added.values.length === 0 ? formMissingNote(world, page, added.name) : "",
        counters.length === 0 || form
            ? ""
            : `${counters.join(", ")} change${counters.length === 1 ? "s" : ""} on ${added.name} while it lasts, and at its end ${page.name} reads ${
                counters.map((field) => `${field} ${read(field)}`).join(", ")
            } again: what must outlive it goes on the page, with change.`,
        over.length === 0 ? "" : `Its ${over.join(", ")}: write the value both give together.`,
        timed ? "The scene counts turns, and time does not pass with them: if it should end during the turns, give it in rounds." : "",
    ].filter((note) => note !== "");
}

/**
 * "Forma d'orso is a form: …" (DIE-8): its counter holds in place of the page's, and at 0 change ends it; with what raises the page's own maximum for a while
 * instead, as Aid does, which a master may have meant.
 */
function formNote(world: World, page: Page, fields: Record<string, unknown>, added: Effect, creature: Page | undefined): string
{
    const field = formField(world) ?? "";
    const from = maximumSources(world, field, fields).filter((name) => declaredKind(world, name) !== "list");
    const instead = creature !== undefined
        ? ` Its attacks and traits are on its page: show ${creature.name}.${lackedNote(world, page, creature)}`
        : from.length === 0
        ? ""
        : ` To raise ${page.name}'s own maximum for a while instead, give the effect ${from[0]} in place of ${field}.`;
    return `${added.name} is a form: its ${field} holds in place of ${page.name}'s own while it lasts; at 0 it ends, and what goes past comes off ${page.name}'s own ${field}.${instead}`;
}

/** What the creature has not and the page has, as a sense: no effect takes a value away, so the master says whether it holds (DIE-9). */
function lackedNote(world: World, page: Page, creature: Page): string
{
    const lacked = formLacks(world, page, creature);
    return lacked.length === 0 ? "" : ` ${creature.name} has no ${lacked.join(", ")}: ${page.name}'s own still reads on the sheet, and holds in this form only if the rule says so.`;
}

/** An effect that gives nothing and is called as a creature, on a character of a game with forms: most likely its form, and how to give it (DIE-9). */
function formMissingNote(world: World, page: Page, name: string): string
{
    const creature = page.type === "character" && takesForms(world) ? pageNamedAs(world, name) : undefined;
    return creature === undefined
        ? ""
        : `${creature.name} is a creature: if ${page.name} takes its form, add it again with set creature=[[${creature.name}]], which gives its ${
            (world.system?.down?.takes ?? []).slice(0, 2).join(", ")
        } and the rest; now ${page.name} keeps its own.`;
}

/** The creature with this name, in the campaign's language too; undefined for none, or for more than one. */
function pageNamedAs(world: World, name: string): Page | undefined
{
    try {
        return formCreature(world, name);
    } catch {
        return undefined;
    }
}

/**
 * The text of a condition of the game system, when the effect bears its name (DAT-6): who believes they know a rule does not look it up. A house rule
 * on it comes first, with the precedents on it. A name in the campaign's language says the system's beside it, Prone (Prono) (D-403).
 */
function conditionNote(root: string, system: GameSystem | undefined, name: string, words: Record<string, string> | undefined): string[]
{
    const condition = system === undefined ? undefined : systemNamed(system.conditions, name, words);

    if (system === undefined || condition === undefined) {
        return [];
    }

    const rule = ruleTitled(root, system, condition);

    if (rule === undefined) {
        return [];
    }

    const source = rule.source === houseRules ? ", by a house rule of the campaign" : "";
    const written = sameName([condition], name) === undefined ? ` (${name.trim()})` : "";
    return [`${condition}${written} is a condition of the system ${system.name}${source}:\n${ruleBlock(rule)}`];
}

/** "1m is 10 rounds of 6 seconds.": a duration in time that became rounds, in a scene with turns (DAT-7). */
function roundsNote(duration: string | undefined, end: EffectEnd | undefined, system: GameSystem | undefined): string[]
{
    const minutes = duration === undefined ? undefined : readDuration(duration);

    if (minutes === undefined || end === undefined || !("round" in end) || system?.roundSeconds === undefined) {
        return [];
    }

    const rounds = Math.ceil((minutes * 60) / system.roundSeconds);
    return [`${duration?.trim() ?? ""} is ${rounds} ${rounds === 1 ? "round" : "rounds"} of ${system.roundSeconds} seconds.`];
}

/** The value an effect would give, such as 18 for "+2" on ac 16; 16 when the change is not a number added to one. */
function exampleValue(current: unknown, text: string): number
{
    return typeof current === "number" && /^[+-]\d+$/.test(text.trim()) ? current + Number(text.trim()) : 16;
}
