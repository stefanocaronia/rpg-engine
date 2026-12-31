// The Scene section (D-309, VIEW-6, D-444): where the party is, its picture with the places around it, its name, what holds there and its text, closed to a
// line where it has a map (D-675); the open scene and who is in it; outside a scene who is there of those the character knows; the map. While the scene goes
// by turns, the turns first.
import type { ComponentChildren } from "preact";
import { useContext, useEffect, useRef, useState } from "preact/hooks";
import { SomeoneName } from "../acts/names.tsx";
import { sectionAddress } from "../address.ts";
import type { Member, PartyPlace, ShownPerson, ShownPlace, ShownScene } from "../data.ts";
import { WidgetCards, WidgetsContext } from "../packages/widgets.tsx";
import { Chevron } from "../parts/chevron.tsx";
import { effectLabel, sinceDateLabel } from "../parts/game-words.ts";
import { cardIcons, Icon } from "../parts/icons.tsx";
import { sceneTypeLabel, strangerLabel } from "../parts/labels.ts";
import { biomes } from "../parts/map-symbols.ts";
import { InlineText, knowersOf, type LinkTo, Markdown, type SecretKnowers } from "../parts/markdown.tsx";
import { PictureButton, PictureSpot } from "../parts/picture.tsx";
import { downTint, personState, StatusPip } from "../parts/status.tsx";
import { LeveledMap } from "../place/look.tsx";
import { PlaceMap } from "../place/view.tsx";
import { sideOf, Token } from "../sheet/party.tsx";
import { Card } from "../sheet/sheet.tsx";
import { foldedText, t } from "../text.ts";
import { BiomeSwatch } from "../world/map/key.tsx";
import { environmentEntry } from "./environment.ts";
import { PartyPlaces } from "./places.tsx";
import { CharacterCard, hasTurns, type OwnSheet, TurnBand, TurnsCard, type TurnScene } from "./turns.tsx";

// How long the band takes to come in or go out, the style sheet's --short, as the master's question folds.
const bandTime = 250;

/**
 * The Scene (D-309, D-444), the one page of where the party is. Outside turns the place, its picture with its text under it, or a line where it has a map
 * (D-675), the open scene and the map; while the scene goes by turns the band of the turns on top, the place closed to a line, the player's character's card
 * beside the map, and on a narrow screen the order of the turns. The map is the same through both, never drawn anew; only the band moves, coming and going.
 * `actor` is the player character whose card is at hand, `foreground` the one the map measures from, with `several` player characters (VIEW-12);
 * `onShowCard` shows the card of another (D-480 (7)).
 * On a phone the order of the turns is the Table section's (`turnsWay`, its address): the band leads there, and the Scene has no card of it.
 * With the party split, outside turns, the tabs of the places where it stands (`split`), each looked at with `onLook` (D-651).
 */
