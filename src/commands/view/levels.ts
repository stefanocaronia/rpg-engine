// The strip of the levels (LVL-4, D-641): of the structure where the player character stands, the levels it knows, with who of the party and of the open
// scene's copies is on each, and the passages it knows between them. A passage toward a level it does not know shows only its side, never that level's name,
// number or how many there are.
import { sameName } from "../../core/text.ts";
import { type Level, levelOf, levelsOf, locate, type Page, pagesWithName, type World } from "../../pages/index.ts";
import { campaignSystem } from "../shared/campaign/world.ts";
import { knowsPage } from "../shared/characters/knowledge.ts";
import { kindOf, measuredStops, roadsOf } from "../shared/places/index.ts";
import type { PlaceSight } from "./place.ts";

/** The levels of the structure where the player character stands, as it knows them (LVL-4). */
export interface ShownLevels
{
    /** The structure that holds them, as a building, a ship or a network. */
    structure: string;
    /** The levels it knows, the highest first; the one it stands on is here; who of the party, the living, is on each, and the open scene's copies (CON-3). */
    levels: { name: string; number: number; here?: true; party?: string[]; copies?: SeenCopy[]; }[];
    /** The passages it knows between them, the highest first. */
    passages: ShownPassage[];
}

/** A copy of the open scene as the map shows it (GRD-6): by the name the player knows it by, and whether it is hostile. */
export interface SeenCopy
{
    name: string;
    hostile?: true;
}

/**
 * A passage between two levels (LVL-3): the road, its kind as written (ROA-2), and the levels it joins, by name, the upper and the lower. One of the two is left
 * out when the passage leads to a level the character does not know: the strip's «?» on that side, above or below the other (D-641 (2)).
 */
export interface ShownPassage
{
    road: string;
    kind: string;
    upper?: string;
    lower?: string;
}

/**
 * The strip of the structure where the player character stands (LVL-4), with the copies of the open scene, each with the place it stands in; none when it stands
 * on no level it knows, of a structure it knows.
 */
export function shownLevels(sight: PlaceSight, copies: (SeenCopy & { place?: Page; })[] = []): ShownLevels | undefined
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
            const there = copies.filter((copy) => standsOn(world, copy.place, level.page)).map((copy) => ({ name: copy.name, ...(copy.hostile === true ? { hostile: true as const } : {}) }));
            return {
                name: level.page.name,
                number: level.number,
                ...(level.page === here.page ? { here: true as const } : {}),
                ...(party.length === 0 ? {} : { party }),
                ...(there.length === 0 ? {} : { copies: there }),
            };
        }),
        passages: knownPassages(sight, all),
    };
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
function knownPassages(sight: PlaceSight, levels: Level[]): ShownPassage[]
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

    return [...found.values()].sort((one, other) => other.top - one.top).map((one) => one.passage);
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
