import { squareName } from "../../grid/index.ts";
import { bracketsHint, levelOf, locate, type Page, pageCalled, pagesWithName, pageTypeNames, parsePageReference, type World } from "../../pages/index.ts";
import type { Scene } from "../../scene/index.ts";
import { missingSystemHint } from "../shared/campaign/world.ts";
import { doorInto, passageOf, roadsOf } from "../shared/places/index.ts";
import { copyName, copyPlace } from "../shared/scene/scene.ts";

/**
 * Where one goes, as pageOf reads it, never a passage between levels (LVL-3, D-649): no one stands on the stairs; who goes is put on the level they leave or
 * the one they reach, on the passage's square, and the way's time passes with advance.
 */
export function placeTo(world: World, scene: Scene | undefined, to: string, who: string): Page
{
    const destination = pageOf(world, scene, to, "where");
    const passage = passageOf(world, roadsOf(world), destination);

    if (passage === undefined) {
        return destination;
    }

    // The stretch from the level of the one who goes, the stop they leave and the one they reach, and the square of its map that leads from the other.
    const copy = copyName(world, scene, who);
    const mover = copy === undefined ? pagesWithName(world, parsePageReference(who).name)[0] : copyPlace(world, scene, copy);
    const from = mover === undefined ? undefined : levelOf(world, mover)?.page;
    const onFrom = (stop: Page): boolean => from !== undefined && (stop === from || locate(world, stop).chain.includes(from));
    const [one, other] = passage.stops.find((stops) => stops.some(onFrom)) ?? passage.stops[0];
    const [leaving, reached] = onFrom(other) ? [other, one] : [one, other];
    const square = doorInto(reached, [leaving, ...locate(world, leaving).chain]);
    const example = `such as move ${who}, to ${reached.name}, at ${square === undefined ? "<the passage's square>" : squareName(square)}`;
    throw new Error(
        `${destination.name} is a passage between levels of ${passage.structure.name}, ${leaving.name} and ${reached.name}: no one stands on it. Put ${who} on the level they leave or the one they reach, on the passage's square, ${example}; then let the way's time pass with advance. Nothing moved.`,
    );
}

/** The page that moves, or where it goes: by name or alias, never a copy in the open scene, which has no place of its own (CON-3). */
export function pageOf(world: World, scene: Scene | undefined, name: string, role: "what" | "where"): Page
{
    const reference = parsePageReference(name);

    if (reference.section !== undefined) {
        throw new Error(`Give ${reference.name} without #${reference.section}: whole pages move. Nothing moved.`);
    }

    const copy = copyName(world, scene, reference.name);

    if (copy !== undefined) {
        const why = role === "what" ? "moves alone, with to: into the scene's place or one inside it" : "holds nothing: give a place, a character or an item";
        throw new Error(`${copy} is a copy in the open scene, which ${why}. Nothing moved.`);
    }

    const page = pageCalled(world, reference.name);

    if (page === undefined) {
        // A list sent as one text, as some clients do, names no page: creating one by that name would be wrong.
        const list = reference.name.includes(",")
            ? ` For more than one, give a list, such as page [${reference.name.split(",").map((part) => part.trim()).join(", ")}].`
            : ` Look for it with find, or create it with write and its type: ${pageTypeNames.join(", ")}.`;
        throw new Error(`There is no page named ${reference.name}.${bracketsHint(reference.name) || list}${missingSystemHint(world)} Nothing moved.`);
    }

    return page;
}
