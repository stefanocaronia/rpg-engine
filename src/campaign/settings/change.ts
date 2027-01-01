import { join } from "node:path";
import { type Document, isMap, isScalar, isSeq, type YAMLSeq } from "yaml";
import { z } from "zod";
import { comparableText } from "../../core/text.ts";
import { readYamlFile, writeYamlFile } from "../../core/yaml-file.ts";
import { campaignFileName } from "../find-campaign.ts";
import { checkSettingName } from "./check.ts";
import { isNoneItem, pairText } from "./items.ts";
import { settingsHold, validateSettings } from "./read.ts";
import { entrySettingNames, listLimits, listSettingNames, type SettingName, settingNames, settingsSchema } from "./schema.ts";

/**
 * Changes one setting and keeps the rest of campaign.yaml, comments included, as it is. Nothing is written if the setting already has that value, or if the settings would not be valid.
 * Returns whether it changed. The value is text, or for coins the list already read.
 */
export function changeSetting(root: string, name: string, value: unknown): boolean
{
    const setting = checkSettingName(name);

    if (listSettingNames.includes(setting)) {
        throw new Error(`"${setting}" is a list: change it one item at a time with add and remove, or give the value none when the player wants none.`);
    }

    const parsed = settingsSchema.shape[setting].safeParse(value);

    if (!parsed.success) {
        throw new Error(`"${String(value)}" is not a valid ${setting}:\n${z.prettifyError(parsed.error)}`);
    }

    const document = readSettingsDocument(root);

    if (JSON.stringify((document.toJS() as Record<string, unknown> | null)?.[setting]) === JSON.stringify(parsed.data)) {
        return false;
    }

    document.set(setting, parsed.data);
    saveSettings(root, document);
    return true;
}

/** Takes away a setting the player may leave unset again, as the author the master writes like (D-395). Returns whether it changed. */
export function clearSetting(root: string, name: string): boolean
{
    const setting = checkSettingName(name);
    const document = readSettingsDocument(root);

    if (!document.has(setting)) {
        return false;
    }

    document.delete(setting);
    saveSettings(root, document);
    return true;
}

/**
 * Writes a setting that is not the campaign's own but one a game system adds (DAT-10), as text, keeping the rest of campaign.yaml as it is; its value is checked by
 * who knows the system. Returns whether it changed.
 */
export function changeOtherSetting(root: string, name: string, value: string | undefined): boolean
{
    if ((settingNames as string[]).some((setting) => comparableText(setting) === comparableText(name))) {
        throw new Error(`${name} is a setting of the campaign: change it as one.`);
    }

    const document = readSettingsDocument(root);

    if ((document.toJS() as Record<string, unknown> | null)?.[name] === value) {
        return false;
    }

    if (value === undefined) {
        document.delete(name);
    } else {
        document.set(name, value);
    }

    saveSettings(root, document);
    return true;
}

/** Adds items to a list setting, or removes them, keeping the rest of campaign.yaml as it is. Returns whether it changed. */
export function changeListSetting(root: string, name: string, change: { add?: string[]; remove?: string[]; }): boolean
{
    const setting = checkSettingName(name);

    if (!listSettingNames.includes(setting)) {
        throw new Error(`"${setting}" holds one value: give the new value instead of add or remove.`);
    }

    if ([...(change.add ?? []), ...(change.remove ?? [])].some((item) => item.trim() === "")) {
        throw new Error("Give the text of each item to add or remove.");
    }

    const document = readSettingsDocument(root);
    const list = listNode(document, setting);
    const before = JSON.stringify(list.toJSON());
    const items = (): string[] => list.items.map((node) => String(isScalar(node) ? node.value : node));

    const held = items();
    const missing = (change.remove ?? []).find((item) => !held.some((other) => sameText(other, item)));

    if (missing !== undefined) {
        throw new Error(`"${setting}" does not hold "${missing}", so nothing changed. It holds: ${held.length > 0 ? held.join("; ") : "nothing"}.`);
    }

    list.items = list.items.filter((_, index) => !(change.remove ?? []).some((item) => sameText(held[index], item)));

    // A map of streets added is wanted: it turns the maps on again, and none goes (CIT-13).
    if (setting === "street-maps" && (change.add ?? []).some((item) => !isNoneItem(item))) {
        list.items = list.items.filter((node) => !isNoneItem(isScalar(node) ? node.value : node));
    }

    for (const item of change.add ?? []) {
        if (!items().some((other) => sameText(other, item))) {
            list.add(document.createNode(item.trim().normalize("NFC")));
        }
    }

    checkListLimits(setting, change.add ?? [], held.length, list.items.length);

    // A list emptied stays, as []: it still answers the setup (MOD-3).
    if (JSON.stringify(list.toJSON()) === before) {
        return false;
    }

    saveSettings(root, document);
    return true;
}

/**
 * Answers a list setting with none (MOD-3): an empty list, refused while it holds items, which are removed one by one. Returns whether it changed. For
 * street-maps, whose empty list is the default maps, none is written as itself: no map at all (CIT-13).
 */
