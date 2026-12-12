import { z } from "zod";
import { requireCampaign } from "../campaign/index.ts";
import type { Context } from "../core/context.ts";
import { appendLogEntry, type LogEntry, readLog } from "../core/log.ts";
import { defineCommand } from "../core/registry.ts";
import { comparableText, withArticle } from "../core/text.ts";
import {
    baseChain,
    hidesSections,
    isEmptyField,
    isPartyMember,
    isPlayerCharacter,
    levelOf,
    levelsOf,
    links,
    locate,
    type Page,
    pageNamed,
    parsePageReference,
    playerCharacters,
    secretNames,
    shownPart,
    systemLabel,
    withPage,
    type World,
    writePage,
} from "../pages/index.ts";
import type { Scene } from "../scene/index.ts";
import { campaignWorld } from "./shared/campaign/world.ts";
import { type KnownLink, knownLink, knownLinks } from "./shared/characters/knowledge.ts";
import { textList, textsOf } from "./shared/inputs.ts";
import { chainOnMap, paintedOf, paintedRegions, placedPosition, regionsOf, roadsOf, roadToTown } from "./shared/places/index.ts";
import { copyName, readOpenScene, updateScene } from "./shared/scene/scene.ts";
import { newDatedLogEntry } from "./shared/time/time.ts";

/**
 * Something that can be learned, as knows records it: a page, or one of its secrets where it is written, or a section of someone not of the party (REV-1, REV-2);
 * or a section everyone can read.
 */
type Learnable = { kind: "known"; link: string; shown: string; asked?: string; } | { kind: "public"; shown: string; page: string; };

/** What reveal recorded, as its output tells it (REV-3): and the places the player's character now knows that have no point on the map, with one that has (D-319). */
interface RevealResult
{
    learned: { who: string; what: string[]; }[];
    known: { who: string; what: string[]; }[];
    notSecret: { what: string; page: string; }[];
    /** Those the open scene gave by what the character sees of them, now by name (D-568). */
    named?: string[];
    unplaced?: { places: string[]; from?: string; };
    /** The places whose map they found (REV-4): what each learned and knew is then told by how many of each kind, never by name. */
    map?: string[];
    /** The player's character, when they learned something new: it is theirs once the master tells it (REV-5). */
    told?: string;
}

