// The kinds of square an adventure brings for the maps of its places (GRD-7): checked whole as a layer over the campaign's game system, written into
// campaign.yaml where the campaign has no kind of that name, and carried back by an export.
import { stringify } from "yaml";
import { type AdventureManifest, manifestFileName } from "../../../adventures/index.ts";
import { campaignFileName, changeMapSetting, readCampaignData, readTextSetting } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { Refusal } from "../../../core/refusal.ts";
import { comparableText } from "../../../core/text.ts";
import { mostSquareKinds } from "../../../map/index.ts";
import { rulesetSetting } from "../../../systems/index.ts";
import { findPlayedSystem, systemLayers } from "../campaign/world.ts";

/** What an install did with the adventure's kinds (GRD-7): those now the campaign's, and those it already had by name, with what the adventure's gave. */
export interface KindsInstalled
{
    added: string[];
    kept: { name: string; gave: string; }[];
}

/** The kinds an install writes into campaign.yaml, worked out before anything is written, with what the master hears of them. */
export interface KindsPlan
{
    set: Record<string, unknown>;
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
 * keeps its own, and the same entry is no clash. It throws, saying what to fix, before anything is written.
 */
export function planKinds(root: string, context: Context, manifest: AdventureManifest): KindsPlan
{
    const own = manifest.squareKinds ?? {};
    const plan: KindsPlan = { set: {}, installed: { added: [], kept: [] } };

    if (Object.keys(own).length === 0) {
        return plan;
    }

    const data = readCampaignData(root);
    const held = data[setting];

    if (held !== undefined && held !== null && !isMap(held)) {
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

    const campaign = isMap(held) ? held : {};

    for (const [name, entry] of Object.entries(own)) {
        const there = Object.keys(campaign).find((one) => comparableText(one) === comparableText(name));

        if (there === undefined) {
            plan.set[name] = entry;
            plan.installed.added.push(name);
        } else if (sameEntry(campaign[there], entry)) {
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

/** The campaign's kinds as an export carries them (GRD-7): as they are now, all of them if the game system reads them, else none, by name. */
export function kindsToExport(root: string, context: Context): KindsExported
{
    const held = readCampaignData(root)[setting];

    if (!isMap(held) || Object.keys(held).length === 0) {
        return { carried: {}, unread: [] };
    }

    // Alone over the system, so that what else campaign.yaml adds does not leave them out.
    const layers = [{ from: campaignFileName, data: { [setting]: held } }];
    const refused = findPlayedSystem(context, readTextSetting(root, "system") ?? "", layers, readTextSetting(root, rulesetSetting)).refused;
    return refused.length === 0 ? { carried: held, unread: [] } : { carried: {}, unread: Object.keys(held) };
}

/** Whether two entries say the same, whatever the order of their keys. */
function sameEntry(first: unknown, second: unknown): boolean
{
    return JSON.stringify(sorted(first)) === JSON.stringify(sorted(second));
}

function sorted(value: unknown): unknown
{
    if (Array.isArray(value)) {
        return value.map(sorted);
    }

    return isMap(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value;
}

function isMap(value: unknown): value is Record<string, unknown>
{
    return value !== null && typeof value === "object" && !Array.isArray(value);
}
