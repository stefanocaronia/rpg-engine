// The turns of the others in a fight that the master tells in one answer, shown one at a time (T-402). A turn starts at a message the table marks
// `fightTurn` and runs to the one before the next mark. From the first turn the page has not let through, that message and all after it are held, until
// the turn before has stood in sight long enough to read, the player presses Next, or at once, as the player chose. What the chat held as the page first
// read it is all shown: only what comes live is held. Meanwhile the rest of the page follows the turn in sight (T-406, T-408): it shows the player's view
// as that turn passed, which the table keeps with the first message of the next, and a roll of the master's flies only once its turn shows.
import type { ChatMessage, MasterShown, Member, Moment, Mood, ShownPlace, ShownRoll, ShownScene, TurnSight } from "../data.ts";

/** The messages the chat shows, and those it holds from the first turn not let through: none when `through`, the last turn's first message let through, is the latest. */
export function heldTurns(messages: ChatMessage[], through: number): { shown: ChatMessage[]; held: ChatMessage[]; }
{
    const start = messages.findIndex((message) => message.fightTurn === true && message.id > through);
    return start < 0 ? { shown: messages, held: [] } : { shown: messages.slice(0, start), held: messages.slice(start) };
}

/**
 * Up to which turn the chat lets its messages through: all of them as the page first reads the chat (`through` undefined), or reads it anew once its
 * numbers started again, as with a table started anew; else `through` as it stands.
 */
export function letThrough(messages: ChatMessage[], through: number | undefined): number
{
    const last = lastId(messages);
    return through === undefined || last < through ? last : through;
}

/** The next turn let through: up to the first message held, or as it stands when none is. */
export function nextTurn(messages: ChatMessage[], through: number): number
{
    return heldTurns(messages, through).held[0]?.id ?? through;
}

/** Every turn let through, all the chat has now: one that comes after is held again. */
export function allTurns(messages: ChatMessage[]): number
{
    return lastId(messages);
}

/**
 * The turn in sight, the last the chat shows: from its first message, or from the master's first words after the player's, to the end of what is shown;
 * none while the player's own words are the last.
 */
export function turnInSight(shown: ChatMessage[]): ChatMessage[]
{
    const start = shown.findLastIndex((message) => message.fightTurn === true || message.from === "player");
    return shown.slice(start < 0 ? 0 : shown[start]?.from === "player" ? start + 1 : start);
}

/** How long a turn takes to read, by its words, the master's work aside, which the chat keeps closed, in milliseconds: at least a moment to take it in, at most a few seconds, never a wait. */
export function readingTime(turn: ChatMessage[]): number
{
    const read = turn.filter((message) => message.from !== "master" || message.work !== true);
    const words = read.reduce((count, message) => count + (message.text.match(/\S+/g)?.length ?? 0), 0);
    return Math.min(mostReading, Math.max(leastReading, words * perWord));
}

/**
 * In how many milliseconds the next turn held comes into sight at its pace, 0 when now: once the turn in sight, there since `since`, has stood its
 * reading time. None while nothing is held.
 */
export function pacedWait(messages: ChatMessage[], through: number, since: number, now: number): number | undefined
{
    const { shown, held } = heldTurns(messages, through);
    return held.length === 0 ? undefined : Math.max(0, since + readingTime(turnInSight(shown)) - now);
}

/** Whether the master's question that waits is among the messages held: the page asks it only once its turn shows, as a reaction in another's turn. */
export function asksHeld(held: ChatMessage[]): boolean
{
    return held.some((message) => message.from === "asked" && message.state === "waiting");
}

/** The ids of the rolls among these messages. */
export function rollsIn(messages: ChatMessage[]): string[]
{
    return messages.flatMap((message) => (message.from === "roll" ? [message.roll.id] : []));
}