export function SceneView({ place, split, onLook, scene, actor, foreground, several = false, party, own, version, turnsBeside = false, turnsWay, onShowCard }: {
    place?: ShownPlace;
    split?: PartyPlace[] | undefined;
    onLook?: (group: PartyPlace) => void;
    scene?: ShownScene;
    actor?: Member;
    foreground?: string;
    several?: boolean;
    party: Member[];
    own: OwnSheet;
    /** The game's version, which changes with it: what the Scene reads apart, as a level looked at, is read again. */
    version: number;
    turnsBeside?: boolean;
    turnsWay?: string;
    onShowCard?: (name: string) => void;
})
{
    const turns = hasTurns(scene) ? scene : undefined;
    const band = useBandMotion(turns);

    if (place === undefined && scene === undefined) {
        return (
            <section class="card upcoming" aria-labelledby="place-name">
                <h2 id="place-name">{t("In the open")}</h2>
                <p>{t("The party is in no place the character knows, as on a road between two.")}</p>
            </section>
        );
    }

    const kinds = ["place-view", turns === undefined ? "" : "in-turns", scene === undefined && place?.map === undefined ? "" : "with-scene"];
    return (
        <section class={kinds.filter((kind) => kind !== "").join(" ")} aria-labelledby={turns === undefined ? "place-name" : "turn-title"}>
            <div class="scene-body">
                {turns === undefined && split !== undefined && onLook !== undefined && <PartyPlaces key="places" split={split} current={place?.name} onLook={onLook} />}
                {band && <TurnBand key="band" scene={band.scene} several={several} {...(band.motion === undefined ? {} : { motion: band.motion })} {...(turnsWay === undefined ? {} : { turnsWay })} />}
                {place && (closesPlace(place, turns !== undefined)
                    ? <PlaceLine key={`line ${turns?.title ?? place.name}`} place={place} byTurns={turns !== undefined} />
                    : <PlaceBand key="place" place={place} />)}
                {scene && turns === undefined && <SceneCard key="scene" scene={scene} />}
                {/* A package's card that comes first, as the Net a netrunner is in: before the map and the cards beside it, over the whole width. */}
                <WidgetCards key="lead" place="page" page="scene" lead />
                {turns && (
                    <div key="side" class="turn-side">
                        {!turnsBeside && turnsWay === undefined && <TurnsCard scene={turns} party={party} several={several} />}
                        <CharacterCard lead={actor} scene={turns} own={own} party={party} {...(several && onShowCard !== undefined ? { onShow: onShowCard } : {})} />
                    </div>
                )}
                {/* On a level of a structure, the map with the strip of the levels beside it, or the strip alone (D-641). */}
                {place?.levels !== undefined
                    ? <LeveledMap key="map" place={place} strip={place.levels} version={version} party={party} acting={turns?.turn} self={foreground} />
                    : place?.map && <PlaceMap key="map" map={place.map} place={place.name} {...(turns?.turn === undefined ? {} : { acting: turns.turn })} self={foreground} />}
                {/* Who is here: under the map, who is where says it (D-325). */}
                {turns === undefined && scene === undefined && place && place.here.length > 0 && place.map === undefined && (
                    <div key="groups" class="groups">
                        <Card name="Here" title={t("Here")} icon={cardIcons.here} layout="lore" preview={place.here.map((person) => person.name).join(" · ")}>
                            <People people={place.here} />
                        </Card>
                    </div>
                )}
                {/* The extensions' cards, after what the scene needs (D-502), then the packages' own (D-511). */}
                <WidgetCards key="widgets" place="page" page="scene" who={foreground} view={place} lead={false} />
            </div>
        </section>
    );
}

/**
 * The band while it comes and goes (D-444): with a scene that goes by turns, coming in when it starts while the page is open; kept a moment when they end, going
 * out. None at the first drawing: the page is simply as it is.
 */
function useBandMotion(turns: TurnScene | undefined): { scene: TurnScene; motion?: "in" | "out"; } | undefined
{
    const last = useRef(turns);
    const was = useRef(turns !== undefined);
    const [motion, setMotion] = useState<"in" | "out">();
    const now = turns !== undefined;

    if (turns !== undefined) {
        last.current = turns;
    }

    useEffect(() => {
        if (now === was.current) {
            return;
        }

        was.current = now;
        setMotion(now ? "in" : "out");

        if (now) {
            return;
        }

        const timer = window.setTimeout(() => setMotion(undefined), bandTime);
        return () => window.clearTimeout(timer);
    }, [now]);

    if (turns !== undefined) {
        return motion === "in" ? { scene: turns, motion } : { scene: turns };
    }

    return motion === "out" && last.current !== undefined ? { scene: last.current, motion } : undefined;
}

/** Whether the place is closed to a line: while the scene goes by turns (D-444), and wherever it has a map, which then shows whole (D-675). */
export function closesPlace(place: Pick<ShownPlace, "map">, byTurns: boolean): boolean
{
    return byTurns || place.map !== undefined;
}

/**
 * The place closed to a line: its mark, name and what holds there; it opens where it stands into its picture and its text, closed at each new place and each
 * new scene by turns. While the scene goes `byTurns`, a place with a picture is a low strip of it, which opens into the whole band (D-444).
 */
