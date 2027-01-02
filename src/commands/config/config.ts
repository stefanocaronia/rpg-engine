// The config command: shows a setting, checks it and writes it
import { z } from "zod";
import { checkAdventureData } from "../../adventures/index.ts";
import {
    campaignKind,
    changeListSetting,
    changeListSettingToNone,
    changeMapSetting,
    changeOtherSetting,
    changeSetting,
    checkSettingName,
    clearSetting,
    codexPlaces,
    customLevel,
    customSettings,
    entrySettingNames,
    listSettingNames,
    mapSettingNames,
    readOneSetting,
    readSettings,
    readTextSetting,
    refreshHostFiles,
    rememberChoice,
    requireCampaign,
    settingDescription,
    type SettingName,
    settingNames,
    startingLevels,
} from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { appendLogEntry } from "../../core/log.ts";
import { defineCommand } from "../../core/registry.ts";
import { comparableText } from "../../core/text.ts";
import { hostInstructions } from "../../instructions/index.ts";
import { coinList, readAmount, readCoins } from "../../money/index.ts";
import { declaredKind } from "../../pages/index.ts";
import { campaignDataNames, type GameSystem, rulesetSetting, type SystemSetting } from "../../systems/index.ts";
import { readBetweenSessions, readCalendar, readCalendarStart, realCalendar } from "../../time/index.ts";
import { checkLibraryRemovals, libraryAdditions, libraryRemovals, startLibraryReading } from "../shared/books/library.ts";
import { gitProblem, isCampaignRepository } from "../shared/campaign/git.ts";
import { campaignMode, campaignNote } from "../shared/campaign/mode.ts";
import { campaignCoins } from "../shared/campaign/money.ts";
import { askedBy, heldSystemSettings, offerRefusal, playedEngineSetting, settingOwner, unofferedLines, valuePart } from "../shared/campaign/offers.ts";
import { lengthPart, mentorPart, stylePart } from "../shared/campaign/parts.ts";
import { campaignSystem, campaignWorld, installedSystemName, playersOfTheGame, systemSetting, valuesText } from "../shared/campaign/world.ts";
import { voicesPart } from "../shared/characters/voices.ts";
import { extensionNowLines, loadNewSystemCode } from "../shared/packages/code/index.ts";
import { checkWidgetSpots } from "../shared/packages/widgets.ts";
import { readOpenScene } from "../shared/scene/scene.ts";
import { campaignCalendar, newDatedLogEntry } from "../shared/time/time.ts";
import { customEntries, customOf } from "./custom-levels.ts";
import { adventureEntries, checkAdditions, counterShape, entriesOf, formatValue, replacedEntries, yamlValue } from "./entries.ts";
import { offeredShown, shownValue, systemShownValue } from "./shown.ts";
import { styleSettingNames, wordsOf } from "./words.ts";

// A use whose maximum reads what gives it, in quotes for its commas (CAM-1).
const counterExample = 'bulwark-dice: {max: "4 * has(features, Bulwark)", refill: {{rest}}}';

