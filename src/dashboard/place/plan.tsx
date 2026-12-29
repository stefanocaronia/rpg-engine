// A place's map as whoever writes or runs the adventure reads it, on its page and on paper: the drawing with no token on it, its key, who stands on which square.
import type { ComponentChildren } from "preact";
import type { ShownGrid } from "../data.ts";
import { isInKey, MapKey } from "./key.tsx";
import { PlaceMap } from "./view.tsx";

// A square of the drawing, and what its frame adds on a side, in the drawing's own units.
const square = 40;
const frame = 44;
// What every map draws alike, which the key leaves out unless the page named it otherwise.
const builtIn = ["wall", "rock", "door"];

/** The plan of a place; `children`, what its caller adds under it. */
export function PlacePlan({ map, place, children }: { map: ShownGrid; place: string; children?: ComponentChildren; })
{
    const legend = map.legend.filter((feature) => isInKey(feature) && (!builtIn.includes(feature.kind) || !builtIn.includes(feature.name)));
    return (
        <figure class="lm-plan" style={{ "--plan-squares": String((map.columns * square + frame) / square) }}>
            <PlaceMap map={{ ...map, at: [] }} place={place} bare />
            <figcaption>
                {legend.length + map.exits.length > 0 && (
                    <div class="lm lm-plan-key">
                        <MapKey map={{ ...map, legend }} reach={false} />
                    </div>
                )}
                {map.at.length > 0 && (
                    <p>
                        {map.at.map((one, index) => (
                            <span key={index}>
                                {index > 0 && " · "}
                                <b class="num">{one.square}</b> <bdi>{one.name}</bdi>
                            </span>
                        ))}
                    </p>
                )}
                {children}
            </figcaption>
        </figure>
    );
}

/** How wide a map is for its height, its frame counted. */
export function mapRatio(map: ShownGrid): number
{
    return (map.columns * square + frame) / (map.rows * square + frame);
}
