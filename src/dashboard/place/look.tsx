// The place's map in the Scene with the strip of its levels (LVL-4, D-641): a level touched shows its map in the same card, with the party alone on it, and
// nobody moves; the card leads back to where the character stands, as it goes back by itself when the party changes level. A level with no map leaves the
// strip alone in its card.
import { useEffect, useRef, useState } from "preact/hooks";
import { readLook } from "../api.ts";
import type { Member, ShownLevels, ShownPlace } from "../data.ts";
import { CardHead, useMedia } from "../parts/card.tsx";
import { iconPath } from "../parts/icons.tsx";
import { t } from "../text.ts";
import { LevelStrip, levelStripId } from "./levels.tsx";
import { PlaceMap } from "./view.tsx";

/**
 * The map of `place`, where the character stands, or of the level looked at, beside `strip`; read again as the game changes (`version`). `acting` and `self`
 * as PlaceMap's, on the character's own level alone.
 */
export function LeveledMap({ place, strip, version, party, acting, self }: {
    place: ShownPlace;
    strip: ShownLevels;
    version: number;
    party: Member[];
    acting?: string | undefined;
    self?: string | undefined;
})
{
    const phone = useMedia("(max-width: 600px)");
    const here = strip.levels.find((level) => level.here === true)?.name ?? "";
    // The level looked at, and the last one read: kept on the card until the next comes, so that the card never flashes back to where the character stands.
    const [looked, setLooked] = useState<string>();
    const [seen, setSeen] = useState<ShownPlace>();
    const [said, setSaid] = useState("");
    // Whether the player changed the level shown, until it is drawn: the strip may move to the other card, or lead back, losing the focus.
    const moved = useRef(false);

    const show = (level: string | undefined): void => {
        moved.current = true;
        setLooked(level);

        if (level === undefined) {
            setSeen(undefined);
            setSaid(mapSaid(place));
        }
    };

    // The level shown drawn after the player chose it: a focus fallen to the page goes back to its level in the strip.
    useEffect(() => {
        if (!moved.current || (looked !== undefined && seen?.name !== looked)) {
            return;
        }

        moved.current = false;

        if (document.activeElement === null || document.activeElement === document.body) {
            document.querySelector<HTMLElement>(`#${levelStripId} .level-row[aria-pressed="true"]`)?.focus();
        }
    }, [looked, seen]);

    // The party on another level: the card goes back where the character stands.
    useEffect(() => {
        setLooked(undefined);
        setSeen(undefined);
    }, [here]);

    useEffect(() => {
        if (looked === undefined) {
            return;
        }

        let current = true;
        readLook(looked).then((read) => {
            if (current && read === undefined) {
                setLooked(undefined);
            } else if (current && read !== undefined) {
                setSeen(read);
                setSaid(mapSaid(read));
            }
        }, () => current && setLooked(undefined));

        return () => {
            current = false;
        };
    }, [looked, version]);

    const shown = looked === undefined ? place : seen ?? place;
    const column = (
        <LevelStrip
            strip={strip}
            shown={looked ?? here}
            party={party}
            phone={phone}
            {...(shown.map === undefined ? { labelledBy: "levels-title" } : {})}
            onShow={(level) => show(level === here ? undefined : level)}
        />
    );
    const leadBack = looked !== undefined && (
        <button type="button" class="button quiet level-back" onClick={() => show(undefined)}>
            {t("Back to {level}", { level: here })}
        </button>
    );

    return (
        <>
            {shown.map !== undefined
                ? <PlaceMap map={shown.map} place={shown.name} {...(looked === undefined && acting !== undefined ? { acting } : {})} self={self} beside={column} head={leadBack} />
                : (
                    <section class="card levels-card" aria-labelledby="levels-title">
                        <CardHead icon={iconPath("levels")} title={<h3 id="levels-title">{t("Levels of {structure}", { structure: strip.structure })}</h3>} note={shown.name}>{leadBack}</CardHead>
                        {column}
                        {looked !== undefined && seen !== undefined && <p class="levels-none">{t("{place} has no map yet.", { place: seen.name })}</p>}
                    </section>
                )}
            <p class="visually-hidden" role="status">{said}</p>
        </>
    );
}

/** What a screen reader hears as the card shows another level: its map, or that it has none. */
function mapSaid(place: ShownPlace): string
{
    return place.map === undefined ? t("{place} has no map yet.", { place: place.name }) : t("Map of {place}", { place: place.name });
}