export const config = defineCommand({
    name: "config",
    description: "Show or change the campaign settings. "
        + "Without a setting it shows them all and which are missing; with a setting alone, that one with what it is and its values; with a value it changes it. "
        + "Use it in the setup, for each setting status says is missing, and whenever the player changes one. "
        + "system is fixed once there is a player character, or, while an adventure is written, a page. lines and veils change with add and remove, or value none when the player wants none. "
        + "orders: the player's standing orders to the companions, kept until they withdraw one. "
        + "ruleset is the player's: change it only when they ask. "
        + "library: the player's own books, folders or files by their full path, added once to this computer with the player's yes in a window of their computer, "
        + "then turned on in each campaign with add and off with remove; remove with computer takes one off this computer. "
        + "precedents: each ruling you made without the text, the rule's name in the system's language first, such as 'Poisoned: …'. learned: the mechanics you explained, by name. "
        + "table: what you promised the player about how you play, in the words you said. "
        + 'coins, when the system gives none: each coin with its value in the smallest coin, other names after a slash, "rare" for one never given as change. '
        + "widgets: where the dashboard shows an extension's widget, such as value 'weather.today: side'; remove gives it back its place. "
        + "difficulty and rigor custom: each item at its own level, which custom-difficulty and custom-rigor take by item, such as value 'food: rules, load: smooth'; "
        + "custom starts from the level played until then, and remove gives an item the default. "
        + "fields, tables, computed, counters and recipes add to the game system what it lacks, or change it as a house rule: entries by name, written as in system.yaml, "
        + "each replacing the system's one of that name (a recipe adds to the system's); remove takes their names. status-line adds fields to the player character's line. "
        + "A formula with commas goes in quotes; a use's max reads what gives it, so that only who has it has it. "
        + "adventure, while an adventure is written: what whoever runs it needs to know, entries by name, such as value 'levels: 1-3' or 'content: [body horror, a child in danger]'; "
        + "remove takes their names. kind is chosen with init and never changes. "
        + `Example: setting language, value it; or setting lines, add "spiders"; or setting counters, value '${counterExample}'.`,
    group: "campaign",
    positionals: ["setting", "value"],
    input: z.object({
        setting: z.string().optional().describe(`setting to show or change: ${settingNames.join(", ")}, or one the game system adds`),
        value: z.string().optional().describe("new value of the setting"),
        add: z.array(z.string()).optional().describe(`items to add to a list setting (${listSettingNames.join(", ")}), repeatable`),
        remove: z.array(z.string()).optional().describe(`items to remove from a list setting (${listSettingNames.join(", ")}), repeatable`),
        computer: z.boolean().optional().describe("with library and remove: off this computer too, out of every campaign, its books' text deleted"),
    }),

    run(given, context)
    {
        const input = { ...given, setting: given.setting?.trim() };

        if (input.computer !== undefined && (input.setting !== "library" || input.remove === undefined)) {
            throw new Error("computer goes only with setting library and remove: it takes those folders off this computer. Nothing changed.");
        }

        // What the library holds is checked, and an addition allowed by the player, before it is written (LIB-1).
        if (input.setting === "library" && (input.add !== undefined || input.remove !== undefined)) {
            return changeLibrary(input, context);
        }

        const result = withGitState(configure(input, context), input, context);

        // A system installed in this chat, as in the setup, brings its code once the campaign plays it (D-513 (1)).
        if (input.setting === "system" && input.value !== undefined) {
            return loadNewSystemCode(context).then(() => result);
        }

        // An extension plays by its setting at once, not when the time next passes (DAT-19).
        const owner = input.setting === undefined || input.value === undefined ? undefined : settingOwner(requireCampaign(context.folder), context, input.setting);
        return owner === undefined ? result : extensionNowLines(requireCampaign(context.folder), context, owner).then((lines) => ({ ...result, replaced: [...result.replaced, ...lines] }));
    },

    format(result)
    {
        const lines = Object.entries(result.settings).map(([name, value]) => `${name}: ${formatValue(value)}`);
        return [[...lines, ...result.replaced].join("\n"), result.note, result.part ?? ""].filter((block) => block !== "").join("\n\n");
    },
});

interface ConfigInput
{
    setting?: string;
    value?: string;
    add?: string[];
    remove?: string[];
    computer?: boolean;
}

interface ConfigResult
{
    settings: Record<string, unknown>;
    note: string;
    replaced: string[];
    part?: string;
}

/**
 * The library changed (LIB-1, LIB-3): additions as full paths, added to this computer first, from the chat with the player's yes; removals by any spelling of
 * their path, off this computer too with computer; then the new books read apart.
 */
async function changeLibrary(input: ConfigInput, context: Context): Promise<ConfigResult>
{
    const root = requireCampaign(context.folder);

    // A removal refused writes nothing: checked before an addition reaches this computer's library.
    if (input.remove !== undefined) {
        checkLibraryRemovals(root, context, input.remove, input.computer === true);
    }

    const add = input.add === undefined ? undefined : await libraryAdditions(root, context, input.add);
    const remove = input.remove === undefined ? undefined : libraryRemovals(root, context, input.remove, input.computer === true);
    // Taken off the computer only: the campaign did not use it.
    const result = configure(add === undefined && remove?.length === 0 ? { setting: "library" } : { ...input, add, remove }, context);
    startLibraryReading(context);
    return result;
}

