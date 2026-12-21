import { join } from "node:path";
import { type Document, isMap, isScalar, isSeq, parseDocument, type YAMLSeq } from "yaml";
import { z } from "zod";
import { type CampaignKind, campaignKinds } from "../core/campaign-kinds.ts";
import { unitSystems } from "../core/length.ts";
import type { Problem } from "../core/problem.ts";
import { files } from "../core/store.ts";
import { comparableText } from "../core/text.ts";
import { readYamlFile, readYamlValues, writeYamlFile } from "../core/yaml-file.ts";
import { campaignFileName, findCampaign } from "./find-campaign.ts";
import { type CountedByGame, customLevel, difficulties, difficultyItems, levelMeaning, rigorItems, rigors } from "./levels.ts";
import { realServers } from "./servers.ts";

const settingsHold = 'settings, such as "name: ..."';

/** What a fall means (D-13, D-141): the character never dies, dies only when it matters, or as the dice say. */
export const lethalities = ["narrative", "epic", "dice"] as const;

/** When the game may go back (D-55): never, to the last end of a scene once the player character dies, or to any save, which the player may also ask for. */
export const saveModes = ["permadeath", "checkpoint", "free"] as const;

/**
 * What the engine does with git in a campaign that is a repository (D-576): nothing; only the changes of the copy online, at the player's asking, never a
 * commit, as in a copy kept to look at; a commit at each session's start, save and end of a scene; or a push too.
 */
export const gitWays = ["off", "pull", "commit", "push"] as const;

/** Whether the saves or the chats go into the campaign's repository (D-576): left out, as when unset, or in. */
export const gitIncludeWays = ["out", "in"] as const;

/**
 * What the chosen difficulty, rigor or mentor means, as status and config give it, the rigor with what the game counts itself, a custom one with the levels of
 * its items as custom-difficulty or custom-rigor writes them (T-132); undefined for another setting or a value it does not take.
 */
export function settingMeaning(name: string, value: unknown, counted?: CountedByGame, custom?: unknown): string | undefined
{
    if ((name === "difficulty" || name === "rigor") && typeof value === "string") {
        return levelMeaning(name, value, counted, custom);
    }

    const meanings: Record<string, Record<string, string> | undefined> = { mentor: mentorMeanings, "pictures-by": pictureMakerMeanings, ...styleMeanings };
    const own = Object.hasOwn(meanings, name) ? meanings[name] : undefined;
    return typeof value === "string" && own !== undefined && Object.hasOwn(own, value) ? own[value] : undefined;
}

/** What a setting of the engine that takes one of some values is, and those values, as config gives it for that setting alone; undefined for any other. */
export function settingDescription(name: string): string | undefined
{
    const shape: Record<string, z.ZodType | undefined> = settingsSchema.shape;
    const field = Object.hasOwn(shape, name) ? shape[name] : undefined;
    const inner = field instanceof z.ZodOptional ? field.unwrap() : field;
    return inner instanceof z.ZodEnum ? field?.description : undefined;
}

export type CampaignSettings = z.infer<typeof settingsSchema>;

