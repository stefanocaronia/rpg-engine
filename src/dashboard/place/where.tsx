// Who is where in words, under the map: its twin, each with their square and how far they are.
import type { RefObject } from "preact";
import { SomeoneName } from "../acts/names.tsx";
import { shownText, strangerLabel } from "../parts/labels.ts";
import { t } from "../text.ts";
import type { Standing } from "./laying.ts";
import { nextTo } from "./map.ts";

// The order of who is where under the map.
const roles = ["pc", "companion", "other"];

/** `self` is the character the distances are from, said by name where there are `several`. */
export function WhoIsWhere({ list, standing, self, several }: { list: RefObject<HTMLUListElement | null>; standing: Standing[]; self: Standing | undefined; several: boolean; })
{
    return (
        <ul ref={list} class="lm-where" aria-label={t("Who is where")}>
            {/* The player's character first, the one measured from on top with more (D-480 (7)), then the companions, then the others, as the map lists them. */}
            {standing.toSorted((first, second) => measuredFirst(first, second, several ? self : undefined) || roles.indexOf(first.role) - roles.indexOf(second.role)).map((one, index) => (
                <li key={index} class={`lm-where-${one.role}${one.hostile === true ? " hostile" : ""}`}>
                    {one.role === "pc"
                        ? <span class="lm-where-name">{one.name}</span>
                        : (
                            <SomeoneName name={one.stranger ? strangerLabel(one.name) : one.name} person={one}>
                                <span class="lm-where-name">{one.stranger ? strangerLabel(one.name) : one.name}</span>
                            </SomeoneName>
                        )}
                    <span class="lm-key-square">{one.square}</span>
                    {several && one === self
                        ? <span class="lm-where-far">{t("from here")}</span>
                        : one.distance !== undefined
                        ? <span class="lm-where-far">{shownText(one.distance)}</span>
                        : self !== undefined && one !== self && (nextTo(one.at, self.at) || one.square === self.square) && <span class="lm-where-far">{several ? t("next to {name}", { name: self.name }) : t("next to you")}</span>}
                </li>
            ))}
        </ul>
    );
}

/** The one the distances are from before anyone else, when named: a negative number puts the first before the second. */
function measuredFirst(first: object, second: object, from: object | undefined): number
{
    return from === undefined ? 0 : first === from ? -1 : second === from ? 1 : 0;
}
