// The world map's card: the maps the character knows as tabs, the map drawn at the view the player moves, its tools.
import { useMemo, useRef } from "preact/hooks";
import type { Member, WorldMap } from "../../data.ts";
import { writing } from "../../kind.ts";
import { Icon, type IconName } from "../../parts/icons.tsx";
import { OutLink } from "../../parts/out-link.tsx";
import { pageDirection, t } from "../../text.ts";
import { PlaceCard } from "../place-card.tsx";
import { useRealCities } from "../town/real/streets.ts";
import { trailCourse, waterOf, wayShapes } from "./courses.ts";
import { Drawing } from "./drawing.tsx";
import { liftedOf } from "./fog.ts";
import { Key } from "./key.tsx";
import { mapKey, type MapLayout, mapNameOf, type MapPart, mapTitle, placesKnown, type Spot } from "./layout.ts";
import { useMapMoves } from "./moves.ts";
import { MapTabs } from "./tabs.tsx";

/**
 * The map's card: its head, with the maps the character knows as tabs; the map with its tools and the card of the chosen place; the key under it. `map` is what
 * the current map draws, `full` the whole world map, for the ways that lead to other maps.
 */
export function MapCard(
    { map, full, part, layout, lead, chosen, focus, onChoose, onGo, readMore }: {
        map: WorldMap;
        full: WorldMap;
        part: MapPart;
        layout: MapLayout;
        lead?: Member;
        chosen?: string;
        focus: { name: string; count: number; };
        onChoose: (name: string | undefined) => void;
        onGo: (map: string, place?: string) => void;
        readMore: (place: string) => string | undefined;
    },
)
{
    const box = useRef<HTMLDivElement>(null);
    // The ways drawn by hand and the trail along them, once for each map: the same at every drawing.
    const ways = useMemo(() => wayShapes(map), [map]);
    const trails = useMemo(() => part.trails.map((run) => trailCourse(run, ways, waterOf(map))), [part, ways, map]);
    const lifted = useMemo(() => liftedOf(map, layout, ways, trails), [map, layout, ways, trails]);
    // Under a map aligned with another, the other one as a ghost: its ways and its places, faint (D-320).
    const ghost = useMemo(() => {
        if (part.ghost === undefined) {
            return undefined;
        }

        const { places, roads } = part.ghost;
        return { ways: wayShapes({ ...full, places, roads }), spots: places.filter((place): place is Spot => place.x !== undefined && place.y !== undefined && place.radius === undefined) };
    }, [part, full]);
    // The real cities' streets, asked once for each version (CIT-12); their credit whenever one of them is on this map.
    const real = useRealCities(map.real);
    const realHere = (map.real ?? []).filter((one) => layout.towns.some((town) => town.name === one.town));
    const credits = [...new Set(realHere.map((one) => one.credit))];
    const realCities = realHere.flatMap((one) => real.get(one.town) ?? []);

    const moves = useMapMoves({ box, map, layout, lifted, focus, chosen, onChoose });
    const { size, view } = moves;
    const narrow = size !== undefined && size.width < 600;
    const spot = layout.spots.find((one) => one.name === chosen);
    const label = layout.partySpot === undefined ? t("World map") : t("World map, your party at {place}", { place: layout.partySpot.name });
    const partyMap = full.party === undefined ? undefined : mapNameOf(full, full.party);
    return (
        <section class="card map-card" aria-labelledby="map-title">
            <header class="map-head">
                <h3 id="map-title">{t("Map")}</h3>
                <span class="map-sub">{aboutMap(map, full, part, partyMap).join(" · ")}</span>
                <button type="button" class="map-to-list" onClick={() => document.getElementById("places-title")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}>
                    <Icon name="list" />
                    <span>{t("List")}</span>
                </button>
            </header>
            {full.maps.length > 1 && <MapTabs map={full} current={part.name} partyMap={partyMap} onGo={onGo} />}
            <div
                ref={box}
                class="map"
                tabIndex={0}
                role="region"
                aria-roledescription="map"
                aria-label={label}
                aria-describedby="map-help"
                {...moves.handlers}
            >
                {size !== undefined && view !== undefined && (
                    <Drawing
                        map={map}
                        layout={layout}
                        ways={ways}
                        trails={trails}
                        lifted={lifted}
                        ghost={ghost}
                        passages={part.passages.map((passage) => passage.place)}
                        lead={lead}
                        view={view}
                        size={size}
                        narrow={narrow}
                        chosen={chosen}
                        real={real}
                    />
                )}
                <div class="map-tools" role="toolbar" aria-label={t("Map")}>
                    <Tool name="plus" label={t("Zoom in")} onClick={moves.zoomIn} />
                    <Tool name="minus" label={t("Zoom out")} onClick={moves.zoomOut} />
                    {/* No party to find where nothing is played (AUT-6). */}
                    {!writing() && <Tool name="locate" label={t("Your party")} onClick={() => (map.party !== undefined ? moves.showParty() : partyMap !== undefined && onGo(partyMap))} />}
                    <Tool name="fit" label={writing() ? t("The whole map") : t("All you know")} onClick={moves.showAll} />
                </div>
                <p id="map-help" class="visually-hidden">{t("Arrows move the map, plus and minus zoom, Escape closes a place's card. The list of places below says the same.")}</p>
                {credits.length > 0 && <MapCredit credits={credits} />}
                {spot !== undefined && (
                    <PlaceCard
                        place={spot}
                        map={full}
                        layout={layout}
                        narrow={narrow}
                        onClose={() => onChoose(undefined)}
                        onGo={onGo}
                        onOpenTown={moves.openTown}
                        readMore={readMore(spot.name)}
                    />
                )}
            </div>
            <Key map={map} layout={layout} narrow={narrow} trail={trails.length > 0} passages={part.passages.length > 0} real={realCities} />
        </section>
    );
}

