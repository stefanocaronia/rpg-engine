// The kinds of square an adventure brings for the maps of its places (GRD-7): checked whole as a layer over the campaign's game system, written into
// campaign.yaml where the campaign has no kind of that name, taken out with it, and carried back by an export.
import { parse, stringify } from "yaml";
import { type AdventureManifest, manifestFileName } from "../../../adventures/index.ts";
import { campaignFileName, changeMapSetting, readCampaignData, readTextSetting } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { isObject } from "../../../core/objects.ts";
import { Refusal } from "../../../core/refusal.ts";
import { sameName, textPrint } from "../../../core/text.ts";
import { mostSquareKinds } from "../../../map/index.ts";
import type { World } from "../../../pages/index.ts";
import { rulesetSetting } from "../../../systems/index.ts";
import { findPlayedSystem, systemLayers } from "../campaign/world.ts";
import { drawnKinds } from "../places/index.ts";

/** What an install did with the adventure's kinds (GRD-7): those now the campaign's, and those it already had by name, with what the adventure's gave. */
export interface KindsInstalled
{
    added: string[];
    kept: { name: string; gave: string; }[];
}

/** What taking an adventure out did with the kinds it brought (GRD-7): those gone, those another adventure brought too, and those that stay the campaign's, changed since or drawn by a map of its own. */
export interface KindsRemoved
{
    gone: string[];
    shared: string[];
    changed: string[];
    drawn: string[];
}

/** The kinds an install writes into campaign.yaml, worked out before anything is written, with what the master hears of them. */
export interface KindsPlan
{
    set: Record<string, unknown>;
    /** Each kind it brings to the campaign, with the print of its entry: what taking the adventure out compares. */
    prints: Record<string, string>;
    installed: KindsInstalled;
}

/** What an export carries of the campaign's kinds (GRD-7): those that read, or the names of those left out as they do not. */
export interface KindsExported
{
    carried: Record<string, unknown>;
    unread: string[];
}

const setting = "square-kinds";

/**
 * The adventure's kinds checked whole, as the game system reads them over the campaign's layers, and those campaign.yaml takes (GRD-7): a name it has already
 * keeps its own, and the same entry is no clash. It throws, saying what to fix, before anything is written. `others` are the kinds of the adventures installed,
 * and those this one wrote before its install stopped.
 */
export function planKinds(root: string, context: Context, manifest: AdventureManifest, others: Record<string, string>[]): KindsPlan
{
    const own = manifest.squareKinds ?? {};
    const plan: KindsPlan = { set: {}, prints: {}, installed: { added: [], kept: [] } };

    if (Object.keys(own).length === 0) {
        return plan;
    }

    const data = readCampaignData(root);
    const held = data[setting];

    if (held !== undefined && held !== null && !isObject(held)) {
        throw new Error(
            `${manifest.title} brings kinds of square, and "${setting}" in ${campaignFileName} is not entries by name: write it by hand as ${setting}: {name: value}, or take it away, `
                + "and install it again. Nothing changed.",
        );
    }

    // Over every layer the campaign plays, the campaign's own included, as the last.
    const layers = [...systemLayers(root, context, data), { from: manifestFileName, data: { [setting]: own } }];
    const problem = findPlayedSystem(context, readTextSetting(root, "system") ?? "", layers, readTextSetting(root, rulesetSetting)).refused.find((layer) => layer.from === manifestFileName)
        ?.problem;

    if (problem !== undefined) {
        throw new Refusal(
            `${manifest.title} cannot be installed: its kinds of square do not read: ${problem} Fix ${setting} in its ${manifestFileName}, in its folder or its .zip, and install it again. `
                + "Nothing changed.",
            "adventure-layers",
            { name: manifest.title, layers: problem },
        );
    }

    const campaign = isObject(held) ? held : {};

    for (const [name, entry] of Object.entries(own)) {
        const there = sameName(Object.keys(campaign), name);

        if (there === undefined) {
            plan.set[name] = entry;
            plan.prints[name] = entryPrint(entry);
            plan.installed.added.push(name);
        } else if (entryPrint(campaign[there]) === entryPrint(entry)) {
            // The campaign's own from before stays when the adventure goes; another adventure's goes with the last that brought it.
            if (others.some((prints) => prints[there] === entryPrint(entry))) {
                plan.prints[there] = entryPrint(entry);
            }

            plan.installed.added.push(there);
        } else {
            plan.installed.kept.push({ name: there, gave: stringify(entry, { collectionStyle: "flow", flowCollectionPadding: false, lineWidth: 0 }).trim() });
        }
    }

    const count = Object.keys(campaign).length + Object.keys(plan.set).length;

    // More would leave out all the campaign adds to its game system (CAM-3).
    if (count > mostSquareKinds) {
        throw new Error(
            `${manifest.title} cannot be installed: with the ${Object.keys(plan.set).length} kinds of square it brings, ${campaignFileName} would have ${count}, and it takes at most `
                + `${mostSquareKinds}. Take away those no map of the campaign draws, with config ${setting} --remove <name>, and install it again. Nothing changed.`,
        );
    }

    return plan;
}

