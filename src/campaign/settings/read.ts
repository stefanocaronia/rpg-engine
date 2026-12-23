import { join } from "node:path";
import { parseDocument } from "yaml";
import { z } from "zod";
import type { CampaignKind } from "../../core/campaign-kinds.ts";
import { files } from "../../core/store.ts";
import { comparableText } from "../../core/text.ts";
import { readYamlValues } from "../../core/yaml-file.ts";
import { campaignFileName, findCampaign } from "../find-campaign.ts";
import { realServers } from "../servers.ts";
import { isNoneItem, pairText } from "./items.ts";
import { type CampaignSettings, mapSettingNames, type SettingName, settingsSchema } from "./schema.ts";
import { memorySizes } from "./ways.ts";

export function readSettings(root: string): CampaignSettings
{
    return validateSettings(readYamlValues(join(root, campaignFileName), settingsHold));
}

/**
 * A text setting as campaign.yaml writes it, such as the system or the language, read even when another setting breaks the file: YAML still gives the keys it can (SYS-1).
 * Undefined when it is missing, not text, or the file cannot be read.
 */
export function readTextSetting(root: string, name: string): string | undefined
{
    try {
        const value: unknown = parseDocument(files().text(join(root, campaignFileName)) ?? "").get(name);
        return typeof value === "string" ? value : undefined;
    } catch {
        return undefined;
    }
}

/** What the campaign is for (D-627), read even when another setting breaks the file: an adventure to write, or else a game. */
export function campaignKind(root: string): CampaignKind
{
    return comparableText(readTextSetting(root, "kind") ?? "") === comparableText("writing") ? "writing" : "game";
}

/** A list setting as campaign.yaml writes it, read even when another setting breaks the file, as the system is (SYS-1): what rules reads. Empty when it cannot be read. */
export function readListSetting(root: string, name: SettingName): string[]
{
    try {
        const value: unknown = parseDocument(files().text(join(root, campaignFileName)) ?? "").toJS()?.[name];
        return Array.isArray(value) ? value.map((item: unknown) => pairText(item) ?? item).filter((item): item is string => typeof item === "string" && item.trim() !== "") : [];
    } catch {
        return [];
    }
}

/**
 * The maps of a real city's streets campaign.yaml names (CIT-13), read even when another setting breaks the file: its own, in order, one written alone as a
 * list of one; the default ones when unset or an empty list; none at all when it says none, alone or among them.
 */
export function readStreetMaps(root: string): string[]
{
    const value = readOneSetting(root, "street-maps");
    const items = Array.isArray(value) ? readListSetting(root, "street-maps") : typeof value === "string" && value.trim() !== "" ? [value.trim()] : [];

    if (items.some(isNoneItem)) {
        return [];
    }

    return items.length > 0 ? items : [...realServers.streets];
}

/** One setting as campaign.yaml writes it, unchecked and read on its own, so that a mistake in another does not hide it, as the coins (MON-1). */
export function readOneSetting(root: string, name: string): unknown
{
    const values = readYamlValues(join(root, campaignFileName), settingsHold);
    return values !== null && typeof values === "object" ? (values as Record<string, unknown>)[name] : undefined;
}

/** What campaign.yaml adds to the game system, as it writes it, read even when another setting breaks the file (CAM-1); empty when it cannot be read. */
export function readCampaignData(root: string): Record<string, unknown>
{
    try {
        const values: unknown = parseDocument(files().text(join(root, campaignFileName)) ?? "").toJS();
        const names: string[] = [...mapSettingNames, "status-line"];
        return values !== null && typeof values === "object" ? Object.fromEntries(Object.entries(values).filter(([name]) => names.includes(name))) : {};
    } catch {
        return {};
    }
}

/** Who makes the pictures of the campaign of a folder, as its pictures-by setting says; undefined when unset, or with no campaign that reads. */
export function chosenPictureMaker(folder: string): string | undefined
{
    try {
        const root = findCampaign(folder);
        return root === undefined ? undefined : readTextSetting(root, "pictures-by");
    } catch {
        return undefined;
    }
}

/** The tokens the master keeps in mind before the host sums up the chat in the campaign of a folder, as its memory setting says (D-646). */
export function chosenMemory(root: string): number
{
    const chosen = readTextSetting(root, "memory");
    return chosen !== undefined && Object.hasOwn(memorySizes, chosen) ? memorySizes[chosen as keyof typeof memorySizes] : memorySizes.normal;
}

export const settingsHold = 'settings, such as "name: ..."';

export function validateSettings(values: unknown): CampaignSettings
{
    const parsed = settingsSchema.safeParse(values);

    if (!parsed.success) {
        throw new Error(`${campaignFileName} is not valid:\n${z.prettifyError(parsed.error)}\nFix it by hand (a list is written as [item, item]); a single value can also be set with the config command.`);
    }

    return parsed.data;
}
