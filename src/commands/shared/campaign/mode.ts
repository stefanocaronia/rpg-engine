// The mode of the campaign, the main state of the game (D-77): setup, session zero or play, each opened by the checklist of the one before (D-221, D-241; MOD-1–MOD-7).
import { basename } from "node:path";
import {
    campaignKind,
    characterWays,
    companionWays,
    diceWays,
    difficulties,
    lastChoices,
    lengths,
    lethalities,
    masterRollWays,
    missingSettings,
    preparations,
    readSettings,
    readStateValues,
    readTextSetting,
    rigors,
    saveModes,
    type SettingName,
    unansweredSettings,
    unitSystems,
} from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { readLog } from "../../../core/log.ts";
import type { Problem } from "../../../core/problem.ts";
import { comparableText } from "../../../core/text.ts";
import { isInParty, type Page, playerCharacters, type World } from "../../../pages/index.ts";
import { findSystem, type GameSystem } from "../../../systems/index.ts";
import { installedAdventures } from "../books/adventures.ts";
import { missingSettingsNote } from "../notes.ts";
import { missingSheetFields } from "../sheet/shown/index.ts";
import { missingWithSystems, offeredLabel, offeredValues } from "./offers.ts";
import { partText } from "./parts.ts";
import { campaignSystem, campaignWorld } from "./world.ts";

/** The modes, in their order (D-75, D-77). */
export const modes = ["setup", "session zero", "play"] as const;

export type Mode = (typeof modes)[number];

/** What a mode lacks before the campaign may leave it: the mode whose checklist is not complete, and its items. */
export interface Blocked
{
    mode: Mode;
    missing: string[];
}

// The engine's own game system, free play, without rules of its own.
const freePlay = "free";

// What the short setup asks, as the line that asks it names it.
const setupItems = { system: "game system", premise: "premise" };

// The settings the setup asks, with the values they take, so that the master offers them as they are (MOD-3).
const settingLabels: Partial<Record<SettingName, string>> = {
    language: "language (a code, such as it)",
    mentor: "mentor (ask how well the player knows the game: never played, tutorial; a little, hints; well, off)",
    premise: "premise (the genre, the tone, a few elements of the world and what the player enjoys most in a game, such as fights, mysteries, talk or exploring, in the player's words)",
    preparation: "preparation (on the fly: the world made just before it is needed; all at the start)",
    length: "length (how long it plays: one evening; a few sessions; open, one adventure after another)",
    difficulty: `difficulty (how hard the world plays: ${difficulties.join(", ")})`,
    lethality: "lethality (what a fall means: narrative, the character never dies; epic, only when it matters; dice, the dice decide)",
    saves: "saves (when the game may go back: permadeath, never but to the start; checkpoint, to the last end of a scene once the player character dies; free, to any save)",
    rigor: "rigor (how closely travel, fatigue, food and the like follow the rules: smooth, glossed over; rules, as written; simulation, beyond them)",
    dice: "dice (who rolls the player character's dice: digital, rpg; physical, the player, who tells you the values)",
    "master-rolls": `master-rolls (your rolls for foes and NPCs: ${masterRollWays.join(", ")}; suggest behind the screen)`,
    units: `units (${unitSystems.join(", ")})`,
    character: "character (made with the player; made by the master, from a few words; the player's own, one they bring)",
    companions: `companions (${companionWays.join(", ")})`,
    "calendar-start": "calendar-start (when the story starts: day 1 to count only the days, or a day of the world, such as 14 April 1491)",
    pictures: "pictures (of places, quests and those met: none; on request; new elements, one for each)",
    "pictures-by": "pictures-by (who makes them: chat, your app by its own means; codex; antigravity; elevenlabs; other, a tool the player names, written by its name; suggest chat)",
    lines: 'lines ("none" is an answer)',
    veils: 'veils ("none" is an answer)',
};

// The same settings by their values alone, as config's results give them in the setup: status gives their meanings (T-168).
const valueLabels: Partial<Record<SettingName, string>> = {
    preparation: `preparation (${preparations.join(", ")})`,
    length: `length (${lengths.join(", ")})`,
    character: `character (${characterWays.join(", ")})`,
    difficulty: `difficulty (${difficulties.join(", ")})`,
    lethality: `lethality (${lethalities.join(", ")})`,
    saves: `saves (${saveModes.join(", ")})`,
    rigor: `rigor (${rigors.join(", ")})`,
    dice: `dice (${diceWays.join(", ")})`,
};

/**
 * The mode the campaign is in: the one state.yaml keeps; for a campaign made before modes, or one whose mode is written wrongly, play once it has had a scene,
 * session zero once it has a player character, setup before (MOD-1).
 */
