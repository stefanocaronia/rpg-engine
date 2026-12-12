// The pieces every page of Lore drawn as what the character knows is made of (T-505): the band at its top, what you know with when in its margin, the quests
// open in the band and closed folded at the end, the last time and the scenes on a thread. The same piece wherever the content is the same.
import type { ComponentChildren, Ref } from "preact";
import { sectionAddress } from "../../address.ts";
import type { KnownPart, KnownQuest, KnownScene, Learned } from "../../data.ts";
import { gameDateLabel, gameDateParts } from "../../parts/game-words.ts";
import { Icon } from "../../parts/icons.tsx";
import { phraseLabel } from "../../parts/labels.ts";
import { type LinkTo, Markdown, plainLine, type SecretKnowers } from "../../parts/markdown.tsx";
import { t } from "../../text.ts";

/** A scene as a page's thread shows it: `seenAs` where they were only seen, with the words of then. */
export type ThreadScene = KnownScene & { seenAs?: string; };

// In sight of the scenes: the first, and as many of the last.
const lastShown = 3;

/** The band: the token, what the page is, its name and what `head` puts under it; then the band's parts, `children`. */
export function Band({ token, kind, name, title, head, children }: {
    token?: ComponentChildren;
    kind: string;
    name: string;
    title: Ref<HTMLHeadingElement>;
    head?: ComponentChildren;
    children?: ComponentChildren;
})
{
    return (
        <header class="known-band">
            <div class="reader-head">
                {token}
                <div>
                    <p class="eyebrow">{kind}</p>
                    <h3 id="reader-title" tabIndex={-1} ref={title}>{name}</h3>
                    {head}
                </div>
            </div>
            {children}
        </header>
    );
}

/**
 * The parts of a page as two: its opening, the first part without a name nor a secret, which the band shows under the name; the rest, for What you know. A part
 * with nothing to read, as a place's map, which the Scene draws, is left out.
 */
export function splitParts(all: KnownPart[]): { opening: KnownPart | undefined; rest: KnownPart[]; }
{
    const parts = all.filter((part) => plainLine(part.text) !== undefined);
    const first = parts[0];
    return first !== undefined && first.name === undefined && !first.secret ? { opening: first, rest: parts.slice(1) } : { opening: undefined, rest: parts };
}

/** The opening under the name. */
export function Opening({ part, link }: { part: KnownPart | undefined; link: LinkTo; })
{
    return part === undefined ? null : (
        <div class="known-opening">
            <Markdown text={part.text} link={link} />
        </div>
    );
}

/** A line of what stands for you under the name, its icon before its words; `tone` its colour, never the only sign. */
export function StateLine({ tone, icon, children }: { tone?: "low" | "ally"; icon: ComponentChildren; children: ComponentChildren; })
{
    return (
        <p class={tone === undefined ? "known-state" : `known-state ${tone}`}>
            {icon}
            {children}
        </p>
    );
}

/** Since when the character knows a place or a thing; nothing where the game does not say. */
export function SinceLine({ since }: { since: Learned | undefined; })
{
    if (since === undefined) {
        return null;
    }

    return <StateLine icon={<Icon name="calendar" />}>{"before" in since ? t("Known from before the story") : t("Known since {date}", { date: dayLabel(since.date) })}</StateLine>;
}

/** The quests open that concern the page, with their goals, and `extra` lines after them, in the band; nothing when there are none. */
export function Pending<Quest extends KnownQuest>({ quests, meta, extra = [] }: { quests: Quest[]; meta?: (quest: Quest) => string; extra?: ComponentChildren[]; })
{
    const open = quests.filter((quest) => quest.status === "open");

    if (open.length === 0 && extra.length === 0) {
        return null;
    }

    return (
        <section class="known-band-part" aria-labelledby="known-pending">
            <h4 class="eyebrow" id="known-pending">{t("Pending with you")}</h4>
            <ul class="known-lines">
                {open.map((quest) => (
                    <li key={quest.name}>
                        <Icon name="target" />
                        <span>
                            <a class="md-link" href={sectionAddress("journal", "quests", quest.name)}>{quest.name}</a>
                            {quest.goals.all > 0 && <Goals quest={quest} />}
                            {meta !== undefined && <span class="known-meta">{meta(quest)}</span>}
                        </span>
                    </li>
                ))}
                {extra}
            </ul>
        </section>
    );
}

