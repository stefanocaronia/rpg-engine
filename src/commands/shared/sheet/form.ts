// A form taken from a creature's page (DIE-9), as a druid's beast: what the system says it takes, as the values of the effect that is the form
import { numberOf } from "../../../core/formula/index.ts";
import { comparableText, valueNamed } from "../../../core/text.ts";
import { formatCounter, readCounter } from "../../../counters/index.ts";
import { type Effect, readEffect } from "../../../effects/index.ts";
import { declaredKind, inheritedFields, isEmptyField, type Page, pageCalled, parsePageReference, textsIn, type World } from "../../../pages/index.ts";
import { effectiveFields, effectsOf, formField, withEffects } from "./effect-layer.ts";

/** Whether the system says what a form takes from a creature's page. */
export function takesForms(world: World): boolean
{
    return formField(world) !== undefined && world.system?.down?.takes !== undefined;
}

/** The creature a form is of, by its link or its name, in the campaign's language too; it throws for what is none. */
export function formCreature(world: World, given: string): Page
{
    const name = parsePageReference(given).name;
    const page = pageCalled(world, name, (one) => one.type === "creature");

    if (page?.type !== "creature") {
        throw new Error(`${name} is no creature: give the one whose form it is, such as creature=[[Wolf]], by the name find gives. Nothing changed.`);
    }

    return page;
}

/**
 * The values of a form of `creature` on `page`: the fields the system says it takes, its counter whole, and of the lists it takes the best of, the entries
 * that better `page` in that form.
 */
export function formValues(world: World, page: Page, creature: Page): [string, string][]
{
    const { takes = [], best = [] } = world.system?.down ?? {};
    const counter = formField(world) ?? "";
    // What the creature's page writes, and what the system works out of it where it writes none, as an armor class.
    const read = { ...effectiveFields(world, creature), ...inheritedFields(world, creature) };
    const [own, now] = [inheritedFields(world, page), effectiveFields(world, page)];
    const taken = takes.flatMap((field): [string, string][] => {
        const value = valueNamed(read, field);
        const isCounter = comparableText(field) === comparableText(counter);
        const max = isCounter ? readCounter(value)?.max : undefined;
        const text = max !== undefined ? String(formatCounter({ value: max, max })) : Array.isArray(value) ? listText(textsIn(value)) : String(value);
        // Brackets an effect's line cannot hold, as a fly speed's (hover), stay on the creature's page; what the page already is, as its size, needs no value.
        const held = [text, text.replace(/\s*\([^()]*\)$/, "")].find((one) => isHeld(field, one));
        const same = !isCounter && [own, now].every((fields) => String(valueNamed(fields, field)) === String(value));
        return isEmptyField(value) || held === undefined || same ? [] : [[field, held]];
    });

    if (!taken.some(([field, text]) => comparableText(field) === comparableText(counter) && readCounter(text)?.max !== undefined)) {
        throw new Error(`${creature.name} has no ${counter} with its maximum to take, such as ${counter}=11/11: write it on its page, or give the form's values one by one. Nothing changed.`);
    }

    return best.reduce((values, field) => {
        const before = textsIn(valueNamed(now, field));
        const better = textsIn(valueNamed(read, field)).reduce((kept, entry) => (betters(world, page, values, field, kept, entry) ? [...kept, entry] : kept), before);
        return better.length === before.length || !isHeld(field, listText(better)) ? values : [...values, [field, listText(better)] as [string, string]];
    }, taken);
}

/** The fields a form takes that the creature has not and the page has, but the lists, which features give too. */
export function formLacks(world: World, page: Page, creature: Page): string[]
{
    const [theirs, own] = [effectiveFields(world, creature), inheritedFields(world, page)];
    return (world.system?.down?.takes ?? []).filter((field) => declaredKind(world, field) !== "list" && isEmptyField(valueNamed(theirs, field)) && !isEmptyField(valueNamed(own, field)));
}

/** Whether an entry of a list, as Perception +3, raises a number of the page in this form and lowers none. */
function betters(world: World, page: Page, values: [string, string][], field: string, list: string[], entry: string): boolean
{
    const numbers = (entries: string[]): Map<string, number> => {
        const form: Effect = { name: "—", values: [...values, ...(entries.length === 0 ? [] : [[field, listText(entries)] as [string, string]])] };
        const fields = effectiveFields(world, withEffects(page, [...effectsOf(page), form]));
        return new Map(Object.entries(fields).flatMap(([name, value]) => (numberOf(value) === undefined ? [] : [[name, numberOf(value) as number]])));
    };

    const [without, having] = [numbers(list), numbers([...list, entry])];
    const steps = [...having].map(([name, value]) => value - (without.get(name) ?? value));
    return steps.some((step) => step > 0) && steps.every((step) => step >= 0);
}

/** A list as an effect's line writes it. */
export function listText(items: string[]): string
{
    return `[${items.map((item) => item.trim()).map((item) => (/[,[\]"'#]|: /.test(item) && !/^\[\[[^\]]+\]\]$/.test(item) ? JSON.stringify(item) : item)).join(", ")}]`;
}

/** Whether an effect's line keeps a value as it is. */
function isHeld(field: string, text: string): boolean
{
    const read = readEffect(`x (${field}: ${text})`);
    return !("problem" in read) && read.effect.values.length === 1 && read.effect.values[0][1] === text;
}
