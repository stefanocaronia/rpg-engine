// The maps the character knows, as the world map's tabs (POS-8). A level's own map, as a ship's deck (LVL-4), is no tab apart: it goes with the others of its
// structure, in one group named by it, after the structure's own map when the character knows it, the highest level first, each with its mark.
import type { KnownMap } from "../data.ts";
import { levelMark } from "../place/strip.ts";
import { t } from "../text.ts";

/** A map of a level, with its structure and number. */
type LevelMap = KnownMap & { level: NonNullable<KnownMap["level"]>; };

/** The tabs: `current` is the map shown, `partyMap` the one where the party is, `onGo` what a tab touched does. */
export function MapTabs({ maps, current, partyMap, onGo }: { maps: KnownMap[]; current: string; partyMap: string | undefined; onGo(name: string): void; })
{
    const tab = (map: KnownMap) => <MapTab key={map.name} map={map} current={map.name === current} party={map.name === partyMap} onGo={onGo} />;
    return (
        <nav class="map-tabs" aria-label={t("Maps")}>
            {mapGroups(maps).map((group) =>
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

/** One map's tab: its name, a level's with its mark first; the gold dot where the party is. */
function MapTab({ map, current, party, onGo }: { map: KnownMap; current: boolean; party: boolean; onGo(name: string): void; })
{
    return (
        <button type="button" class="map-tab" aria-current={current ? "true" : undefined} onClick={() => onGo(map.name)}>
            {map.level !== undefined && <span class="map-tab-mark num" dir="ltr">{levelMark(map.level.number)}</span>}
            {map.name}
            {party && <span class="map-tab-party" aria-label={t("your party is here")} />}
        </button>
    );
}

/** The maps in their order, each alone, or with the others of its structure where it or one of its levels first comes. */
function mapGroups(maps: KnownMap[]): { structure?: string; own?: KnownMap; levels: LevelMap[]; }[]
{
    const structures = new Set(maps.flatMap((map) => (map.level === undefined ? [] : [map.level.structure])));
    const groups: { structure?: string; own?: KnownMap; levels: LevelMap[]; }[] = [];

    for (const map of maps) {
        const structure = map.level?.structure ?? (structures.has(map.name) ? map.name : undefined);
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

    return groups.map((group) => ({ ...group, levels: group.levels.toSorted((one, other) => other.level.number - one.level.number) }));
}
