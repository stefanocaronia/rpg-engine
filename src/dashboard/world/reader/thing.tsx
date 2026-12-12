// A thing as its page in Lore shows it (T-505): its picture and the band, since when the character knows it and who of the party has it, the quests open about
// it; then what it knows with its notes, the hands it went through, the quests closed. Out of the party's hands, nothing says where it is.
import type { ComponentChildren, Ref } from "preact";
import type { ThingKnown } from "../../data.ts";
import { Notes } from "../../journal/notes.tsx";
import { Icon } from "../../parts/icons.tsx";
import type { LinkTo, SecretKnowers } from "../../parts/markdown.tsx";
import { t } from "../../text.ts";
import { Band, ClosedQuests, dayLabel, learnedLabel, Opening, Part, Pending, SinceLine, splitParts, StateLine, WhatYouKnow } from "./parts.tsx";
import { NotesHead } from "./person.tsx";

type Move = ThingKnown["moves"][number];

/** A thing's page: its picture, the band, then what you know with your notes, its changes of hands and the quests closed. */
export function ThingPage({ name, kind, thing, link, knowers, version, banner, actions, changed, title }: {
    name: string;
    kind: string;
    thing: ThingKnown;
    link: LinkTo;
    knowers: SecretKnowers | undefined;
    version: number;
    banner: ComponentChildren;
    actions: ComponentChildren;
    changed: ComponentChildren;
    title: Ref<HTMLHeadingElement>;
})
{
    const { opening, rest } = splitParts(thing.parts);
    return (
        <>
            {banner}
            <Band
                kind={kind}
                name={name}
                title={title}
                head={
                    <>
                        <Opening part={opening} link={link} />
                        <SinceLine since={thing.since} />
                        {thing.held !== undefined && <HeldLine held={thing.held} />}
                        {changed}
                    </>
                }
            >
                {actions}
                <Pending quests={thing.quests} />
            </Band>
            <WhatYouKnow parts={rest} link={link} knowers={knowers} notes={<Notes version={version} about={{ page: name, heading: <NotesHead /> }} />} />
            {thing.moves.length > 0 && (
                <Part id="known-moves" icon={<Icon name="hand" />} heading={t("Changes of hands")} count={thing.moves.length}>
                    <Moves moves={thing.moves} />
                </Part>
            )}
            <ClosedQuests quests={thing.quests} />
        </>
    );
}

/** Who of the party has it, and since the move that brought it to them, where the game knows. */
function HeldLine({ held }: { held: NonNullable<ThingKnown["held"]>; })
{
    const words = held.since === undefined
        ? t("{who} has it", { who: held.by })
        : "before" in held.since
        ? t("{who} has it from before the story", { who: held.by })
        : t("{who} has it since {date}", { who: held.by, date: dayLabel(held.since.date) });
    return <StateLine tone="ally" icon={<Icon name="hand" />}>{words}</StateLine>;
}

/** Its moves, the oldest first, each with its date in the margin: the latest in sight, those before it folded when there are more than one. */
function Moves({ moves }: { moves: Move[]; })
{
    const earlier = moves.length > 2 ? moves.slice(0, -1) : [];
    const shown = earlier.length === 0 ? moves : moves.slice(-1);
    return (
        <div class="known-facts">
            {earlier.length > 0 && (
                <details class="known-fold">
                    <summary>{`${t("Earlier")} · ${earlier.length}`}</summary>
                    <div class="known-facts">{earlier.map((move, index) => <MoveRow key={index} move={move} />)}</div>
                </details>
            )}
            {shown.map((move, index) => <MoveRow key={earlier.length + index} move={move} />)}
        </div>
    );
}

/** A move as a sentence that holds with what the character knows of it: from and to, one of them, or that it changed hands. */
function MoveRow({ move }: { move: Move; })
{
    const words = move.from !== undefined && move.to !== undefined
        ? t("From {from} to {to}", { from: move.from, to: move.to })
        : move.from !== undefined
        ? t("Gone from {from}", { from: move.from })
        : move.to !== undefined
        ? t("Passed to {to}", { to: move.to })
        : t("Changed hands");
    return (
        <div class="known-fact">
            {move.date !== undefined && <p class="known-when">{learnedLabel({ date: move.date })}</p>}
            <p class="known-fact-text known-move">{words}</p>
        </div>
    );
}
