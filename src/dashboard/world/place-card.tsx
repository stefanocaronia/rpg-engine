// The card of a place on the world map: its picture, what it is and where, its text as the character knows it, what it holds, its ways.
import { useEffect, useRef, useState } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import { pictureAddress, readView } from "../api.ts";
import type { WorldMap } from "../data.ts";
import { fromLabel } from "../parts/game-words.ts";
import { Icon, type IconName } from "../parts/icons.tsx";
import { placeKindLabel } from "../parts/map-symbols.ts";
import { plainLine } from "../parts/markdown.tsx";
import { PictureButton, PicturePlace, useDrawn } from "../parts/picture.tsx";
import { t } from "../text.ts";
import { type Area, type MapLayout, mapTitle, type Spot, waysOf } from "./map/layout.ts";
import { lengthText } from "./map/view.ts";

/**
 * The card of a place: its picture, what it is and where, its text as the character knows it, what it holds, its ways, the scene when the party is there; a
 * town's, the way to open it on the map.
 */
export function PlaceCard(
    { place, map, layout, narrow, onClose, onGo, onOpenTown, readMore }: {
        place: Spot;
        map: WorldMap;
        layout: MapLayout;
        narrow: boolean;
        onClose: () => void;
        onGo: (map: string, place?: string) => void;
        onOpenTown: (town: Area) => void;
        readMore?: string | undefined;
    },
)
{
    const [text, setText] = useState<string>();
    const here = place === layout.partySpot;
    const town = layout.towns.find((one) => one === place);
    const where = whereOf(place, layout);
    const inside = layout.inside(place.name);
    const ways = waysOf(map, place.name);
    const closer = useRef<HTMLButtonElement>(null);
    const drawn = useDrawn(place.name);

    // Its text, read when the card opens: the first lines as the character knows them.
    useEffect(() => {
        // Only this place's: an answer for the one opened before, which came late, is left.
        let live = true;
        setText(undefined);
        readView(place.name).then((page) => live && setText(page.kind === "page" ? plainLine(page.text) : undefined), () => live && setText(undefined));
        closer.current?.focus({ preventScroll: true });

        return () => {
            live = false;
        };
    }, [place.name]);

    const eyebrow = [placeKindLabel(place.kind) ?? t("Place"), where, here || place.from?.direction === undefined ? undefined : t("{distance} from you", { distance: fromLabel(place.from, (km) => lengthText(km, map.unit)) })].filter((
        part,
    ) => part !== undefined);
    return (
        <div class={narrow ? "place-card sheet" : "place-card"} role="dialog" aria-labelledby="place-card-title" onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
            <button ref={closer} type="button" class="pc-close icon-button" aria-label={t("Close")} data-tip={t("Close")} onClick={onClose}>
                <Icon name="close" />
            </button>
            <div class="pc-scroll">
                {place.image !== undefined && (
                    <div class="picture-host">
                        <img class="pc-image" src={pictureAddress(place.image)} alt="" />
                        <PictureButton page={place.name} has icon />
                    </div>
                )}
                {place.image === undefined && drawn && (
                    <div class="picture-host">
                        <PicturePlace class="pc-image" />
                        <PictureButton page={place.name} has={false} icon />
                    </div>
                )}
                <div class="pc-body">
                    <p class="eyebrow pc-eyebrow">{eyebrow.join(" · ")}</p>
                    <h3 id="place-card-title">{place.name}</h3>
                    {here && (
                        <p class="pc-here">
                            <span class="here-dot" aria-hidden="true" />
                            {t("Your party is here")}
                        </p>
                    )}
                    {town !== undefined && (
                        <button type="button" class="pc-scene pc-open-town" onClick={() => onOpenTown(town)}>
                            <Icon name="plus" />
                            <span>{t("Open the town")}</span>
                        </button>
                    )}
                    {text !== undefined && <p class="pc-text">{text}</p>}
                    {readMore !== undefined && (
                        <a class="button pc-more" href={readMore}>
                            <Icon name="read" />
                            <span>{t("Open the page")}</span>
                        </a>
                    )}
                    {inside.length > 0 && (
                        <>
                            <h4 class="eyebrow pc-sub">{t("Inside")}</h4>
                            <ul class="in-chips">
                                {inside.flatMap((child) => [
                                    <li key={child.name} class="in-chip">{child.name}</li>,
                                    ...layout.inside(child.name).map((grandchild) => (
                                        <li key={grandchild.name} class="in-chip">
                                            <span class="in-path">›</span> {grandchild.name}
                                        </li>
                                    )),
                                ])}
                            </ul>
                        </>
                    )}
                    {ways.length > 0 && (
                        <>
                            <h4 class="eyebrow pc-sub">{t("Ways")}</h4>
                            <ul class="pc-ways">
                                {ways.map((way, index) => (
                                    <li key={index}>
                                        <Icon name={wayIcon(way.kind)} />
                                        <span>
                                            <b>{way.road}</b>
                                            {` ${t("to")} `}
                                            {way.map === undefined || way.to === undefined ? way.to ?? t("somewhere you do not know") : (
                                                <button type="button" class="way-to-map" onClick={() => onGo(way.map as string, way.to)}>
                                                    {wayThere(map, way.to, way.map)}
                                                </button>
                                            )}
                                            {way.km !== undefined && " · "}
                                            {way.km !== undefined && <span class="way-km num">{lengthText(way.km, map.unit)}</span>}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                    {here && (
                        <a class="pc-scene" href={sectionAddress("scene")}>
                            <Icon name="scene" />
                            <span>{t("Scene")}</span>
                        </a>
                    )}
                </div>
            </div>
        </div>
    );
}

/** A way's end on another map, by the map's name; on one the character does not know, never its id (VIEW-7). */
function wayThere(map: WorldMap, place: string, key: string): string
{
    const title = mapTitle(map, key);
    return title === undefined ? t("{place}, on a map you do not know", { place }) : t("{place}, on {map}", { place, map: title });
}

/** Where a place is: in a town, its quarter and the town, as the line of the places above the page says; elsewhere its region. */
function whereOf(place: Spot, layout: MapLayout): string | undefined
{
    const town = layout.townOf(place);

    if (town === undefined) {
        return layout.regions.find((one) => place.within.includes(one.name))?.name;
    }

    // The nearest quarter that holds it: `within` goes from the place outwards.
    const quarter = place.within.map((name) => layout.quarters.find((one) => one.name === name)).find((one) => one !== undefined);
    return quarter === undefined ? town.name : t("{quarter}, {town}", { quarter: quarter.name, town: town.name });
}

function wayIcon(kind: string): IconName
{
    return kind === "river" ? "river" : kind === "path" ? "path" : "road";
}