export type SettingName = keyof typeof settingsSchema.shape;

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
export function changeOtherSetting(root: string, name: string, value: string): boolean
{
    if ((settingNames as string[]).some((setting) => comparableText(setting) === comparableText(name))) {
        throw new Error(`${name} is a setting of the campaign: change it as one.`);
    }

    const document = readSettingsDocument(root);

    if ((document.toJS() as Record<string, unknown> | null)?.[name] === value) {
        return false;
    }

    document.set(name, value);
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
    const held = document.get(setting);
    const before = (held !== null && typeof held === "object" && "toJSON" in held ? (held as { toJSON(): unknown; }).toJSON() : held) ?? {};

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

/** What is wrong in campaign.yaml, one problem for each setting, with how to fix it. */
export function checkSettings(root: string): Problem[]
{
    const fix = "fix campaign.yaml by hand (a list is written as [item, item]), or set a single value with the config command";
    let values: unknown;

    try {
        values = readYamlValues(join(root, campaignFileName), settingsHold);
    } catch (error) {
        return [{ path: campaignFileName, message: error instanceof Error ? error.message : String(error) }];
    }

    const parsed = settingsSchema.safeParse(values);
    return parsed.success ? [] : parsed.error.issues.map((issue) => ({ path: campaignFileName, message: `${issue.path.join(".") || "the settings"}: ${issue.message}.`, fix }));
}

/** The settings that are still missing: the AI asks the player for them. */
export function missingSettings(settings: CampaignSettings): SettingName[]
{
    return settingNames.filter((name) => !listSettingNames.includes(name) && !optionalSettingNames.includes(name) && settings[name] === undefined);
}

/**
 * The settings the setup still has to ask, in order (MOD-3): those every campaign needs, how the companions come, the lines and veils until answered, even
 * with none, how the character comes until one exists, and, for a campaign without a written world, its premise, preparation and length.
 */
export function unansweredSettings(settings: CampaignSettings, writtenWorld: boolean, characterMade = false): SettingName[]
{
    const asked = [...setupSettingNames.filter((name) => !characterMade || name !== "character"), ...(writtenWorld ? [] : premiseSettingNames)];
    return settingNames.filter((name) => missingSettings(settings).includes(name) || (asked.includes(name) && (settings[name] === undefined || settings[name] === null)));
}

export function checkSettingName(name: string): SettingName
{
    if (!(settingNames as string[]).includes(name)) {
        throw new Error(`There is no setting "${name}". The settings are: ${settingNames.join(", ")}.`);
    }

    return name as SettingName;
}

/** How much the master teaches the game, out of the story (D-347): the story alone, a hint now and then, or each rule as it first comes up. */
export const mentorWays = ["off", "hints", "tutorial"] as const;

/** What each way of the mentor means to the master, which config gives for the chosen one, and the player's change of it on the dashboard (D-347). */
const mentorMeanings: Record<(typeof mentorWays)[number], string> = {
    off: "the story alone: no tips or explanations of yours, only your answers to what the player asks in [OOC: …]",
    hints: "a tip of a sentence or two, in [OOC: …], before a choice that matters and when a rule slips by, as the mentor's part of your instructions says; no lessons",
    tutorial: "each mechanic explained the first time it comes up, the whole sum of a roll shown, a debrief after fights and at the end of a session, "
        + "as the mentor's part of your instructions says",
};

/** Who rolls the player character's dice (D-241): rpg, or the player with their own, telling the values; the master's are always rolled by rpg. */
export const diceWays = ["digital", "physical"] as const;

/** Whether the master's rolls for anyone outside the party are hidden (D-287): behind the screen, unset too, or in view; the party's are always shown. */
export const masterRollWays = ["behind the screen", "in view"] as const;

/**
 * Who voices the characters (D-490), where the AI app has subagents: a character as a subagent of its own at key moments, the master chooses (auto); the master
 * always; always for the companions and the main characters; always for everyone.
 */
export const voiceWays = ["master", "auto", "important", "always"] as const;

export { unitSystems };

/** Which pictures the engine has made, where it can (D-308, D-388, D-420): none, only those the player asks for, or one for each new place, quest and one met. */
export const pictureWays = ["none", "on request", "new elements"] as const;

/**
 * Who makes the pictures (D-572): the chat in use by its own means, as when unset, Codex, Antigravity (T-251), ElevenLabs, which the engine calls itself
 * (D-645), or another tool the player names in the chat; any other value is that tool's name.
 */
export const pictureMakers = ["chat", "codex", "antigravity", "elevenlabs", "other"] as const;

/** What each way of making the pictures means to the master, which config gives for the chosen one, and the player's change of it on the dashboard (D-572). */
const pictureMakerMeanings: Record<(typeof pictureMakers)[number], string> = {
    chat: "you make them by this chat's own means, as image gives them",
    codex: "Codex makes them on this computer; where it cannot, the player chooses on the dashboard what to do",
    antigravity: "Antigravity paints them on this computer, started apart from its own chats, from the player's Google plan; where it cannot, the player chooses on the dashboard what to do",
    elevenlabs: "the engine makes them with ElevenLabs, on the player's sign-in; where it cannot, the player chooses on the dashboard what to do",
    other: "another image tool of yours, not named yet, never in a chat the dashboard opened: ask the player which, then set its name with config pictures-by",
};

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

/** How much of the chat the master keeps in mind before the host sums it up, by the player's choice, in tokens (D-646); normal when unset. */
export const memorySizes = { normal: 200_000, long: 400_000, "very long": 1_000_000 } as const;

export const memories = Object.keys(memorySizes) as (keyof typeof memorySizes)[];

/** The tokens the master keeps in mind before the host sums up the chat in the campaign of a folder, as its memory setting says (D-646). */
export function chosenMemory(root: string): number
{
    const chosen = readTextSetting(root, "memory");
    return chosen !== undefined && Object.hasOwn(memorySizes, chosen) ? memorySizes[chosen as keyof typeof memorySizes] : memorySizes.normal;
}

/** How the companions come (D-76, D-221): none, made in session zero with the player or by the master, or met in play. */
export const companionWays = ["none", "made with the player", "made by the master", "met in play"] as const;

/** How far ahead a world without a written campaign is made (D-80): as it is needed, or all at the start. */
export const preparations = ["on the fly", "all at the start"] as const;

/** How long a campaign without a written world plays (D-558): one evening, a few sessions, or open, its adventures one after another. */
export const lengths = ["one evening", "a few sessions", "open"] as const;

/** How the player character comes (D-557): made with the player, made by the master, or the player's own, a character they already have. */
export const characterWays = ["made with the player", "made by the master", "the player's own"] as const;

/** How the master writes (D-395): plain, the core's own, literary, pulp or wry; the tone stays in the premise, and an author takes its place. */
export const proseWays = ["plain", "literary", "pulp", "wry"] as const;

/** How the master builds what they invent (D-395): situations, the core's own, arcs, episodes or a mystery; a written adventure keeps its own. */
export const storyWays = ["situations", "arcs", "episodes", "mystery"] as const;

/** The settings with a closed list of values, each with them: those a game system may offer only some of (DAT-16). */
export const closedSettings: Partial<Record<SettingName, readonly string[]>> = {
    difficulty: [...difficulties, customLevel],
    lethality: lethalities,
    saves: saveModes,
    rigor: [...rigors, customLevel],
    mentor: mentorWays,
    dice: diceWays,
    "master-rolls": masterRollWays,
    voices: voiceWays,
    units: unitSystems,
    pictures: pictureWays,
    memory: memories,
    companions: companionWays,
    preparation: preparations,
    length: lengths,
    character: characterWays,
    prose: proseWays,
    story: storyWays,
};

/** The longest text the player's own words of how the master writes may be, by setting (D-395). */
export const styleTextLengths = { author: 80, style: 300 } as const;

/** What each way of writing and of building the story means to the master, which config gives for the chosen one (D-395). */
const styleMeanings: Record<string, Record<string, string>> = {
    prose: {
        plain: "short sentences, one concrete detail a thing, as your instructions write",
        literary: "more room at the high points, images and subtext, as the prose part of your instructions says",
        pulp: "tense action, strong colours, every message ending on a threat or a hook, as the prose part of your instructions says",
        wry: "a narrator with a half smile at the world, never at the character, as the prose part of your instructions says",
    },
    story: {
        situations: "a world of factions, threats with their clocks and places with secrets, no main plot, as your instructions write",
        arcs: "a central threat that advances by stages, the party's own arcs woven in, as the story part of your instructions says",
        episodes: "a story that closes each session, with a thread that comes back, as the story part of your instructions says",
        mystery: "every story an investigation, its truth written first in the secrets, as the story part of your instructions says",
    },
};

/** An item of a list setting. Written by hand without quotes, "Poisoned: la benda…" is YAML for a pair: it is read as the text it was meant to be (D-179). */
const listItem = z.preprocess((item) => pairText(item) ?? item, z.string().min(1));

/** The items of a list setting; an empty item written by hand, as - "", holds nothing and is left out, so that it never stops the game. */
const listItems = z.preprocess((items) => (Array.isArray(items) ? items.filter((item) => item !== null && String(item).trim() !== "") : items), z.array(listItem));

const listSetting = listItems.nullish();

/** The player's own words in a setting, on one line: a line break in them would be read as a heading of the instructions they go into (D-395). */
function oneLine(most: number)
{
    return z.preprocess((value) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : value), z.string().min(1).max(most));
}

