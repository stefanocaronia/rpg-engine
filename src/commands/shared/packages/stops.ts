// The packages that stop the game (D-613): a game system or an extension the campaign names that the engine cannot use as it is. While one does, the game's
// commands are refused, and those that show or mend it stay open; once fixed, the game goes on, with no restart.
import type { z } from "zod";
import { findCampaign, readTextSetting } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { installedFromFolder, npmPackageName } from "../../../core/files.ts";
import { apiRemedy, ourSystems } from "../../../core/packages/declarations.ts";
import { Refusal } from "../../../core/refusal.ts";
import type { Command } from "../../../core/registry.ts";
import { FileStore, withFiles } from "../../../core/store.ts";
import { comparableText } from "../../../core/text.ts";
import { systemApiProblem, systemFolders, systemPackage } from "../../../systems/index.ts";
import { campaignSystem, refusedExtensionLayers } from "../campaign/world.ts";
import { extensionCodeRefusal, firstLine } from "./code.ts";
import { campaignExtensions } from "./extensions.ts";

/** What fixes a package that stops the game: the engine updated, the package updated, installed, installed again, or taken out of the campaign. */
export type StopRemedy = "update-engine" | "update-package" | "install" | "reinstall" | "remove";

/** A package the campaign names that stops the game (D-613): its name, as package takes it, its kind, what is wrong and what fixes it. */
export interface PackageStop
{
    package: string;
    kind: "system" | "extension";
    problem: string;
    remedy: StopRemedy;
    /** A game system in a folder of its author's, not npm's, that does not read: fixed there by hand, never installed again. */
    byHand?: true;
}

/** The packages of the campaign that stop the game, its game system first, then its extensions in the order campaign.yaml lists them: none when it plays. */
export function packageStops(root: string, context: Context): PackageStop[]
{
    const system = systemStop(root, context);
    const extensions = campaignExtensions(root, context);
    const layers = system === undefined ? refusedExtensionLayers(root, context) : [];
    const found = [
        ...(system === undefined ? [] : [system]),
        ...extensions.stops,
        ...layers.map(({ extension, problem }): PackageStop => ({
            package: extension.package,
            kind: "extension",
            problem: `What the extension ${extension.name} adds to the game system does not read: ${problem}`,
            remedy: "reinstall",
        })),
        ...extensions.extensions.flatMap((extension): PackageStop[] => {
            const refused = extensionCodeRefusal(extension);
            return refused === undefined ? [] : [{ package: extension.package, kind: "extension", problem: `The code of the extension ${extension.name} cannot be used: ${refused}.`, remedy: "reinstall" }];
        }),
    ];
    // One stop per package: the first, which says the most.
    return found.filter((stop, index) => found.findIndex((other) => other.package === stop.package) === index);
}

/** The game's words for the packages that stop it, for the master: each with what is wrong and how to fix it, and who fixes it where, `atTable` at the dashboard's chat. */
export function stopsText(stops: PackageStop[], atTable: boolean): string
{
    return [
        "The game stops: these packages of the campaign cannot be used as they are, and no command of the game runs until they are fixed.",
        ...stops.map((stop) => `- ${stop.problem} To fix: ${remedyText(stop, atTable)}.`),
        "Tell the player, and ask them to fix it on the Packages page of their dashboard, or with the package command once they want it. "
        + "status, instructions, validate and chats still work; status says when the game can go on.",
    ].join("\n");
}

/**
 * A command that, while the packages of the campaign in the folder stop the game (D-613), is refused: one of the game not marked open while stopped. Any
 * other is the command itself.
 */
export function gated<Schema extends z.ZodObject, Result>(command: Command<Schema, Result>): Command<Schema, Result>
{
    if (command.group !== "game" || command.openWhileStopped === true) {
        return command;
    }

    return {
        ...command,
        run: (input, context) => {
            refuseWhileStopped(context);
            return command.run(input, context);
        },
    };
}

/** Throws the refusal of D-613 when the campaign in the context's folder has packages that stop the game; a campaign that does not read is the command's to say. */
export function refuseWhileStopped(context: Context): void
{
    let stops: PackageStop[] = [];

    try {
        const root = findCampaign(context.folder);
        stops = root === undefined ? [] : withFiles(context.files ?? new FileStore(context.systemFolders), () => packageStops(root, context));
    } catch {
        return;
    }

    if (stops.length > 0) {
        throw new Refusal(stopsText(stops, context.chat?.atTable === true), "packages-incompatible", { packages: stops.map((stop) => stop.package).join(", ") });
    }
}

/** The game system campaign.yaml names, when it stops the game: not installed, made for another API, not read, or its code refused or broken. */
function systemStop(root: string, context: Context): PackageStop | undefined
{
    const name = readTextSetting(root, "system");
    const found = name === undefined ? undefined : systemFolders(context.systemFolders).find((candidate) => comparableText(candidate.name) === comparableText(name.trim()));

    if (name === undefined) {
        return undefined;
    }

    if (found === undefined) {
        return { package: name, kind: "system", problem: `The game system ${name} is not installed on this computer.`, remedy: "install" };
    }

    const own = systemPackage(found.folder);
    const stop = (problem: string, remedy: StopRemedy): PackageStop => ({ package: own === undefined || own.package === "" ? found.name : own.package, kind: "system", problem, remedy });
    const unread = systemApiProblem(found.folder);

    if (unread !== undefined) {
        return stop(`The game system ${found.name} cannot be used, because ${unread}.`, apiRemedy(own?.api));
    }

    try {
        campaignSystem(root, context);
    } catch (error) {
        const byHand = npmPackageName(found.folder) === undefined || installedFromFolder(found.folder);
        return { ...stop(`${firstLine(error)}.`, "reinstall"), ...(byHand ? { byHand } : {}) };
    }

    const code = context.systemCode?.[found.name];

    if (code !== undefined && "refused" in code) {
        return stop(`The code of the game system ${found.name} ${code.refused}.`, "reinstall");
    }

    return code !== undefined && "problem" in code ? stop(`The code of the game system ${found.name} cannot load: ${code.problem}.`, "reinstall") : undefined;
}

/** What fixes a package that stops the game, in the master's words; at the dashboard's chat, by the page's own controls alone (D-658). */
function remedyText(stop: PackageStop, atTable: boolean): string
{
    if (stop.byHand === true) {
        return "fix it by hand in its folder, as said";
    }

    switch (stop.remedy) {
        case "update-engine":
            return atTable
                ? "RPG Engine must be updated first: the player updates it on the Packages page, which then says how to play on with it"
                : "RPG Engine must be updated first: the player updates it on the Packages page, or as they installed it, then opens a new chat";
        case "update-package":
            return `install a newer version of it, made for this RPG Engine: package install ${stop.package}`;
        case "install":
            return stop.kind === "extension" || ourSystems.some((one) => comparableText(one.name) === comparableText(stop.package))
                ? `install it: package install ${stop.package}`
                : "ask the player which game they play: install its package, or play another game system with config, setting system";
        case "reinstall":
            return `install it again, or another version: package install ${stop.package}`;
        case "remove":
            return `take it out of the campaign: package remove ${stop.package}`;
    }
}
