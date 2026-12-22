// The real cities' streets as the page asks for them (CIT-12): once for each version the map gives, kept while the page lives, so that moving the map, a
// change of the game or another tab never asks them again; a version that changes asks anew.
import { useEffect, useState } from "preact/hooks";
import { readStreets } from "../../../api.ts";
import type { WorldMap } from "../../../data.ts";
import { type RealCity, realCity } from "./city.ts";

// The cities read, by name and version; undefined while asked, null when the server gave none.
const kept = new Map<string, RealCity | null | undefined>();

/** The real cities of a map with their streets made ready to draw, by name, as they come; a city still on its way is missing. */
export function useRealCities(real: WorldMap["real"]): Map<string, RealCity>
{
    const [, setCame] = useState(0);
    const wanted = real ?? [];

    useEffect(() => {
        let live = true;

        for (const { town, version } of wanted) {
            const key = keyOf(town, version);

            if (kept.has(key)) {
                continue;
            }

            kept.set(key, undefined);
            readStreets(town).then(
                (streets) => {
                    kept.set(key, streets === undefined ? null : realCity(streets));
                    // An older version of the same city is no longer needed.
                    [...kept.keys()].filter((other) => other !== key && other.startsWith(`${town}\n`)).forEach((other) => kept.delete(other));

                    if (live) {
                        setCame((count) => count + 1);
                    }
                },
                () => kept.delete(key),
            );
        }

        return () => void (live = false);
    }, [wanted.map(({ town, version }) => keyOf(town, version)).join("\t")]);

    return new Map(wanted.flatMap(({ town, version }) => {
        const city = kept.get(keyOf(town, version));
        return city === undefined || city === null ? [] : [[town, city] as const];
    }));
}

function keyOf(town: string, version: string): string
{
    return `${town}\n${version}`;
}
