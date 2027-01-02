// The adventures of a campaign (D-476, D-483): installed from a package whole or not at all, taken out while the story has not touched them, and exported as
// they were at the start (ADV-1–ADV-7), with the campaign's layers over its game system as they are now (ADV-8).
import { basename, dirname, join, relative, sep } from "node:path";
import { parse, parseDocument, Scalar, stringify, visit } from "yaml";
import { type AdventureFiles, adventureFolderName, adventureFolders, type AdventureManifest, adventureTarget, manifestLine, packAdventure, readAdventureData, readSuggests, type SuggestedExtension } from "../../../adventures/index.ts";
import { campaignFileName, campaignKind, houseRulesFolderName, readOneSetting, readSettings } from "../../../campaign/index.ts";
import { deckKindIds } from "../../../cards/index.ts";
import type { Context } from "../../../core/context.ts";
import { appendLogEntry, type LogEntry, logFileName, readLog } from "../../../core/log.ts";
import { Refusal } from "../../../core/refusal.ts";
import { files } from "../../../core/store.ts";
import { comparableText, linkTargetName } from "../../../core/text.ts";
import { isNewerVersion } from "../../../core/version.ts";
import { shortName } from "../../../extensions/index.ts";
import { findImage, imageFileName, largestImage } from "../../../images/index.ts";
import {
    candidatesText,
    checkWorld,
    inheritedFields,
    linksIn,
    locate,
    namingListsOf,
    type Page,
    pageFromText,
    pageNamed,
    pageNamedQuietly,
    playerCharacters,
    readFields,
    sharedNames,
    splitPageFile,
    strayEntry,
    textsIn,
    thingListsOf,
    withoutAliases,
    type World,
    worldFolderName,
} from "../../../pages/index.ts";
import { readRuleBook, ruleSections } from "../../../rules/index.ts";
import { unpackFiles } from "../../../saves/index.ts";
import { type GameSystem, systemContentFolders } from "../../../systems/index.ts";
import { formatGameDate, readGameDate } from "../../../time/index.ts";
import { deckPages } from "../campaign/decks.ts";
import { adventureGaps, taggedOpening } from "../campaign/gaps.ts";
import { campaignMode } from "../campaign/mode.ts";
import { campaignSaves, exportsFolderName, resetSave, savesFolderName, savesWhy } from "../campaign/saves.ts";
import { campaignSystem, campaignWorld } from "../campaign/world.ts";
import { listedExtensions } from "../packages/extensions.ts";
import { drawnKinds } from "../places/index.ts";
import { newDatedLogEntry, readPresent } from "../time/time.ts";
import { broughtCredits, broughtThere, changesMade, creditsOnce, holdsSystemNumbers, isSourced, personalUse } from "./adventure-credits.ts";
import { kindsAsSaved, type KindsInstalled, type KindsRemoved, kindsToExport, planKinds, removeKinds, writeKinds } from "./adventure-kinds.ts";
import { changedPages, checkLayersNotCopied, type LayeredPage, type LayerLeftOut, layerPrints, type LayersExported, type LayersInstalled, layersToExport, layersToRemove, logLayerCounters, planLayers } from "./adventure-layers.ts";
import { houseRules, systemRuleBook } from "./rules.ts";

/** An adventure the campaign has installed and not taken out (ADV-6). */
export interface InstalledAdventure
{
    title: string;
    version: string;
    /** The link or the path it was added from, and the author and the licence its adventure.yaml names. */
    from?: string;
    author?: string;
    license?: string;
    /** The credit its material asks for, as its adventure.yaml gives it. */
    attribution?: string;
    /** The levels it is written for, and its content, as its adventure.yaml says them. */
    levels?: string;
    content?: string;
    /** The extensions it suggests, with how it sets each (ADV-11), for one that comes later. */
    suggests?: Record<string, SuggestedExtension>;
    /** The game date it came in on, when the game had one. */
    since?: string;
    /** The files it wrote, from the campaign's folder. */
    files: string[];
    /** The layers it brought over the pages of the game system (ADV-8), by their file, each with the print of its text as it wrote it. */
    layers: Record<string, string>;
    /** The kinds of square it brought into campaign.yaml (GRD-7), each with the print of its entry. */
    kinds: Record<string, string>;
    /** The days its dates were moved by. */
    shift: number;
    /** The line of the log that installed it. */
    entry: string;
}

/** What installing an adventure did (ADV-5), as the master reads it. */
export interface AdventureInstalled
{
    manifest: AdventureManifest;
    already: boolean;
    /** How many pages of each type, by their folder, and how many rules and pictures. */
    counts: Record<string, number>;
    shift: number;
    firstDate?: { page: string; date: string; };
    textDates: number;
    shadows: string[];
    covers: string[];
    ignored: string[];
    /** The starting place, and whether the world already holds it in a place. */
    start?: { name: string; placed: boolean; };
    /** What its layers over the pages of the game system did (ADV-8): the pages they change, and the layers left out. */
    layers: LayersInstalled;
    /** What its kinds of square did (GRD-7): those now the campaign's, and those the campaign has its own of. */
    squareKinds: KindsInstalled;
}

/** What taking an adventure out did (ADV-6, ADV-8): the pages of the game system its layers change no more, and those whose layer, changed since, stays the campaign's. */
export interface AdventureRemoved
{
    title: string;
    layers: LayeredPage[];
    layersKept: string[];
    /** What became of the kinds of square it brought (GRD-7). */
    squareKinds: KindsRemoved;
}