function PlaceLine({ place, byTurns }: { place: ShownPlace; byTurns: boolean; })
{
    const [open, setOpen] = useState(false);
    const text = place.text.trim();
    const link = placeLinks(place);

    if (byTurns && place.image !== undefined) {
        return <PlaceBand place={place} fold={{ open, onToggle: () => setOpen(!open) }} />;
    }

    return (
        <header class="place-line">
            <div class="place-line-head">
                <span class="place-line-mark" role="img" aria-label={t("Place")} data-tip={t("Place")}>
                    <Icon name="scene" />
                </span>
                <h2 id="place-name">{place.name}</h2>
                <Surroundings place={place} link={link} />
                {(text !== "" || place.image !== undefined) && <DescriptionToggle open={open} controls="place-line-about" onToggle={() => setOpen(!open)} />}
            </div>
            {open && (
                <div id="place-line-about">
                    {place.image !== undefined && (
                        <div class="place-shot picture-host">
                            <PlacePicture image={place.image} />
                            <PictureButton page={place.name} has icon />
                        </div>
                    )}
                    {text !== "" && (
                        <div class="place-line-text">
                            <PlacePath within={place.within} />
                            <Markdown text={text} link={link} secretKnowers={knowersOf(place.knownBy)} />
                            {!byTurns && place.image === undefined && <PictureButton page={place.name} has={false} />}
                        </div>
                    )}
                </div>
            )}
        </header>
    );
}

/** The places that hold it, outermost first: on a phone alone, as a wide screen's line under the top says them (D-333). */
function PlacePath({ within }: { within: string[]; })
{
    return within.length === 0 ? null : (
        <ol class="place-path" aria-label={t("Within")}>
            {within.map((name) => <li key={name}>{name}</li>)}
        </ol>
    );
}

/** The place's picture, as wide as what holds it. */
function PlacePicture({ image }: { image: NonNullable<ShownPlace["image"]>; })
{
    return (
        <figure class="place-image">
            <img src={`/images/${encodeURIComponent(image.file)}?v=${image.version}`} alt="" />
        </figure>
    );
}

/** The button that opens a place's text where it stands, its chevron saying which way. */
function DescriptionToggle({ open, controls, onToggle }: { open: boolean; controls: string; onToggle(): void; })
{
    return (
        <button type="button" class="place-line-toggle" aria-expanded={open} aria-controls={controls} onClick={onToggle}>
            {t("Description")}
            <Chevron open={open} />
        </button>
    );
}

/** A place's text under its picture (D-444): three lines, and the rest at a click, which closes it again; a secret with who found it out (D-480 (7)). */
function PlaceAbout({ text, link, knowers }: { text: string; link: LinkTo; knowers: SecretKnowers | undefined; })
{
    const [open, setOpen] = useState(false);
    const [long, setLong] = useState(false);
    const body = useRef<HTMLDivElement>(null);

    // Whether three lines cut it: measured as it or the page's width changes, never as the page scrolls.
    useEffect(() => {
        const element = body.current;

        if (element === null || open) {
            return;
        }

        const check = (): void => setLong(element.scrollHeight > element.clientHeight + 1);
        const sizes = new ResizeObserver(check);
        sizes.observe(element);
        return () => sizes.disconnect();
    }, [text, open]);

    return (
        <div class="place-about">
            <div ref={body} id="place-about-text" class={open ? "place-about-text" : "place-about-text clamped"}>
                <Markdown text={text} link={link} secretKnowers={knowers} />
            </div>
            {(long || open) && (
                <button type="button" class="place-about-more" aria-expanded={open} aria-controls="place-about-text" onClick={() => setOpen(!open)}>
                    {open ? t("less") : t("more")}
                </button>
            )}
        </div>
    );
}

/**
 * The place's band (D-309, D-444): its picture with its name over it, or without one a compact band; the places that hold it, what holds there; its text under
 * it. While the scene goes by turns, `fold` makes it a low strip of its picture, which opens where it stands into the whole band and the whole text.
 */