/** The settings of a campaign, kept in campaign.yaml. Other keys are kept: systems and extensions will add their own. */
export const settingsSchema = z.object({
    name: z.string().min(1).describe("name of the campaign"),
    kind: z.enum(campaignKinds).optional().describe(
        "what the folder is for: game (unset too), a campaign to play, or writing, an adventure to write with its author for others to play; chosen when it is made, with init, and never changed",
    ),
    language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, "use a language code such as it, en or pt-BR").optional().describe("language of the game, as a code such as it or en"),
    system: z.string().min(1).optional().describe("game system of the campaign: one of those installed"),
    mentor: z.enum(mentorWays).optional().describe(
        "how much the master teaches the game, out of the story: off, hints or tutorial; asked as how well the player knows the game: never played (tutorial), a little (hints), well (off)",
    ),
    premise: z.string().min(1).optional().describe(
        "without a written campaign: the genre, the tone, a few elements of the world and what the player enjoys most in a game, such as fights, mysteries, talk or exploring, in the player's words",
    ),
    preparation: z.enum(preparations).optional().describe("without a written campaign: on the fly (the master makes the world just before it is needed) or all at the start"),
    length: z.enum(lengths).optional().describe(
        "without a written campaign: how long it plays, one evening, a few sessions or open; the master sizes each adventure to it, and at its end asks whether to go on",
    ),
    prose: z.enum(proseWays).optional().describe("how the master writes, as the player chose it: plain, literary, pulp or wry; the tone stays in the premise; an author takes its place"),
    story: z.enum(storyWays).optional().describe("how the master builds what they invent: situations, arcs, episodes or mystery; a written adventure keeps its own"),
    author: oneLine(styleTextLengths.author).optional().describe("an author the master writes like, as the player named them: their way, never their sentences, names or places"),
    style: oneLine(styleTextLengths.style).optional().describe("the player's own wishes for how the master writes, in a few words, such as third person, past tense"),
    difficulty: z.enum([...difficulties, customLevel]).optional().describe(`how hard the world plays: ${difficulties.join(", ")}, or custom, each item at its own level in custom-difficulty`),
    lethality: z.enum(lethalities).optional().describe("what a fall means: narrative (the character never dies), epic (only when it matters) or dice (the dice decide)"),
    saves: z.enum(saveModes).optional().describe(
        "when the game may go back: permadeath (never, but to the start, the campaign starting over), checkpoint (to the last end of a scene, once the player character dies) or free (to any save, and saves when the player asks)",
    ),
    rigor: z.enum([...rigors, customLevel]).optional().describe(
        "how closely travel, fatigue, food and the like follow the rules: smooth (the master glosses over them), rules (as written), simulation (beyond them), "
            + "or custom, each item at its own level in custom-rigor",
    ),
    // The levels of the items of a custom difficulty or rigor (T-132): read only while it is custom; an item not written takes the default.
    "custom-difficulty": z.partialRecord(z.enum(difficultyItems), z.enum(difficulties)).optional().describe(
        `the level of each item of the difficulty custom, by item: ${difficultyItems.join(", ")}, each ${difficulties.join(", ")}; an item not written plays normal`,
    ),
    "custom-rigor": z.partialRecord(z.enum(rigorItems), z.enum(rigors)).optional().describe(
        `the level of each item of the rigor custom, by item: ${rigorItems.join(", ")}, each ${rigors.join(", ")}; an item not written plays smooth`,
    ),
    dice: z.enum(diceWays).optional().describe("the player character's dice: digital (rpg rolls them) or physical (the player rolls their own and tells the values)"),
    "master-rolls": z.enum(masterRollWays).optional().describe(
        "the master's rolls for foes and anyone else outside the party: behind the screen (roll hides them, the master telling only the outcome) or in view (roll shows them); "
            + "the party's rolls are always shown; unset, behind the screen",
    ),
    units: z.enum(unitSystems).optional().describe("the units of measure of the story: metric or imperial"),
    voices: z.enum(voiceWays).optional().describe(
        "who voices the characters, where the AI app has subagents, from the master to the characters: master (the master, always), auto (at key moments, as the master chooses, "
            + "a character answers as a subagent of its own, knowing only what it knows), important (always a subagent for the companions and the characters with kind main), "
            + "always (always a subagent, for everyone); unset, auto",
    ),
    character: z.enum(characterWays).optional().describe(
        "how the player character comes in session zero: made with the player, made by the master from a few words of theirs, or the player's own, a character they bring, at the level it has",
    ),
    companions: z.enum(companionWays).optional().describe("how the companions come: none, made with the player or made by the master in session zero, or met in play"),
    // Checked by the time module against the calendar (TIM-8).
    "calendar-start": z.string().min(1).optional().describe("when the story starts: day 1 to count only the days, or the day of the world's calendar that is day 1, such as 14 April 1491"),
    // The rate is read by the time module, which status uses (D-133); written wrongly, the game time stops between sessions.
    "between-sessions": z.string().min(1).optional().describe(
        "whether the game time runs between sessions: stops (unset, the default) or the game time that passes for a real time, such as 1d per 7d",
    ),
    // new places and new places and quests, as campaigns wrote it before quests and then those met had pictures, are read as the value that took their place (D-388, D-420).
    pictures: z.preprocess((value) => (value === "new places" || value === "new places and quests" ? "new elements" : value), z.enum(pictureWays)).optional().describe(
        "the pictures of places, quests and those met, made as pictures-by says, on the player's plan with whoever makes them: none, on request (those the player asks for) "
            + "or new elements (one for each new place and quest, and for each character and kind of creature the character meets)",
    ),
    "pictures-by": z.string().trim().min(1).optional().describe(
        "who makes the pictures, the player's to choose: chat (the default: this chat by its own means), codex (Codex, from the player's ChatGPT plan, Plus or higher; "
            + "where it cannot, the player chooses on the dashboard), antigravity (Antigravity, from the player's Google plan, a paid one; where it cannot, the player chooses on the dashboard), elevenlabs (the engine, with ElevenLabs, on the player's sign-in: rpg sign-in elevenlabs; where it cannot, the player chooses on the dashboard), other (another tool of yours the player names: ask which; never in a chat the dashboard opened) or that tool's name",
    ),
    memory: z.enum(memories).optional().describe(
        "how much of the chat the master keeps in mind before the app sums it up, the player's to choose: normal (200K tokens, unset), long (400K) or very long (1M), at the table's chat in Claude Code and Codex, from the next chat",
    ),
    lines: listSetting.describe("what never appears in the game"),
    veils: listSetting.describe("what happens only off screen, without details"),
    orders: listSetting.describe("the player's standing orders to the companions, in their words, kept until they lift one"),
    table: listSetting.describe("the table's agreements: what the master promised about how the game is played"),
    precedents: listSetting.describe("the rulings made without the text, each starting with the name of the rule in the system's language: Poisoned: …"),
    learned: listSetting.describe("the game's mechanics the master has explained, by their names in the system's language: explained again only when the player gets one wrong"),
    library: listSetting.describe("the player's library (D-491): folders of their books, or books, by full path, which rules searches after the game system"),
    git: z.enum(gitWays).optional().describe(
        "what rpg does with git where the campaign's folder is a repository: off (unset, nothing), pull (only the changes of the copy online when the player gets them, never a commit), "
            + "commit (a commit at the start of each session, at each save and each end of a scene) "
            + "or push (a commit, then a push)",
    ),
    "git-saves": z.enum(gitIncludeWays).optional().describe("whether the saves' zips go into the campaign's repository: out (unset) or in"),
    "git-sessions": z.enum(gitIncludeWays).optional().describe("whether the chats kept as text, all the player wrote, go into the campaign's repository: out (unset) or in, for a private one"),
    // Written by hand as one map alone, or none, as well as a list (CIT-13).
    "street-maps": z.union([listItems, z.string().trim().min(1)]).nullish().describe(
        "where a real city's streets come from (CIT-13), tried in order, once each: the https address of a .pmtiles file, a .pmtiles file of this computer by its full path, "
            + `or a list of Protomaps's builds, of which the latest; unset or empty, ${realServers.streets.join(", ")}; none, never asked`,
    ),
    "place-server": z.string().regex(/^(https:\/\/\S+|off)$/, "give the https address of a Nominatim server, off, or none for the engine's own").optional().describe(
        `the Nominatim server that finds a real city and its places (CIT-13): unset, the one the project's site names, else ${realServers.places}; none unsets it; off, never asked`,
    ),
    // Checked by the money module (MON-1): coins written wrongly by hand must not stop the other settings from being read.
    coins: z.unknown().optional().describe("the coins, for a game with money: each with its value in the smallest coin, such as gp 100, sp 10, cp 1"),
    // Checked by the time module (TIM-8): a mistake there never stops the game, whose date stays day N.
    calendar: z.unknown().optional().describe("the months of the campaign's own calendar, in place of the real ones and an extension's: months: [{name: January, days: 31, season: winter}, ...]"),
    // What the campaign adds to its game system (CAM-1): checked by the systems module when it reads the system with them, so that a mistake there never hides the
    // other settings.
    fields: z.unknown().optional().describe("fields the campaign adds to its game system, by name with their kind, such as omens: rolls"),
    tables: z.unknown().optional().describe("tables the campaign adds to its game system, by name, such as bulwark-dice-by-level: {3: 4, 7: 5, 15: 6}"),
    computed: z.unknown().optional().describe(
        "formulas the campaign adds to its game system or puts in place of its own, as a house rule, by field; one that reads no field of who has it names one, as {needs: a field, formula: ...}",
    ),
    counters: z.unknown().optional().describe("counters the campaign adds to its game system or changes: their limits and what comes back with a rest, by name"),
    recipes: z.unknown().optional().describe("what the campaign adds to the rests of its game system, by recipe, such as rest: {set: {bulwark-dice: max}}"),
    "status-line": z.unknown().optional().describe("fields the campaign adds to the line of the player character and the companions, such as omens?"),
    travel: z.unknown().optional().describe("what the campaign adds to how its game system travels, by key: paces, hours, terrain and kinds of road, such as kinds: {canal: {}}"),
    values: z.unknown().optional().describe("names the campaign adds to the closed lists of its game system, by field, such as languages: [Lingua dei Guadi]"),
    "condition-icons": z.unknown().optional().describe("the drawings of effects on the dashboard by their names, over the game system's: the d of an SVG path on a grid of 24, such as Benedizione: M12 3v18"),
    "square-kinds": z.unknown().optional().describe(
        "things of the campaign's own on a place's map, by name in English, over the game system's: the engine's thing each stands as, its strokes, each with a material of the map, and its size, "
            + "such as gallows: {like: pillar, draw: [{d: M4 4h32v32h-32Z, material: wood}], size: {width: 2 m, length: 2 m}}; or an engine's thing by its name, with only its draw",
    ),
    // Checked by the adventures module when it is written and exported, as the coins by the money module (D-627).
    adventure: z.unknown().optional().describe(
        "while an adventure is written, what who will run the adventure needs to know, by entry: levels (1-3, or 5), party, length, content (a list of strong themes), author, license, version",
    ),
    // Checked against the campaign's extensions when it is written (D-502): one written wrongly by hand leaves the extension's place.
    widgets: z.unknown().optional().describe("where the dashboard shows the extensions' widgets, by extension.widget: top, side, scene, sheet, world, journal or off, such as weather.today: side"),
}).loose();