/** The setting of git with what the master cannot see otherwise (D-576): a folder that is no repository yet, and what went wrong the last time git ran. */
function withGitState(result: ConfigResult, input: ConfigInput, context: Context): ConfigResult
{
    if (input.setting !== "git") {
        return result;
    }

    const root = requireCampaign(context.folder);
    const problem = gitProblem(root);
    const lines = [
        isCampaignRepository(root) ? "" : "This folder is not a git repository yet: nothing is committed until it is. The engine makes it when the player clicks Connect GitHub in the dashboard's Settings, Campaign, Git.",
        problem === undefined ? "" : `The last ${problem.act} failed: ${problem.why}`,
    ].filter((line) => line !== "");
    return lines.length === 0 ? result : { ...result, note: [result.note, ...lines].filter((line) => line !== "").join("\n") };
}

function configure(input: ConfigInput, context: Context): ConfigResult
{
    const root = requireCampaign(context.folder);
    const listChange = input.add !== undefined || input.remove !== undefined;
    const own = input.setting === undefined ? undefined : systemSetting(root, context, input.setting);

    // One a value asks holds only with that value (DAT-17).
    if (own !== undefined && !heldSystemSettings(root, context).some((setting) => setting.name === own.name)) {
        throw new Error(`${own.name} holds only with ${askedBy(root, context, own.name)}: change that first, if the player wants it. Nothing changed.`);
    }

    // A setting the game system adds, with one of its values (DAT-10).
    if (own !== undefined) {
        return systemSettingResult(root, context, own, input);
    }

    checkChange(root, context, input);

    // The system played before, whose lines the chat may already have read.
    const systemBefore = readTextSetting(root, "system");
    const shown = input.setting === undefined ? settingNames : [checkSettingName(input.setting)];
    let replaced = writeChange(root, context, input);

    // The character agent written or taken away at once, not when the server starts again (D-490).
    if (input.setting?.trim() === "voices" && input.value !== undefined) {
        refreshHostFiles(root, hostInstructions(campaignKind(root)), context.platform, codexPlaces(context));
        // At the table each speaks in a chat of their own (D-681), from the next call; the agent comes to another chat only as it starts.
        replaced = [
            ...replaced,
            ...(context.voices === undefined ? ["An AI app with subagents finds the character agent, or finds it gone, from the next chat."] : [voicesPart(root, context) || "From now on you voice every character yourself."]),
        ];
    }

    // New months may leave the day the story starts on without its month (TIM-8): said at once, not at the next date.
    if (input.setting?.trim() === "calendar" && input.value !== undefined) {
        replaced = [...replaced, ...campaignCalendar(root, context).problems.map((problem) => `${problem.message.replace(/\.$/, "")}: ${problem.fix ?? "fix it"}.`)];
    }

    // A standing order kept, with what binds it, before the master plays by it (D-563).
    if (input.setting?.trim() === "orders" && input.add !== undefined) {
        replaced = [...replaced, ordersKept];
    }

    // A setting asked alone comes with what it is and its values, which the description leaves to it (T-64).
    const about = input.setting !== undefined && input.value === undefined && !listChange ? settingDescription(checkSettingName(input.setting)) : undefined;

    if (about !== undefined) {
        replaced = [...replaced, `${checkSettingName(input.setting ?? "")}: ${about}.`];
    }

    const settings = readSettings(root);
    // Listed all together, what the campaign adds to its system only when it adds something.
    const added = (name: SettingName): boolean => (campaignDataNames as readonly string[]).includes(name);
    const unsetHidden = (name: SettingName): boolean => added(name) || ["calendar", "widgets", "kind", "adventure"].includes(name) || customOf(name) !== undefined;
    // A campaign for writing lists what an adventure needs, and of the game's settings only those set (D-627).
    const writing = campaignKind(root) === "writing";
    const hidden = (name: SettingName): boolean => (writing ? !writingSettingNames.includes(name) : unsetHidden(name));
    const listed = input.setting === undefined ? shown.filter((name) => !hidden(name) || settings[name] !== undefined) : shown;
    const system = input.setting === undefined ? heldSystemSettings(root, context).filter((setting) => !writing || readOneSetting(root, setting.name) !== undefined) : [];
    return {
        settings: {
            ...Object.fromEntries(listed.map((name) => [name, offeredShown(root, context, name, shownValue(root, context, settings, name))])),
            ...Object.fromEntries(system.map((setting) => [setting.name, systemShownValue(root, context, setting)])),
        },
        note: campaignNote(root, context, true),
        replaced,
        part: partAfter(root, context, input, settings, systemBefore),
    };
}