export const reveal = defineCommand({
    name: "reveal",
    description: "Record what characters learn, once your story told it: a secret, as Page#Secret, a section of someone not of the party, as Page#Section, or a whole page they did not know. "
        + "It adds the links to their knows and answers without the text: read a secret with show before you tell it. "
        + "A whole page the player's character learns that the open scene gives by seen goes by its name again, known before or not. "
        + "With map, they find a map of the place: they learn what it shows, its regions, ways and places with a point, never a secret. "
        + "With status, they also learn how each whole page of a character or creature stands now, as its status is written, such as news of a death far away: page Varro, status. "
        + "Example: page [Coppa#Veleno, Varro], to [Ettore, Bruna].",
    group: "game",
    playOnly: true,
    positionals: ["page"],
    input: z.object({
        page: textList.describe("what they learn: Page#Secret, or a whole Page; one or a list"),
        to: textList.optional().describe("who learns it: one or more characters, companions too when they learn it; the player's character alone if left out"),
        map: z.boolean().optional().describe("they find a map of these places: they learn each place and the regions, ways and places with a point it holds, never a secret"),
        status: z.boolean().optional().describe("they also learn how these whole pages of characters or creatures stand now, their status as written, such as dead"),
    }),

    run(input, context): RevealResult
    {
        const root = requireCampaign(context.folder);
        let world = campaignWorld(root, context);
        const { scene } = readOpenScene(root);
        const asked = textsOf(input.page);

        if (asked.length === 0) {
            throw new Error("Give what they learn, such as page Coppa#Veleno, or a whole page such as Varro.");
        }

        // An empty to, as an MCP client may send it, is left out.
        const to = textsOf(input.to);
        const learners = to.length === 0 ? [playerCharacter(world)] : [...new Set(to.map((name) => learnerOf(world, scene, name)))];
        // How the pages stand now, as their status is written (REV-2): checked whole before anything is recorded.
        const statuses = input.status === true ? asked.map((item) => statusOf(world, item, input.map === true)) : [];
        const found = input.map === true ? asked.flatMap((item) => mapLearnables(world, learnableOf(root, world, item), item)) : asked.map((item) => learnableOf(root, world, item));
        const known = found.filter((item) => item.kind === "known").filter((item, index, all) => all.findIndex((other) => sameLink(other.link, item.link)) === index);
        const log = statuses.length === 0 ? [] : readLog(root);
        learners.forEach(checkKnows);
        const result: RevealResult = { learned: [], known: [], notSecret: found.filter((item) => item.kind === "public").map((item) => ({ what: item.shown, page: item.page })) };
        const lines: LearnedLine[] = [];

        for (const learner of learners) {
            const already = known.filter((item) => knowsLink(world, learner, item.link));
            const learned = known.filter((item) => !already.includes(item));
            const stood = statuses.filter((one) => knowsStatus(world, log, learner, one));
            const news = statuses.filter((one) => !stood.includes(one));

            if (already.length + stood.length > 0) {
                result.known.push({ who: learner.name, what: [...already.map((item) => item.shown), ...stood.map(statusText)] });
            }

            if (learned.length === 0) {
                if (news.length > 0) {
                    lines.push({ learner, links: [], status: news });
                    result.learned.push({ who: learner.name, what: news.map(statusText) });
                }

                continue;
            }

            let written: ReturnType<typeof writePage>;

            try {
                written = writePage(world, learner.name, undefined, { add: { knows: learned.map((item) => item.link) } });
            } catch (error) {
                // Those already written have their lines, so that the diary knows who learned it.
                logLearned(root, context, world, lines);
                const before = result.learned.map((one) => one.who);
                const done = before.length === 0 ? "" : ` ${before.join(", ")} learned it, and the log says so.`;
                throw new Error(`${learner.name}'s page could not be written: ${error instanceof Error ? error.message : String(error)}.${done} Fix the file, then reveal it again for ${learner.name}.`);
            }

            world = withPage(world, learner, written.page);
            lines.push({ learner, links: learned.map((item) => item.link), status: news });
            result.learned.push({ who: learner.name, what: [...learned.map((item) => (item.asked === undefined ? item.shown : `${item.shown} (as ${item.asked} shows it)`)), ...news.map(statusText)] });
        }

        logLearned(root, context, world, lines);
        const named = learners.some(isPlayerCharacter) ? namedInScene(root, context, scene, known.map((item) => item.link)) : [];
        const unplaced = unplacedPlaces(world, lines);
        // From a map, how many of each kind, never the list (REV-4).
        const counted = (entries: RevealResult["learned"]): RevealResult["learned"] => entries.map((entry) => ({ ...entry, what: kindCounts(world, entry.what) }));
        const map = input.map === true ? { learned: counted(result.learned), known: counted(result.known), map: asked.map((item) => pageNamed(world, parsePageReference(item).name)?.name ?? item) } : {};
        // The record is no telling: the player's character knows it once the player read it (D-656, T-502).
        const told = learners.find((learner) => isPlayerCharacter(learner) && result.learned.some((entry) => entry.who === learner.name))?.name;
        return { ...result, ...map, ...(named.length === 0 ? {} : { named }), ...(unplaced === undefined ? {} : { unplaced }), ...(told === undefined ? {} : { told }) };
    },

    format(result)
    {
        const from = result.map === undefined ? "" : ` from the ${result.map.length === 1 ? "map" : "maps"} of ${andList(result.map)}`;
        const learned = result.learned.map((entry) => `${entry.who} now knows${from === "" ? "" : `${from}:`} ${entry.what.join(", ")}.`);
        // From a map, who knew what, each in a sentence of its own; else as ever, who and what after one lead.
        const known = result.known.length === 0
            ? ""
            : from === ""
            ? `Already known: ${result.known.map((entry) => `${entry.who}: ${entry.what.join(", ")}`).join("; ")}.`
            : result.known.map((entry) => `${entry.who} already knew,${from}: ${entry.what.join(", ")}.`).join(" ");
        const notSecret = result.notSecret.length === 0 ? "" : `Not secrets, nothing to record: ${result.notSecret.map((entry) => `${entry.what} (whoever knows ${entry.page} knows it)`).join(", ")}.`;
        const unplaced = result.unplaced === undefined ? "" : placesNote(result.unplaced.places, result.unplaced.from);
        const named = result.named === undefined ? "" : `The open scene now gives ${result.named.join(", ")} by name: the player sees it, no longer what the character saw.`;
        const told = result.told === undefined ? "" : `${result.told} knows it only once you tell it: tell the player now, in the story or in the told of your next call, how ${result.told} learns it.`;
        return [...(learned.length === 0 && named === "" ? ["Nothing new to record."] : learned), known, notSecret, named, unplaced, told].filter((line) => line !== "").join(" ");
    },
});

