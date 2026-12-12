// Someone outside the party as their page in Lore shows them (T-505): what the character knows of them, read at a glance in the middle of a scene. A band first,
// who they are, what is pending with you and the last time you saw them; then what you know, each piece with when you learned it in its margin, and your notes
// about them; then the scenes you shared, by the Story's chapters, the first and the last three in sight; the quests closed, folded. Never where they are now,
// nor what they think of you.
import type { ComponentChildren, Ref } from "preact";
import { sectionAddress } from "../../address.ts";
import type { KnownDeath, PersonKnown } from "../../data.ts";
import { Notes } from "../../journal/notes.tsx";
import { gameDateLabel } from "../../parts/game-words.ts";
import { Icon } from "../../parts/icons.tsx";
import type { LinkTo, SecretKnowers } from "../../parts/markdown.tsx";
import { Skull } from "../../sheet/person-panel.tsx";
import { t } from "../../text.ts";
import { Band, ClosedQuests, dayLabel, LastTime, Opening, Part, Pending, splitParts, StateLine, Thread, WhatYouKnow } from "./parts.tsx";

/** A person's page: the band, then what you know with your notes, the scenes together and the quests closed; an empty part is not drawn. */
export function PersonPage({ name, kind, token, person, link, knowers, version, companion, changed, title }: {
    name: string;
    kind: string;
    token: ComponentChildren;
    person: PersonKnown;
    link: LinkTo;
    knowers: SecretKnowers | undefined;
    version: number;
    /** One of the party: since when, their sheet and diary, and no scenes, which are all the party's. */
    companion: boolean;
    changed: ComponentChildren;
    title: Ref<HTMLHeadingElement>;
})
{
    const { opening, rest } = splitParts(person.parts);
    const scenes = companion ? [] : person.scenes;
    // The notes written while they were a stranger are about them too.
    const notes = <Notes version={version} about={{ page: name, also: person.strangers ?? [], heading: <NotesHead /> }} />;
    const theirs = person.fromThem.map((thing) => {
        const address = link(thing.name);
        return (
            <li key={thing.name}>
                <Icon name="thing" />
                <span>
                    {address === undefined ? <bdi>{thing.name}</bdi> : <a class="md-link" href={address}>{thing.name}</a>}
                    <span class="known-meta">{thing.date === undefined ? t("Theirs, with you") : t("Theirs, with you since {date}", { date: dayLabel(thing.date) })}</span>
                </span>
            </li>
        );
    });

    return (
        <>
            <Band
                token={token}
                kind={kind}
                name={name}
                title={title}
                head={
                    <>
                        <Opening part={opening} link={link} />
                        <PersonState person={person} />
                        {changed}
                    </>
                }
            >
                <Pending quests={person.quests} meta={(quest) => (quest.gave ? t("They gave it to you") : t("They are in it"))} extra={theirs} />
                {companion && (
                    <p class="reader-actions known-actions">
                        <a class="button package-button" href={sectionAddress("party", name)}>
                            <Icon name="party" />
                            {t("Open the sheet")}
                        </a>
                        <a class="button package-button" href={sectionAddress("journal", "companions")}>
                            <Icon name="journal" />
                            {t("Diary")}
                        </a>
                    </p>
                )}
                <LastTime scenes={scenes} />
            </Band>
            <WhatYouKnow parts={rest} link={link} knowers={knowers} notes={notes} />
            {scenes.length > 0 && (
                <Part id="known-scenes" icon={<Icon name="story" />} heading={t("Scenes together")} count={scenes.length}>
                    <Thread scenes={scenes} firstTag={t("First meeting")} />
                </Part>
            )}
            <ClosedQuests quests={person.quests} />
        </>
    );
}

/** The heading of the notes about a page, once there is one. */
export function NotesHead()
{
    return <h5 class="eyebrow known-notes-head">{t("Your notes")}</h5>;
}

/** Under the name, what stands of them for you: dead, as the character saw it or learned it; a companion since when. */
function PersonState({ person }: { person: PersonKnown; })
{
    if (person.death !== undefined) {
        return <DeathLine death={person.death} />;
    }

    if (person.joined !== undefined) {
        return (
            <StateLine tone="ally" icon={<Icon name="party" />}>
                {"before" in person.joined ? t("With you from before the story") : t("With you since {date}", { date: dayLabel(person.joined.date) })}
            </StateLine>
        );
    }

    // No scenes together says nothing: they may have met outside a scene, or in one that did not name them.
    return null;
}

/** A death as the character knows it: lived, when and where; learned later, when it learned it and never where, which it was not told. */
export function DeathLine({ death }: { death: KnownDeath; })
{
    const when = death.date === undefined ? undefined : gameDateLabel(death.date);
    const words = death.told === true ? [t("You learned of their death"), when] : [t("Death"), when, death.place];
    return <StateLine tone="low" icon={<Skull />}>{words.filter((part) => part !== undefined).join(" · ")}</StateLine>;
}
