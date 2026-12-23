import { valueNamed } from "../../../core/text.ts";
import { readCounter } from "../../../counters/index.ts";
import { findPage, livingPlayers, type Page, playerCharacters, type World } from "../../../pages/index.ts";
import { effectiveFields } from "../sheet/effect-layer.ts";

/** The player's character the roll belongs to: the one named, or the only one there is (ASK-2). */
export function playerCharacter(world: World, who: string | undefined): string
{
    // A dead one rolls nothing, beside the living (VIEW-12).
    const all = playerCharacters(world);
    const living = livingPlayers(world);
    const players = living.length > 0 ? living : all;

    if (who === undefined || who.trim() === "") {
        if (players.length !== 1) {
            throw new Error(
                players.length === 0
                    ? "There is no player character yet, and ask rolls only theirs: write their page first, type character and role pc, even with no more than that, then ask again."
                    : `Give who rolls: ${players.map((page) => page.name).join(" or ")}.`,
            );
        }

        return players[0].name;
    }

    const page = findPage(world, who);

    if (page === undefined || !players.includes(page)) {
        throw new Error(`${who.trim()} is not the player's character (role pc): ask rolls only theirs; roll for the others with roll.`);
    }

    return page.name;
}

/** The page of the player's character, which ask has found. */
export function pageNamed(world: World, name: string): Page
{
    const page = findPage(world, name);

    if (page === undefined) {
        throw new Error(`There is no page named ${name}. Nothing changed.`);
    }

    return page;
}

/** A counter of a page as the page reads it, effects included. */
export function counterOn(world: World, name: string, field: string): { value: number; max?: number; } | undefined
{
    return readCounter(valueNamed(effectiveFields(world, pageNamed(world, name)), field));
}
