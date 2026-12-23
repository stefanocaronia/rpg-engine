import type { Context } from "../../../../core/context.ts";
import { appendLogEntry } from "../../../../core/log.ts";
import { sameName, sameWord } from "../../../../core/text.ts";
import { withEffect } from "../../../../effects/index.ts";
import type { CodePackage } from "../../../../extensions/index.ts";
import { concernsPlayer, type Page, pagesWithNameOrAlias, type World } from "../../../../pages/index.ts";
import { writePackageFields } from "../../../write/write.ts";
import { campaignSystem, campaignSystemWords, campaignWorld } from "../../campaign/world.ts";
import { checkEffectsReadable, saveEffects } from "../../scene/effects.ts";
import { keepingConditionNote } from "../../scene/reminders.ts";
import { readOpenScene } from "../../scene/scene.ts";
import { effectsOf } from "../../sheet/effect-layer.ts";
import { newDatedLogEntry } from "../../time/time.ts";
import { packageLabel } from "./package.ts";

/**
 * Sets fields on a page for a package's code, any field of any page (D-505, D-511), as write --set does: each under the name the game system with its additions
 * gives it, whatever the case it came in.
 */
export function setPackageFields(root: string, context: Context, code: CodePackage, name: string, values: Record<string, number | string>, why: string): void
{
    const odd = Object.entries(values).find(([, value]) => typeof value !== "string" && (typeof value !== "number" || !Number.isFinite(value)));

    if (odd !== undefined) {
        throw new Error(`The ${packageLabel(code)} gave ${odd[0]} the value ${String(odd[1])}: give a number or text. Nothing changed.`);
    }

    const world = campaignWorld(root, context);
    const declared = Object.keys(world.system?.fields ?? {});
    writePackageFields(root, context, world, onePage(world, name), Object.fromEntries(Object.entries(values).map(([field, value]) => [sameName(declared, field) ?? field, value])), why);
}

/**
 * Adds an effect without end, for a package's code: the engine's notes on what it breaks of what one keeps; undefined when the page has it already, maybe in the
 * campaign's language (D-403).
 */
export function addEffect(root: string, context: Context, name: string, effect: string, why: string): string[] | undefined
{
    const world = campaignWorld(root, context);
    const page = onePage(world, name);
    const words = campaignSystemWords(root, context);
    // Effects written by hand that do not read are never written over (EFF-12).
    checkEffectsReadable(page);

    if (effectsOf(page).some((one) => sameWord(effect, one.name, words))) {
        return undefined;
    }

    const keeping = keepingConditionNote(world, readOpenScene(root).scene, campaignSystem(root, context), page.name, effect, words);
    saveEffects(root, context, world, { page, copy: false }, withEffect(effectsOf(page), { name: effect, values: [] }, words));
    appendLogEntry(root, newDatedLogEntry(root, context, "effect-added", concernsPlayer(world, page) ? "public" : "hidden", { page: page.name, effect, why }));
    return keeping === "" ? [] : [keeping];
}

/** Ends an effect, for a package's code, by its name or the system's word for it in the campaign's language (D-403); whether the page had it. */
export function endEffect(root: string, context: Context, name: string, effect: string, why: string): boolean
{
    const world = campaignWorld(root, context);
    const page = onePage(world, name);
    const words = campaignSystemWords(root, context);
    checkEffectsReadable(page);
    const effects = effectsOf(page);
    const ended = effects.filter((one) => sameWord(effect, one.name, words));

    if (ended.length === 0) {
        return false;
    }

    saveEffects(root, context, world, { page, copy: false }, effects.filter((one) => !ended.includes(one)));
    // The log names what the page had, as it was written.
    const visibility = concernsPlayer(world, page) ? "public" : "hidden";
    ended.forEach((one) => appendLogEntry(root, newDatedLogEntry(root, context, "effect-ended", visibility, { page: page.name, effect: one.name, why })));
    return true;
}

/** The page a name, or an alias, gives alone; it throws, with nothing changed, when none or more than one has it. */
function onePage(world: World, name: string): Page
{
    const found = pagesWithNameOrAlias(world, name);

    if (found.length !== 1) {
        throw new Error(`${found.length === 0 ? `No page alone is named ${name}` : `${found.length} pages are named ${name}`}: give the name of one page of the campaign. Nothing changed.`);
    }

    return found[0];
}
