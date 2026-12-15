// The engine's marks in the master's words, drawn (marks.ts reads them): a roll's mark is a pill in the line, with the roll as the engine told it, its
// die, what it is and its total in evidence, the dice one by one in its tooltip and for a screen reader; no token, which is its line's; against a target
// (ASK-16), its signs after the total when the player may see them, then success or failure by its mark; an oracle's answer after its number. A clock's mark is a pill with the clock drawn, its name and how full it is; the mark of the turns a pill of whose turn it is,
// on its own line, the name lit as the player's turn is. A mark the engine gave no data for draws nothing, nor the space before it. And the die of a roll, for whoever draws a roll in a line.
import { Fragment } from "preact";
import type { ShownRoll, StoryMarks } from "../data.ts";
import { ClockFace, clockLabel } from "../parts/clock.tsx";
import { tossWords } from "../parts/faces.tsx";
import { DieIcon, Icon } from "../parts/icons.tsx";
import { drawnDie, strangerLabel } from "../parts/labels.ts";
import type { OwnParts } from "../parts/markdown.tsx";
import { OutcomeMark, outcomeWords, seenTarget, targetSigns, targetWords } from "../parts/target.tsx";
import { capitalized, tParts } from "../text.ts";
import { rollLine } from "./chat.ts";
import { drawnMarks, type EngineMark, samePage } from "./marks.ts";

type Clock = NonNullable<StoryMarks["clocks"]>[number];
type Turns = NonNullable<StoryMarks["turns"]>;

/**
 * What draws the engine's marks within a line of the master's words, from the chat's rolls by their id and what the message's marks stood for; only the
 * marks `shown` lets through, as a roll's first mark in the chat.
 */
export function marksDrawer(rolls: ReadonlyMap<string, ShownRoll>, marks: StoryMarks | undefined, shown: (mark: EngineMark) => boolean = () => true): OwnParts
{
    return (words) => drawnMarks(words, (mark) => (shown(mark) ? drawnMark(mark, rolls, marks) : undefined));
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
            {seen !== undefined && <span class="chat-mark-target" dir="ltr" aria-hidden="true">{targetSigns(seen)}</span>}
            {roll.target !== undefined && <OutcomeMark target={roll.target} className="outcome chat-mark-outcome" />}
            {line.answer !== undefined && <span class="chat-mark-answer" aria-hidden="true">{line.answer}</span>}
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
 * Whose turn it is where the story tells it, on a line of its own above the turn's words, the name lit: the order is the turns column's, and a copy the
 * character does not know by name reads as it does there, Creature 2 for creature 2.
 */
function TurnsPill({ turns }: { turns: Turns; })
{
    const name = <span class="chat-turns-name" dir="auto">{/^creature \S+$/.test(turns.turn) ? strangerLabel(turns.turn) : turns.turn}</span>;
    return (
        <span class="chat-mark chat-turns">
            {tParts("Turn: {name}", { name }).map((part, index) => <Fragment key={index}>{typeof part === "string" ? <span>{part}</span> : part}</Fragment>)}
        </span>
    );
}