export function campaignMode(root: string, world: World): Mode
{
    const written = writtenMode(root);
    const known = modes.find((mode) => typeof written === "string" && comparableText(mode) === comparableText(written));

    if (known !== undefined) {
        return known;
    }

    if (readLog(root).some((entry) => entry.type === "scene-opened")) {
        return "play";
    }

    return playerCharacters(world).length > 0 ? "session zero" : "setup";
}

/** A mode written by hand in state.yaml that is no mode: it counts as none (MOD-1), and validate says how to fix it. */
export function modeProblems(root: string): Problem[]
{
    const written = writtenMode(root);
    const known = typeof written === "string" && modes.some((mode) => comparableText(mode) === comparableText(written));

    if (written === undefined || written === null || known) {
        return [];
    }

    return [{ path: "state.yaml", message: `The mode in state.yaml, "${String(written)}", is not a mode: ${modes.join(", ")}.`, fix: "call mode with the one the campaign is in" }];
}

/** The first checklist the campaign must complete before entering `mode`: the setup's, then session zero's; undefined when nothing stops it (MOD-2). */
export function blockingMode(mode: Mode, root: string, context: Context, world: World, brief = false): Blocked | undefined
{
    if (mode === "setup") {
        return undefined;
    }

    const setup = setupMissing(root, context, world, brief);

    if (setup.length > 0) {
        return { mode: "setup", missing: setup };
    }

    const zero = mode === "play" ? sessionZeroMissing(root, context, world) : [];
    return zero.length > 0 ? { mode: "session zero", missing: zero } : undefined;
}

/** "still to agree with the player: lethality (…); set each with config", or what session zero still has to make: what a checklist lacks, as outputs say it. */
export function missingText(blocked: Blocked): string
{
    return blocked.mode === "setup"
        ? `still to agree with the player: ${blocked.missing.join(", ")}; set each with config`
        : `still to make with the player: ${blocked.missing.join("; ")}`;
}

/**
 * What the campaign still needs, as init, config and status say it: before play, the checklist and the call that moves on; in play, the settings still missing (MOD-7).
 * Brief, as config says it, the setup's settings by their values alone: status gives what they mean (T-168).
 */
export function campaignNote(root: string, context: Context, brief = false): string
{
    // A campaign for writing has no modes: only what its short setup lacks (D-627).
    if (campaignKind(root) === "writing") {
        return writingSetupLine(root, context);
    }

    const world = campaignWorld(root, context);
    return checklistLine(campaignMode(root, world), root, context, world, brief)
        ?? missingSettingsNote(missingWithSystems(root, missingSettings(readSettings(root)), context).map((name) => offeredLabel(root, context, name as SettingName) ?? name));
}

/**
 * The line of what the short setup still lacks, the game system and the premise (D-627), as init and status say it, with how to ask each and the language
 * taken from how the author writes; empty once both are set.
 */
export function writingSetupLine(root: string, context: Context): string
{
    const system = readTextSetting(root, "system") === undefined;
    const premise = readTextSetting(root, "premise") === undefined;

    if (!system && !premise) {
        return "";
    }

    // Free said for what it is, with the words status gives it: a small model took "free" for one more system to install.
    const free = findSystem(context.systemFolders, freePlay);
    const offered = free === undefined ? "those installed" : `${free.name} (${free.title}) and those installed`;
    const ask = [
        system ? `the ${setupItems.system}${premise ? " first" : ""}, offering ${offered}` : "",
        premise ? `${system ? "then " : ""}the ${setupItems.premise}, what the adventure is, in one or two sentences` : "",
    ].filter((part) => part !== "");
    const language = readTextSetting(root, "language") === undefined ? "; take the language from how they write and save it with config at once, without asking" : "";
    return `Missing to start: ${[system ? setupItems.system : "", premise ? setupItems.premise : ""].filter((item) => item !== "").join(", ")}. Once you have agreed how you work together, ask the author for ${ask.join(", ")}${language}.`;
}

/** Before play, what the next mode still needs and the call that enters it once the player confirms (MOD-7); undefined in play. */
export function checklistLine(mode: Mode, root: string, context: Context, world: World, brief = false): string | undefined
{
    if (mode === "play") {
        return undefined;
    }

    const next = mode === "setup" ? "session zero" : "play";
    const blocked = blockingMode(next, root, context, world, brief);
    const missing = blocked === undefined ? "nothing is missing" : missingText(blocked);
    const settings = readSettings(root);
    const unnamed = mode === "setup" && settings.premise !== undefined && comparableText(settings.name) === comparableText(basename(root));
    const name = unnamed ? ` The campaign is still named after its folder, ${settings.name}: propose a name that fits the premise, and set it with config name once the player likes it.` : "";
    // With the dashboard open, the setup's closed choices are made there, one at a time (D-370).
    const page = mode === "setup" && context.dashboard !== undefined
        ? ` The player can make the setup's choices on the dashboard, one at a time: offer it, and meanwhile ask in the chat only ${askedInChat(root, context, world)}. `
            + "Ask the rest only when they leave it to you, or once they say they are ready."
        : "";
    // The player's last choices once, with the whole checklist, as the setup begins: never with config's brief one (T-134, T-168).
    const last = mode === "setup" && !brief ? lastChoicesNote(root, context, world) : "";
    return `${missing.charAt(0).toUpperCase()}${missing.slice(1)}.${last} When ${blocked === undefined ? "" : "none is left and "}the player confirms: ${modeCall(next)}.${name}${page}`;
}