/** What an export wrote (ADV-7, ADV-8). */
export interface AdventureExported
{
    file: string;
    from: string;
    pages: number;
    /** The pages of the game system whose layers it carries, as the campaign has them now, each with its type. */
    layers: LayeredPage[];
    /** The campaign's kinds of square it carries (GRD-7). */
    squareKinds: string[];
    /** The player characters, the adventures installed, the campaign's layers that stay out, each with why, and its kinds of square that do not read. */
    leftOut: { characters: string[]; adventures: string[]; layers: LayerLeftOut[]; squareKinds: string[]; aliases: { page: string; alias: string; }[]; };
    opening?: string;
    /** The pages and layers written from the player's documents (source:), when no license was given: the zip keeps them to the player. */
    sourced?: string[];
}

// What the system's attribution adds when the adventure carries layers over its pages: an open licence asks to say that the material was changed (ADV-8).

// The mark of an install under way, with its title and the days it moves dates by: while it is there, installing the same adventure finishes it (ADV-5).
export const installMarkName = ".adventure-install.yaml";

/** The adventures the log says are installed and not taken out, in the order they came (ADV-6): they go back with a save. */
export function installedAdventures(root: string): InstalledAdventure[]
{
    return adventuresOfLog(readLog(root));
}

/** Installs an adventure in the campaign (ADV-2–ADV-5): checked whole, then written, or nothing at all; installed again, it finishes what stopped. */
export function installAdventure(root: string, context: Context, adventure: AdventureFiles, from: string): AdventureInstalled
{
    const { manifest } = adventure;
    const there = installedAdventures(root).find((one) => comparableText(one.title) === comparableText(manifest.title));

    if (there !== undefined) {
        if (there.version !== manifest.version) {
            throw new Refusal(`The campaign has ${manifest.title} ${there.version}: a played adventure is not updated. Nothing changed.`, "adventure-played", {
                name: manifest.title,
                version: there.version,
            });
        }

        // An install that stopped after its line was written left only its mark behind.
        if (comparableText(installMark(root)?.title ?? "") === comparableText(manifest.title)) {
            files().remove(join(root, installMarkName));
        }

        return { ...describe(root, context, adventure, there.shift, [], []), already: true, layers: { changed: [], kept: [], stray: [] }, squareKinds: { added: [], kept: [] } };
    }

    const stopped = installMark(root);

    if (stopped !== undefined && comparableText(stopped.title) !== comparableText(manifest.title)) {
        throw new Refusal(`The install of ${stopped.title} stopped halfway: finish it first with package install ${stopped.from}. Nothing changed.`, "adventure-halfway", {
            name: stopped.title,
        });
    }

    checkNeeds(root, context, manifest);
    const shift = stopped?.shift ?? Math.max(0, (readPresent(root).date?.day ?? 1) - 1);
    const world = campaignWorld(root, context);
    const plan = planInstall(root, context, adventure, shift);
    const layers = planLayers(root, world, adventure);
    const kinds = planKinds(root, context, manifest, [...installedAdventures(root).map((one) => one.kinds), stopped?.kinds ?? {}]);

    if (plan.problems.length > 0) {
        const listed = plan.problems.slice(0, 10).join("; ");
        const more = plan.problems.length > 10 ? `; and ${plan.problems.length - 10} more` : "";
        throw new Refusal(
            `${manifest.title} cannot be installed: ${listed}${more}. Rename the adventure's pages in its folder, or the campaign's with rename if the player has not met them, `
                + "and install it again. Nothing changed.",
            "adventure-names",
            { name: manifest.title, names: `${listed}${more}` },
        );
    }

    if (layers.problems.length > 0) {
        const listed = layers.problems.join("; ");
        throw new Refusal(
            `${manifest.title} cannot be installed: ${listed}. A layer changes neither the name nor the type of a page of the game system, nor a field no page inherits, nor gives uses to an item `
                + "counted in stacks, and a page has one layer: fix its layers, in its folder or its .zip, and install it again. Nothing changed.",
            "adventure-layers",
            { name: manifest.title, layers: listed },
        );
    }

    const brings = worldPages(Object.fromEntries(plan.writes.map((write) => [write.path, write.bytes]))).filter((page) => page.fields.role === "pc").map((page) => page.name);
    const played = playerCharacters(world).map((page) => page.name);

    if (brings.length > 0 && played.length > 0) {
        throw new Refusal(
            `${manifest.title} cannot be installed here: it is played as ${brings.join(", ")}, and the campaign has its own player character, ${played.join(", ")}. Install it in a new campaign. Nothing changed.`,
            "adventure-character",
            { name: manifest.title, character: brings.join(", ") },
        );
    }

    const strays = strayThingsOf(world, Object.fromEntries(plan.writes.map((write) => [write.path, write.bytes])));

    if (strays.length > 0) {
        throw new Refusal(
            `${manifest.title} cannot be installed: ${strays.join("; ")}. What a character carries, or a place or an item holds, is a link to a page that exists, of the `
                + "adventure, the campaign or the game system, with its own words as the label if they differ: fix them in its folder or its .zip, and install it again. Nothing changed.",
            "adventure-things",
            { name: manifest.title, entries: strays.join("; ") },
        );
    }

    // The copies read the fields a layer gives, never its text (INH-10).
    checkLayersNotCopied(root, world, manifest.title, "installed", layers.changed.filter((one) => one.fields.length > 0).map((one) => one.page));
    const mark = join(root, installMarkName);
    files().write(mark, stringify({ title: manifest.title, shift, from, kinds: kinds.prints }));

    for (const write of [...plan.writes, ...layers.writes]) {
        files().writeBytes(join(root, ...write.path.split("/")), write.bytes);
    }

    writeKinds(root, kinds);
    // Before the adventure's own line: a line after it is the story going on (ADV-6).
    logLayerCounters(root, context, world, layers.changed.map((one) => one.page));
    const brought = {
        ...(manifest.author === undefined ? {} : { author: manifest.author }),
        ...(manifest.license === undefined ? {} : { license: manifest.license }),
        ...(manifest.attribution === undefined ? {} : { attribution: manifest.attribution }),
        ...(manifest.levels === undefined ? {} : { levels: levelsText(manifest.levels) }),
        ...(manifest.content.length === 0 ? {} : { content: manifest.content.join(", ") }),
        ...(manifest.suggests === undefined ? {} : { suggests: manifest.suggests }),
        ...(Object.keys(layers.prints).length === 0 ? {} : { layers: layers.prints }),
        ...(Object.keys(kinds.prints).length === 0 ? {} : { kinds: kinds.prints }),
    };
    appendLogEntry(root, newDatedLogEntry(root, context, "adventure-installed", "public", { title: manifest.title, version: manifest.version, from, shift, files: plan.paths, ...brought }));
    files().remove(mark);
    return {
        ...describe(root, context, adventure, shift, plan.shadows, plan.covers),
        already: false,
        layers: { changed: changedPages(layers.changed.map((one) => one.page)), kept: layers.kept, stray: layers.stray },
        squareKinds: kinds.installed,
    };
}

