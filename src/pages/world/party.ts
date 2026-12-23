import { locate } from "./holders.ts";
import type { Page, World } from "./types.ts";

/** Whether a page is a player character: a character with role pc. */
export function isPlayerCharacter(page: Page): boolean
{
    return page.type === "character" && page.fields.role === "pc";
}

/** The player characters, living and dead, in the order of the pages. */
export function playerCharacters(world: World): Page[]
{
    return world.pages.filter(isPlayerCharacter);
}

/** The player characters alive, in the order of the pages. */
export function livingPlayers(world: World): Page[]
{
    return playerCharacters(world).filter((page) => page.fields.status !== "dead");
}

/** Whether a page is one of the player's party: their character or a companion. */
export function isPartyMember(page: Page): boolean
{
    return page.fields.role === "pc" || page.fields.role === "companion";
}

/** Whether a page is a living member of the party: a character who is the player's or a companion, and not dead. */
export function isInParty(page: Page): boolean
{
    return page.type === "character" && isPartyMember(page) && page.fields.status !== "dead";
}

/** Whether the player may see what happens to a page: their character, the companions, what they carry, the open quests (D-93). */
export function concernsPlayer(world: World, page: Page): boolean
{
    return isPartyMember(page) || (page.type === "quest" && page.fields.status === "open") || locate(world, page).chain.some(isPartyMember);
}