function PlaceBand({ place, fold }: { place: ShownPlace; fold?: { open: boolean; onToggle(): void; }; })
{
    const text = place.text.trim();
    const knowers = knowersOf(place.knownBy);
    const link = placeLinks(place);
    const caption = (
        <div class="place-caption retone">
            <PlacePath within={place.within} />
            <h2 id="place-name">{place.name}</h2>
            <Surroundings place={place} link={link} />
            {fold && text !== "" && <DescriptionToggle open={fold.open} controls="place-band-text" onToggle={fold.onToggle} />}
        </div>
    );

    return place.image === undefined
        ? (
            <header class="place-band compact">
                <div class="place-shot">
                    <PictureSpot page={place.name} has={false} class="place-disc-spot">
                        <div class="place-disc">
                            <Icon name="house" />
                        </div>
                    </PictureSpot>
                    {caption}
                </div>
                {text !== "" && <PlaceAbout text={text} link={link} knowers={knowers} />}
            </header>
        )
        : (
            <header class={fold === undefined ? "place-band over" : `place-band over folding${fold.open ? "" : " low"}`}>
                {/* The picture's control over the shot, not the figure: the name's veil covers the figure's foot. */}
                <div class="place-shot picture-host">
                    <PlacePicture image={place.image} />
                    {caption}
                    <PictureButton page={place.name} has icon />
                </div>
                {fold === undefined && text !== "" && <PlaceAbout text={text} link={link} knowers={knowers} />}
                {fold?.open === true && text !== "" && (
                    <div class="place-about" id="place-band-text">
                        <div class="place-about-text">
                            <Markdown text={text} link={link} secretKnowers={knowers} />
                        </div>
                    </div>
                )}
            </header>
        );
}

/** What holds in the place; nothing where nothing does. */
function Surroundings({ place, link }: { place: ShownPlace; link: LinkTo; })
{
    return place.around.length === 0 ? null : (
        <ul class="place-env" aria-label={t("Around")}>
            {place.around.map((item) => <Surrounding key={`${"effect" in item ? item.effect : item.name} ${item.place ?? ""}`} item={item} name={place.name} link={link} />)}
        </ul>
    );
}

/**
 * One thing that holds there: an entry of the environment in the page's language, a state every game knows by its picture (environment.ts);
 * an effect with its end; the place it comes from, when another.
 */
function Surrounding({ item, name, link }: { item: ShownPlace["around"][number]; name: string; link: LinkTo; })
{
    const from = item.place === undefined || item.place === name ? undefined : item.place;
    const entry = "effect" in item ? undefined : environmentEntry(item.name, item.value);
    // A biome the page draws has its picture, as on the map, for the word before it.
    const look = "effect" in item || item.name.trim().toLowerCase() !== "biome" ? undefined : item.value.trim().toLowerCase();
    const biome = look !== undefined && biomes[look] !== undefined ? look : undefined;
    return (
        <li class={biome !== undefined ? "biome" : entry?.icon !== undefined ? "state" : undefined}>
            {"effect" in item ? effectLabel({ name: item.effect, end: item.end }) : (
                <>
                    {biome !== undefined && <BiomeSwatch look={biome} />}
                    {/* A state every game knows by its picture, its name in the tooltip and for a screen reader. */}
                    {entry?.icon !== undefined && (
                        <span class="env-icon" data-tip={entry.name} aria-hidden="true">
                            <Icon name={entry.icon} />
                        </span>
                    )}
                    {entry?.name !== "" && <span class={biome === undefined && entry?.icon === undefined ? "k" : "visually-hidden"}>{entry?.name}</span>}
                    {/* A real space, which right-to-left keeps between two words in Latin letters, where a margin goes to the wrong side. */}
                    {entry?.name !== "" && biome === undefined && entry?.icon === undefined && " "}
                    {entry !== undefined && <InlineText text={entry.value} link={link} />}
                </>
            )}
            {from && <span class="from">{` · ${from}`}</span>}
        </li>
    );
}

/** Where a link of a place's words leads: the place and those that hold it, which the character knows, to their pages in World; any other stays words. */
function placeLinks(place: ShownPlace): LinkTo
{
    const known = new Map([...place.within, place.name].map((name) => [foldedText(name), name]));

    return (name) => {
        const page = known.get(foldedText(name));
        return page === undefined ? undefined : sectionAddress("world", "lore", page);
    };
}