/**
 * The entries of the lists of things and of the system's page lists on an adventure's pages, by their paths from the campaign's folder, that name no page of the
 * adventure, the campaign or its game system (CON-13, SYS-14): "Bruna, inventory: "una spada" (may be Longsword «Spada lunga» (item))", at most ten and how many more.
 */
export function strayThingsOf(world: World, written: Record<string, Uint8Array>): string[]
{
    const { pages, after } = worldWith(world, written);
    const strays = pages.flatMap((page) =>
        namingListsOf(after, page).flatMap((field) =>
            textsIn(page.fields[field]).flatMap((entry) => {
                const stray = strayEntry(after, page, field, entry);
                const meant = stray === undefined || stray.candidates.length === 0 ? "" : ` (may be${candidatesText(stray).replace(/\.$/, "")})`;
                return stray === undefined ? [] : [`${page.name}, ${field}: "${stray.entry}"${meant}`];
            })
        )
    );
    return strays.length > 10 ? [...strays.slice(0, 10), `and ${strays.length - 10} more`] : strays;
}

/**
 * What validate would find wrong in an adventure's pages once they are in the campaign's world, each with its page: an install takes them, for the master to
 * mend. In a campaign for writing, as validate, no name still to write (AUT-7).
 */
export function pageProblemsOf(world: World, written: Record<string, Uint8Array>): string[]
{
    const { pages, after } = worldWith(world, written);
    const paths = new Set(pages.map((page) => page.path));
    return checkWorld(after, { missingPages: campaignKind(world.root) !== "writing" }).filter((problem) => problem.path !== undefined && paths.has(problem.path)).map((problem) => `${problem.path}: ${problem.message}`);
}

/** The pages of an adventure's files, and the campaign's world with them in it. */
function worldWith(world: World, written: Record<string, Uint8Array>): { pages: Page[]; after: World; }
{
    const pages = Object.entries(written).filter(([path]) => path.startsWith(`${worldFolderName}/`) && path.endsWith(".md")).map(([path, bytes]) => pageFromText(path, new TextDecoder().decode(bytes)));
    const paths = new Set(pages.map((page) => page.path));
    return { pages, after: { ...world, pages: [...world.pages.filter((page) => !paths.has(page.path)), ...pages] } };
}

/**
 * Takes an adventure out (ADV-6), with the files it wrote and the layers still as it wrote them (ADV-8), while no line of the log after it names one of its pages;
 * else it throws, saying it stays.
 */
export function removeAdventure(root: string, context: Context, adventure: InstalledAdventure): AdventureRemoved
{
    const touching = storyTouching(root, adventure);

    if (touching !== undefined) {
        throw new Refusal(
            `${adventure.title} is part of the story now: the log names its pages${touching.date === undefined ? "" : ` on ${touching.date}`}. It stays; nothing changed.`,
            "adventure-in-story",
            { name: adventure.title },
        );
    }

    const world = campaignWorld(root, context);
    const holding = heldElsewhere(world, adventure);

    // Taken out, its pages would leave those lists naming nothing (CON-13).
    if (holding.length > 0) {
        throw new Refusal(
            `${adventure.title} stays: ${holding.join("; ")}, of the campaign, ${holding.length === 1 ? "lists" : "list"} its pages as things it holds. Move them out first, `
                + "or take them out of those lists with write. Nothing changed.",
            "adventure-held",
            { name: adventure.title, pages: holding.join("; ") },
        );
    }

    const others = installedAdventures(root).filter((one) => one.entry !== adventure.entry);
    const layers = layersToRemove(root, world, adventure.layers, others.map((one) => one.layers));
    // The copies read the fields a layer gives, never its text (INH-10).
    checkLayersNotCopied(root, world, adventure.title, "taken out", layers.changed.filter((page) => (page.layer?.fields.length ?? 0) > 0));

    // A file already gone, by hand or by a remove that stopped, is no reason to stop.
    for (const path of [...adventure.files, ...layers.paths].map((one) => join(root, ...one.split("/"))).filter((one) => files().exists(one))) {
        files().remove(path);
    }

    const own = new Set(adventure.files);
    const squareKinds = removeKinds(root, { ...world, pages: world.pages.filter((page) => !own.has(page.path)) }, adventure.kinds, others.map((one) => one.kinds));
    logLayerCounters(root, context, world, layers.changed);
    appendLogEntry(root, newDatedLogEntry(root, context, "adventure-removed", "public", { title: adventure.title }));
    return { title: adventure.title, layers: changedPages(layers.changed), layersKept: layers.kept, squareKinds };
}