/** Refuses a change the campaign cannot take, before anything is written. */
function checkChange(root: string, context: Context, input: ConfigInput): void
{
    const listChange = input.add !== undefined || input.remove !== undefined;

    if (input.setting?.trim() === "kind" && (input.value !== undefined || listChange)) {
        throw new Error("kind says what the folder is for, a game to play or an adventure to write: it is chosen when it is made, with init, and never changes. Nothing changed.");
    }

    if (input.setting !== undefined && !(settingNames as string[]).includes(input.setting.trim())) {
        const added = (campaignSystem(root, context)?.settings ?? []).map((setting) => setting.name);
        throw new Error(`There is no setting "${input.setting}". The settings are: ${[...settingNames, ...added].join(", ")}.`);
    }

    if (input.add !== undefined && input.setting !== undefined && entrySettingNames.includes(checkSettingName(input.setting))) {
        throw new Error(`"${input.setting}" takes entries by name as the value, such as setting counters, value '${counterShape}'; remove takes their names.`);
    }

    if (listChange && (input.setting === undefined || (input.value !== undefined && !entrySettingNames.includes(checkSettingName(input.setting))))) {
        throw new Error('Give add or remove with a list setting and no value, such as setting lines, add "spiders".');
    }

    // How much the master keeps in mind is the player's too: it is their plan that pays for it (D-646).
    if (input.setting?.trim() === "memory" && input.value !== undefined && context.terminal !== true && context.actor !== "player") {
        throw new Error("memory is the player's to choose, never yours: tell them they can set it on the dashboard's Settings. Nothing changed.");
    }

    if (input.setting?.trim() === "system" && input.value !== undefined) {
        checkSystemOpen(root, context, input.value);
    }

    // An engine's setting the game offers only some values of (DAT-16).
    const refused = input.setting === undefined || input.value === undefined ? undefined : offerRefusal(root, context, input.setting.trim(), input.value);

    if (refused !== undefined) {
        throw new Error(refused);
    }
}

/** Writes the change of a setting, with its line of the log when it changed something; what to say of it. */
function writeChange(root: string, context: Context, input: ConfigInput): string[]
{
    const { value, add, remove } = input;

    if (input.setting === undefined || [value, add, remove].every((given) => given === undefined)) {
        return [];
    }

    const setting = checkSettingName(input.setting);
    const none = value?.trim().toLowerCase() === "none";

    const logged = (changed: boolean, data: { setting: string; value?: string; add?: string[]; remove?: string[]; }): void => {
        if (changed) {
            appendLogEntry(root, newDatedLogEntry(root, context, "config-changed", "public", data));
        }
    };

    // The items of a custom difficulty or rigor, each at a level it takes (T-132).
    const custom = customOf(setting);

    if (custom !== undefined) {
        const name = customSettings[custom];
        logged(changeMapSetting(root, name, { set: value === undefined ? undefined : customEntries(custom, value), remove }), { setting: name, value, remove });
        // Kept for when it is chosen, but played only then.
        return playedEngineSetting(root, context, custom) === customLevel ? [] : [`${name} plays only while ${custom} is custom.`];
    }

    if (setting === "widgets") {
        const set = value === undefined ? undefined : entriesOf(setting, value);
        checkWidgetSpots(root, context, set ?? {});
        logged(changeMapSetting(root, setting, { set, remove }), { setting, value, remove });
        return [];
    }

    // What whoever runs the adventure needs, checked by the manifest's rules before it is written (D-627).
    if (setting === "adventure") {
        const set = value === undefined ? undefined : adventureEntries(value);
        checkAdventureData(set ?? {});
        logged(changeMapSetting(root, setting, { set, remove }), { setting, value, remove });
        return [];
    }

    // What the campaign adds to its game system, checked with the system before it is written (CAM-1, CAM-3).
    if (mapSettingNames.includes(setting)) {
        const change = { set: value === undefined ? undefined : entriesOf(setting, value), remove };
        checkAdditions(root, context, setting, change);
        const replaced = replacedEntries(root, context, setting, Object.keys(change.set ?? {}));
        logged(changeMapSetting(root, setting, change), { setting, value, remove });
        return replaced;
    }

    if (value === undefined) {
        logged(changeListSetting(root, setting, { add, remove }), { setting, add, remove });
    } else if (none && listSettingNames.includes(setting)) {
        // A list answered with none still answers the setup (MOD-3).
        logged(changeListSettingToNone(root, setting), { setting, value: "none" });
    } else if (none && freeSettingNames.includes(setting)) {
        logged(clearSetting(root, setting), { setting, value: "none" });
    } else {
        writeValue(root, context, setting, value, logged);
    }

    return [];
}