export function changeListSettingToNone(root: string, name: string): boolean
{
    const setting = checkSettingName(name);

    if (!listSettingNames.includes(setting)) {
        throw new Error(`"${setting}" holds one value: give one of its values, not none.`);
    }

    const document = readSettingsDocument(root);
    const before = (document.toJS() as Record<string, unknown> | null)?.[setting];
    const held = listNode(document, setting).items.map((node) => String(isScalar(node) ? node.value : node)).filter((item) => !isNoneItem(item));

    if (held.length > 0) {
        throw new Error(`"${setting}" holds ${held.join("; ")}: remove each one with remove, if the player no longer wants it. Nothing changed.`);
    }

    if (setting === "street-maps") {
        if (isNoneItem(before)) {
            return false;
        }

        document.set(setting, "none");
    } else if (Array.isArray(before)) {
        return false;
    }

    saveSettings(root, document);
    return true;
}

/** Writes the extensions the campaign uses, by package with the version each was added with (D-27), keeping the rest of campaign.yaml; none takes the key away. */
export function changeExtensions(root: string, extensions: Record<string, string>): void
{
    const document = readSettingsDocument(root);

    if (Object.keys(extensions).length === 0) {
        document.delete("extensions");
    } else {
        document.set("extensions", document.createNode(extensions, { flow: false }));
    }

    saveSettings(root, document);
}

/**
 * Gives entries by name to a setting that holds them, such as counters, each in place of one with that name, or removes entries by name (CAM-1); keeps the
 * rest of campaign.yaml as it is. Returns whether it changed.
 */
export function changeMapSetting(root: string, name: string, change: { set?: Record<string, unknown>; remove?: string[]; }): boolean
{
    const setting = checkSettingName(name);

    if (!entrySettingNames.includes(setting)) {
        throw new Error(`"${setting}" holds no entries by name: ${listSettingNames.includes(setting) ? "change it with add and remove" : "give the new value"}.`);
    }

    const document = readSettingsDocument(root);
    // Read from the whole document, where an alias is the entry it points to.
    const before = (document.toJS() as Record<string, unknown> | null)?.[setting] ?? {};

    if (typeof before !== "object" || Array.isArray(before)) {
        throw new Error(`"${setting}" in ${campaignFileName} is not entries by name; write it by hand as ${setting}: {name: value}.`);
    }

    const entries = { ...(before as Record<string, unknown>) };
    const named = (wanted: string): string | undefined => Object.keys(entries).find((key) => sameText(key, wanted));
    const missing = (change.remove ?? []).find((item) => named(item) === undefined);

    if (missing !== undefined) {
        const keys = Object.keys(entries);
        throw new Error(`"${setting}" has no entry "${missing}", so nothing changed. It has: ${keys.length > 0 ? keys.join(", ") : "none"}.`);
    }

    for (const item of change.remove ?? []) {
        delete entries[named(item) as string];
    }

    for (const [key, value] of Object.entries(change.set ?? {})) {
        delete entries[named(key) ?? key];
        entries[key] = value;
    }

    if (JSON.stringify(entries) === JSON.stringify(before)) {
        return false;
    }

    if (Object.keys(entries).length === 0) {
        document.delete(setting);
    } else {
        document.set(setting, document.createNode(entries, { flow: false }));
    }

    saveSettings(root, document);
    return true;
}

/** The YAML list of a list setting, edited in place so that its comments stay; created when missing. */
function listNode(document: Document, setting: SettingName): YAMLSeq
{
    const node = document.get(setting, true);

    if (node === undefined || node === null || (isScalar(node) && node.value === null)) {
        const list = document.createNode([]) as YAMLSeq;
        document.set(setting, list);
        return list;
    }

    // street-maps takes one map, or none, written alone: it becomes a list of it (CIT-13).
    if (setting === "street-maps" && isScalar(node) && typeof node.value === "string" && node.value.trim() !== "") {
        const list = document.createNode([node.value.trim()]) as YAMLSeq;
        document.set(setting, list);
        return list;
    }

    if (isSeq(node)) {
        // Items written by hand as pairs become the text they were meant to be, and are written back in quotes.
        node.items = node.items.map((item) => (isMap(item) && pairText(item.toJSON()) !== undefined ? document.createNode(pairText(item.toJSON())) : item));
    }

    if (!isSeq(node) || !node.items.every((item) => isScalar(item) && typeof item.value === "string")) {
        throw new Error(`"${setting}" in ${campaignFileName} is not a list of text; write it by hand as ${setting}: [item, item].`);
    }

    return node;
}

/**
 * Refuses an item longer than its list takes, or a list grown past its most items (D-563); one written longer by hand still reads, and still loses items.
 * Characters are counted as a reader counts them.
 */
function checkListLimits(setting: SettingName, added: string[], before: number, after: number): void
{
    const limits = listLimits[setting];

    if (limits === undefined) {
        return;
    }

    const long = added.map((item) => [...item.trim().normalize("NFC")].length).find((length) => length > limits.length);

    if (long !== undefined) {
        throw new Error(`"${setting}" takes items of at most ${limits.length} characters, and this one has ${long}: ask the player for a shorter one. Nothing changed.`);
    }

    if (after > limits.items && after > before) {
        throw new Error(`"${setting}" holds at most ${limits.items} items, and has ${before}: remove one the player lifted first, or ask which to drop. Nothing changed.`);
    }
}

/** Writes campaign.yaml, if the settings are still valid; long values stay on one line. */
function saveSettings(root: string, document: Document): void
{
    validateSettings(document.toJS());
    writeYamlFile(join(root, campaignFileName), document);
}

/** The same item of a list setting, ignoring case, accents written either way and the spaces around it. */
function sameText(one: string, other: string): boolean
{
    return comparableText(one.trim()) === comparableText(other.trim());
}

function readSettingsDocument(root: string): Document
{
    return readYamlFile(join(root, campaignFileName), settingsHold);
}