/** What the master asks in the chat while the player answers the rest on the page: of these, those still missing, as the launcher asks some before. */
function askedInChat(root: string, context: Context, world: World): string
{
    const missing = setupMissingNames(root, context, world);
    const asked = ([["system", "the game system"], ["premise", "the premise"], ["language", "the language"], ["calendar-start", "the day the story starts"]] as const).filter(([name]) => missing.includes(name)).map(([, words]) => words);
    return asked.length === 0 ? "what they bring up" : asked.length === 1 ? asked[0] : `${asked.slice(0, -1).join(", ")} and ${asked.at(-1) ?? ""}`;
}

/** The part of the instructions of a mode, the core's with the system's (MOD-5): the file setup, session-zero or play. */
export function modePart(mode: Mode, system: GameSystem | undefined): string | undefined
{
    return partText(mode.replace(" ", "-"), system);
}

/** The call that enters a mode, as outputs give it: mode, to "session zero". */
function modeCall(mode: Mode): string
{
    return `mode, to ${mode.includes(" ") ? `"${mode}"` : mode}`;
}

/** The mode state.yaml writes; undefined when it writes none, or cannot be read, which status and validate say elsewhere: the other commands go on. */
function writtenMode(root: string): unknown
{
    try {
        return readStateValues(root).mode;
    } catch {
        return undefined;
    }
}

/** What the setup still has to agree with the player, each setting with the values it takes, the system's own too (MOD-3). */
function setupMissing(root: string, context: Context, world: World, brief: boolean): string[]
{
    const label = (name: SettingName): string | undefined => (brief ? valueLabels[name] : undefined) ?? settingLabels[name];
    return setupMissingNames(root, context, world).map((name) => offeredLabel(root, context, name as SettingName) ?? label(name as SettingName) ?? name);
}

/** The settings the setup still has to agree with the player, the system's own too (MOD-3). */
function setupMissingNames(root: string, context: Context, world: World): string[]
{
    return missingWithSystems(root, unansweredSettings(readSettings(root), world.pages.length > 0, playerCharacters(world).length > 0), context);
}

/**
 * " In their last campaign the player chose dice digital, units metric: offer those first.": the player's choices in their last campaign on this computer for
 * the settings still missing, when the game offers them (T-134), said once with the whole checklist; empty when there are none.
 */
function lastChoicesNote(root: string, context: Context, world: World): string
{
    const last = lastChoices(context.home, root);
    const chosen = setupMissingNames(root, context, world).flatMap((name) => {
        const value = last[name];
        const offered = offeredValues(root, context, name);
        return value === undefined || (offered !== undefined && !offered.includes(value)) ? [] : [`${name} ${value}`];
    });
    return chosen.length === 0 ? "" : ` In their last campaign the player chose ${chosen.join(", ")}: offer those first.`;
}

/** What session zero still has to make (MOD-4): a living player character, the companions the setup said are made in it, and the sheets they keep, whole. */
function sessionZeroMissing(root: string, context: Context, world: World): string[]
{
    const system = campaignSystem(root, context);
    const players = playerCharacters(world).filter(isInParty);
    const companions = world.pages.filter((page) => isInParty(page) && page.fields.role === "companion");
    const way = readSettings(root).companions;
    const made = (way === "made with the player" || way === "made by the master") && companions.length === 0;
    const sheets = [...players, ...companions].flatMap((page) => {
        const missing = sheetLacks(root, system, world, page);
        return missing.length === 0 ? [] : [`${page.name}'s sheet, which lacks ${missing.join(", ")}`];
    });
    return [...(players.length === 0 ? ["a player character"] : []), ...(made ? [`a companion, ${way}`] : []), ...sheets];
}

/**
 * What a character's sheet still lacks (DAT-2). In free play, whose sheet is words alone, nothing for the player character an adventure brings: its author left
 * it so, for the player to be known as they play (ADV-9).
 */
export function sheetLacks(root: string, system: GameSystem | undefined, world: World, page: Page): string[]
{
    const missing = missingSheetFields(system, world, page);
    const isLeftSo = missing.length > 0 && system?.name === freePlay && page.fields.role === "pc" && installedAdventures(root).some((adventure) => adventure.files.includes(page.path));
    return isLeftSo ? [] : missing;
}
