// The cards the page draws, kept from one reading of the deck to the next, so that a card that goes elsewhere is seen going: the engine gives where the cards
// are, never which one moved, as a back tells nothing of its card.
import type { Lying } from "./lying.ts";

/** A card drawn, by a key of its own; nth, its turn among those that came or turned in the last reading, from 1, which it waits for; 0 when it stayed. */
export interface Sprite
{
    key: number;
    lying: Lying;
    nth: number;
    /** It came out of the deck with the last reading. */
    isNew: boolean;
}

/** The cards to draw now: each the one drawn before that it most likely is, the first of them first, else a new one, out of the deck; `next`, the first key never given. */
export function matched(before: Sprite[], cards: Lying[], next: number): Sprite[]
{
    const left = [...before];
    const found: (Sprite | undefined)[] = cards.map(() => undefined);

    // From the surest sign to the least: the same card where it was, the same card elsewhere, a back where it was, one from a place that has fewer now.
    for (const isSame of [sameCardThere, sameCard, sameBackThere, backShown]) {
        cards.forEach((card, index) => {
            const at = found[index] === undefined ? left.findIndex((sprite) => isSame(sprite.lying, card)) : -1;

            if (at !== -1) {
                [found[index]] = left.splice(at, 1);
            }
        });
    }

    let nth = 0;
    let key = next;
    return cards.map((lying, index) => {
        const held = found[index];

        if (held === undefined) {
            return { key: key++, lying, nth: ++nth, isNew: true };
        }

        const isMoved = held.lying.zone !== lying.zone || held.lying.group !== lying.group || held.lying.open !== lying.open;
        return { key: held.key, lying, nth: isMoved ? ++nth : 0, isNew: false };
    });
}

function isThere(before: Lying, now: Lying): boolean
{
    return before.zone === now.zone && before.group === now.group;
}

function sameCardThere(before: Lying, now: Lying): boolean
{
    return isThere(before, now) && sameCard(before, now);
}

function sameCard(before: Lying, now: Lying): boolean
{
    return now.card.title !== undefined && before.card.title === now.card.title;
}

function sameBackThere(before: Lying, now: Lying): boolean
{
    return isThere(before, now) && (before.card.title === undefined || now.card.title === undefined);
}

/** A back that left its place, as one of a hand that lies on the table now, or one picked from the fan. */
function backShown(before: Lying, now: Lying): boolean
{
    return before.card.title === undefined && now.zone !== "fan" && (before.zone === "other" || before.zone === "fan" || before.zone === "table");
}
