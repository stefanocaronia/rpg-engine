// The strip of the levels (LVL-4, D-641): of the structure where the player character stands, the levels it knows, with who of the party and of the open
// scene is on each, and the passages it knows between them, or sees leave the map of its level. A passage toward a level it does not know shows only its side,
// never that level's name, number or how many there are.
import { sameName } from "../../core/text.ts";
import { featureAt, type Grid } from "../../grid/index.ts";
import { type Level, levelOf, levelsOf, locate, type Page, pagesWithName, type World } from "../../pages/index.ts";
import { campaignSystem } from "../shared/campaign/world.ts";
import { knowsPage } from "../shared/characters/knowledge.ts";
import { kindOf, measuredStops, placeGrid, roadsOf } from "../shared/places/index.ts";
import type { PlaceSight } from "./place/index.ts";

/** The levels of the structure where the player character stands, as it knows them (LVL-4). */
export interface ShownLevels
{
    /** The structure that holds them, as a building, a ship or a network. */
    structure: string;
    /**
     * The levels it knows, the highest first; the one it stands on is here; who of the party, the living, is on each, the open scene's copies (CON-3), and the
     * others of the scene with a page of their own.
     */
    levels: { name: string; number: number; here?: true; party?: string[]; copies?: SeenCopy[]; others?: SeenCopy[]; }[];
    /** The passages it knows between them, the highest first. */
    passages: ShownPassage[];
}

/**
 * One of the open scene, out of the party, as the map shows them (GRD-6, VIEW-4): by the name the player knows them by, whether hostile, and whether out of the
 * fight, dead, down or kept from acting, as their token and Combat mark them; one with a page, with its picture, and whether the character does not know them.
 */
export interface SeenCopy
{
    name: string;
    image?: { file: string; version: number; };
    stranger?: true;
    hostile?: true;
    out?: true;
}

/** One of the open scene with what stands on a level for them: a copy's place, a character's own page. */
export type SceneFigure = SeenCopy & { where?: Page; };

/**
 * A passage between two levels (LVL-3): the road, its kind as written (ROA-2), and the levels it joins, by name, the upper and the lower. One of the two is left
 * out when the passage leads to a level the character does not know: the strip's «?» on that side, above or below the other (D-641 (2)). One seen only on
 * the map, by a road it does not know, goes by the name and kind its square has in the legend (D-649).
 */
export interface ShownPassage
{
    road: string;
    kind: string;
    upper?: string;
    lower?: string;
}

/**
 * The strip of the structure where the player character stands (LVL-4), with the copies of the open scene and its other characters with a page; none when it
 * stands on no level it knows, of a structure it knows.
 */
export function shownLevels(sight: PlaceSight, copies: SceneFigure[] = [], others: SceneFigure[] = []): ShownLevels | undefined
{
    const { world, knowledge } = sight;
    const here = knownHere(sight);

    if (here === undefined) {
        return undefined;
    }

    const all = levelsOf(world, here.structure);
    const known = all.filter((level) => knowsPage(knowledge, level.page)).reverse();
    const living = sight.party.filter((member) => member.fields.status !== "dead");
    return {
        structure: here.structure.name,
        levels: known.map((level) => {
            const party = living.filter((member) => standsOn(world, member, level.page)).map((member) => member.name);
            const there = figuresOn(world, copies, level.page);
            const strangers = figuresOn(world, others, level.page);
            return {
                name: level.page.name,
                number: level.number,
                ...(level.page === here.page ? { here: true as const } : {}),
                ...(party.length === 0 ? {} : { party }),
                ...(there.length === 0 ? {} : { copies: there }),
                ...(strangers.length === 0 ? {} : { others: strangers }),
            };
        }),
        passages: [...knownPassages(sight, all), ...seenPassages(sight, here)].sort((one, other) => other.top - one.top).map((one) => one.passage),
    };
}

/**
 * Whether the player character knows a way from a place to another its map leads to (GRD-6): a road it knows between the two, or none at all, as a door. A
 * well that only an unknown road goes down would name the level below (playtest 23).
 */
export function knowsWay(sight: PlaceSight, place: Page, to: Page): boolean
{
    const joining = joiningRoads(sight.world, place, to);
    return joining.length === 0 || joining.some((road) => knowsPage(sight.knowledge, road));
}

/** A level the player character knows of the structure where it stands, by name, to look at its map from the strip (LVL-4); undefined for any other page. */
export function knownLevel(sight: PlaceSight, name: string): Page | undefined
{
    const here = knownHere(sight);
    const levels = here === undefined ? [] : levelsOf(sight.world, here.structure);
    return levels.map((level) => level.page).find((page) => sameName([page.name], name) !== undefined && knowsPage(sight.knowledge, page));
}

/**
 * The passages the character knows between a structure's levels (LVL-3, LVL-4): the stretches joining stops on two levels of a road it knows, as far as the
 * map draws the road (VIEW-7), from its first known stop to its last and one stretch beyond each. A level it does not know is left out; a stretch between two
 * such levels is no passage it knows.
 */
