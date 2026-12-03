// The turns of the others in a fight, shown one at a time (T-402): a turn from a message marked `fightTurn` to the one before the next mark; what the chat
// held as the page first read it all shown; the turns that come live held until the one in sight has stood its reading time, or Next, or Show all; the
// master's question in a held turn asked nowhere until it shows.
import { describe, expect, it } from "vitest";
import { allTurns, asksHeld, heldTurns, letThrough, nextTurn, pacedWait, readingTime, turnInSight } from "../src/dashboard/chat/fight-turns.ts";
import type { ChatMessage } from "../src/dashboard/data.ts";

const player = (id: number, text = "I attack the goblin."): ChatMessage => ({ id, from: "player", text });
const master = (id: number, text: string, turn = false): ChatMessage => ({ id, from: "master", text, ...(turn ? { fightTurn: true as const } : {}) });
const asked = (id: number, state: "waiting" | "answered" | "left" = "waiting", turn = false): ChatMessage => ({
    id,
    from: "asked",
    text: "The goblin swings at you: do you parry?",
    options: ["Parry", "No"],
    state,
    ...(turn ? { fightTurn: true as const } : {}),
});
const words = (count: number): string => Array.from({ length: count }, () => "word").join(" ");
const ids = (messages: ChatMessage[]): number[] => messages.map((message) => message.id);

// One answer: the outcome of the player's action, then two foes' turns and a companion's, the second foe's with a question.
const answer: ChatMessage[] = [
    player(1),
    master(2, "Your blade bites."),
    master(3, "The goblin snarls and lunges.", true),
    {
        id: 4,
        from: "roll",
        text: "Goblin: 1d20+4 = 15",
        roll: { id: "r1", at: "2026-12-03T10:00:00.000Z", by: "master", notation: "1d20+4", total: 15, text: "1d20+4 = 15", dice: [{ sides: 20, value: 11 }] },
    },
    master(5, "It misses."),
    master(6, "The archer draws.", true),
    asked(7),
    master(8, "Lupa leaps at the archer.", true),
];

describe("the turns of the others in a fight (T-402)", () => {
    it("holds from the first turn not let through, with all that comes after it", () => {
        expect(ids(heldTurns(answer, 2).shown)).toEqual([1, 2]);
        expect(ids(heldTurns(answer, 2).held)).toEqual([3, 4, 5, 6, 7, 8]);
        // The first turn let through: its roll and the master's words after it show, up to the next turn.
        expect(ids(heldTurns(answer, 3).shown)).toEqual([1, 2, 3, 4, 5]);
        expect(ids(heldTurns(answer, 6).held)).toEqual([8]);
        expect(heldTurns(answer, 8).held).toEqual([]);
        // The outcome of the player's action has no mark: nothing is held before the first turn.
        expect(heldTurns(answer.slice(0, 2), 0).held).toEqual([]);
    });

    it("shows all the chat held as the page first read it, and again once its numbers start anew", () => {
        expect(letThrough(answer, undefined)).toBe(8);
        expect(heldTurns(answer, letThrough(answer, undefined)).held).toEqual([]);
        // A chat empty as the page opened lets through only what comes live.
        expect(letThrough([], undefined)).toBe(0);
        expect(ids(heldTurns(answer, letThrough([], undefined)).held)).toEqual([3, 4, 5, 6, 7, 8]);
        // A table started anew numbers its messages from one: what it holds then was not seen live, and shows.
        expect(letThrough([player(1), master(2, "Again.", true)], 40)).toBe(2);
        expect(letThrough(answer, 3)).toBe(3);
    });

    it("lets one turn through at each Next, and all of them at Show all, a turn coming after that held again", () => {
        expect(nextTurn(answer, 2)).toBe(3);
        expect(nextTurn(answer, 3)).toBe(6);
        expect(nextTurn(answer, 6)).toBe(8);
        expect(nextTurn(answer, 8)).toBe(8);
        expect(allTurns(answer)).toBe(8);
        expect(heldTurns(answer, allTurns(answer.slice(0, 5))).held.map((message) => message.id)).toEqual([6, 7, 8]);
    });

    it("lets all through at once where every turn is let through as it comes", () => {
        // The page's pace "all": the chat lets through all it has, at every reading.
        expect(heldTurns(answer.slice(0, 3), allTurns(answer.slice(0, 3))).held).toEqual([]);
        expect(heldTurns(answer, allTurns(answer)).held).toEqual([]);
    });

    it("counts the turn in sight from its first message, or from the master's first words after the player's", () => {
        expect(ids(turnInSight(answer.slice(0, 2)))).toEqual([2]);
        expect(ids(turnInSight(answer.slice(0, 5)))).toEqual([3, 4, 5]);
        expect(turnInSight([player(1)])).toEqual([]);
        expect(ids(turnInSight([master(1, "Before the player said anything.")]))).toEqual([1]);
    });

    it("gives each turn a reading time by its words, between two seconds and a half and six", () => {
        expect(readingTime([master(1, "Short.")])).toBe(2500);
        expect(readingTime([master(1, words(20))])).toBe(3600);
        expect(readingTime([master(1, words(10)), master(2, words(10))])).toBe(3600);
        expect(readingTime([master(1, words(500))])).toBe(6000);
    });

    it("brings the next turn at its pace once the one in sight has stood its reading time, at once when it already has", () => {
        const long = [player(1), master(2, words(20)), master(3, "The goblin lunges.", true)];
        expect(pacedWait(long, 2, 1000, 1000)).toBe(3600);
        expect(pacedWait(long, 2, 1000, 3000)).toBe(1600);
        expect(pacedWait(long, 2, 1000, 9000)).toBe(0);
        expect(pacedWait(long, 3, 1000, 1000)).toBeUndefined();
    });

    it("tells that the master's question waits among the turns held, and not once it was answered or left", () => {
        expect(asksHeld(heldTurns(answer, 3).held)).toBe(true);
        expect(asksHeld(heldTurns(answer, 6).held)).toBe(false);
        expect(asksHeld([asked(7, "answered")])).toBe(false);
        // A question that begins a turn is held with it.
        expect(asksHeld(heldTurns([player(1), asked(2, "waiting", true)], 0).held)).toBe(true);
    });
});
