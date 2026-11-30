// The engine's marks in the master's words, drawn (marks.ts reads them): a roll's mark is a pill in the line, with the roll as the engine told it, its
// die, what it is and its total in evidence, the dice one by one in its tooltip and for a screen reader; no token, which is its line's; success or failure only
// for a roll against a target (ASK-16), by its mark after the total. A clock's mark is a pill with the clock drawn, its name and how full it is; the mark of the turns a pill of who acts in order, each
// name whole, whoever acts now lit in gold as the player's turn is, after the round. A mark the engine gave no data for draws nothing, nor the space before
// it. And the die of a roll, for whoever draws a roll in a line.
import { Fragment } from "preact";
import type { ShownRoll, StoryMarks } from "../data.ts";
import { ClockFace, clockLabel } from "../parts/clock.tsx";
import { tossWords } from "../parts/faces.tsx";
import { DieIcon, Icon } from "../parts/icons.tsx";
import { drawnDie } from "../parts/labels.ts";
import type { OwnParts } from "../parts/markdown.tsx";
import { OutcomeMark, outcomeWords, seenTarget, targetWords } from "../parts/target.tsx";
import { capitalized, t } from "../text.ts";
import { rollLine } from "./chat.ts";
import { drawnMarks, type EngineMark, samePage } from "./marks.ts";

type Clock = NonNullable<StoryMarks["clocks"]>[number];
type Turns = NonNullable<StoryMarks["turns"]>;

/** What draws the engine's marks within a line of the master's words, from the chat's rolls by their id and what the message's marks stood for. */
export function marksDrawer(rolls: ReadonlyMap<string, ShownRoll>, marks: StoryMarks | undefined): OwnParts
{
    return (words) => drawnMarks(words, (mark) => drawnMark(mark, rolls, marks));
}

/** A mark drawn, or nothing where the engine gave no data for it. */
function drawnMark(mark: EngineMark, rolls: ReadonlyMap<string, ShownRoll>, marks: StoryMarks | undefined)
{
    if (mark.kind === "roll") {
        const roll = rolls.get(mark.id);
        return roll === undefined ? undefined : <RollPill roll={roll} />;
    }

    if (mark.kind === "clock") {
        const clock = marks?.clocks?.find((one) => samePage(one.page, mark.page));
        return clock === undefined ? undefined : <ClockPill clock={clock} />;
    }

    return marks?.turns === undefined ? undefined : <TurnsPill turns={marks.turns} />;
}

/** The first die of a notation as a picture, as the d6 of 2d6+1; the page's die for one it does not draw, or with none. */
export function FirstDie({ notation }: { notation: string; })
{
    const kind = /d(\d+|%|F)/i.exec(notation)?.[1];
    const sides = kind === undefined ? undefined : kind === "%" ? 100 : kind.toUpperCase() === "F" ? "F" : Number(kind);
    return sides === undefined || drawnDie(sides) === undefined ? <Icon name="dice" /> : <DieIcon sides={sides} />;
}

/** A roll where the story tells it. */
function RollPill({ roll }: { roll: ShownRoll; })
{
    // What it is alone: the story around it says whose.
    const line = rollLine(roll, "", roll.toss === undefined ? undefined : capitalized(tossWords(roll.toss)));
    const seen = seenTarget(roll.target);
    const reached = roll.target === undefined ? [] : [outcomeWords(roll.target), ...(seen === undefined ? [] : [targetWords(seen)])];
    const detail = [line.detail, ...reached].join(", ");
    return (
        <span class="chat-mark" data-tip={detail}>
            {roll.toss === undefined && <FirstDie notation={roll.notation} />}
            {line.what !== "" && <span>{line.what}</span>}
            <b class="chat-mark-total">{line.result}</b>
            {roll.target !== undefined && <OutcomeMark target={roll.target} className="outcome chat-mark-outcome" />}
            <span class="visually-hidden">{detail}</span>
        </span>
    );
}

/** A clock on the table where the story moves it: drawn as the Journal draws a quest's, by the name written for the player and how full it is. */
function ClockPill({ clock }: { clock: Clock; })
{
    return (
        <span class="chat-mark chat-clock">
            <ClockFace clock={clock} size={15} hidden />
            <span aria-hidden="true" dir="auto">{clock.name}</span>
            <b class="chat-mark-total" aria-hidden="true">{`${clock.value}/${clock.max}`}</b>
            <span class="visually-hidden">{clockLabel(clock)}</span>
        </span>
    );
}

/**
 * The order of the turns where the story tells it: the round, then who acts in order, each name whole on its line and a list for a screen reader, whoever
 * acts now lit and the list's current step.
 */
function TurnsPill({ turns }: { turns: Turns; })
{
    return (
        <span class="chat-mark chat-turns" role="group" aria-label={t("The order of the turns")}>
            {turns.round !== undefined && <span class="chat-turns-round">{t("Round {round}", { round: turns.round })}</span>}
            {turns.round !== undefined && " "}
            <span role="list">
                {turns.order.map((name, index) => (
                    <Fragment key={index}>
                        {index > 0 && " "}
                        <span role="listitem" class="chat-turns-one" {...(name === turns.turn ? { "aria-current": "step" as const } : {})}>
                            <span class={name === turns.turn ? "chat-turns-name now" : "chat-turns-name"} dir="auto">{name}</span>
                            {index < turns.order.length - 1 && <span class="chat-turns-then" aria-hidden="true">·</span>}
                        </span>
                    </Fragment>
                ))}
            </span>
        </span>
    );
}