function knownPassages(sight: PlaceSight, levels: Level[]): Placed[]
{
    const { world, knowledge } = sight;
    const system = campaignSystem(sight.root, sight.context);
    const levelAt = (name: string): Level | undefined => levels.find((level) => standsOn(world, pagesWithName(world, name)[0], level.page));
    const named = (level: Level): string | undefined => (knowsPage(knowledge, level.page) ? level.page.name : undefined);
    const roads = roadsOf(world);
    const found = new Map<string, { passage: ShownPassage; top: number; }>();

    for (const road of [...roads.pages.values()].filter((page) => knowsPage(knowledge, page))) {
        const known = (measuredStops(world, road)?.stops ?? []).map((name) => pagesWithName(world, name)[0]).map((stop) => stop !== undefined && knowsPage(knowledge, stop));
        const [first, last] = [known.indexOf(true), known.lastIndexOf(true)];

        for (const stretch of roads.stretches.filter((one) => one.road === road.name && first >= 0 && first <= one.index + 1 && one.index <= last)) {
            const [from, to] = [levelAt(stretch.from), levelAt(stretch.to)];

            if (from === undefined || to === undefined || from.number === to.number) {
                continue;
            }

            const [upper, lower] = from.number > to.number ? [from, to] : [to, from];
            const passage = { road: road.name, kind: kindOf(system, road).name, upper: named(upper), lower: named(lower) };

            if (passage.upper !== undefined || passage.lower !== undefined) {
                // A «?» sits beside the level it leaves, so that the strip reads from the top.
                const top = passage.upper === undefined ? lower.number + 0.5 : upper.number;
                found.set([passage.road, passage.upper, passage.lower].join("\u0000"), { passage: withoutUnknown(passage), top });
            }
        }
    }

    return [...found.values()];
}

/**
 * The «?» from the exits of the maps of the places where the party stands on the structure's levels (LVL-4, D-649), as a trapdoor seen on the floor: one to a
 * level it does not know, by no road it knows, is a passage toward that side, by the legend's name and kind of its square; hidden ones are not seen.
 */
function seenPassages(sight: PlaceSight, here: Level): Placed[]
{
    const { world, knowledge } = sight;
    // The strip is the party's, as the levels and the passages it knows: whose turn it is changes nothing (D-649).
    const living = sight.party.filter((member) => member.fields.status !== "dead");
    const places = new Set(living.flatMap((member) => locate(world, member).chain.find((holder) => holder.type === "place" && knowsPage(knowledge, holder)) ?? []));
    const found = new Map<string, Placed>();

    for (const place of places) {
        const from = levelOf(world, place);
        const grid = from === undefined || from.structure !== here.structure || !knowsPage(knowledge, from.page) ? undefined : placeGrid(place)?.grid;

        if (from === undefined || grid === undefined) {
            continue;
        }

        for (const exit of visibleExits(grid)) {
            const to = pagesWithName(world, exit.to)[0];
            const level = to === undefined ? undefined : levelOf(world, to);

            if (to === undefined || level === undefined || level.structure !== here.structure || level.number === from.number || knowsPage(knowledge, level.page)) {
                continue;
            }

            // A road it knows that way gives its passage already, with its name.
            if (joiningRoads(world, place, to).some((road) => knowsPage(knowledge, road))) {
                continue;
            }

            const feature = featureAt(grid, exit.square);
            const road = feature?.name ?? "";
            const passage: ShownPassage = { road, kind: feature?.kind ?? "", ...(level.number > from.number ? { lower: from.page.name } : { upper: from.page.name }) };
            found.set([road, passage.upper, passage.lower].join("\u0000"), { passage, top: level.number > from.number ? from.number + 0.5 : from.number });
        }
    }

    return [...found.values()];
}

/** A passage with where it sits on the strip, from the top: the upper level's number, or half above the lower when it leads up to a level unseen. */
interface Placed
{
    passage: ShownPassage;
    top: number;
}

/** The exits of a map the player sees (GRD-6): those on a square the legend hides are not found yet. */
function visibleExits(grid: Grid): Grid["exits"]
{
    return grid.exits.filter((exit) => featureAt(grid, exit.square)?.hidden !== true);
}

/** The roads with a stretch between a place, or what it holds, and another, or what that holds. */
function joiningRoads(world: World, place: Page, to: Page): Page[]
{
    const roads = roadsOf(world);

    const inside = (name: string, holder: Page): boolean => {
        const page = pagesWithName(world, name)[0];
        return page !== undefined && (page === holder || locate(world, page).chain.includes(holder));
    };

    const joining = roads.stretches.filter((stretch) => (inside(stretch.from, place) && inside(stretch.to, to)) || (inside(stretch.from, to) && inside(stretch.to, place)));
    return [...new Set(joining.map((stretch) => stretch.road))].flatMap((name) => roads.pages.get(name) ?? []);
}

/** Those of the scene who stand on a level, as the strip gives them. */
function figuresOn(world: World, figures: SceneFigure[], level: Page): SeenCopy[]
{
    return figures.filter((one) => standsOn(world, one.where, level)).map((one) => ({
        name: one.name,
        ...(one.image === undefined ? {} : { image: one.image }),
        ...(one.stranger === true ? { stranger: true as const } : {}),
        ...(one.hostile === true ? { hostile: true as const } : {}),
        ...(one.out === true ? { out: true as const } : {}),
    }));
}

/** The level the player character stands on, or the one the view stands with (D-651), when it knows it and its structure (LVL-2). */
function knownHere(sight: PlaceSight): Level | undefined
{
    const here = levelOf(sight.world, sight.stand ?? sight.knowledge.pc);
    return here !== undefined && knowsPage(sight.knowledge, here.page) && knowsPage(sight.knowledge, here.structure) ? here : undefined;
}

/** Whether a page stands on a level: the level itself, or anything its chain climbs to it. */
function standsOn(world: World, page: Page | undefined, level: Page): boolean
{
    return page !== undefined && (page === level || locate(world, page).chain.includes(level));
}

/** A passage without the side it leaves out, so that the JSON has no key for it. */
function withoutUnknown(passage: ShownPassage): ShownPassage
{
    const { upper, lower, ...rest } = passage;
    return { ...rest, ...(upper === undefined ? {} : { upper }), ...(lower === undefined ? {} : { lower }) };
}
