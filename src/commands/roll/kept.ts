import type { Context } from "../../core/context.ts";
import { numberOf } from "../../core/formula/index.ts";
import { comparableText, valueNamed } from "../../core/text.ts";
import { readCounter } from "../../counters/index.ts";
import { declaredKind, findPage, type Page, type World, writePage } from "../../pages/index.ts";
import { campaignWorld, missingSystemHint } from "../shared/campaign/world.ts";
import { effectiveFields } from "../shared/sheet/effect-layer.ts";

/** A field that keeps rolls for later on a page (KEP-1): what keep writes to, or use takes from. */
interface KeptField
{
    world: World;
    page: Page;
    field: string;
    values: number[];
}

/** The field of who rolls that keep writes to (KEP-2): a page's, declared as kept rolls. */
export function keptField(root: string, context: Context, who: string | undefined, field: string): KeptField
{
    if (who === undefined) {
        throw new Error(`Give who rolls, whose ${field} keeps the dice, such as who Elara. Nothing rolled.`);
    }

    return keptOn(campaignWorld(root, context), who, field);
}

/** The kept roll that use names, such as portent=3, on who keeps it (KEP-3); refused, with the numbers the field holds, when it holds no such number. */
export function keptRoll(root: string, context: Context, holder: string | undefined, use: string): KeptField & { value: number; }
{
    const match = /^\s*([^=]+?)\s*=\s*([+-]?\d+)\s*$/.exec(use);

    if (match === null) {
        throw new Error(`Give use as the field and the kept number, such as ${keptExample(campaignWorld(root, context))}=3, not "${use}". Nothing rolled.`);
    }

    if (holder === undefined) {
        throw new Error(`Give who keeps the roll, with from or who, such as from Elara. Nothing rolled.`);
    }

    const world = campaignWorld(root, context);
    const kept = keptOn(world, holder, match[1]);
    const value = Number(match[2]);

    if (!kept.values.includes(value)) {
        throw new Error(`${kept.page.name} keeps no ${value} in ${kept.field}: it keeps ${kept.values.length === 0 ? "none" : kept.values.join(", ")}.${otherKeepers(world, kept, value)} Nothing rolled.`);
    }

    return { ...kept, value };
}

/** Writes the dice rolled in the field of kept rolls, in place of what it held (KEP-2), and says so. */
export function keepFaces(kept: KeptField, faces: number[]): string
{
    writePage(kept.world, kept.page.name, undefined, { set: { [kept.field]: faces } });
    return `${kept.page.name} keeps in ${kept.field}: ${faces.join(", ")}${kept.values.length === 0 ? "" : `, in place of ${kept.values.join(", ")}`}.`;
}

/** Takes the kept number used from its field (KEP-3), and says what is left. */
export function takeKept(kept: KeptField & { value: number; }): string
{
    const left = [...kept.values];
    left.splice(left.indexOf(kept.value), 1);
    writePage(kept.world, kept.page.name, undefined, left.length === 0 ? { unset: [kept.field] } : { set: { [kept.field]: left } });
    return `${kept.value} from ${kept.page.name}'s ${kept.field} took the place of the die; ${left.length === 0 ? "none is left" : `left: ${left.join(", ")}`}.`;
}

/**
 * A page's field of kept rolls, with the numbers it holds; refused for a copy in the scene, for a field the system does not declare as kept rolls, and for one
 * that holds something other than numbers.
 */
function keptOn(world: World, name: string, field: string): KeptField
{
    const page = findPage(world, name);

    if (page === undefined) {
        throw new Error(`There is no page named ${name} to keep rolls: kept rolls go on a character's page, not on a copy in the scene. Nothing rolled.`);
    }

    const written = Object.entries(effectiveFields(world, page)).find(([key]) => comparableText(key) === comparableText(field));

    if (declaredKind(world, field) !== "rolls") {
        throw new Error(`${notRollsText(world, field, written?.[1])} Nothing rolled.`);
    }

    const items = Array.isArray(written?.[1]) ? written[1] : written?.[1] === undefined ? [] : [written[1]];
    const wrong = items.find((item) => !Number.isFinite(numberOf(item)));

    if (wrong !== undefined) {
        throw new Error(`${field} on ${page.name} holds ${JSON.stringify(wrong)}, which is no roll: write its numbers only, such as ${field}=[14, 3]. Nothing rolled.`);
    }

    return { world, page, field: written?.[0] ?? field, values: items.map((item) => numberOf(item) as number) };
}

/** Why a field keeps no rolls: a counter or another field of the system is something else; a field of no system must first be declared as kept rolls (KEP-1). */
function notRollsText(world: World, field: string, value: unknown): string
{
    if (world.system === undefined) {
        return `${field} keeps no rolls, and the campaign has no installed game system to declare it in.${missingSystemHint(world)}`;
    }

    const kind = declaredKind(world, field) ?? (readCounter(value) === undefined ? undefined : "counter");
    return kind === undefined
        ? `${field} keeps no rolls: declare it so first, such as config, setting fields, value "${field}: rolls".`
        : `${field} is ${kind === "counter" ? "a counter" : `a field of kind ${kind}`}, not kept rolls: keep and use take a field declared as rolls${rollsExample(world)}.`;
}

/** ", such as omen": a field the system or the campaign declares as kept rolls; how to declare one when none is. */
function rollsExample(world: World): string
{
    const declared = declaredRolls(world);
    return declared === undefined ? ', which config declares, such as setting fields, value "luck: rolls"' : `, such as ${declared}`;
}

/** A field of kept rolls for an example: one the system or the campaign declares, else a neutral name (D-514). */
function keptExample(world: World): string
{
    return declaredRolls(world) ?? "omens";
}

function declaredRolls(world: World): string | undefined
{
    return Object.keys(world.system?.fields ?? {}).find((name) => declaredKind(world, name) === "rolls");
}

/** " Elara keeps 3, 4 in portent: give from Elara.": the characters whose field holds the number use asked for, when the page asked does not (KEP-3). */
function otherKeepers(world: World, kept: KeptField, value: number): string
{
    const others = world.pages.filter((page) => page !== kept.page && page.system === undefined).flatMap((page) => {
        const written = valueNamed(page.fields, kept.field);
        const values = (Array.isArray(written) ? written : written === undefined ? [] : [written]).map(numberOf).filter((number) => number !== undefined);
        return values.includes(value) ? [`${page.name} keeps ${values.join(", ")} in ${kept.field}: give from ${page.name}.`] : [];
    });
    return others.length === 0 ? "" : ` ${others.join(" ")}`;
}