/** What the map is, in short phrases: how many places the player knows on it, the map it lies under or mirrors, the one their party is on. */
function aboutMap(map: WorldMap, full: WorldMap, part: MapPart, partyMap: string | undefined): string[]
{
    const known = placesKnown(map);
    const here = full.maps.find((one) => mapKey(one) === part.name);

    // A map the character does not know is never named, nor its id said (VIEW-7).
    const titled = (key: string, named: (map: string) => string, unnamed: string): string => {
        const title = mapTitle(full, key);
        return title === undefined ? unnamed : named(title);
    };

    return [
        // The author knows them all: a count of places, never of what someone knows (AUT-6).
        writing() ? (known === 1 ? t("1 place") : t("{count} places", { count: known })) : known === 1 ? t("1 place you know") : t("{count} places you know", { count: known }),
        here?.under === undefined ? undefined : titled(here.under, (map) => t("under {map}", { map }), t("under a map you do not know")),
        here?.mirror === undefined ? undefined : titled(here.mirror, (map) => t("the mirror of {map}", { map }), t("the mirror of a map you do not know")),
        partyMap === undefined || partyMap === part.name ? undefined : titled(partyMap, (map) => t("your party is on {map}", { map }), t("your party is on a map you do not know")),
    ].filter((text) => text !== undefined);
}

/**
 * The credit of a real city's map (CIT-12), at its top beside the tools, where neither a card, the scale nor the dice button cover it, always in sight while one
 * is on the map: OpenStreetMap's, in the player's language, with the link to its terms; another, as its data gives it. Clicking it never moves the map.
 */
function MapCredit({ credits }: { credits: string[]; })
{
    const stop = (event: Event): void => event.stopPropagation();
    // On the map, but written in the page's language, which the map, drawn left to right, does not follow.
    return (
        <p class="map-credit" dir={pageDirection()} onPointerDown={stop} onPointerUp={stop}>
            {credits.map((credit) =>
                credit === osmCredit
                    ? <OutLink key={credit} href="https://www.openstreetmap.org/copyright">{t("© {name} contributors", { name: "OpenStreetMap" })}</OutLink>
                    : <span key={credit}>{credit}</span>
            )}
        </p>
    );
}

// The credit OpenStreetMap asks for, as the engine gives it.
const osmCredit = "© OpenStreetMap contributors";

function Tool({ name, label, onClick }: { name: IconName; label: string; onClick: () => void; })
{
    return (
        <button type="button" class="map-tool" aria-label={label} data-tip={label} onClick={onClick} onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
            <Icon name={name} />
        </button>
    );
}
