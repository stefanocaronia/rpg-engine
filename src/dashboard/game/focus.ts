// Whose place and whose sheet the page reads next (D-480 (7), D-651): what the address names, whom the player chose at hand in a fight or looks at from the
// Scene's tabs, and whom the master asks, kept from one reading to the next.
import type { Address } from "../address.ts";
import type { Asked, Member, PartyPlace, ShownScene, View } from "../data.ts";
import { placeFocus } from "../play/places.tsx";
import { hasTurns } from "../play/turns.tsx";
import { calledOf, playerNamed, turnKey } from "./shown.ts";

export interface Focus
{
    /** Whose place the view is read for, after a first reading, where it is not the one shown there already. */
    placeOf(first: View, asked: Asked | undefined, address: Address): string | undefined;
    /** Whose sheet the page shows with this view. */
    sheetOf(view: View, asked: Asked | undefined, address: Address): Member | undefined;
    /** The player looks at a place of the party's from the Scene's tabs; their own leads back. */
    look(group: PartyPlace): void;
    /** The player chose whose card is at hand in a fight, with more than one player character: kept through that turn alone. */
    hand(name: string, party: Member[], scene: ShownScene | undefined): void;
    /** The address changed: the sheet the Party section opened by itself is no longer kept. */
    leave(): void;
}

export function makeFocus(): Focus
{
    // Whose sheet the Party section opened by itself, kept until the address changes.
    let opened: string | undefined;
    let handed: { who: string; turn: string; } | undefined;
    // With the party split, outside turns: the one whose place the player looks at; the player character they last chose, with more than one, whose place the
    // Scene starts from; and the one whose place the Scene shows by itself, whose tab leads back.
    let looking: string | undefined;
    let own: string | undefined;
    let home: string | undefined;

    return {
        placeOf: (first, asked, address) => {
            if (first.kind !== "overview") {
                looking = undefined;
                home = own;
                return undefined;
            }

            // With more than one player character, a question for one elsewhere puts them in the foreground: the place, the map and the squares are theirs (VIEW-12).
            const here = (first.place?.here ?? []).some((one) => one.name === asked?.who);
            const askedFor = first.foreground !== undefined && asked?.who !== first.foreground && !here ? playerNamed(first.party, asked?.who)?.name : undefined;

            if (first.foreground !== undefined && address.section === "party" && playerNamed(first.party, address.name) !== undefined) {
                own = address.name;
            }

            // While the scene goes by turns, the place is the engine's: whose turn it is.
            if (first.split === undefined || hasTurns(first.openScene)) {
                looking = undefined;
            }

            home = own ?? first.foreground ?? first.party.find((one) => one.role === "pc")?.name;
            return askedFor ?? placeFocus(first, looking, own);
        },
        sheetOf: (view, asked, address) => {
            const { party, openScene: scene, foreground } = view.kind === "overview" ? view : { party: [], openScene: undefined, foreground: undefined };
            const inParty = address.section === "party";

            // A fight reopened by the same title in the same minute counts as one.
            if (handed !== undefined && (handed.turn !== turnKey(scene) || !(scene?.fighters ?? []).some((one) => one.name === handed?.who))) {
                handed = undefined;
            }

            const named = inParty ? party.find((candidate) => candidate.name === address.name) ?? party.find((candidate) => candidate.name === opened) : playerNamed(party, handed?.who);
            const member = named ?? calledOf(party, address.section, asked, scene, foreground);

            if (inParty && address.name === undefined) {
                opened = member?.name;
            }

            return member;
        },
        look: (group) => {
            looking = group.who.includes(home ?? "") ? undefined : group.who[0];
        },
        hand: (name, party, scene) => {
            handed = { who: name, turn: turnKey(scene) };
            own = playerNamed(party, name)?.name ?? own;
        },
        leave: () => {
            opened = undefined;
        },
    };
}
