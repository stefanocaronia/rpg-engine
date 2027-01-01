import { z } from "zod";
import { requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { defineCommand } from "../../core/registry.ts";
import { files } from "../../core/store.ts";
import { parsePageReference } from "../../pages/index.ts";
import { campaignSystem, campaignWorld } from "../shared/campaign/world.ts";
import { textList, textsOf, wholeNumber } from "../shared/inputs.ts";
import { shortList, skippedPagesNote } from "../shared/notes.ts";
import { arrivalTown, measuresOf, networkSignal, placeArrivals, realCitiesOf } from "../shared/places/index.ts";
import { copyName, readOpenScene } from "../shared/scene/scene.ts";
import { moveInto } from "./into.ts";
import { moveCopies, moveOnMap } from "./on-map.ts";
import type { MoveResult } from "./result.ts";

export const move = defineCommand({
    name: "move",
    description: "Move characters, items or places into a place, a character's inventory or an item. "
        + "Each ends up only there, wherever it was before, and conditions such as party in [[Ossario]] fire. Time does not pass: advance does that. "
        + "Pieces of a stack go with from and count. Example: page [Ettore, Lena], to Ossario; or page Torch, from Ettore, to Lena, count 3.",
    group: "game",
    positionals: ["page"],
    input: z.object({
        page: textList.describe("what moves: one or more characters, items or places, such as [Ettore, Lena]"),
        to: z.string().optional().describe(
            "where: a place; for characters and items also an item, such as a cart; for items also a character who carries them; for a copy of the open scene, its place, one inside it, or another level of the structure that holds it, such as the deck below; never stairs between levels",
        ),
        at: z.string().optional().describe("the square one stands on, such as E6: on the map of the place they are in, or with to of the place they go into; for one character, creature or copy of the open scene, never an item"),
        from: z.string().optional().describe("for a kind counted in stacks, such as Torch: the character, item or place it is taken from"),
        count: wholeNumber.optional().describe("for a kind: how many pieces move; without it, the whole stack"),
    }),

    run(input, context): MoveResult | Promise<MoveResult>
    {
        const root = requireCampaign(context.folder);
        const world = campaignWorld(root, context);
        const { scene } = readOpenScene(root);
        const names = textsOf(input.page);

        if (names.length === 0) {
            throw new Error("Give what moves, such as page Ettore.");
        }

        if (input.at !== undefined) {
            if (input.from !== undefined || input.count !== undefined) {
                throw new Error("from and count move pieces of a stack, which stand on no square: give at alone, or to without at. Nothing moved.");
            }

            const { at, to } = input;
            return files().allOrNothing(() => moveOnMap(root, context, world, scene, names, at, to));
        }

        if (input.to === undefined) {
            throw new Error("Give where they go, to, such as to Ossario; or the square of the map they stand on, at, such as E6. Nothing moved.");
        }

        const { to } = input;

        // A copy goes only within the scene's place, as down to a deck (CON-3).
        if (scene !== undefined && names.some((name) => copyName(world, scene, parsePageReference(name).name) !== undefined)) {
            if (input.from !== undefined || input.count !== undefined) {
                throw new Error("from and count move pieces of a stack: a copy of the open scene moves whole, with to alone. Nothing moved.");
            }

            return files().allOrNothing(() => moveCopies(root, context, world, scene, names, to));
        }

        const moved = files().allOrNothing(() => moveInto(root, context, world, scene, names, to, { from: input.from, count: input.count }));
        // Outside real cities a move never waits for the network (CIT-13): the same call as before.
        return moved.moved.length === 0 || realCitiesOf(world).length === 0 ? moved : withRealArrivals(root, context, moved);
    },

    format(result)
    {
        if (result.placed?.already === true) {
            return `Nothing changed: ${result.placed.who} already stands on ${result.placed.square} in ${result.placed.place}.`;
        }

        const way = result.placed?.distance === undefined ? "" : `, ${result.placed.distance} from ${result.placed.from ?? "where they stood"}`;
        const placed = result.placed === undefined ? "" : `${result.placed.who}: now on ${result.placed.square} in ${result.placed.place}${way}.`;

        if (result.moved.length === 0 && result.placed !== undefined) {
            return [[placed, ...result.notes].filter((line) => line !== "").join("\n"), skippedPagesNote(result.problems)].filter((block) => block !== "").join("\n\n");
        }

        if (result.moved.length === 0) {
            return [`Nothing changed: ${result.already.join(", ")} ${result.already.length === 1 ? "is" : "are"} already in ${result.to}.`, skippedPagesNote(result.problems)].filter((block) => block !== "").join("\n\n");
        }

        const already = result.already.length === 0 ? "" : ` Already there: ${result.already.join(", ")}.`;
        const there = result.there.length === 0 ? "" : ` There: ${shortList(result.there, ", ")}.`;
        const around = [result.here.length === 0 ? "" : `Here: ${result.here.join(" · ")}.`, result.noLonger.length === 0 ? "" : `No longer: ${result.noLonger.join(" · ")}.`].filter((part) => part !== "").join(" ");
        const lines = [`Moved ${result.moved.join(", ")}: now in ${result.chain.join(" › ")}.${already}${there}`, placed, around, ...result.notes];
        return [lines.filter((line) => line !== "").join("\n"), skippedPagesNote(result.problems)].filter((block) => block !== "").join("\n\n");
    },
});

/** Puts one on a square of the map of the place it is right in, as move with at, and what move says of it (ASK-11). */
export function placeOnMap(root: string, context: Context, name: string, square: string): string
{
    const { scene } = readOpenScene(root);
    return move.format(files().allOrNothing(() => moveOnMap(root, context, campaignWorld(root, context), scene, [name], square, undefined)));
}

/**
 * After places with no position moved into a real city (CIT-11): each searched by its title, at its true point when found, else with no point and how to give
 * it one, as a place that moves, such as a ship, stops on no point chosen for it. The move as it was when none did.
 */
function withRealArrivals(root: string, context: Context, moved: MoveResult): MoveResult | Promise<MoveResult>
{
    const after = campaignWorld(root, context);
    const arrivals = after.pages.filter((page) => moved.moved.includes(page.name) && arrivalTown(after, page) !== undefined).map((page) => ({ page, chosen: false }));

    if (arrivals.length === 0) {
        return moved;
    }

    const measures = measuresOf(root, campaignSystem(root, context));
    return placeArrivals(root, context, after, measures, arrivals, networkSignal(context)).then((placed) => ({ ...moved, notes: [...moved.notes, ...placed.notes] }));
}