/** Takes the kinds of square the adventures brought where a save had them, before the game goes back to it (GRD-7): its files are given by path. */
export function rewindKinds(root: string, saved: Record<string, Uint8Array>): void
{
    const log = readLog(root);
    kindsAsSaved(root, { settings: new TextDecoder().decode(saved[campaignFileName]), kinds: adventuresOfLog(heldLog(saved)).map((one) => one.kinds) }, {
        installed: adventuresOfLog(log).map((one) => one.kinds),
        ever: adventuresOfLog(log.filter((entry) => entry.type !== "adventure-removed")).map((one) => one.kinds),
    });
}

/** The pages of the campaign, not the adventure's, that list one of its pages in a list of things (CON-13): "Bruna (inventory: [[Lettera]])". */
function heldElsewhere(world: World, adventure: InstalledAdventure): string[]
{
    const own = new Set(adventure.files.filter((path) => path.startsWith(`${worldFolderName}/`)));
    const names = new Set(world.pages.filter((page) => own.has(page.path)).map((page) => comparableText(page.name)));
    return world.pages.filter((page) => !own.has(page.path)).flatMap((page) => {
        const held = thingListsOf(page.type).flatMap((field) => linksIn(page.fields[field]).filter((name) => names.has(comparableText(name))).map((name) => `${field}: [[${name}]]`));
        return held.length === 0 ? [] : [`${page.name} (${held.join(", ")})`];
    });
}

/** The first line of the log after an adventure came in that names one of its pages (ADV-6), never of the system's its layers change: it can no longer be taken out; undefined while none does. */
export function storyTouching(root: string, adventure: InstalledAdventure): LogEntry | undefined
{
    const log = readLog(root);
    const names = new Set(adventure.files.filter((path) => path.startsWith(`${worldFolderName}/`)).flatMap((path) => pageNames(root, path)).map(comparableText));
    const after = log.slice(log.findIndex((entry) => entry.id === adventure.entry) + 1);
    return after.find((entry) => textsIn(entry.data).some((text) => names.has(comparableText(linkTargetName(unlinked(text))))));
}

/**
 * Exports the campaign's world as an adventure (ADV-7), as it was at its start: the save before session zero, else that of the start, else the world now while no
 * scene was ever opened; without the player characters and the adventures it installed, which a campaign for writing keeps as its own (D-627). Its layers over the game system go as they are now (ADV-8), whatever the
 * save held. Written in exports/, by the campaign's name.
 */
export function exportAdventure(root: string, context: Context, credits: { author?: string; license?: string; }): AdventureExported
{
    return exportAdventureTo(root, context, credits);
}

