import type { Context } from "../../core/context.ts";
import { closedSquare, readSquare } from "../../grid/index.ts";
import { findPage, loadWorld, locate, type Page, type World } from "../../pages/index.ts";
import { placeOnMap } from "../move/move.ts";
import { isSaid, logAnswer, said } from "../shared/asking/buttons.ts";
import { playerCharacter } from "../shared/asking/characters.ts";
import type { AskResult } from "../shared/asking/types.ts";
import { buttonWords } from "../shared/asking/words.ts";
import { placeGrid } from "../shared/places/index.ts";

/**
 * Where the player's character moves on the map of its place (ASK-11): only the page can show the map; the square touched moves it, as move with at, and the
 * master gets what move says. Refused when it stands on no map.
 */
export async function squareChosen(root: string, context: Context, question: string, given: string | undefined, words: typeof buttonWords.en): Promise<AskResult>
{
    const world = loadWorld(root);
    const who = playerCharacter(world, given);
    const { place, map } = standingOn(world, who);

    if (place === undefined || map === undefined) {
        throw new Error(`${who} stands in no place with a map: ask in words where they go, and stop.`);
    }

    // Without a page no map is in sight: the master asks where in the story's words, and puts them on the square that fits.
    const asked = `${question} (where their character goes in ${place.name}, in the story's words; then move them with move and at to the square that fits)`;
    const chosen = context.page?.chooseSquare === undefined ? "absent" : await context.page.chooseSquare(question, words.square, words.change, who, context.signal);

    // A call the user stopped logs nothing (ASK-9).
    if (chosen === "absent" || context.signal?.aborted === true) {
        return { kind: chosen === "absent" ? "absent" : "unanswered", asked };
    }

    if (isSaid(chosen)) {
        return said(root, context, question, [words.change], chosen);
    }

    if (chosen === undefined || chosen === 0) {
        logAnswer(root, context, question, [words.change], chosen === 0 ? words.change : undefined);
        return chosen === 0 ? { kind: "stays" } : { kind: "unanswered", asked };
    }

    // The world may have changed while the player chose: the square counts only on the map they were shown, as it is now.
    const now = standingOn(loadWorld(root), who);

    if (now.place?.name !== place.name || now.map === undefined) {
        throw new Error(`${who} is no longer in ${place.name}, on whose map the player chose ${chosen.square}: nothing moved. Ask again where they go, and stop.`);
    }

    const square = readSquare(chosen.square);
    const closed = square === undefined ? `${chosen.square} is no square of the map` : closedSquare(now.map.grid, square);

    // A square no one stands on, as one a hidden thing blocks, moves no one and logs nothing.
    if (closed !== undefined) {
        throw new Error(`The player chose ${chosen.square}, but ${closed}: ${who} cannot stand there, and nothing moved. Ask again where they go, and stop.`);
    }

    logAnswer(root, context, question, [words.change], chosen.square);
    return { kind: "moved", text: placeOnMap(root, context, who, chosen.square) };
}

/** The place the character is right in, with its map, as the world is. */
function standingOn(world: World, who: string): { place?: Page; map?: ReturnType<typeof placeGrid>; }
{
    const page = findPage(world, who);
    const place = page === undefined ? undefined : locate(world, page).chain[0];
    return place === undefined ? {} : { place, map: placeGrid(place) };
}