/** Writes into campaign.yaml the kinds the plan gives (GRD-7). */
export function writeKinds(root: string, plan: KindsPlan): void
{
    if (Object.keys(plan.set).length > 0) {
        changeMapSetting(root, setting, { set: plan.set });
    }
}

/**
 * Takes out of campaign.yaml the kinds an adventure brought, as its line of the log keeps them (GRD-7): those still as it wrote them, which no other adventure
 * installed brought too (`others`) and no map of `world`, without its pages, draws.
 */
export function removeKinds(root: string, world: World, brought: Record<string, string>, others: Record<string, string>[]): KindsRemoved
{
    const held = heldKinds(root);
    const drawn = drawnKinds(world.pages);
    const removed: KindsRemoved = { gone: [], shared: [], changed: [], drawn: [] };

    for (const [name, print] of Object.entries(brought).filter(([name]) => Object.hasOwn(held, name))) {
        if (entryPrint(held[name]) !== print) {
            removed.changed.push(name);
        } else if (others.some((prints) => prints[name] === print)) {
            removed.shared.push(name);
        } else if (drawn.has(name)) {
            removed.drawn.push(name);
        } else {
            removed.gone.push(name);
        }
    }

    if (removed.gone.length > 0) {
        changeMapSetting(root, setting, { remove: removed.gone });
    }

    return removed;
}

/**
 * Takes the kinds the adventures brought where a save had them (GRD-7), since campaign.yaml does not go back with the game (D-360): out go those of an adventure
 * the save had not yet, still as it wrote them, unless the save had them all the same; back come, from the save's own campaign.yaml, those of one it had and the game has no more.
 */
export function kindsAsSaved(root: string, saved: { settings: string; kinds: Record<string, string>[]; }, now: { installed: Record<string, string>[]; ever: Record<string, string>[]; }): void
{
    const held = heldKinds(root);
    const written: unknown = (parse(saved.settings) as Record<string, unknown> | null)?.[setting];
    const had = isObject(written) ? written : {};
    const brings = (all: Record<string, string>[], name: string, print: string): boolean => all.some((prints) => prints[name] === print);
    const remove = Object.keys(held).filter((name) => brings(now.ever, name, entryPrint(held[name])) && !brings([...saved.kinds, printsOf(had)], name, entryPrint(held[name])));
    const back = Object.entries(had).filter(([name, entry]) => sameName(Object.keys(held), name) === undefined && brings(saved.kinds, name, entryPrint(entry)) && !brings(now.installed, name, entryPrint(entry)));

    if (remove.length > 0 || back.length > 0) {
        changeMapSetting(root, setting, { remove, set: Object.fromEntries(back) });
    }
}

/**
 * The campaign's kinds as an export carries them (GRD-7): as they are now, all of them if the game system reads them, else none, by name; without those an
 * adventure installed brought (`brought`) and no one changed since, unless a map that goes out draws them (`drawn`).
 */
export function kindsToExport(root: string, context: Context, brought: Record<string, string>[], drawn: Map<string, string[]>): KindsExported
{
    const held = Object.fromEntries(Object.entries(heldKinds(root)).filter(([name, entry]) => drawn.has(name) || !brought.some((prints) => prints[name] === entryPrint(entry))));

    if (Object.keys(held).length === 0) {
        return { carried: {}, unread: [] };
    }

    // Alone over the system, so that what else campaign.yaml adds does not leave them out.
    const layers = [{ from: campaignFileName, data: { [setting]: held } }];
    const refused = findPlayedSystem(context, readTextSetting(root, "system") ?? "", layers, readTextSetting(root, rulesetSetting)).refused;
    return refused.length === 0 ? { carried: held, unread: [] } : { carried: {}, unread: Object.keys(held) };
}

/** The campaign's own kinds as campaign.yaml holds them, by name; none where they are no entries by name. */
function heldKinds(root: string): Record<string, unknown>
{
    const held = readCampaignData(root)[setting];
    return isObject(held) ? held : {};
}

function printsOf(kinds: Record<string, unknown>): Record<string, string>
{
    return Object.fromEntries(Object.entries(kinds).map(([name, entry]) => [name, entryPrint(entry)]));
}

/** The print of an entry, the same whatever the order of its keys. */
function entryPrint(entry: unknown): string
{
    return textPrint(JSON.stringify(sorted(entry)) ?? "");
}

function sorted(value: unknown): unknown
{
    if (Array.isArray(value)) {
        return value.map(sorted);
    }

    return isObject(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value;
}