/** Exports the campaign's world as exportAdventure does, into the file given, as a trial's copy takes it (D-638); else into exports/, by the campaign's name. */
export function exportAdventureTo(root: string, context: Context, credits: { author?: string; license?: string; }, into?: string): AdventureExported
{
    // An adventure being written goes out only once it can be played (D-629): with its opening and the place it starts in.
    if (campaignKind(root) === "writing") {
        refuseUnplayable(root, context);
    }

    const { held, from } = startingFiles(root, context);
    const settings = readSettings(root);
    const log = heldLog(held);
    // A campaign for writing is the adventure: what it brought in with package install, as the author's documents, is its own (D-627).
    const writing = campaignKind(root) === "writing";
    const brought = writing ? [] : adventuresOfLog(log);
    const installed = new Set(brought.flatMap((adventure) => adventure.files));
    const pages = Object.entries(held).filter(([path]) => path.startsWith(`${worldFolderName}/`) && path.endsWith(".md")).map(([path, bytes]) => ({ path, fields: fieldsOf(path, bytes) }));
    // The player's character of a game stays out; one its author wrote is the one the adventure is played with (ADV-9).
    const players = writing ? [] : pages.filter((page) => page.fields.role === "pc");
    const playerImages = new Set(players.map((page) => imageFileName(page.fields.image)?.toLowerCase()).filter((name) => name !== undefined));
    const kept: Record<string, Uint8Array> = {};

    for (const [path, bytes] of Object.entries(held)) {
        const top = path.split("/")[0];
        const out = !adventureFolders.some((one) => one === top) || installed.has(path) || players.some((page) => page.path === path)
            || (top === "images" && playerImages.has(basename(path).toLowerCase()));

        if (!out) {
            kept[path] = bytes;
        }
    }

    const aliases = takeSharedAliases(kept);
    const twice = ownNamesShared(kept);

    if (twice.length > 0) {
        throw new Refusal(
            `The export waits: ${twice.join("; ")}. Every page needs a name of its own: ${
                from === asItIs ? "rename one of the two by its path, then export again." : `the names are those of ${from}, which renaming a page now does not change.`
            }`,
            "export-names",
            { names: sharedNames(worldPages(kept)).map((shared) => shared.name).join(", ") },
        );
    }

    const opening = taggedOpening(pages.filter((page) => !installed.has(page.path)).map((page) => ({ ...page, name: basename(page.path, ".md") })))[0];
    const start = opening === undefined ? undefined : textsIn(opening.fields.start)[0]?.replace(/^\[\[|\]\]$/g, "");
    const system = campaignSystem(root, context);
    const world = campaignWorld(root, context);
    const none: LayersExported = { carried: {}, pages: [], sourced: [], leftOut: [] };
    const others = writing ? [] : installedAdventures(root);
    const layers = settings.system === undefined ? none : layersToExport(root, world, system?.name ?? settings.system, others.map((adventure) => adventure.layers));
    const layered = layers.pages.length > 0;
    const going = Object.entries(kept).filter(([path]) => path.startsWith(`${worldFolderName}/`) && path.endsWith(".md")).map(([path, bytes]) => pageFromText(path, new TextDecoder().decode(bytes)));
    const kinds = kindsToExport(root, context, others.map((adventure) => adventure.kinds), drawnKinds(going));
    // The system is needed, with its credits, only where a page uses it (D-489 (6)), and always with layers over its pages (ADV-8); pages from the player's documents
    // keep it to the player unless they say otherwise.
    const usesSystem = settings.system !== undefined && (layered || systemUsed(kept, world, system));
    const sourced = [...pages.filter((page) => kept[page.path] !== undefined && isSourced(page.fields)).map((page) => basename(page.path, ".md")), ...layers.sourced];
    // What the campaign keeps for whoever runs it (D-627); the export's own credits win, and levels only for a game system that has them (D-163).
    const data = readAdventureData(readOneSetting(root, "adventure"));
    const levels = system?.progression?.level === undefined ? undefined : data.levels;
    const author = credits.author ?? data.author;
    const credited = broughtThere(adventuresOfLog(log), new Set([...Object.keys(kept), ...Object.keys(layers.carried)]), new Set(Object.keys(kinds.carried)));
    // What came for the player alone stays theirs, unless they say otherwise.
    const personal = sourced.length > 0 || credited.some((adventure) => adventure.license === personalUse);
    const license = credits.license ?? data.license ?? (personal ? personalUse : undefined);
    const ofSystem = system?.attribution === undefined || !usesSystem ? undefined : layered ? `${system.attribution.trim()} ${changesMade}` : system.attribution;
    // What an adventure brought in for writing asks for goes with its pages, its layers and its drawings, as an open licence wants (ADV-7).
    const attribution = creditsOnce([...(ofSystem === undefined ? [] : [ofSystem]), ...broughtCredits(credited)]).join("\n\n");
    const manifest: AdventureManifest = {
        title: manifestLine(settings.name, "title"),
        about: manifestLine(settings.premise ?? settings.name, "about"),
        language: settings.language ?? "en",
        version: data.version ?? "1.0.0",
        ...(author === undefined ? {} : { author }),
        ...(license === undefined ? {} : { license }),
        ...(attribution === "" ? {} : { attribution }),
        needs: { ...(usesSystem ? { system: settings.system } : {}), extensions: neededExtensions(root, data.suggests ?? {}) },
        ...(data.suggests === undefined ? {} : { suggests: data.suggests }),
        ...(levels === undefined ? {} : { levels }),
        content: data.content ?? [],
        ...(data.length === undefined ? {} : { length: data.length }),
        ...(data.party === undefined ? {} : { party: data.party }),
        ...(data.setup === undefined ? {} : { setup: data.setup }),
        ...(start === undefined ? {} : { start }),
        ...(opening === undefined ? {} : { opening: basename(opening.path, ".md") }),
        ...(Object.keys(kinds.carried).length === 0 ? {} : { squareKinds: kinds.carried }),
    };
    const file = into ?? join(root, exportsFolderName, `${settings.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim()}.adventure.zip`);
    files().writeBytes(file, packAdventure(manifest, { ...kept, ...layers.carried }));
    const adventures = brought.map((adventure) => adventure.title);
    return {
        file,
        from,
        pages: Object.keys(kept).filter((path) => path.startsWith(`${worldFolderName}/`)).length,
        layers: layers.pages,
        squareKinds: Object.keys(kinds.carried),
        leftOut: { characters: players.map((page) => basename(page.path, ".md")), adventures, layers: layers.leftOut, squareKinds: kinds.unread, aliases },
        ...(sourced.length > 0 && credits.license === undefined && data.license === undefined ? { sourced } : {}),
        ...(opening === undefined ? {} : { opening: basename(opening.path, ".md") }),
    };
}

/** The campaign's extensions an export needs: one its author only suggests is no need (ADV-11). */
function neededExtensions(root: string, suggests: Record<string, unknown>): Record<string, string>
{
    return Object.fromEntries(Object.entries(listedExtensions(root)).filter(([name]) => !Object.keys(suggests).some((one) => sameExtension(one, name))));
}

/** Refuses the export of an adventure being written that cannot be played yet (D-629), saying what it waits for and how to write it. */
function refuseUnplayable(root: string, context: Context): void
{
    const stoppers = adventureGaps(root, context, campaignWorld(root, context)).filter((gap) => gap.stops === true);

    if (stoppers.length > 0) {
        const missing = stoppers.map((gap) => gap.text).join("; ");
        throw new Refusal(
            `The export waits for ${missing}: without them no one can run the adventure. Write a page tagged opening with start naming the starting place, `
                + "such as write <name>, type topic, set tags=[opening], set start=[[<place>]], and the place's page if it has none; then export again.",
            "export-waits",
            { missing: stoppers.map((gap) => gap.code).join(",") },
        );
    }
}

/** Whether the pages kept use the game system: a link to one of its pages, a number in a field it declares, or a deck of a kind that only it has. */
function systemUsed(kept: Record<string, Uint8Array>, world: World, system: GameSystem | undefined): boolean
{
    const decks = system === undefined ? [] : deckKindIds(systemContentFolders(system)).filter((id) => kept[`decks/${id}/deck.yaml`] === undefined);

    return Object.entries(kept).some(([path, bytes]) => {
        if (!path.startsWith(`${worldFolderName}/`) || !path.endsWith(".md")) {
            return false;
        }

        const text = new TextDecoder().decode(bytes);
        const linked = [...text.matchAll(/\[\[([^\]]+)\]\]/g)].some((link) => pageNamedQuietly(world, linkTargetName(link[1] ?? ""))?.system !== undefined);
        const fields = fieldsOf(path, bytes);
        return linked || holdsSystemNumbers(fields, system?.fields ?? {}) || decks.includes(String(fields.deck));
    });
}