/** "A, B and C": names in a sentence. */
function andList(names: string[]): string
{
    return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Takes out of the open scene's seen the pages the player's character learns whole (D-568): from now the player sees their name; a hidden line of the log
 * says so. The names taken out.
 */
function namedInScene(root: string, context: Context, scene: Scene | undefined, learned: string[]): string[]
{
    const pages = learned.flatMap((link) => links(link)).filter((link) => link.section === undefined).map((link) => comparableText(link.page));
    const seen = Object.entries(scene?.seen ?? {});
    // A copy that entered with words of its own is named with its creature (D-416).
    const copies = { ...scene?.gone, ...scene?.copies };
    const creatureOf = (name: string): string => (copies[name] === undefined ? name : parsePageReference(copies[name].creature).name);
    const named = seen.filter(([name]) => pages.includes(comparableText(creatureOf(name)))).map(([name]) => name);

    if (scene === undefined || named.length === 0) {
        return [];
    }

    const kept = seen.filter(([name]) => !named.includes(name));
    updateScene(root, [[["seen"], kept.length === 0 ? undefined : Object.fromEntries(kept)]]);
    appendLogEntry(root, newDatedLogEntry(root, context, "scene-changed", "hidden", { title: scene.title, named }));
    return named;
}

/**
 * One line in the log for each who learned something (REV-3, D-158): public only for what the player's character knows, theirs and a companion's who learned it
 * with them; what someone else learned alone stays hidden, since a secret's name may tell too much.
 */
function logLearned(root: string, context: Context, world: World, lines: LearnedLine[]): void
{
    const players = playerCharacters(world);
    const playerKnows = (link: string): boolean => players.some((player) => knowsLink(world, player, link));
    // How a page stands, known to a player character before this call or in it.
    const log = lines.some((line) => line.status.length > 0) ? readLog(root) : [];
    const playerStood = (one: PageStatus): boolean => players.some((player) => knowsStatus(world, log, player, one) || lines.some((line) => line.learner.path === player.path && line.status.includes(one)));

    for (const { learner, links: learned, status } of lines) {
        const visible = isPlayerCharacter(learner) || (isPartyMember(learner) && learned.every(playerKnows) && status.every(playerStood));
        const stood = status.length === 0 ? {} : { status: Object.fromEntries(status.map((one) => [one.page.name, one.value])) };
        appendLogEntry(root, newDatedLogEntry(root, context, "learned", visible ? "public" : "hidden", { page: learner.name, ...(learned.length === 0 ? {} : { knows: learned }), ...stood }));
    }
}

/** A line of the log for one who learned: the links added to their knows, and how pages stand now (REV-2, REV-3). */
interface LearnedLine
{
    learner: Page;
    links: string[];
    status: PageStatus[];
}

/** How a page stands now, its status as written (REV-2). */
interface PageStatus
{
    page: Page;
    value: string;
}

/**
 * How a whole page asked with status stands (REV-2): only a character's or a creature's, with a status; a secret or a section, a map, or a page without a
 * status stops the command, saying what to do.
 */
function statusOf(world: World, item: string, map: boolean): PageStatus
{
    const reference = parsePageReference(item);

    if (map) {
        throw new Error(`Give status or map, not both: map is what a map of a place shows, status how a character or a creature stands. Nothing recorded.`);
    }

    if (reference.section !== undefined) {
        throw new Error(`status teaches how a whole page stands: give ${reference.name} without #${reference.section}, and reveal the secret apart. Nothing recorded.`);
    }

    const page = pageNamed(world, reference.name);

    if (page === undefined) {
        throw new Error(`There is no page named ${reference.name}. Nothing recorded.`);
    }

    if (page.type !== "character" && page.type !== "creature") {
        throw new Error(`${page.name} is ${withArticle(page.type ?? "free page")}: status teaches how a character or a creature stands, as dead. Reveal it without status. Nothing recorded.`);
    }

    const value = page.fields.status;

    if (typeof value !== "string" || value.trim() === "") {
        throw new Error(`${page.name} has no status: write it first, such as write ${page.name}, set status=dead, then reveal it with status. Nothing recorded.`);
    }

    return { page, value: value.trim() };
}

/** Whether one learned how a page stands, as it stands, since its status was last written (REV-2). */
function knowsStatus(world: World, log: LogEntry[], learner: Page, one: PageStatus): boolean
{
    const same = (name: unknown, page: Page): boolean => typeof name === "string" && pageNamed(world, parsePageReference(name).name)?.path === page.path;
    const written = log.findLastIndex((entry) => ["page-created", "page-updated"].includes(entry.type) && same(entry.data.page, one.page) && fieldsOf(entry.data.set).status !== undefined);
    return log.some((entry, index) =>
        index > written && entry.type === "learned" && same(entry.data.page, learner)
        && Object.entries(fieldsOf(entry.data.status)).some(([name, value]) => same(name, one.page) && value === one.value)
    );
}

/** "how Varro stands: dead": what one learns with status, in reveal's words. */
function statusText(one: PageStatus): string
{
    return `how ${one.page.name} stands: ${one.value}`;
}

function fieldsOf(value: unknown): Record<string, unknown>
{
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/**
 * The places the player's character just learned of that have no point on the map, neither their own nor from a place that holds them (D-319), as a found map
 * may bring; and a place with a position to give theirs from. Undefined when there is none.
 */
function unplacedPlaces(world: World, lines: { learner: Page; links: string[]; }[]): RevealResult["unplaced"]
{
    // What any player character learned (VIEW-12).
    const players = lines.filter((line) => isPlayerCharacter(line.learner));
    const player = players[0];
    const places = [...new Set(players.flatMap((line) => line.links))].flatMap((link) => links(link)).filter((link) => link.section === undefined).flatMap((link) => {
        const page = pageNamed(world, link.page);
        // A region painted on the map (POS-9) shows there by its hexes; what it holds without a point of its own does not. A level without a place on the
        // map asks for none: it shows in the strip of its levels (LVL-6); nor does a structure of such levels alone, as a network.
        const unplaced = page?.type === "place" && page.fields.stops === undefined && paintedOf(page) === undefined && levelOf(world, page) === undefined && !levelsOnly(world, page);
        return unplaced && [page, ...locate(world, page).chain].every((holder) => placedPosition(world, holder) === undefined) ? [page.name] : [];
    });

    if (player === undefined || places.length === 0) {
        return undefined;
    }

    const from = [...locate(world, player.learner).chain, ...world.pages].find((page) => placedPosition(world, page) !== undefined)?.name;
    return { places, ...(from === undefined ? {} : { from }) };
}

/** Whether a place is a structure whose levels, and all they hold, have no point on any map (LVL-6): it stands in the strip of its levels, not on the map. */
function levelsOnly(world: World, page: Page): boolean
{
    return levelsOf(world, page).length > 0 && world.pages.every((other) => placedPosition(world, other) === undefined || !locate(world, other).chain.includes(page));
}

/** What reveal says of places with no point on the map: they are not on it until they have a position, given from a place that has one (POS-2). */
function placesNote(places: string[], from: string | undefined): string
{
    const example = `write ${places[0]}, set position="12 km NE of [[${from ?? "a place with a position"}]]"`;
    return `${places.join(", ")} ${places.length === 1 ? "has" : "have"} no position, so the map does not show ${places.length === 1 ? "it" : "them"} yet: give one from a place that has one, such as ${example}.`;
}

/**
 * What a name gives to learn (REV-2): a page, a secret or a section of someone not of the party where it is written, or a public section to skip. Anything that
 * does not exist stops the command.
 */
function learnableOf(root: string, world: World, item: string): Learnable
{
    const reference = parsePageReference(item);

    if (reference.section === "") {
        throw new Error(`Give the secret's name after #, such as ${reference.name}#Name: a secret without a name cannot be revealed until it has one. Nothing recorded.`);
    }

    const page = pageNamed(world, reference.name);

    if (page === undefined) {
        const roll = readLog(root).some((entry) => entry.type === "roll" && entry.visibility === "hidden" && entry.id === reference.name);
        const why = roll ? `${reference.name} is a hidden roll: show its result with roll, reveal ${reference.name}.` : `There is no page named ${reference.name}: ${listHint(reference.name, "page") ?? "look for it with find."}`;
        throw new Error(`${why} Nothing recorded.`);
    }

    if (page.system !== undefined) {
        throw new Error(`${page.name} is ${systemLabel(page)}: it holds no secrets, and anyone may know what it says. Nothing recorded.`);
    }

    if (reference.section === undefined) {
        return { kind: "known", link: `[[${page.name}]]`, shown: page.name };
    }

    const part = shownPart(world, page, reference.section);

    if (part === undefined) {
        throw new Error(`${missingSecret(world, page, reference.section)} Nothing recorded.`);
    }

    const shown = `${part.holder.name}#${part.title}`;
    // A section of someone not of the party is learned as a secret is (REV-1).
    const learned = part.secret || hidesSections(world, page);
    return learned ? { kind: "known", link: `[[${shown}]]`, shown, asked: part.holder === page ? undefined : page.name } : { kind: "public", shown: `${page.name}#${part.title}`, page: page.name };
}

/** What a found map of a place teaches (REV-4): the place, and what it shows, each as a whole page; a secret or a page that is no place has no map. */
function mapLearnables(world: World, learnable: Learnable, item: string): Learnable[]
{
    const page = learnable.kind === "known" && parsePageReference(item).section === undefined ? pageNamed(world, parsePageReference(item).name) : undefined;

    if (page?.type !== "place") {
        throw new Error(`map reveals what a map of a place shows, and ${item} is no place: give the place, such as page Vellmar, map; a secret goes without map. Nothing recorded.`);
    }

    return mapShows(world, page).map((shown) => ({ kind: "known", link: `[[${shown.name}]]`, shown: shown.name }));
}

/**
 * What a map of a place shows (REV-4): the place, and the regions and places with a point it holds, at every level and on its own map, and the ways with every
 * stop in it; never a road that leaves it, nor what a place without a radius holds, as the rooms of an inn. Of a structure, all its levels (LVL-4).
 */
function mapShows(world: World, place: Page): Page[]
{
    const regions = new Set([...regionsOf(world).map((region) => region.page), ...paintedRegions(world).map((region) => region.page)]);
    const roads = roadsOf(world).pages;

    // Held by the place on its map, through regions alone.
    const held = (page: Page): boolean => {
        const chain = chainOnMap(world, page).slice(1);
        const at = chain.indexOf(place);
        return at >= 0 && chain.slice(0, at + 1).every((holder) => regions.has(holder));
    };

    const inside = world.pages.filter((page) => page.type === "place" && page.system === undefined && !roads.has(page.name) && held(page) && (placedPosition(world, page) !== undefined || paintedOf(page) !== undefined));
    const ways = [...roads.values()].filter((road) => road !== place && roadToTown(world, road, place) === "way");
    return [...new Set([place, ...levelsOf(world, place).map((level) => level.page), ...inside, ...ways])];
}

/** "2 regions", "3 ways", "1 place": the pages named, by kind (REV-4). */
function kindCounts(world: World, names: string[]): string[]
{
    const regions = new Set([...regionsOf(world), ...paintedRegions(world)].map((region) => region.page.name));
    const roads = roadsOf(world).pages;
    const kinds = names.map((name) => (regions.has(name) ? "region" : roads.has(name) ? "way" : "place"));
    return ["region", "way", "place"].flatMap((kind) => {
        const count = kinds.filter((one) => one === kind).length;
        return count === 0 ? [] : [`${count} ${kind}${count === 1 ? "" : "s"}`];
    });
}

/** What a page that lacks a secret has instead, and how to give it one: its secrets and those of its bases, and those without a name. */
function missingSecret(world: World, page: Page, name: string): string
{
    const holders = [page, ...baseChain(world, page)];
    const named = holders.flatMap((holder) => secretNames(holder.body).filter((title) => title !== "").map((title) => (holder === page ? title : `${title} (from ${holder.name})`)));
    const listed = named.length === 0 ? "It has no secrets." : `Its secrets: ${named.join(", ")}.`;
    const nameless = holders.some((holder) => secretNames(holder.body).includes("")) ? " It has a secret without a name: give it one, as > [!secret] Name, to reveal it." : "";
    return `${page.name} has no section or secret "${name}". ${listed}${nameless} To write a new one, write ${page.name}#Name with secret and its text.`;
}

/** Who learns, when not said: the player's character, when there is one only (REV-2). */
function playerCharacter(world: World): Page
{
    // A dead one learns nothing more, beside the living (VIEW-12).
    const all = playerCharacters(world);
    const living = all.filter((page) => page.fields.status !== "dead");
    const players = living.length > 0 ? living : all;

    if (players.length !== 1) {
        throw new Error(
            players.length === 0 ? "There is no player's character: give who learns it with to." : `There are ${players.length} player characters, ${players.map((page) => page.name).join(" and ")}: give who learns it with to.`,
        );
    }

    return players[0];
}

/** A character who learns: only characters know things (REV-1); a copy in the open scene keeps nothing of its own. */
function learnerOf(world: World, scene: Scene | undefined, name: string): Page
{
    const reference = parsePageReference(name).name;
    const copy = copyName(world, scene, reference);

    if (copy !== undefined) {
        throw new Error(`${copy} is a copy in the open scene, which keeps nothing of its own: only characters know things. Nothing recorded.`);
    }

    const page = pageNamed(world, reference);

    if (page?.type !== "character") {
        throw new Error(
            page === undefined
                ? `There is no character named ${reference}: ${listHint(reference, "to") ?? "look for them with find."} Nothing recorded.`
                : `${page.name} is ${withArticle(page.type ?? "free page")}: only characters know things. Nothing recorded.`,
        );
    }

    return page;
}

/** knows takes items only as a list of links: one written otherwise stops the command before anything is written, for everyone. */
function checkKnows(learner: Page): void
{
    const knows = learner.fields.knows;

    if (!isEmptyField(knows) && !Array.isArray(knows)) {
        throw new Error(`knows on ${learner.name} is ${JSON.stringify(knows)}, not a list: write it as one first, such as write ${learner.name}, set knows=[[A]], [[B]]. Nothing recorded.`);
    }

    const entries: unknown[] = Array.isArray(knows) ? knows : [];
    const wrong = entries.find((entry) => typeof entry !== "string" || !/^\[\[[^\]]+\]\]$/.test(entry.trim()));

    if (wrong !== undefined) {
        const rewritten = entries.flatMap(linksOfEntry);
        const fix = rewritten.length === 0 ? `write ${learner.name}, unset knows` : `write ${learner.name}, set knows=${rewritten.join(", ")}`;
        throw new Error(`knows on ${learner.name} holds ${JSON.stringify(wrong)}, which is not a link: write the list again first, such as ${fix}. Nothing recorded.`);
    }
}

/** The links an entry of knows holds, as links: those in a text, or the one YAML reads as a list in a list from [[Page]] written without quotes. */
function linksOfEntry(entry: unknown): string[]
{
    if (typeof entry === "string") {
        return links(entry).map((link) => `[[${link.page}${link.section === undefined ? "" : `#${link.section}`}]]`);
    }

    const inner: unknown = Array.isArray(entry) && entry.length === 1 ? entry[0] : undefined;
    return Array.isArray(inner) && inner.length === 1 && typeof inner[0] === "string" ? [`[[${inner[0]}]]`] : [];
}

/** How to give more than one name, when a name with commas names no page: a list sent as one text, as some clients do; undefined for any other name. */
function listHint(name: string, field: "page" | "to"): string | undefined
{
    return name.includes(",") ? `for more than one, give a list, such as ${field} [${name.split(",").map((part) => part.trim()).join(", ")}].` : undefined;
}

/** Whether a character's knows holds a link, however written: by the page it names, under an alias too (D-417), and its secret. */
function knowsLink(world: World, learner: Page, link: string): boolean
{
    const [wanted] = links(link).map((one) => knownLink(world, one));

    if (wanted === undefined) {
        return false;
    }

    const samePage = (known: KnownLink): boolean => (known.page === undefined || wanted.page === undefined ? comparableText(known.name) === comparableText(wanted.name) : known.page.path === wanted.page.path);
    return knownLinks(world, learner).some((known) => samePage(known) && comparableText(known.secret ?? "") === comparableText(wanted.secret ?? ""));
}

/** Whether two texts are the same link: [[coppa#veleno]] and [[Coppa#Veleno]]. */
function sameLink(first: string, second: string): boolean
{
    const key = (text: string): string => links(text).map((link) => comparableText(`${link.page}#${link.section ?? ""}`)).join("|");
    return key(first) !== "" && key(first) === key(second);
}