/** The last of the scenes, in a line: when, where, which; nothing without scenes. */
export function LastTime({ scenes }: { scenes: ThreadScene[]; })
{
    const last = scenes.at(-1);

    if (last === undefined) {
        return null;
    }

    const when = last.open ? t("Now") : last.date === undefined ? undefined : phraseLabel(gameDateLabel(last.date));
    return (
        <section class="known-band-part" aria-labelledby="known-last">
            <h4 class="eyebrow" id="known-last">{t("The last time")}</h4>
            <p class="known-last">
                {[when, last.place].filter((part) => part !== undefined).map((part) => `${part} · `).join("")}
                <a class="md-link" href={sceneAddress(last)}>{last.title}</a>
            </p>
        </section>
    );
}

/** What you know, each piece with when you learned it in its margin, then your notes; the notes alone when nothing is known past the opening. */
export function WhatYouKnow({ parts, link, knowers, notes }: { parts: KnownPart[]; link: LinkTo; knowers: SecretKnowers | undefined; notes: ComponentChildren; })
{
    if (parts.length === 0) {
        return <div class="known-part">{notes}</div>;
    }

    return (
        <section class="known-part" aria-labelledby="known-facts">
            <h4 class="known-head" id="known-facts">
                <Icon name="read" />
                {t("What you know")}
            </h4>
            <div class="known-facts">
                {parts.map((part, index) => <Fact key={index} part={part} link={link} knowers={knowers} />)}
            </div>
            {notes}
        </section>
    );
}

/** A part of the page with its heading, its icon and, when given, how many; `id` names it for a screen reader. */
export function Part({ id, icon, heading, count, children }: { id: string; icon: ComponentChildren; heading: string; count?: number; children: ComponentChildren; })
{
    return (
        <section class="known-part" aria-labelledby={id}>
            <h4 class="known-head" id={id}>
                {icon}
                {heading}
                {count !== undefined && <span class="known-count num">{count}</span>}
            </h4>
            {children}
        </section>
    );
}

/** The scenes on a thread, the oldest first: the first and the last three in sight, those between folded by chapter; the first tagged as `firstTag` says. */
export function Thread({ scenes, firstTag }: { scenes: ThreadScene[]; firstTag: string; })
{
    // Folding a single scene saves nothing: then they are all in sight.
    const folded = scenes.length - 1 - lastShown >= 2 ? scenes.slice(1, -lastShown) : [];
    const shown = (scene: ThreadScene) => <SceneRow key={scene.number} scene={scene} first={scene === scenes[0] ? firstTag : undefined} last={scene === scenes.at(-1)} />;

    if (folded.length === 0) {
        return <ol class="known-thread">{scenes.map(shown)}</ol>;
    }

    return (
        <ol class="known-thread">
            {shown(scenes[0])}
            {chapterRuns(folded).map((run) => (
                <li key={run[0].number} class="folded">
                    <details class="known-fold">
                        <summary>{[run[0].chapter === undefined ? t("Not in the story yet") : `${t("Chapter {number}", { number: run[0].chapter.number })} · ${run[0].chapter.title}`, scenesCount(run.length)].join(" · ")}</summary>
                        <ol class="known-thread">{run.map((scene) => <SceneRow key={scene.number} scene={scene} last={false} />)}</ol>
                    </details>
                </li>
            ))}
            {scenes.slice(-lastShown).map(shown)}
        </ol>
    );
}

/** The quests closed, folded at the page's end: each accomplished or failed, and on which day. */
export function ClosedQuests({ quests }: { quests: KnownQuest[]; })
{
    const closed = quests.filter((quest) => quest.status !== "open");

    if (closed.length === 0) {
        return null;
    }

    return (
        <div class="known-part">
            <details class="known-fold">
                <summary>{`${t("Closed quests")} · ${closed.length}`}</summary>
                <ul class="known-lines">
                    {closed.map((quest) => (
                        <li key={quest.name}>
                            <Icon name="target" />
                            <span>
                                <a class="md-link" href={sectionAddress("journal", "quests", quest.name)}>{quest.name}</a>
                                <span class="known-meta">
                                    {[quest.status === "done" ? t("Quest accomplished") : t("Quest failed"), quest.closed === undefined || "before" in quest.closed ? undefined : dayLabel(quest.closed.date)]
                                        .filter((part) => part !== undefined).join(", ")}
                                </span>
                            </span>
                        </li>
                    ))}
                </ul>
            </details>
        </div>
    );
}