/** The log among the files a save holds. */
function heldLog(held: Record<string, Uint8Array>): LogEntry[]
{
    const text = held[logFileName] === undefined ? "" : new TextDecoder().decode(held[logFileName]);
    return text.split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line) as LogEntry);
}

/** The adventures of a log: those installed, less those taken out after. */
function adventuresOfLog(log: LogEntry[]): InstalledAdventure[]
{
    const found: InstalledAdventure[] = [];

    for (const entry of log) {
        const data = entry.data as { title?: unknown; version?: unknown; files?: unknown; };
        const title = String(data.title ?? "");

        if (entry.type === "adventure-installed") {
            const { shift, layers, kinds, ...told } = entry.data as Partial<Record<"shift" | "layers" | "kinds" | "from" | "author" | "license" | "attribution" | "levels" | "content" | "suggests", unknown>>;
            const came = Object.fromEntries((["from", "author", "license", "attribution", "levels", "content"] as const).flatMap((key) => (typeof told[key] === "string" ? [[key, told[key]]] : [])));
            const suggests = readSuggests(told.suggests);
            const since = entry.date === undefined ? {} : { since: entry.date };
            found.push({
                title,
                version: String(data.version ?? ""),
                ...came,
                ...(suggests === undefined ? {} : { suggests }),
                ...since,
                files: textsIn(data.files),
                layers: layerPrints(layers),
                kinds: layerPrints(kinds),
                shift: Number(shift ?? 0),
                entry: entry.id,
            });
        } else if (entry.type === "adventure-removed") {
            const removed = found.findIndex((one) => comparableText(one.title) === comparableText(title));

            if (removed !== -1) {
                found.splice(removed, 1);
            }
        } else if (entry.type === "page-renamed") {
            // A page it brought is still its own under another name, in the same folder.
            const { from, path } = entry.data as { from?: unknown; path?: unknown; };
            const renamed = String(path ?? "");
            const before = `${renamed.slice(0, renamed.lastIndexOf("/") + 1)}${String(from ?? "")}.md`;
            found.forEach((one) => one.files = one.files.map((file) => (file.normalize("NFC") === before.normalize("NFC") ? renamed : file)));
        }
    }

    return found;
}

/** "level 3" or "levels 3-5": the levels an adventure is written for, as the master reads them. */
export function levelsText({ from, to }: { from: number; to: number; }): string
{
    return from === to ? `level ${from}` : `levels ${from}-${to}`;
}

/** What the adventure needs (D-163): the campaign's game system and its extensions, at their lowest versions; it throws, saying what to install. */
function checkNeeds(root: string, context: Context, manifest: AdventureManifest): void
{
    const settings = readSettings(root);

    if (manifest.needs.system !== undefined && comparableText(manifest.needs.system) !== comparableText(settings.system ?? "")) {
        throw new Refusal(
            `${manifest.title} is for the game system ${manifest.needs.system}, and the campaign plays ${settings.system ?? "none yet"}: it cannot be installed here. Nothing changed.`,
            "other-system",
            { name: manifest.title, system: manifest.needs.system, plays: settings.system ?? "" },
        );
    }

    const listed = listedExtensions(root);

    for (const [name, lowest] of Object.entries(manifest.needs.extensions)) {
        const found = Object.keys(listed).find((one) => sameExtension(one, name));

        if (found === undefined) {
            throw new Refusal(`${manifest.title} needs the extension ${name}: install it with package install ${shortName(name)} first. Nothing changed.`, "adventure-needs", {
                name: manifest.title,
                needs: shortName(name),
            });
        }

        if (isNewerVersion(lowest, listed[found])) {
            throw new Refusal(
                `${manifest.title} needs ${name} ${lowest} or later, and the campaign has ${listed[found]}: install the newer with package install ${shortName(name)}. Nothing changed.`,
                "adventure-needs-newer",
                { name: manifest.title, needs: shortName(name), version: lowest, has: listed[found] },
            );
        }
    }

    if (manifest.levels !== undefined && campaignSystem(root, context)?.progression?.level === undefined) {
        throw new Error(`${manifest.title} says the levels it is for, and the game system ${settings.system ?? "of the campaign"} has no levels: take levels out of its adventure.yaml. Nothing changed.`);
    }
}

/** Whether two names are one extension's: whole as npm has it, or short. */
export function sameExtension(first: string, second: string): boolean
{
    return first === second || comparableText(shortName(first)) === comparableText(shortName(second));
}

/** The pages of an adventure's world, by the files it holds. */
function worldPages(held: Record<string, Uint8Array>): { path: string; name: string; fields: Record<string, unknown>; }[]
{
    return Object.entries(held).filter(([path]) => path.startsWith(`${worldFolderName}/`) && path.endsWith(".md"))
        .map(([path, bytes]) => ({ path, name: basename(path, ".md").normalize("NFC"), fields: fieldsOf(path, bytes) }));
}

/** The names two pages of an adventure answer to, as the problems its install finds (ADV-2): its export finds them first. */
function ownNamesShared(held: Record<string, Uint8Array>): string[]
{
    return sharedNames(worldPages(held)).map((shared) => `${shared.name} names two of its pages, ${shared.pages[0].path} and ${shared.pages[1].path}`);
}

/**
 * Takes out of the files to export each alias another of their pages answers to, and says which: a link by it leads to that other page, or to neither, and the
 * adventure would install nowhere (ADV-2).
 */