/** Writes a setting of one value: a difficulty or a rigor made custom starts from the preset played until then, each item not yet written at its level (T-132). */
function writeValue(root: string, context: Context, setting: SettingName, value: string, logged: (changed: boolean, data: { setting: string; value: string; }) => void): void
{
    // Settings that do not read yet are mended one at a time: only a level reads the others first.
    const levelled = setting === "difficulty" || setting === "rigor" ? setting : undefined;
    const before = levelled === undefined ? undefined : readSettings(root)[levelled];

    if (changeSetting(root, setting, settingValue(root, setting, value, context))) {
        logged(true, { setting, value });
        // What the next campaign's setup suggests; a custom difficulty or rigor is this campaign's own (T-134).
        const chosen = (readSettings(root) as Record<string, unknown>)[setting];

        if (chosen !== customLevel) {
            rememberChoice(context.home, root, setting, chosen);
        }
    }

    if (levelled !== undefined && readSettings(root)[levelled] === customLevel) {
        const written = readSettings(root)[customSettings[levelled]] ?? {};
        const unwritten = Object.entries(startingLevels(levelled, before)).filter(([item]) => !Object.hasOwn(written, item));

        if (unwritten.length > 0) {
            changeMapSetting(root, customSettings[levelled], { set: Object.fromEntries(unwritten) });
        }
    }
}

/** What the change brings to the chat that made it: the part of the instructions it gives anew, once. */
function partAfter(root: string, context: Context, input: ConfigInput, settings: ReturnType<typeof readSettings>, systemBefore: string | undefined): string
{
    // The master's own change of the mentor brings its part, once in the chat; the player's comes with the news of the dashboard (D-347).
    const changed = input.value !== undefined && context.actor !== "player" ? input.setting?.trim() : undefined;
    // And of how the master writes, the parts as they are now (D-395).
    const style = styleSettingNames.includes(changed ?? "") ? stylePart(root, context) : "";
    // And of the length, past the setup, how to size the adventures now (D-558); entering play gives it otherwise.
    const sized = changed === "length" && campaignMode(root, campaignWorld(root, context)) !== "setup";
    const length = !sized ? "" : settings.length === "open" ? "The campaign is open now: the adventures take the size the story asks, one after another." : lengthPart(root, context);
    // An author or the player's words taken away: what holds now, as the dashboard's news says it.
    const cleared = changed !== undefined && input.value?.trim().toLowerCase() === "none" ? wordsOf(changed)?.cleared : undefined;
    // And of a new system, its own lines of the parts the chat read without them.
    const newSystem = changed === "system" && comparableText(settings.system ?? "") !== comparableText(systemBefore ?? "") ? newSystemLines(root, context) : "";
    return changed === "mentor"
        ? mentorPart(root, context, settings.mentor)
        : [cleared === undefined ? "" : `${cleared.charAt(0).toUpperCase()}${cleared.slice(1)}.`, style, length, newSystem].filter((text) => text !== "").join("\n\n");
}

const ordersKept = "Kept until the player lifts it; the lines and veils still come first. An order for this scene only stays in the scene; when unsure, ask in one [OOC: …].";

// The settings a campaign for writing lists even unset: what its adventure is (D-627).
const writingSettingNames: SettingName[] = ["name", "kind", "language", "system", "premise", "adventure"];

// The settings of free words the player may leave unset again, with the value none, and all those of how the master writes (D-395); place-server so too, back
// to the geocoder the project's site names (CIT-13).
const freeSettingNames: SettingName[] = ["author", "style", "calendar", "place-server"];

/**
 * A system chosen in the chat brings its own lines of the parts the instructions gave without it: the co-author's writing and adventure (D-627), the master's
 * of the mode (MOD-5); only the system's, as the core's are already read. None for none, or for a system without them.
 */