/**
 * The player's view the rest of the page shows while the chat holds turns of a fight (T-408): the one the first turn held keeps, as the turn in sight
 * passed; with none held, the one the master passed with, while they go on to a turn the chat has not begun. None as every turn comes at once, or with
 * nothing held: the page shows what it reads.
 */
export function sightOf(read: Pick<MasterShown, "passed"> | undefined, held: ChatMessage[], allAtOnce: boolean): TurnSight | undefined
{
    if (allAtOnce) {
        return undefined;
    }

    return held.length > 0 ? held[0]?.sight : read?.passed;
}

/** What the page reads that a turn of a fight changes: the party, the place, the open scene and the master's face. */
export interface TurnWorld
{
    party: Member[];
    place?: ShownPlace;
    openScene?: ShownScene;
    masterMood?: Mood;
    masterMoment?: Moment;
}

/**
 * The page as read, with what a turn changes as the player's view kept shows it (T-408): the party, the open scene, the master's face, who is at the place,
 * where they stand and on which level, the rest of the place as read, which a turn kept left so too; the place as read until the one of the turn kept comes.
 */
export function worldInSight<World extends TurnWorld>(world: World, sight: TurnSight | undefined): World
{
    if (sight === undefined) {
        return world;
    }

    const shown: World = { ...world, party: sight.party };
    delete shown.openScene;
    delete shown.masterMoment;

    if (sight.openScene !== undefined) {
        shown.openScene = sight.openScene;
    }

    if (sight.master !== undefined) {
        shown.masterMood = sight.master.mood;

        if (sight.master.moment !== undefined) {
            shown.masterMoment = sight.master.moment;
        }
    }

    const place = world.place;
    const kept = sight.place;

    if (place !== undefined && kept !== undefined && kept.name === place.name) {
        shown.place = { ...place, here: kept.here, ...(kept.levels === undefined ? {} : { levels: kept.levels }), ...(place.map === undefined ? {} : { map: mapInSight(place.map, kept) }) };
    }

    return shown;
}

/** A roll of the master's the page read while the chat was open, which waits for the chat to show it before its dice fly, and since when. */
export interface WaitingRoll
{
    roll: ShownRoll;
    since: number;
}

/**
 * Of the rolls that wait, those due now (T-406): each the chat shows, and each it has not had for `chatWait`, as a roll it never tells; those in a turn it holds
 * wait on, the others until then, `retry` the milliseconds to the first of them.
 */
export function rollsDue(waiting: WaitingRoll[], shown: string[], held: string[], now: number): { due: ShownRoll[]; still: WaitingRoll[]; retry?: number; }
{
    const due = waiting.filter(({ roll, since }) => shown.includes(roll.id) || (!held.includes(roll.id) && now - since >= chatWait));
    const still = waiting.filter((one) => !due.includes(one));
    const untold = still.filter(({ roll }) => !held.includes(roll.id)).map(({ since }) => since + chatWait - now);
    return { due: due.map(({ roll }) => roll), still, ...(untold.length === 0 ? {} : { retry: Math.max(0, Math.min(...untold)) }) };
}

// How long a roll of the master's waits for the chat to have it: the page reads the chat and the rolls apart, and either may come first.
const chatWait = 2000;

// A turn's reading: a moment per word, about 330 words a minute, as the eye runs through a story it follows; never under two seconds and a half, nor over six.
const perWord = 180;
const leastReading = 2500;
const mostReading = 6000;

/** The map of the place as read, with who stands where and the squares the player character can still reach as the view kept has them. */
function mapInSight(map: NonNullable<ShownPlace["map"]>, kept: NonNullable<TurnSight["place"]>): NonNullable<ShownPlace["map"]>
{
    const shown = { ...map, at: kept.at ?? map.at };
    delete shown.reach;
    return kept.reach === undefined ? shown : { ...shown, reach: kept.reach };
}

function lastId(messages: ChatMessage[]): number
{
    return messages.at(-1)?.id ?? 0;
}