function takeSharedAliases(kept: Record<string, Uint8Array>): { page: string; alias: string; }[]
{
    const taken = sharedNames(worldPages(kept)).flatMap(({ name, pages }) => pages.filter((page) => comparableText(page.name) !== comparableText(name)).map((page) => ({ path: page.path, page: page.name, alias: name })));

    for (const { path, alias } of taken) {
        kept[path] = new TextEncoder().encode(withoutAliases(new TextDecoder().decode(kept[path]), path, [alias]));
    }

    return taken.map(({ page, alias }) => ({ page, alias }));
}

interface InstallPlan
{
    writes: { path: string; bytes: Uint8Array; }[];
    /** Every file the adventure has in the campaign, written now or already there. */
    paths: string[];
    problems: string[];
    shadows: string[];
    covers: string[];
}

/** The whole install worked out before a file is written (ADV-2–ADV-4): where each file goes, its dates moved, and every name already taken. */
function planInstall(root: string, context: Context, adventure: AdventureFiles, shift: number): InstallPlan
{
    const world = campaignWorld(root, context);
    const folder = adventureFolderName(adventure.manifest.title);
    const plan: InstallPlan = { writes: [], paths: [], problems: [], shadows: [], covers: [] };
    const houseTitles = new Set(readRuleBook(join(root, houseRulesFolderName), houseRules).map((section) => comparableText(section.path.at(-1) ?? "")));
    const system = campaignSystem(root, context);
    const systemTitles = new Map((system === undefined ? [] : systemRuleBook(system)).map((section) => [comparableText(section.path.at(-1) ?? ""), section.path.at(-1) ?? ""]));

    const targets = Object.keys(adventure.files).map((path) => adventureTarget(path, folder));
    const decks = deckPages(world).filter((page) => !targets.includes(page.path));

    plan.problems.push(...ownNamesShared(adventure.files));

    for (const [path, original] of Object.entries(adventure.files)) {
        const target = adventureTarget(path, folder);
        const bytes = path.startsWith(`${worldFolderName}/`) ? movedDates(original, shift) : original;
        const existing = files().bytes(join(root, ...target.split("/")));
        const same = existing !== undefined && sameBytes(existing, bytes);

        if (path.startsWith(`${worldFolderName}/`)) {
            const name = basename(path, ".md").normalize("NFC");

            for (const named of [name, ...textsIn(fieldsOf(path, original).aliases)]) {
                const taken = namedPage(world, named);

                if (taken !== undefined && taken.system === undefined && !(same && taken.path === target)) {
                    plan.problems.push(`${named} is already a page of the campaign, ${taken.path}`);
                } else if (taken?.system !== undefined) {
                    plan.shadows.push(named);
                }
            }
        } else if (path.startsWith("rules/")) {
            for (const section of ruleSections(new TextDecoder().decode(original), path, "adventure").filter((one) => one.level > 0)) {
                const title = section.path.at(-1) ?? "";

                if (houseTitles.has(comparableText(title)) && !same) {
                    plan.problems.push(`the rule ${title} is already a house rule of the campaign`);
                } else if (systemTitles.has(comparableText(title))) {
                    plan.covers.push(systemTitles.get(comparableText(title)) ?? title);
                }
            }
        } else if (path.startsWith("images/")) {
            const image = findImage([root], basename(path));
            const imageBytes = image === undefined ? undefined : files().bytes(image);

            if (bytes.length > largestImage) {
                plan.problems.push(`the picture ${basename(path)} is more than ${largestImage / 1024 / 1024} MB`);
            } else if (imageBytes !== undefined && !sameBytes(imageBytes, bytes)) {
                plan.problems.push(`the picture ${basename(path)} is already in the campaign, and differs`);
            }

            // A picture the campaign has already, the same, is no file of the adventure's.
            if (imageBytes !== undefined && image !== join(root, ...target.split("/"))) {
                continue;
            }
        } else if (path.endsWith("/deck.yaml") && existing === undefined) {
            // The nearest kind of an id wins (CRD-1): the cards of a deck in play would change under it.
            const using = decks.filter((page) => inheritedFields(world, page).deck === path.split("/")[1]).map((page) => page.name);

            if (using.length > 0) {
                plan.problems.push(`${dirname(path)} is a kind of deck that ${using.join(", ")} already has from elsewhere: give the adventure's folder, and the items that name it, another id`);
            }
        }

        if (existing !== undefined && !same && /^(rules|decks)\//.test(path)) {
            plan.problems.push(`${target} is already in the campaign`);
        }

        plan.paths.push(target);

        if (!same) {
            plan.writes.push({ path: target, bytes });
        }
    }

    return plan;
}

/** What the master hears of an install: the counts by kind, the dates, and where it starts. */
function describe(root: string, context: Context, adventure: AdventureFiles, shift: number, shadows: string[], covers: string[]): Omit<AdventureInstalled, "already" | "layers" | "squareKinds">
{
    const counts: Record<string, number> = {};
    let firstDate: { page: string; date: string; day: number; } | undefined;
    let textDates = 0;

    for (const [path, bytes] of Object.entries(adventure.files)) {
        const parts = path.split("/");
        const kind = parts[0] === worldFolderName ? (parts.length > 2 ? parts[1] : "other pages") : parts[0];
        counts[kind] = (counts[kind] ?? 0) + 1;

        if (parts[0] === worldFolderName) {
            const file = splitPageFile(new TextDecoder().decode(bytes));
            textDates += (file.body.match(/\bday\s+\d+/gi) ?? []).length;

            for (const value of datesIn(fieldsOf(path, bytes))) {
                if (firstDate === undefined || value.day < firstDate.day) {
                    const date = formatGameDate({ ...value, day: value.day + shift });
                    firstDate = { page: basename(path, ".md"), date, day: value.day };
                }
            }
        }
    }

    const start = adventure.manifest.start;
    const startPage = start === undefined ? undefined : pageNamed(campaignWorld(root, context), start);
    return {
        manifest: adventure.manifest,
        counts,
        shift,
        ...(firstDate === undefined ? {} : { firstDate: { page: firstDate.page, date: firstDate.date } }),
        textDates,
        shadows: [...new Set(shadows)],
        covers: [...new Set(covers)],
        ignored: adventure.ignored,
        ...(start === undefined ? {} : { start: { name: start, placed: startPage !== undefined && isPlaced(campaignWorld(root, context), startPage) } }),
    };
}