/** Where a scene is read: its chapter in the Story, or the Timeline while it is not told yet. */
export function sceneAddress(scene: KnownScene): string
{
    return scene.chapter === undefined ? sectionAddress("journal", "timeline", String(scene.number)) : sectionAddress("journal", "story", String(scene.chapter.number));
}

/** When something was learned, for the margin: day 4, 12:50, or before the story. */
export function learnedLabel(learned: Learned): string
{
    return "before" in learned ? t("Before the story") : phraseLabel(gameDateLabel(learned.date));
}

/** A game date's day alone, for since when: day 4; any other text as it is. */
export function dayLabel(date: string): string
{
    const parts = gameDateParts(date);
    return parts === undefined ? date : t("day {day}", { day: parts.day });
}

/** A quest's goals as dots, the ones done filled, named for a screen reader. */
function Goals({ quest }: { quest: KnownQuest; })
{
    return (
        <span class="known-goals" role="img" aria-label={t("{done} of {all} goals", { done: quest.goals.done, all: quest.goals.all })}>
            {Array.from({ length: quest.goals.all }, (_, index) => <i key={index} class={index < quest.goals.done ? "done" : undefined} />)}
        </span>
    );
}

/** A piece of what you know: when you learned it in the margin, if the game knows; its title, or a secret found out in its frame. */
function Fact({ part, link, knowers }: { part: KnownPart; link: LinkTo; knowers: SecretKnowers | undefined; })
{
    const text = part.secret ? `> [!secret] ${part.name ?? ""}\n${part.text.split("\n").map((line) => `> ${line}`).join("\n")}` : part.text;
    return (
        <div class="known-fact">
            {part.learned !== undefined && <p class="known-when">{learnedLabel(part.learned)}</p>}
            <div class="known-fact-text">
                {!part.secret && part.name !== undefined && <h5>{part.name}</h5>}
                <Markdown text={text} link={link} secretKnowers={knowers} />
            </div>
        </div>
    );
}

/** A scene: its chapter or number, when and where; its title, to where it is read; how they were seen in it; its summary. */
function SceneRow({ scene, first, last }: { scene: ThreadScene; first?: string | undefined; last: boolean; })
{
    const meta = [
        scene.chapter === undefined ? t("Scene {number}", { number: scene.number }) : t("Chapter {number}", { number: scene.chapter.number }),
        scene.date === undefined ? undefined : phraseLabel(gameDateLabel(scene.date)),
        scene.place,
    ].filter((part) => part !== undefined);
    return (
        <li class={first !== undefined ? "first" : last ? "latest" : undefined}>
            <p class="known-scene-meta">{meta.join(" · ")}</p>
            <p class="known-scene-title">
                <a href={sceneAddress(scene)}>{scene.title}</a>
                {scene.open && <span class="known-tag">{t("Now")}</span>}
                {first !== undefined && <span class="known-tag">{first}</span>}
            </p>
            {/* Only seen in that scene, by the words the player had for them then, when the game kept them. */}
            {scene.seenAs !== undefined && <p class="known-seen">{scene.seenAs === "" ? t("Only by sight") : t("Seen then as “{words}”", { words: scene.seenAs })}</p>}
            {scene.summary !== undefined && <p class="known-scene-line" dir="auto">{scene.summary}</p>}
        </li>
    );
}

/** Scenes next to each other in the same chapter, or in none yet, as runs. */
function chapterRuns(scenes: ThreadScene[]): ThreadScene[][]
{
    const runs: ThreadScene[][] = [];

    for (const scene of scenes) {
        const run = runs.at(-1);

        if (run !== undefined && run[0].chapter?.number === scene.chapter?.number) {
            run.push(scene);
        } else {
            runs.push([scene]);
        }
    }

    return runs;
}

function scenesCount(count: number): string
{
    return count === 1 ? t("1 scene") : t("{count} scenes", { count });
}