/** The open scene (D-309): its title, type and since when, who is in it, and the round and whose turn it is when it has them. */
function SceneCard({ scene }: { scene: ShownScene; })
{
    const turn = scene.turn === undefined
        ? undefined
        : [scene.round === undefined ? undefined : t("Round {round}", { round: scene.round }), t("{name}'s turn", { name: strangerLabel(scene.turn) })].filter((part) => part !== undefined).join(" · ");
    return (
        <section class="scene-now" aria-labelledby="scene-title">
            <header>
                <p class="eyebrow accent">{t("Scene")}</p>
                <h3 id="scene-title">{scene.title}</h3>
                <span class="scene-type" data-type={scene.type}>{sceneTypeLabel(scene.type)}</span>
                {scene.since && <span class="scene-since">{sinceDateLabel(scene.since)}</span>}
            </header>
            {scene.now && <p class="scene-line">{scene.now}</p>}
            <People people={scene.who} />
            {turn && <p class="scene-turn">{turn}</p>}
        </section>
    );
}

/**
 * Who is there: their tokens with their names under them, the party first; someone the character does not know as a hood, the copies with how many; a foe the
 * master marked glows red a little (D-415); one of the party with the pip of their side (D-414); anyone with the pip of their state (D-419).
 */
function People({ people }: { people: ShownPerson[]; })
{
    const widgets = useContext(WidgetsContext);

    // One of the party with what a package's widget on them says of their state (D-514).
    const statusOf = (person: ShownPerson) => {
        const party = person.role !== "other";
        const said = party ? personState(widgets, person.name) : undefined;
        return { ...person, party, ...(said === undefined ? {} : { person: said }) };
    };

    return (
        <ul class="present">
            {people.map((person, index) => (
                <li key={`${person.name} ${index}`} class={person.role === "other" && index > 0 && people[index - 1].role !== "other" ? "after-party" : undefined}>
                    {person.stranger && person.image === undefined
                        ? (
                            // A kind of creature by its letter, as in Combat and on the map (D-331); anyone else unknown as a hood.
                            <span class={["token stranger", letterOf(person.name) === undefined ? "" : "numbered", person.hostile === true ? "hostile" : ""].filter((name) => name !== "").join(" ")} aria-hidden="true">
                                {letterOf(person.name) ?? <Icon name="stranger" />}
                                <StatusPip status={{ ...person, party: false }} />
                            </span>
                        )
                        : (
                            <PersonPicture person={person}>
                                <Token
                                    member={{ name: person.name, role: person.role, ...(person.image === undefined ? {} : { image: person.image }), ...(person.icon === undefined ? {} : { icon: person.icon }) }}
                                    hostile={person.hostile === true}
                                    side={sideOf(person.role)}
                                    status={statusOf(person)}
                                    dying={downTint(statusOf(person))}
                                    number={person.stranger ? letterOf(person.name) : undefined}
                                />
                            </PersonPicture>
                        )}
                    {/* Anyone but the player's own character opens their card (T-503). */}
                    {person.role === "pc"
                        ? <PersonName person={person} />
                        : (
                            <SomeoneName name={person.stranger ? strangerLabel(person.name) : person.name} person={person}>
                                <PersonName person={person} />
                            </SomeoneName>
                        )}
                </li>
            ))}
        </ul>
    );
}

/** Someone's name under their token, as the page shows it, with how many copies. */
function PersonName({ person }: { person: ShownPerson; })
{
    return (
        <span>
            {person.stranger ? strangerLabel(person.name) : person.name}
            {person.count !== undefined && person.count > 1 && <span class="count">{` ×${person.count}`}</span>}
        </span>
    );
}

/** The letter of a kind of creature the character does not know, as "creature B" has: none for one kind alone, or for someone. */
function letterOf(name: string): string | undefined
{
    return /^creature ([A-Z])$/.exec(name)?.[1];
}

/** Someone's token with the control for a picture of the player's own, but a stranger's: what stands for them is no page the player sees. */
function PersonPicture({ person, children }: { person: ShownPerson; children: ComponentChildren; })
{
    return person.stranger === true ? <>{children}</> : <PictureSpot page={person.name} has={person.image !== undefined}>{children}</PictureSpot>;
}
