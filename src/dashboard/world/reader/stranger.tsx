// Someone the character knows only by sight, as their page in Lore shows them (T-505): the words seen then for a name, their picture if their rolls have one, the
// last time and the scenes, a death lived; your notes about them, under their id, which a name never replaces. Nothing known, no quests: only what was seen.
import type { Ref } from "preact";
import type { Stranger } from "../../data.ts";
import { Notes } from "../../journal/notes.tsx";
import { Icon } from "../../parts/icons.tsx";
import { Token } from "../../sheet/party.tsx";
import { t } from "../../text.ts";
import { Band, LastTime, Part, Thread } from "./parts.tsx";
import { DeathLine, NotesHead } from "./person.tsx";

/** A stranger's page: the band, your notes, the scenes they were seen in. */
export function StrangerPage({ stranger, version, title }: { stranger: Stranger & { label: string; }; version: number; title: Ref<HTMLHeadingElement>; })
{
    return (
        <>
            <Band
                token={<StrangerToken stranger={stranger} large />}
                kind={t("Only by sight")}
                name={stranger.label}
                title={title}
                head={stranger.death !== undefined && <DeathLine death={stranger.death} />}
            >
                <LastTime scenes={stranger.scenes} />
            </Band>
            <div class="known-part">
                <Notes version={version} about={{ page: stranger.id, heading: <NotesHead /> }} />
            </div>
            {stranger.scenes.length > 0 && (
                <Part id="known-scenes" icon={<Icon name="story" />} heading={t("Scenes together")} count={stranger.scenes.length}>
                    <Thread scenes={stranger.scenes} firstTag={t("First meeting")} />
                </Part>
            )}
        </>
    );
}

/** A stranger's token: the picture of their rolls, or the hood of someone unknown, as in the Scene; dead, greyed. */
export function StrangerToken({ stranger, large }: { stranger: Stranger; large?: boolean; })
{
    if (stranger.picture !== undefined) {
        return <Token member={{ name: stranger.words, image: stranger.picture, role: "other", ...(stranger.death === undefined ? {} : { dead: true }) }} large={large === true} />;
    }

    const classes = ["token stranger", large === true ? "large" : "", stranger.death === undefined ? "" : "dead"].filter((name) => name !== "").join(" ");
    return (
        <span class={classes} aria-hidden="true">
            <Icon name="stranger" />
        </span>
    );
}