function newSystemLines(root: string, context: Context): string
{
    let system: GameSystem | undefined;

    try {
        system = campaignSystem(root, context);
    } catch {
        // A system that does not read is said by status.
        return "";
    }

    const mode = campaignKind(root) === "writing" ? undefined : campaignMode(root, campaignWorld(root, context));
    const parts = mode === undefined
        ? [{ name: "writing", about: "writing" }, { name: "adventure", about: "the adventure's rules" }]
        : [{ name: mode.replace(" ", "-"), about: mode === "setup" ? "the setup" : mode }];
    const lines = parts.flatMap(({ name, about }) => {
        const part = system?.parts[name];
        return part === undefined ? [] : [`On ${about}${part.replace ? ", in place of what your instructions say of it" : ""}:\n\n${part.text}`];
    });
    return system === undefined || lines.length === 0 ? "" : [`The game system ${system.name} adds to your instructions; follow it from now on.`, ...lines].join("\n\n");
}

/** A setting the game system adds, shown, or changed to one of its values (DAT-10); refused with them for any other. */
function systemSettingResult(
    root: string,
    context: Context,
    setting: SystemSetting,
    input: { value?: string; add?: string[]; remove?: string[]; },
): { settings: Record<string, unknown>; note: string; replaced: string[]; part?: string; }
{
    if (input.add !== undefined || input.remove !== undefined) {
        const example = setting.text === undefined ? `, such as setting ${setting.name}, value ${setting.values[0].value}` : "";
        throw new Error(`${setting.name} takes one value, ${valuesText(setting)}${example}. Nothing changed.`);
    }

    if (setting.text !== undefined && input.value !== undefined) {
        return ownWordsResult(root, context, setting, input.value.replace(/\s+/g, " ").trim(), setting.text);
    }

    if (input.value !== undefined) {
        const given = input.value.trim();
        const value = setting.values.find((candidate) => comparableText(candidate.value) === comparableText(given));

        if (value === undefined) {
            throw new Error(`"${given}" is not a value of ${setting.name}, which takes ${setting.values.map((candidate) => `${candidate.value} (${candidate.means})`).join("; or ")}. Nothing changed.`);
        }

        const before = campaignSystem(root, context)?.version?.name;

        if (changeOtherSetting(root, setting.name, value.value)) {
            appendLogEntry(root, newDatedLogEntry(root, context, "config-changed", "public", { setting: setting.name, value: value.value }));
        }

        // Another version of the rules holds from the next read; what is written stays (VER-4).
        if (setting.name === rulesetSetting && before !== undefined && comparableText(before) !== comparableText(value.value)) {
            return {
                settings: { [setting.name]: systemShownValue(root, context, setting) },
                note: campaignNote(root, context, true),
                replaced: [`From now on the campaign plays the rules ${value.value}, in place of ${before}: the pages already written stay as they are.`, ...unofferedLines(root, context)],
            };
        }

        // The master's own change of a value brings its part, as the player's does with the dashboard's news (DAT-18).
        const part = context.actor === "player" || campaignMode(root, campaignWorld(root, context)) !== "play" ? undefined : valuePart(root, context, setting.name, value.value);
        return {
            settings: { [setting.name]: systemShownValue(root, context, setting) },
            note: campaignNote(root, context, true),
            replaced: unofferedLines(root, context),
            ...(part === undefined ? {} : { part }),
        };
    }

    return { settings: { [setting.name]: systemShownValue(root, context, setting) }, note: campaignNote(root, context, true), replaced: [] };
}

/** A setting of the player's own words changed (DAT-19), or cleared with none. */
function ownWordsResult(root: string, context: Context, setting: SystemSetting, given: string, most: number): ConfigResult
{
    if (given.length > most) {
        throw new Error(`${setting.name} takes at most ${most} letters, and these are ${given.length}. Nothing changed.`);
    }

    const value = given.toLowerCase() === "none" ? undefined : given;

    if (changeOtherSetting(root, setting.name, value)) {
        appendLogEntry(root, newDatedLogEntry(root, context, "config-changed", "public", { setting: setting.name, value: value ?? "none" }));
    }

    return { settings: { [setting.name]: systemShownValue(root, context, setting) }, note: campaignNote(root, context, true), replaced: [] };
}