/** The settings that the config command shows and changes. */
export const settingNames = Object.keys(settingsSchema.shape) as SettingName[];

/** The settings that hold a list, changed one item at a time; none of them is ever missing in play. */
export const listSettingNames: SettingName[] = ["lines", "veils", "orders", "table", "precedents", "learned", "library", "status-line", "street-maps"];

/** The most items a list setting takes, and the longest each may be, where it has a limit: the player's standing orders, always before the master (D-563). */
export const listLimits: Partial<Record<SettingName, { items: number; length: number; }>> = { orders: { items: 6, length: 120 } };

/** The settings that hold entries by name, what the campaign adds to its game system (CAM-1): given or removed one entry at a time. */
export const mapSettingNames: SettingName[] = ["fields", "tables", "computed", "counters", "recipes", "travel", "values", "condition-icons", "square-kinds"];

/** The settings that hold entries by name: what the campaign adds to its game system, where the dashboard shows the extensions' widgets (D-502), and the items of a custom difficulty or rigor (T-132). */
export const entrySettingNames: SettingName[] = [...mapSettingNames, "widgets", "custom-difficulty", "custom-rigor", "adventure"];

/**
 * What only the setup asks (D-241, MOD-3, D-347, D-287, D-557, D-572): how much the master teaches the game, whether the master's rolls are shown, how the
 * player character and the companions come, when the story starts, the pictures and who makes them, and the lines and veils, which "none" answers too.
 */
