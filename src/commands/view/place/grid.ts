// A place's map as the party sees it: its squares, who stands where, how far each is and what one can reach on the turn.
import { formatStep } from "../../../core/length.ts";
import { comparableText } from "../../../core/text.ts";
import { type Grid, reachable, type Square, squareName, squaresApart, symbolAt } from "../../../grid/index.ts";
import { kindLook } from "../../../map/index.ts";
import { type Page, parsePageReference } from "../../../pages/index.ts";
import type { Scene } from "../../../scene/index.ts";
import type { GridRules } from "../../../systems/index.ts";
import { campaignSystem, squareDrawers } from "../../shared/campaign/world.ts";
import { defaultSquare, gameKinds, isTurnOf, type Measures, measuresOf, movedThisTurn, placeGrid, placeLook, sideOf, type Standing, standing, walkingSpeed } from "../../shared/places/index.ts";
import { copyPage, inSceneReach, readOpenScene } from "../../shared/scene/scene.ts";
import { knowsWay } from "../levels.ts";
import { linesWithout } from "./hidden.ts";
import { knownCopy, knownInScene, knownPage, seenName, strangerName } from "./names.ts";
import { hostileMark, person, picture, stateOf, strangerPicture, strangerState } from "./people.ts";
import type { PlaceSight, ShownGrid } from "./shown.ts";

/**
 * A place's map as the player sees it (GRD-6): who stands where, the party and the characters the character knows by name, the others of the open scene as
 * someone, its copies as the scene names them; a character it does not know outside the scene is not shown, as in VIEW-6. Looked at from afar, the party alone.
 * The author of a campaign for writing sees what is hidden too, marked so (AUT-6).
 */
export function shownGrid(sight: PlaceSight, place: Page, written: Grid, afar = false): ShownGrid
{
    const { grid, ground, openGround } = placeLook(sight.world, place, written);
    const author = sight.knowledge.author === true;
    const hidden = grid.features.filter((feature) => feature.hidden && !author);
    const lines = linesWithout(grid, hidden);
    const used = new Set(lines.join(""));
    const scene = afar ? undefined : readOpenScene(sight.root).scene;
    // The scene's place, or one inside it, or another level of its structure, as a deck of a ship where the scene is (CON-3).
    const here = inSceneReach(sight.world, scene, place) ? scene : undefined;
    const inScene = new Set((here?.with ?? []).map((link) => comparableText(parsePageReference(link).name)));
    const system = campaignSystem(sight.root, sight.context);
    const measures = measuresOf(sight.root, system);
    const kinds = gameKinds(system);
    const drawersOf = squareDrawers(sight.root, sight.context);
    const standings = standing(sight.world, place, here).filter((one) => !afar || (one.page !== undefined && sight.party.includes(one.page)));
    const self = standings.find((one): one is Standing & { square: Square; } => one.page === sight.knowledge.pc && one.square !== undefined);
    const at = standings.flatMap((one): ShownGrid["at"] => {
        const square = one.square === undefined ? undefined : squareName(one.square);

        if (square === undefined) {
            return [];
        }

        const measured = { square, ...(system?.grid === undefined ? {} : measuredFrom(sight, system.grid, measures, here, self, one)) };

        if (one.copy !== undefined && here !== undefined) {
            const copy = here.copies[one.copy];
            const creature = knownCopy(sight, here, one.copy);
            const image = creature === undefined ? strangerPicture(sight, copy?.creature) : picture(sight, creature);
            const state = copy === undefined ? {} : stateOf(sight, copyPage(one.copy, copy));
            return [
                creature === undefined
                    ? { name: strangerName(here, one.copy), role: "other", stranger: true, ...(image === undefined ? {} : { image }), ...hostileMark(here, one.copy), ...state, ...measured }
                    : { name: one.copy, role: "other", ...(image === undefined ? {} : { image }), ...hostileMark(here, one.copy), ...state, ...measured },
            ];
        }

        const page = one.page;

        if (page === undefined || page.type !== "character" || page.fields.status === "dead") {
            return [];
        }

        if (sight.party.includes(page) || knownInScene(sight, here, page.name) !== undefined) {
            return [{ ...person(sight, page), ...hostileMark(here, page.name), ...stateOf(sight, page), ...measured }];
        }

        const image = strangerPicture(sight, page.name);
        return inScene.has(comparableText(page.name))
            ? [{ name: seenName(here, page.name), role: "other", stranger: true, ...(image === undefined ? {} : { image }), ...hostileMark(here, page.name), ...strangerState(sight, here, page), ...measured }]
            : [];
    });
    const reach = system?.grid === undefined || here === undefined || self === undefined || !isTurnOf(here, self.name) ? [] : reachOf(sight, system.grid, measures, here, self, { ...grid, lines });
    return {
        columns: grid.columns,
        rows: grid.rows,
        lines,
        legend: grid.features.filter((feature) => (author || !feature.hidden) && used.has(feature.symbol)).map((feature) => ({
            symbol: feature.symbol,
            name: feature.name,
            kind: feature.kind,
            ...(feature.blocks ? { blocks: true as const } : {}),
            ...(feature.difficult ? { difficult: true as const } : {}),
            ...(feature.hidden ? { hidden: true as const } : {}),
            ...kindLook(feature.kind, kinds, system?.grid?.square ?? defaultSquare),
            ...(Object.hasOwn(kinds, feature.kind) ? drawersIn(drawersOf(feature.kind)) : {}),
        })),
        ground,
        ...(openGround === undefined ? {} : { openGround }),
        exits: grid.exits.filter((exit) => !hidden.some((feature) => feature.symbol === symbolAt(grid, exit.square))).map(
            (exit) => {
                const to = knownPage(sight, exit.to);
                return { square: squareName(exit.square), ...(to === undefined || !knowsWay(sight, place, to) ? {} : { to: to.name }) };
            },
        ),
        at,
        ...(reach.length === 0 ? {} : { reach }),
    };
}

