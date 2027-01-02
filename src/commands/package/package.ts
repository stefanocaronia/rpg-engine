// The package command: lists, asks npm, installs from npm or as data alone, removes, uninstalls and exports, and says what it did
import { resolve } from "node:path";
import { z } from "zod";
import { findCampaign, requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { readsApi } from "../../core/packages/declarations.ts";
import { Refusal } from "../../core/refusal.ts";
import { defineCommand } from "../../core/registry.ts";
import { comparableText } from "../../core/text.ts";
import { isNewerVersion } from "../../core/version.ts";
import { installedExtensions, readExtension, shortName } from "../../extensions/index.ts";
import { isVerified, packageOrigin } from "../../packages/index.ts";
import type { KindsInstalled, KindsRemoved } from "../shared/books/adventure-kinds.ts";
import type { LayeredPage, LayerLeftOut, LayersInstalled } from "../shared/books/adventure-layers.ts";
import { beginsAtOnce, contentLine, writtenFor } from "../shared/books/adventure-play.ts";
import { type AdventureExported, type AdventureInstalled, type AdventureRemoved, exportAdventure, installedAdventures, levelsText, removeAdventure, storyTouching } from "../shared/books/adventures.ts";
import { readChosen } from "../shared/campaign/chosen.ts";
import { listedExtensions } from "../shared/packages/extensions.ts";
import { avatarInstalledText, avatarLinked, avatarsListed, isAvatarFolder } from "./avatar.ts";
import { installDataPackage, isDataSpec, readDataSpec } from "./data.ts";
import { type InstalledSystem, issuesOf, languagesHere, npmOrigin, systemsHere, usable } from "./here.ts";
import { installed, systemThemeText } from "./install.ts";
import { madeText, newKinds, packageMade } from "./new.ts";
import type { Available, Installed, ListedAvatar, ListedTheme, NeutralKind, PackageResult } from "./result.ts";
import type { SetupAnswered, SuggestedAnswers } from "./setup.ts";
import { isThemeFolder, themeLinked, themesListed } from "./theme.ts";
import { removed, uninstalled } from "./uninstall.ts";

export const packageCommand = defineCommand({
    name: "package",
    description: "The packages of the campaign: extensions such as weather, from npm; adventures, dashboard themes, avatars of the game master and languages, as a .zip, "
        + "a folder or a GitHub link with adventure.yaml, theme.yaml, avatar.yaml or language.yaml; a theme, an avatar or a language serves every campaign on this computer. "
        + "list says those on this computer and those the campaign uses; available, those npm has, and updates; RPG Engine itself is updated by the player on the dashboard's Packages page, never by you. install adds or updates one, on this computer and in the campaign, "
        + "only once the player wants it; one not published by RPG Engine (@rpgengine/…) is someone else's: the player is asked in the host's form, or in a window of their computer; "
        + "a .zip or a folder outside the campaign is read only once the player allows it in a window. "
        + "An adventure is installed when you bring its hook into the story, once the player wants it as the next. "
        + "remove takes one out of the campaign; uninstall takes it off this computer; export writes the campaign's world, as it was at its start, as an adventure; "
        + "new makes a theme, an avatar, a game system or an extension for its author. "
        + "Example: package install weather.",
    group: "campaign",
    positionals: ["action", "name"],
    slow: true,
    input: z.object({
        action: z.enum(["list", "available", "install", "remove", "uninstall", "export", "new"]).describe("list, available, install, remove, uninstall, export or new"),
        name: z.string().optional().describe(
            "the package: its name alone for one of ours, such as weather; another's npm name with its scope, or npm:name without one, its version if wanted; a folder or a .tgz "
                + "file on this computer; an adventure's, a theme's, an avatar's or a language's .zip, folder or https link; an adventure's title to remove it; a theme's, an avatar's or a "
                + "language's name to uninstall it, or theme:<id>, avatar:<id> and language:<code> when an npm package has that name too",
        ),
        author: z.string().min(1).optional().describe("export: who wrote the adventure, as the player wants it credited"),
        license: z.string().min(1).optional().describe("export: the licence the player gives it, such as CC BY 4.0; without one, all rights are reserved"),
        link: z.boolean().optional().describe("install, a theme's or an avatar's folder: read where it is instead of copied, for its author to see each change on the dashboard"),
        folder: z.string().min(1).optional().describe("new: where to make it; else a folder of its name here"),
        kind: z.enum(newKinds).optional().describe("new: what to make, theme (by default), avatar, system or extension; name is its title, or its npm name"),
        pictures: z.boolean().optional().describe("new, an avatar: a picture for each mood instead of one living drawing"),
    }),

    async run(input, context): Promise<PackageResult>
    {
        // A theme's author works anywhere: new, a link, a theme's uninstall and list need no campaign, and log in one only when there is one.
        const root = findCampaign(context.folder) === undefined ? undefined : requireCampaign(context.folder);
        const name = input.name?.trim();

        if (input.link === true && input.action !== "install") {
            throw new Refusal(`link goes with install of a theme's or an avatar's folder, as package install <folder> --link; not with ${input.action}. Nothing changed.`, "not-linkable", { name: name ?? "" });
        }

        if (input.kind !== undefined && input.action !== "new") {
            throw new Refusal(`kind goes with new, as package new "Starforged" --kind system; not with ${input.action}. Nothing changed.`, "kind-without-new", { name: name ?? "" });
        }

        if (input.pictures === true && (input.action !== "new" || input.kind !== "avatar")) {
            throw new Refusal(`pictures goes with new of an avatar, as package new "Old Wizard" --kind avatar --pictures. Nothing changed.`, "pictures-without-avatar", { name: name ?? "" });
        }

        if (input.action === "list") {
            return listed(root, context);
        }

        if (input.action === "new" || input.link === true) {
            if (name === undefined || name === "") {
                throw new Error(
                    input.action === "new"
                        ? 'Give the new package\'s title or npm name, such as package new "Old Parchment" for a theme, or package new "Starforged" --kind system.'
                        : "Give the theme's or the avatar's folder to link, such as package install ../my-theme --link.",
                );
            }

            if (input.action === "new") {
                return packageMade(root, context, input.kind ?? "theme", name, input.folder, input.pictures === true ? "pictures" : "drawing");
            }

            const folder = linkableFolder(context, name);
            await readChosen(root, context, folder, packageRead);
            return isThemeFolder(folder) ? themeLinked(root, context, folder) : avatarLinked(root, context, folder);
        }

        if (root === undefined && input.action === "uninstall" && name !== undefined && name !== "") {
            return await uninstalled(undefined, context, name);
        }

        const campaign = root ?? requireCampaign(context.folder);

        if (input.action === "available") {
            return await available(context);
        }

        if (input.action === "export") {
            return { kind: "exported", ...exportAdventure(campaign, context, { author: input.author, license: input.license }) };
        }

        if (name === undefined || name === "") {
            throw new Error(`Give the package to ${input.action}, such as package ${input.action} weather.`);
        }

        if (input.action === "install" && isDataSpec(name)) {
            // A .zip or a folder of this computer, by the path readDataSpec reads; a link is the web's, free.
            if (!/^https:\/\//i.test(name)) {
                await readChosen(campaign, context, resolve(name), packageRead);
            }

            return await installDataPackage(campaign, context, await readDataSpec(name, context), name);
        }

        if (input.action === "install") {
            return await installed(campaign, context, name);
        }

        const adventure = installedAdventures(campaign).find((one) => comparableText(one.title) === comparableText(name));

        if (input.action === "remove" && adventure !== undefined) {
            return { kind: "adventure-removed", ...removeAdventure(campaign, context, adventure) };
        }

        return input.action === "remove" ? removed(campaign, context, name) : await uninstalled(campaign, context, name);
    },

    format(result)
    {
        if (result.kind === "adventure-installed") {
            return adventureText(result);
        }

        if (result.kind === "adventure-removed") {
            return removedText(result);
        }

        if (result.kind === "exported") {
            return exportText(result);
        }

        if (result.kind === "package-made") {
            return madeText(result);
        }

        if (result.kind === "language-installed") {
            const { language } = result;
            return [
                `Installed ${language.name} (${language.code}) ${language.version}, the dashboard's words made by hand${language.from === "engine" ? "" : ", by someone else"}, for every campaign on this computer.`,
                result.replaced === undefined ? "" : `It takes the place of ${result.replaced}.`,
                result.missing === 0 ? "" : `The ${result.missing} phrases it lacks stay as the dashboard has them, its own or translated on the fly.`,
            ].filter((line) => line !== "").join(" ");
        }

        if (result.kind === "theme-installed") {
            return themeInstalledText(result);
        }

        if (result.kind === "avatar-installed") {
            return avatarInstalledText(result);
        }

        if (result.kind === "system-installed") {
            const { system } = result;
            return [
                `Installed the game system ${system.name}${system.version === undefined ? "" : ` ${system.version}`}, ${system.title}${system.from === "engine" ? "" : ", not verified: at the player's risk"}.`,
                // In a setup with no system yet, the one just installed is chosen next (D-513 (1)).
                system.used
                    ? "The campaign plays it."
                    : result.plays === undefined
                    ? `The campaign has no system yet: if the player chose this one, set it with config, setting system, value ${system.name}.`
                    : `It is for a new campaign, chosen in its setup: this one plays ${result.plays}.`,
                !system.code ? "" : result.plays === undefined ? "Its code runs once config sets it." : codeText(result.loaded),
                systemThemeText(result.theme),
                systemThemeText(result.avatar, "avatar"),
            ].filter((line) => line !== "").join(" ");
        }

        if (result.kind === "removed") {
            return `The campaign no longer uses ${result.name}: its commands and its parts of your instructions are gone; what it kept in the campaign stays, and comes back if it is installed again.${neutralText(result.neutral)}`;
        }

        if (result.kind === "uninstalled") {
            return result.extension
                ? `${result.name} is off this computer${result.wasUsed ? ", and the campaign no longer uses it" : ""}: another campaign that lists it asks to install it again.${neutralText(result.neutral)}`
                : `${result.name} is off this computer.`;
        }

        if (result.kind === "installed") {
            const { extension } = result;
            const what = `${extension.name} ${extension.version}${result.verified ? ", verified" : ", not verified: at the player's risk"}`;
            const said = [
                `${result.already ? `The campaign already uses ${what}` : `Installed ${what}, and the campaign uses it`}: ${extension.about}.`,
                result.codeLeftOut ? "Its code is not used: the player's yes holds for another version or other files; install it again for their yes." : "",
                result.commands.length === 0 ? "" : `Its commands: ${result.commands.join(", ")}.${result.tools === "" ? "" : ` ${result.tools}`}`,
                Object.keys(extension.parts).length === 0 ? "" : `Its parts of your instructions are given when they apply: ${Object.keys(extension.parts).join(", ")}.`,
                suggestedText(result.suggested),
                ...(result.begins ?? []),
            ].filter((line) => line !== "").join(" ");
            return result.part === undefined ? said : `${said}\n\nIts part for now:\n\n${result.part}`;
        }

        if (result.kind === "available") {
            if (result.failed !== undefined) {
                return `npm could not be asked: ${result.failed}.`;
            }

            const lines = result.packages.map((one) => {
                const here = one.installed === undefined ? "" : one.update ? `, installed ${one.installed}: an update` : ", installed";
                const by = one.author === undefined ? "" : ` by ${one.author}`;
                const newer = one.newer === undefined ? "" : ` (its ${one.newer.version} needs ${one.newer.engine === undefined ? "a newer rpg-engine" : `rpg-engine ${one.newer.engine}`})`;
                return `${one.name} ${one.version}${one.verified ? "" : " (not verified)"}${by}${here}${newer}${one.description === undefined ? "" : `: ${one.description.replace(/\.$/, "")}`}`;
            });
            return `On npm: ${lines.length === 0 ? "none" : lines.join("; ")}.`;
        }

        const installedLines = result.installed.map((one) =>
            "broken" in one ? `${one.name} (broken: ${one.broken}; install it again)` : `${one.name} ${one.version}${one.from === "engine" ? "" : " (not verified)"}${one.used ? ", used by the campaign" : ""}`
        );
        return [
            `Extensions on this computer: ${installedLines.length === 0 ? "none" : installedLines.join("; ")}.`,
            result.missing.length === 0 ? "" : `The campaign lists, not installed here: ${result.missing.join(", ")}; install each with package install.`,
            `Game systems: ${result.systems.map(systemLine).join("; ")}.`,
            result.adventures.length === 0 ? "" : `Its adventures: ${result.adventures.map((one) => `${one.title} ${one.version}${one.since === undefined ? "" : `, since ${one.since}`}`).join("; ")}.`,
            result.languages.length === 0 ? "" : `Languages of the dashboard: ${result.languages.map((one) => `${one.name} (${one.code})${one.version === "" ? "" : ` ${one.version}`}`).join("; ")}.`,
            result.themes.length === 0 ? "" : `Themes of the dashboard, which the player chooses in Settings: ${result.themes.map(themeLine).join("; ")}.`,
            result.avatars.length === 0 ? "" : `Avatars of the game master, which the player chooses in Settings: ${result.avatars.map(avatarLine).join("; ")}.`,
            "package available says those npm has, and updates.",
        ].filter((line) => line !== "").join("\n");
    },
});

/** What the master hears of an adventure installed (D-483 (5)): what it is in a few lines, then what to read and where it starts, never its text. */
export function adventureText(result: AdventureInstalled & { setup?: SetupAnswered; }): string
{
    const { manifest } = result;
    const by = manifest.author === undefined ? "" : ` by ${manifest.author}`;
    const rights = manifest.license ?? "all rights reserved";
    const counts = Object.entries(result.counts).map(([kind, count]) => `${count} ${kind}`).join(", ");
    const start = result.start === undefined
        ? ""
        : result.start.placed
        ? ` It starts in [[${result.start.name}]].`
        : ` It starts in [[${result.start.name}]], in no place of the world yet: write it into the place that holds it, or give it a position, and a road from where it is reached.`;
    const read = manifest.opening === undefined ? "Read its places and quests" : `Show [[${manifest.opening}]] and the pages it says to read first`;
    return [
        `${result.already ? "The campaign already has" : "Installed"} the adventure ${manifest.title} ${manifest.version}${by} (${rights}): ${manifest.about.replace(/\.$/, "")}. ${counts}.`,
        writtenFor(manifest.levels === undefined ? undefined : levelsText(manifest.levels)),
        contentLine(manifest.content.join(", ")),
        result.firstDate === undefined
            ? ""
            : result.shift === 0
            ? `Its first date: [[${result.firstDate.page}]], on ${result.firstDate.date}.`
            : `Its dates moved ${result.shift} days: the first, [[${result.firstDate.page}]], on ${result.firstDate.date}.`,
        result.textDates === 0 ? "" : result.textDates === 1 ? "1 date in its text stays as written: count it from today." : `${result.textDates} dates in its text stay as written: count them from today.`,
        result.shadows.length === 0 ? "" : `Its pages take the place of the game system's: ${result.shadows.join(", ")}.`,
        result.covers.length === 0 ? "" : `Its rules take the place of the game system's: ${result.covers.join(", ")}.`,
        result.ignored.length === 0 ? "" : `Left out, no part of an adventure: ${result.ignored.join(", ")}.`,
        ...layersText(result.layers),
        ...kindsText(result.squareKinds),
        ...setupText(result.setup),
        // One that answers the whole setup is what the campaign is for: it begins at once.
        result.setup !== undefined && result.setup.missing === undefined
            ? `${read}: it is all this campaign plays.${start} ${beginsAtOnce}`
            : `${read} before you narrate.${start} Bring a hook into the story: the adventure begins when the player takes it.`,
    ].filter((line) => line !== "").join(" ");
}

/** What the master hears of an extension set as the campaign's adventure suggests (ADV-11), with what the player is to know of it. */
function suggestedText(suggested: SuggestedAnswers | undefined): string
{
    return suggested === undefined ? "" : [
        suggested.set.length === 0 ? "" : `Set as the adventure ${suggested.by} suggests, and the player changes it when they want: ${suggested.set.join(", ")}.`,
        suggested.set.length === 0 || suggested.says.length === 0 ? "" : `Tell the player off-game: ${suggested.says.join("; ")}.`,
        suggested.refused.length === 0 ? "" : `Not taken: ${suggested.refused.join("; ")}.`,
    ].filter((line) => line !== "").join(" ");
}

/** What the master hears of the setup an adventure answers (ADV-9): the settings it chose, those that do not read, and what is still to agree. */
function setupText(setup: SetupAnswered | undefined): string[]
{
    return setup === undefined ? [] : [
        setup.set.length === 0 ? "" : `Its author chose for the player, who changes them when they want: ${setup.set.join(", ")}.`,
        setup.refused.length === 0 ? "" : `Not taken: ${setup.refused.join("; ")}.`,
        setup.missing === undefined ? "" : `${setup.missing.charAt(0).toUpperCase()}${setup.missing.slice(1)}.`,
    ];
}

/** What the master hears of an adventure's layers (ADV-8): the pages of the game system they change, with their type, and those left out, with why. */
function layersText(layers: LayersInstalled): string[]
{
    // With the values, so that the master can write any of them into the campaign's own layer.
    const kept = layers.kept.map((one) => {
        const sections = one.sections.length === 0 ? [] : [`the section${one.sections.length === 1 ? "" : "s"} ${one.sections.join(", ")}`];
        const gave = [...Object.entries(one.fields).map(([field, value]) => `${field} ${value}`), ...sections, ...(one.introduction ? ["the introduction"] : [])];
        return `The campaign's own layer over ${one.page} stays: the adventure's is left out (it gave ${gave.join(", ")}).`;
    });
    return [
        layers.changed.length === 0 ? "" : `Its layers change pages of the game system for the whole campaign: ${typedPages(layers.changed)}; show says what each changes.`,
        ...kept,
        layers.stray.length === 0 ? "" : `Left out, as the rules the campaign plays have no such page: ${layers.stray.join(", ")}.`,
    ];
}

/** What the master hears of an adventure's kinds of square (GRD-7): those the maps of every place may name now, and those the campaign keeps its own of. */
function kindsText(kinds: KindsInstalled): string[]
{
    return [
        kinds.added.length === 0 ? "" : `Its kinds of square are the campaign's now, for the legend of any map: ${kinds.added.join(", ")}.`,
        ...kinds.kept.map((one) => `The campaign's own kind of square ${one.name} stays: the adventure's is left out (it gave ${one.gave}).`),
    ];
}

/** The kinds of square that came with a package just taken out and maps of the campaign still draw (GRD-7), with what to do; empty with none. */
function neutralText(neutral: NeutralKind[] = []): string
{
    const drawn = neutral.map((one) => `${one.kind} (${one.places.join(", ")})`).join("; ");
    return neutral.length === 0
        ? ""
        : ` Maps still draw kinds of square that came with it, neutral from now on: ${drawn}. Give each another kind in the map's legend, or declare it with config square-kinds.`;
}

/** What the master hears of the kinds of square an adventure brought, once it is taken out (GRD-7). */
function kindsRemovedText(kinds: KindsRemoved): string[]
{
    return [
        kinds.gone.length === 0 ? "" : `Its kinds of square are out of campaign.yaml: ${kinds.gone.join(", ")}.`,
        kinds.shared.length === 0 ? "" : `Another adventure of the campaign brought these too, and keeps them: ${kinds.shared.join(", ")}.`,
        kinds.drawn.length === 0 ? "" : `Maps of the campaign draw ${kinds.drawn.join(", ")}, which it brought: they stay the campaign's.`,
        kinds.changed.length === 0 ? "" : `${kinds.changed.join(", ")}, which it brought, changed since: they stay the campaign's, and config square-kinds --remove <name> takes one off.`,
    ];
}

/** What the master hears of an adventure taken out (ADV-6, ADV-8): its files gone, the pages of the game system its layers change no more, and the layers that stay. */
function removedText(result: AdventureRemoved): string
{
    return [
        `${result.title} is out of the campaign, with the files it wrote.`,
        result.layers.length === 0 ? "" : `Its layers are off ${typedPages(result.layers)}: each reads as the game system writes it again.`,
        result.layersKept.length === 0 ? "" : `What it layered over ${result.layersKept.join(", ")} was changed since it came, and stays the campaign's: write the page with layer and reset takes it off.`,
        ...kindsRemovedText(result.squareKinds),
    ].filter((line) => line !== "").join(" ");
}

/** "Bog Hound (creature), Hardtack (item)": pages of the game system, each with its type. */
function typedPages(pages: LayeredPage[]): string
{
    return pages.map((one) => (one.type === undefined ? one.page : `${one.page} (${one.type})`)).join(", ");
}

/** The packages on this computer, and those the campaign lists and does not find there: at once, without npm (D-442); outside a campaign, those on this computer. */
function listed(root: string | undefined, context: Context): PackageResult
{
    const used = root === undefined ? [] : Object.keys(listedExtensions(root));
    const here = installedExtensions(context.extensionFolders ?? []).map((found): Installed => {
        const issues = issuesOf(found.folder);

        try {
            const extension = readExtension(found.folder);
            return {
                name: extension.name,
                package: extension.package,
                version: extension.version,
                title: extension.title,
                about: extension.about,
                ...npmOrigin(extension.package, found.folder),
                code: extension.code !== undefined || extension.page !== undefined,
                used: used.includes(extension.package),
                ...issues,
            };
        } catch (error) {
            return { name: shortName(found.package), package: found.package, broken: error instanceof Error ? error.message : String(error), ...issues };
        }
    });
    const adventures = root === undefined
        ? []
        : installedAdventures(root).map((one) => ({
            title: one.title,
            version: one.version,
            ...packageOrigin({ by: "data", source: one.from, author: one.author }),
            ...(one.since === undefined ? {} : { since: one.since }),
            removable: storyTouching(root, one) === undefined,
        }));
    const systems = systemsHere(root ?? context.folder, context);
    return { kind: "list", installed: here, missing: used.filter((name) => !here.some((one) => one.package === name)), adventures, systems, languages: languagesHere(context), themes: themesListed(context), avatars: avatarsListed(context) };
}

/** The extensions npm has for this rpg-engine's API, ours first, each with the version installed here and whether npm has a newer one (D-442). */
async function available(context: Context): Promise<PackageResult>
{
    const searched = context.packages === undefined ? { failed: "only the game's server and the command line reach npm" } : await context.packages.search();

    if ("failed" in searched) {
        return { kind: "available", packages: [], failed: searched.failed };
    }

    const here = installedExtensions(context.extensionFolders ?? []);
    const packages = searched.filter((one) => one.kind === "extension" && readsApi(one.api, "extension")).map((one): Available => {
        const installed = here.find((found) => found.package === one.name);
        const copy = installed === undefined ? undefined : usable(context, one.name);
        const version = copy?.version;
        return {
            name: shortName(one.name),
            package: one.name,
            version: one.version,
            ...(one.description === undefined ? {} : { description: one.description }),
            ...(one.author === undefined ? {} : { author: one.author }),
            // What npm has is ours by its scope; the copy here is not, when a file or a folder of this computer took its place (D-452).
            verified: isVerified(one.name, copy?.linked ?? false),
            ...(installed === undefined ? {} : { installed: version ?? "broken" }),
            update: version !== undefined && isNewerVersion(one.version, version),
            ...(one.newer === undefined ? {} : { newer: one.newer }),
        };
    });
    return { kind: "available", packages: packages.sort((first, second) => Number(second.verified) - Number(first.verified) || first.name.localeCompare(second.name)) };
}

/** When the code of the system just installed runs, for the campaign that plays it. */
function codeText(loaded: { runs: true; } | { why: string; } | undefined): string
{
    return loaded === undefined ? "Its code runs from the next start of the game's server." : "runs" in loaded ? "Its code runs from now." : `Its code does not run: ${loaded.why.replace(/\.$/, "")}.`;
}

/** A game system as list says it: its name and version, from which package, and whether the campaign plays it. */
function systemLine(system: InstalledSystem): string
{
    const from = system.package === undefined ? ", the engine's own" : ` from ${system.package}${system.from === "engine" ? "" : " (not verified)"}`;
    return `${system.name}${system.version === undefined ? "" : ` ${system.version}`}${from}${system.used ? ", played by the campaign" : ""}`;
}

/** A theme as list says it: with its version, the folder a linked one is read from, and why it is not offered while it fails a check. */
function themeLine(theme: ListedTheme): string
{
    const named = `${theme.name}${theme.version === undefined ? "" : ` ${theme.version}`}${theme.linked === undefined ? "" : `, linked from ${theme.linked}`}`;
    const variants = theme.variantProblems === undefined ? "" : ` (a variant of its colours is not offered: ${theme.variantProblems[0]})`;
    return theme.problems === undefined ? `${named}${variants}` : `${named} (not offered: ${theme.problems[0]})`;
}

/** An avatar as list says it: with its version, the folder a linked one is read from, and why it is not offered while it fails a check. */
function avatarLine(avatar: ListedAvatar): string
{
    const named = `${avatar.name}${avatar.version === undefined ? "" : ` ${avatar.version}`}${avatar.linked === undefined ? "" : `, linked from ${avatar.linked}`}`;
    return avatar.problems === undefined ? named : `${named} (not offered: ${avatar.problems[0]})`;
}

/** What install says of a theme: copied, linked from its author's folder, or made from the template and linked, with what keeps it from being offered. */
function themeInstalledText(result: Extract<PackageResult, { kind: "theme-installed"; }>): string
{
    const { theme, replaced, linked, problems, variantProblems } = result;
    const named = `${theme.name}${theme.version === undefined ? "" : ` ${theme.version}`}`;
    const was = replaced === undefined ? "" : ` It takes the place of ${replaced.name}${replaced.version === undefined ? "" : ` ${replaced.version}`}.`;
    const variants = variantProblems === undefined ? "" : ` Of its variants of colours, one that does not pass its checks is not offered: ${variantProblems.join("; ")}.`;
    const refused = problems === undefined ? variants : ` It is not offered until it passes its checks: ${problems.join("; ")}.`;

    if (linked === undefined) {
        return `Installed the theme ${named} for every campaign on this computer: the player chooses it in Settings.${was}${variants}`;
    }

    const said = result.made === true
        ? `Made the theme ${named} in ${linked} and linked it: choose it in Settings, in the dashboard of any campaign on this computer. Change its theme.yaml there: the dashboard shows each change by itself.`
        : `Linked the theme ${named}, read from ${linked}: it shows in the dashboard of any campaign on this computer, chosen in Settings, and the dashboard shows each change by itself.`;
    return `${said}${was}${refused}`;
}

// What the player's window says of a package of this computer, outside the campaign, and how they give it instead (D-589 (2)).
const packageRead = {
    title: "A package for the game",
    purpose: "a package of this computer, to install it",
    instead: "add it on the dashboard's Packages page, or type the same package install in their terminal, in the campaign's folder",
};

/** The folder of this computer package install links, a theme's or an avatar's: refused when it is a .zip, a link, an npm name or a folder with neither file at its top. */
function linkableFolder(context: Context, name: string): string
{
    const folder = resolve(context.folder, name);

    if (/\.zip$/i.test(name) || /^https?:\/\//i.test(name) || !(isThemeFolder(folder) || isAvatarFolder(folder))) {
        throw new Refusal(
            `${name} cannot be linked: link takes a theme's or an avatar's folder on this computer, with theme.yaml or avatar.yaml at its top. Give that folder, or install without link to copy a package. Nothing changed.`,
            "not-linkable",
            { name },
        );
    }

    return folder;
}

/** What the master hears of an export (ADV-7, ADV-8): the file, what it came from, the layers it carries and what stayed out. */
function exportText(result: AdventureExported): string
{
    const layersOut = (why: LayerLeftOut["why"], what: string): string => {
        const names = result.leftOut.layers.filter((one) => one.why === why).map((one) => one.name);
        return names.length === 0 ? "" : `${what} (${names.join(", ")})`;
    };

    const out = [
        result.leftOut.characters.length === 0 ? "" : `the player characters (${result.leftOut.characters.join(", ")})`,
        result.leftOut.adventures.length === 0 ? "" : `the adventures it installed (${result.leftOut.adventures.join(", ")})`,
        layersOut("adventure", "the layers an installed adventure brought, not changed since"),
        layersOut("no-page", "the layers over no page of the game system, which validate names"),
        layersOut("forbidden", "the layers that write what a layer cannot change, which validate names with the fields to take out"),
        layersOut("unread", "the layers that do not read, which validate names with what to fix"),
        result.leftOut.aliases.length === 0
            ? ""
            : `the aliases that another of its pages answers to (${result.leftOut.aliases.map((one) => `${one.alias} of ${one.page}`).join(", ")})`,
        result.leftOut.squareKinds.length === 0 ? "" : `the kinds of square of campaign.yaml, which do not read and validate says why (${result.leftOut.squareKinds.join(", ")})`,
    ].filter((part) => part !== "");
    const kinds = result.layers.length === 0 ? "pages" : "pages or layers";
    return [
        `Wrote ${result.file}: ${result.pages} pages, from ${result.from}${out.length === 0 ? "" : `, without ${out.join(" and ")}`}.`,
        result.layers.length === 0 ? "" : `It carries the campaign's layers over pages of the game system, as they are now: ${typedPages(result.layers)}.`,
        result.squareKinds.length === 0 ? "" : `It carries the campaign's kinds of square, as they are now: ${result.squareKinds.join(", ")}.`,
        result.opening === undefined
            ? "It has no opening page: one tagged opening, with the situation, the hooks, what happens if no one steps in and the pages to read first, and its start, makes it ready."
            : `Its opening is [[${result.opening}]].`,
        result.sourced === undefined
            ? "The player shares it as a file, and only what they have the right to share."
            : `${result.sourced.length} of its ${kinds} come from the player's own documents (source:): ${result.sourced.slice(0, 5).join(", ")}${result.sourced.length > 5 ? "…" : ""}. `
                + "So it says personal use only. Ask the player whether they may share it: only with the document's own license, or their rights to it; if so, export again with that license.",
    ].filter((line) => line !== "").join(" ");
}