export const setupSettingNames: SettingName[] = ["mentor", "master-rolls", "character", "companions", "calendar-start", "pictures", "pictures-by", "lines", "veils"];

/** What the setup asks only of a campaign without a written world (D-79, D-80, D-558, MOD-3). */
const premiseSettingNames: SettingName[] = ["premise", "preparation", "length"];

// Settings that only some games have, or that only the setup asks: never asked for in play when missing.
// The pictures: the setup asks them; in a campaign made before, status asks for them once, only where they can be made (D-308, D-572).
// How the master writes: the core's own until the player chooses (D-395).
const styleSettingNames: SettingName[] = ["prose", "story", "author", "style"];

const optionalSettingNames: SettingName[] = [
    "kind",
    "coins",
    "pictures",
    "memory",
    "voices",
    "calendar",
    "calendar-start",
    "between-sessions",
    "git",
    "git-saves",
    "git-sessions",
    "place-server",
    ...entrySettingNames,
    ...setupSettingNames,
    ...premiseSettingNames,
    ...styleSettingNames,
];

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

/** "Poisoned: la benda…" for the YAML pair { Poisoned: "la benda…" } that a list item written without quotes becomes; undefined for anything else. */
function pairText(item: unknown): string | undefined
{
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
        return undefined;
    }

    const entries = Object.entries(item);
    return entries.length === 1 && ["string", "number", "boolean"].includes(typeof entries[0][1]) ? `${entries[0][0]}: ${String(entries[0][1])}` : undefined;
}

/** Whether an item of a list setting is the word none. */
function isNoneItem(item: unknown): boolean
{
    return typeof item === "string" && item.trim().toLowerCase() === "none";
}

/** The same item of a list setting, ignoring case, accents written either way and the spaces around it. */
function sameText(one: string, other: string): boolean
{
    return comparableText(one.trim()) === comparableText(other.trim());
}

function validateSettings(values: unknown): CampaignSettings
{
    const parsed = settingsSchema.safeParse(values);

    if (!parsed.success) {
        throw new Error(`${campaignFileName} is not valid:\n${z.prettifyError(parsed.error)}\nFix it by hand (a list is written as [item, item]); a single value can also be set with the config command.`);
    }

    return parsed.data;
}

function readSettingsDocument(root: string): Document
{
    return readYamlFile(join(root, campaignFileName), settingsHold);
}