/** The map of a place apart from who looks at it from where, as the author of a campaign for writing reads each (AUT-6); none for a place without one. */
export function shownPlaceGrid(sight: PlaceSight, place: Page): ShownGrid | undefined
{
    const grid = placeGrid(place)?.grid;
    return grid === undefined ? undefined : shownGrid(sight, place, grid);
}

/** The packages whose page code may draw a kind (GRD-7), for the page; nothing without one. */
function drawersIn(packages: string[]): { drawers?: string[]; }
{
    return packages.length === 0 ? {} : { drawers: packages };
}

/** How big one on the map is, when more than a square, and how far from the player character, in the player's units (GRD-4, D-328). */
function measuredFrom(sight: PlaceSight, rules: GridRules, measures: Measures, scene: Scene | undefined, self: Standing & { square: Square; } | undefined, one: Standing): { side?: number; distance?: string; }
{
    const side = sideOf(sight.world, rules, scene, one);
    const apart = self === undefined || one === self || one.square === undefined
        ? undefined
        : squaresApart({ square: self.square, side: sideOf(sight.world, rules, scene, self) }, { square: one.square, side }, rules);
    // On the player character's own square no distance: the page says they are next to it.
    return { ...(side > 1 ? { side } : {}), ...(apart === undefined || apart === 0 ? {} : { distance: formatStep(apart * rules.square, measures.units, measures.imperial) }) };
}

/**
 * The squares the player character can still reach on its turn in a fight (D-328), with what is left of its speed, on the map as the player sees it: what is
 * hidden counts as what lies under it, so that the way round a trap never gives it away (GRD-6).
 */
function reachOf(sight: PlaceSight, rules: GridRules, measures: Measures, scene: Scene, self: Standing & { square: Square; }, grid: Grid): string[]
{
    const speed = walkingSpeed(sight.world, rules, measures, scene, self).metres;
    const left = speed === undefined ? 0 : speed / rules.square - movedThisTurn(scene);
    return left <= 0 ? [] : reachable(grid, self.square, left + 1e-9, rules).filter((one) => one.cost > 0).map((one) => squareName(one.square));
}
