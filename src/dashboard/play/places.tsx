// The party split among places (D-651): outside turns, small tabs over the Scene, one for each place where some of the party stands with who is there, as the
// world map's tabs; the player looks at another's place and comes back to their own. While the scene goes by turns the engine shows whose turn it is.
import type { Member, PartyPlace, View } from "../data.ts";
import { isolated, listText, t } from "../text.ts";
import { hasTurns } from "./turns.tsx";

/** Whose place the Scene asks for outside turns: the one of the party the player looks at, else their own character; none when the view already shows it. */
export function placeFocus(view: View, looking: string | undefined, own: string | undefined): string | undefined
{
    const wanted = looking ?? own;

    if (view.kind !== "overview" || hasTurns(view.openScene) || wanted === undefined) {
        return undefined;
    }

    const group = view.split?.find((one) => one.who.includes(wanted));
    const elsewhere = group !== undefined && group.place !== view.place?.name;
    // A player character comes to the foreground, with more than one; a companion only gives its place.
    const ahead = view.foreground !== undefined && isPlayer(view.party, wanted) && wanted !== view.foreground;
    return elsewhere || ahead ? wanted : undefined;
}

/** The tabs of the places where the party stands: `current` the place shown, `onLook` what a tab touched does. */
export function PartyPlaces({ split, current, onLook }: { split: PartyPlace[]; current: string | undefined; onLook(group: PartyPlace): void; })
{
    return (
        <nav class="map-tabs party-places" aria-label={t("The party's places")}>
            {split.map((group) => (
                <button key={group.place} type="button" class="map-tab" aria-current={group.place === current ? "true" : undefined} onClick={() => onLook(group)}>
                    <bdi>{group.place}</bdi>
                    <span class="party-place-who">· {listText(group.who.map(isolated))}</span>
                </button>
            ))}
        </nav>
    );
}

/** Whether a name is of a player character of the party. */
function isPlayer(party: Member[], name: string): boolean
{
    return party.some((member) => member.role === "pc" && member.name === name);
}