// Where the files of an export come from when no save is their start.
const asItIs = "the world as it is, before play";

/** The game's files as the adventure was at its start (ADV-7), with the save they come from; it throws when the game went on with none of its start. */
function startingFiles(root: string, context: Context): { held: Record<string, Uint8Array>; from: string; }
{
    const saves = campaignSaves(root);
    const why = savesWhy(root);
    const save = resetSave(saves, why, "session zero") ?? saves.find((one) => why.get(one.number) === "start");

    if (save !== undefined) {
        return { held: unpackFiles(files().bytes(join(root, savesFolderName, save.file)) ?? new Uint8Array()), from: `the save ${save.number} - ${save.label}` };
    }

    const played = readLog(root).some((entry) => entry.type === "scene-opened") || campaignMode(root, campaignWorld(root, context)) === "play";

    if (played) {
        throw new Refusal(
            "The campaign has been played, and has no save of its start: what it is now goes on as a save of the whole game, not as an adventure. Nothing was written.",
            "export-played",
        );
    }

    const held: Record<string, Uint8Array> = {};
    const log = files().bytes(join(root, "log.jsonl"));

    for (const file of adventureFolders.flatMap((top) => files().files(join(root, top), () => true))) {
        held[relative(root, file).split(sep).join("/")] = files().bytes(file) ?? new Uint8Array();
    }

    if (log !== undefined) {
        held["log.jsonl"] = log;
    }

    return { held, from: asItIs };
}

/** A page's text with every date of its frontmatter moved forward by `shift` days (ADV-4); the text below it stays. */
function movedDates(bytes: Uint8Array, shift: number): Uint8Array
{
    const text = new TextDecoder().decode(bytes);
    const file = splitPageFile(text);

    if (shift === 0 || file.frontmatter === undefined) {
        return bytes;
    }

    const document = parseDocument(file.frontmatter);
    let moved = false;
    visit(document, {
        Scalar(_key, node: Scalar)
        {
            const date = readGameDate(node.value);

            if (date !== undefined) {
                node.value = formatGameDate({ ...date, day: date.day + shift });
                moved = true;
            }
        },
    });

    if (!moved) {
        return bytes;
    }

    return new TextEncoder().encode(`---\n${document.toString({ lineWidth: 0 }).trimEnd()}\n---\n\n${file.body}\n`);
}

/** Every game date a page's fields hold, in lists and objects too. */
function datesIn(value: unknown): { day: number; minute?: number; }[]
{
    if (Array.isArray(value)) {
        return value.flatMap(datesIn);
    }

    if (value !== null && typeof value === "object") {
        return Object.values(value).flatMap(datesIn);
    }

    const date = readGameDate(value);
    return date === undefined ? [] : [date];
}

/** A page's fields; it throws, naming the file, when its frontmatter does not read. */
function fieldsOf(path: string, bytes: Uint8Array): Record<string, unknown>
{
    return readFields(splitPageFile(new TextDecoder().decode(bytes)).frontmatter, path);
}

/** The campaign's or the system's page by this name or alias; one an alias names twice counts as taken. */
function namedPage(world: ReturnType<typeof campaignWorld>, name: string): Page | undefined
{
    try {
        return pageNamed(world, name);
    } catch {
        return world.pages.find((page) => textsIn(page.fields.aliases).some((alias) => comparableText(alias) === comparableText(name)));
    }
}

/** Whether a page is held by a place of the world. */
function isPlaced(world: ReturnType<typeof campaignWorld>, page: Page): boolean
{
    return locate(world, page).chain.length > 0;
}

/** The install that stopped halfway, with its title, the days it moves dates by, where it came from (ADV-5) and the kinds of square it brings (GRD-7); undefined when none did. */
function installMark(root: string): { title: string; shift: number; from: string; kinds: Record<string, string>; } | undefined
{
    const text = files().text(join(root, installMarkName));
    const read = text === undefined ? undefined : (parse(text) as { title?: unknown; shift?: unknown; from?: unknown; kinds?: unknown; } | null);
    return read === undefined || read === null || typeof read.title !== "string"
        ? undefined
        : { title: read.title, shift: Number(read.shift ?? 0), from: String(read.from ?? read.title), kinds: layerPrints(read.kinds) };
}

/** A page's name and its aliases, as its file in the campaign has them now. */
function pageNames(root: string, path: string): string[]
{
    const text = files().text(join(root, ...path.split("/")));
    let aliases: string[] = [];

    try {
        aliases = text === undefined ? [] : textsIn(readFields(splitPageFile(text).frontmatter, path).aliases);
    } catch {
        // A frontmatter that does not read names no alias.
    }

    return [basename(path, ".md"), ...aliases];
}

/** A text as the page it may name: [[Oste#Segreto|lui]] as Oste. */
function unlinked(text: string): string
{
    const match = /^\s*\[\[([^\]#|]*)[^\]]*\]\]\s*$/.exec(text);
    return match === null ? text : match[1];
}

function sameBytes(first: Uint8Array, second: Uint8Array): boolean
{
    return first.length === second.length && first.every((byte, index) => byte === second[index]);
}
