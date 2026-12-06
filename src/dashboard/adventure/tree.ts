// The places of the adventure's document as a tree, by what holds them (D-630).
import type { PlaceEntry } from "../data.ts";

/**
 * The places by what holds them: each under the nearest that holds it among them, the others at the root, in the order given; one whose holders come back to
 * itself at the root too, so that every place is drawn.
 */
export function placeTree(places: PlaceEntry[]): { roots: PlaceEntry[]; children: Map<string, PlaceEntry[]>; }
{
    const names = new Set(places.map((place) => place.name));
    const holders = new Map(places.map((place) => [place.name, place.within?.find((name) => name !== place.name && names.has(name))]));
    const children = new Map<string, PlaceEntry[]>();
    const roots: PlaceEntry[] = [];

    for (const place of places) {
        const holder = holders.get(place.name);

        if (holder === undefined || inCycle(place.name, holders)) {
            roots.push(place);
        } else {
            children.set(holder, [...children.get(holder) ?? [], place]);
        }
    }

    return { roots, children };
}

/** Whether a place's chain of holders comes back to it. */
function inCycle(name: string, holders: Map<string, string | undefined>): boolean
{
    const seen = new Set<string>();
    let holder = holders.get(name);

    while (holder !== undefined && !seen.has(holder)) {
        if (holder === name) {
            return true;
        }

        seen.add(holder);
        holder = holders.get(holder);
    }

    return false;
}
