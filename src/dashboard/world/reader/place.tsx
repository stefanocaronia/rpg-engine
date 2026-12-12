// A place as its page in Lore shows it (T-505): what the character knows and lived there, always in the past. Its picture and the band, since when it knows it,
// the quests open about it and the last time there; then what it knows with its notes, whom it met there, the scenes there, the quests closed. Never who is
// there now.
import type { ComponentChildren, Ref } from "preact";
import type { KnownEntry, PlaceKnown } from "../../data.ts";
import { Notes } from "../../journal/notes.tsx";
import { Icon } from "../../parts/icons.tsx";
import type { LinkTo, SecretKnowers } from "../../parts/markdown.tsx";
import { Token } from "../../sheet/party.tsx";
import { t } from "../../text.ts";
import { Band, ClosedQuests, LastTime, Opening, Part, Pending, sceneAddress, SinceLine, splitParts, Thread, WhatYouKnow } from "./parts.tsx";
import { NotesHead } from "./person.tsx";

/** A place's page: its picture, the band, then what you know with your notes, whom you met there, the scenes there and the quests closed. */
export function PlacePage({ name, kind, place, link, knowers, version, banner, where, actions, changed, title, entryOf }: {
    name: string;
    kind: string;
    place: PlaceKnown;
    link: LinkTo;
    knowers: SecretKnowers | undefined;
    version: number;
    /** Its picture over the band, and the places that hold it under its name. */
    banner: ComponentChildren;
    where: ComponentChildren;
    /** Show on the map, and its picture. */
    actions: ComponentChildren;
    changed: ComponentChildren;
    title: Ref<HTMLHeadingElement>;
    /** A page the character knows, for the tokens of whom it met. */
    entryOf: (name: string) => KnownEntry | undefined;
})
{
    const { opening, rest } = splitParts(place.parts);
    // Where in it a scene was held, when it was a place within it; the place itself goes without saying.
    const scenes = place.scenes.map(({ inside, place: _, ...scene }) => ({ ...scene, ...(inside === undefined ? {} : { place: inside }) }));
    return (
        <>
            {banner}
            <Band
                kind={kind}
                name={name}
                title={title}
                head={
                    <>
                        {where}
                        <Opening part={opening} link={link} />
                        <SinceLine since={place.since} />
                        {changed}
                    </>
                }
            >
                {actions}
                <Pending quests={place.quests} />
                <LastTime scenes={scenes} />
            </Band>
            <WhatYouKnow parts={rest} link={link} knowers={knowers} notes={<Notes version={version} about={{ page: name, heading: <NotesHead /> }} />} />
            {place.met.length > 0 && (
                <Part id="known-met" icon={<Icon name="party" />} heading={t("Met here")} count={place.met.length}>
                    <Met met={place.met} scenes={scenes} link={link} entryOf={entryOf} />
                </Part>
            )}
            {scenes.length > 0 && (
                <Part id="known-scenes" icon={<Icon name="story" />} heading={t("Scenes here")} count={scenes.length}>
                    <Thread scenes={scenes} firstTag={t("First visit")} />
                </Part>
            )}
            <ClosedQuests quests={place.quests} />
        </>
    );
}

/** Whom the character met there, the latest first: each to their page, and to the last scene there with them by its number. */
function Met({ met, scenes, link, entryOf }: { met: PlaceKnown["met"]; scenes: PlaceKnown["scenes"]; link: LinkTo; entryOf: (name: string) => KnownEntry | undefined; })
{
    return (
        <ul class="known-people">
            {met.map((one) => {
                const entry = entryOf(one.name);
                const page = link(one.name);
                const scene = scenes.find((each) => each.number === one.scene);
                return (
                    <li key={one.name}>
                        <Token member={{ name: one.name, image: entry?.picture, role: "other" }} />
                        <span>
                            {page === undefined ? <bdi>{one.name}</bdi> : <a class="md-link" href={page}>{one.name}</a>}
                            <span class="known-meta">
                                {scene === undefined
                                    ? t("Scene {number}", { number: one.scene })
                                    : <a href={sceneAddress(scene)}>{t("Scene {number}", { number: one.scene })}</a>}
                            </span>
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}
