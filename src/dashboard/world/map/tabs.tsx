// The maps the character knows, as the world map's tabs (POS-8). A level's own map, as a ship's deck (LVL-4), is no tab apart: it goes with the others of its
// structure, in one group named by it, after the structure's own map when the character knows it, the highest level first, each with its mark. A map the
// character does not know, with something it knows on it (VIEW-7), is a dashed "? Elsewhere", never its id; a level of it after the levels known.
import { useEffect, useRef } from "preact/hooks";
import type { KnownMap, WorldMap } from "../../data.ts";
import { levelMark } from "../../place/strip.ts";
import { isolated, listText, t } from "../../text.ts";
import { mapKey, mapNameOf } from "./layout.ts";

/** A map of a level, with its structure and number. */
type LevelMap = KnownMap & { level: NonNullable<KnownMap["level"]>; };

// Whether the focus was on a tab when it was touched: the map card is drawn anew for the other map, and the focus goes to that map's tab there, not to the page.
let tabFocused = false;

/** The tabs of the maps of `map`: `current` is the key of the map shown, `partyMap` the one where the party is, `onGo` what a tab touched does. */
export function MapTabs({ map, current, partyMap, onGo }: { map: WorldMap; current: string; partyMap: string | undefined; onGo(key: string): void; })
{
    const nav = useRef<HTMLElement>(null);

    useEffect(() => {
        if (tabFocused) {
            tabFocused = false;
            nav.current?.querySelector<HTMLElement>(".map-tab[aria-current='true']")?.focus();
        }
    }, []);

    const go = (key: string): void => {
        tabFocused = key !== current && nav.current?.contains(document.activeElement) === true;
        onGo(key);
    };

    const tab = (known: KnownMap) => {
        const key = mapKey(known);
        return <MapTab key={key} known={known} tip={known.name === undefined ? unknownTip(map, key) : undefined} current={key === current} party={key === partyMap} onGo={go} />;
    };

    return (
        <nav ref={nav} class="map-tabs" aria-label={t("Maps")}>
            {mapGroups(map.maps).map((group) =>
                group.structure === undefined ? group.own !== undefined && tab(group.own) : (
                    <span key={`group ${group.structure}`} class="map-tab-group" role="group" aria-label={group.structure}>
                        {group.own === undefined ? <span class="map-tab-structure" aria-hidden="true">{group.structure}</span> : tab(group.own)}
                        {group.levels.map(tab)}
                    </span>
                )
            )}
        </nav>
    );
}

/** One map's tab: its name, a level's with its mark first; one the character does not know, "? Elsewhere"; the gold dot where the party is. */
function MapTab({ known, tip, current, party, onGo }: { known: KnownMap; tip: string | undefined; current: boolean; party: boolean; onGo(key: string): void; })
{
    const unknown = known.name === undefined;
    const number = known.level?.number;
    return (
        <button
            type="button"
            class={unknown ? "map-tab unknown" : "map-tab"}
            aria-current={current ? "true" : undefined}
            aria-description={tip}
            data-tip={tip}
            onClick={() => onGo(mapKey(known))}
        >
            {unknown
                ? <span class="map-tab-mark" aria-hidden="true">?</span>
                : number !== undefined && <span class="map-tab-mark num" dir="ltr">{levelMark(number)}</span>}
            {known.name ?? t("Elsewhere")}
            {party && <span class="map-tab-party" aria-label={t("your party is here")} />}
        </button>
    );
}

/** What tells two unknown maps apart, with no number to read as a count: the places the character knows on it. */
function unknownTip(map: WorldMap, key: string): string
{
    const names = map.places.filter((place) => place.x !== undefined && mapNameOf(map, place) === key).map((place) => place.name);
    // Each name set apart and joined in the page's language, so that in Arabic the list reads from the right with its own commas.
    const places = listText(names.slice(0, 3).map(isolated)) + (names.length > 3 ? "…" : "");
    return names.length === 0 ? t("A map you do not know") : t("A map you do not know, with {places}", { places });
}

/** The maps in their order, each alone, or with the others of its structure where it or one of its levels first comes. */
function mapGroups(maps: KnownMap[]): { structure?: string; own?: KnownMap; levels: LevelMap[]; }[]
{
    const structures = new Set(maps.flatMap((map) => (map.level === undefined ? [] : [map.level.structure])));
    const groups: { structure?: string; own?: KnownMap; levels: LevelMap[]; }[] = [];

    for (const map of maps) {
        const structure = map.level?.structure ?? (map.name !== undefined && structures.has(map.name) ? map.name : undefined);
        const group = groups.find((one) => structure !== undefined && one.structure === structure) ?? { ...(structure === undefined ? {} : { structure }), levels: [] };

        if (!groups.includes(group)) {
            groups.push(group);
        }

        if (map.level === undefined) {
            group.own = map;
        } else {
            group.levels.push({ ...map, level: map.level });
        }
    }

    // A level the character does not know has no number: after those it knows, as nothing says where it lies.
    const height = (map: LevelMap): number => map.level.number ?? -Number.MAX_SAFE_INTEGER;
    return groups.map((group) => ({ ...group, levels: group.levels.toSorted((one, other) => height(other) - height(one)) }));
}