/** A setting's value as config writes it: an installed system by the name it is installed under (D-167), the coins read and checked (MON-1), anything else as given. */
function settingValue(root: string, setting: string, value: string, context: Context): unknown
{
    if (setting === "calendar") {
        const read = yamlValue(value, "the calendar", "months: [{name: January, days: 31, season: winter}, ...]");

        try {
            return readCalendar(read);
        } catch (error) {
            throw new Error(`${error instanceof Error ? error.message : String(error)} Nothing changed.`);
        }
    }

    if (setting === "calendar-start") {
        return calendarStartValue(root, context, value);
    }

    // The game time between sessions (D-133): it stops, or runs at a rate of game time to real time.
    if (setting === "between-sessions") {
        if (readBetweenSessions(value) === undefined) {
            throw new Error(`"${value}" is no between-sessions: give stops, the game time that passes for a real time, such as 1d per 7d, or real, for a game whose clock is always the player's own. Nothing changed.`);
        }

        return value.trim().replace(/\s+/g, " ");
    }

    return setting === "coins" ? newCoins(root, value, context) : setting === "system" ? installedSystemName(value, context, "config") : value;
}

/**
 * The system stays once the campaign has a player character, whose sheet is written in it, whatever the mode (D-519): another installed one, or none, is
 * refused, with a new campaign as the way; the same one, by any case, is no change.
 */
function checkSystemOpen(root: string, context: Context, value: string): void
{
    const current = readTextSetting(root, "system");
    // A name that is no installed system is said as such first; none takes the system away.
    const asked = value.trim().toLowerCase() === "none" ? value : installedSystemName(value, context, "config");

    if (current === undefined || comparableText(current) === comparableText(asked)) {
        return;
    }

    // An adventure is written for one system: a campaign for writing keeps its own from its first page, as a game from its first player character (AUT-1).
    if (campaignKind(root) === "writing") {
        if (campaignWorld(root, context).pages.some((page) => page.system === undefined)) {
            const name = readSettings(root).name;
            throw new Error(
                `${name} is being written for ${current}, and has pages already: an adventure keeps its system. To write one for another, start a new adventure with init, kind writing. Nothing changed.`,
            );
        }

        return;
    }

    const players = playersOfTheGame(root, context);

    if (players.length > 0) {
        const name = readSettings(root).name;
        throw new Error(
            `The system of ${name} is ${current}, and the game has begun with ${players.join(", ")}: a campaign keeps its system. To play another, start a new campaign with init. Nothing changed.`,
        );
    }
}

/** When the story starts, day 1 or a day of the campaign's calendar (TIM-8), checked and written as given. */
function calendarStartValue(root: string, context: Context, value: string): string
{
    // Today's own day, for a game that starts when it is played (TIM-9), as an adventure in real time asks: only our calendar has it.
    if (value.trim().toLowerCase() === "today" && campaignCalendar(root, context).calendar === realCalendar) {
        const now = context.now();
        return `${now.getDate()} ${realCalendar.months[now.getMonth()].name} ${now.getFullYear()}`;
    }

    try {
        readCalendarStart(value, campaignCalendar(root, context).calendar);
    } catch (error) {
        throw new Error(`${error instanceof Error ? error.message : String(error)} Nothing changed.`);
    }

    return value.trim().replace(/\s+/g, " ");
}

/** The coins given to config, refused when money already written in the world would no longer read as money with them (MON-1). */
function newCoins(root: string, text: string, context: Context): Record<string, number | string>
{
    const coins = readCoins(text);
    const before = campaignCoins(root, context).coins;

    if (before === undefined) {
        return coins;
    }

    const after = coinList(coins);
    const scene = readOpenScene(root).scene;
    const world = campaignWorld(root, context);
    const holders = [...world.pages.map((page) => ({ name: page.name, fields: page.fields })), ...Object.entries(scene?.copies ?? {}).map(([name, copy]) => ({ name, fields: copy }))];
    // A field the game system declares is never money (SYS-8).
    const lost = holders.flatMap((holder) =>
        Object.entries(holder.fields).filter(([field, value]) => declaredKind(world, field) === undefined && readAmount(value, before) !== undefined && readAmount(value, after) === undefined)
            .map(([field, value]) => `${holder.name}: ${field} ${String(value)}`)
    );

    if (lost.length > 0) {
        const more = lost.length > 5 ? `, and ${lost.length - 5} more` : "";
        throw new Error(
            `With these coins, money already written would no longer be money: ${lost.slice(0, 5).join("; ")}${more}. Keep their coins in the list (another name works too, such as gp/mo), or change those first. Nothing changed.`,
        );
    }

    return coins;
}
