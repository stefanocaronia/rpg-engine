// Decks of cards (MECCANICHE, CRD-1–CRD-7; D-669): the kinds of deck, where every card is, the moves, who sees what, a card as an item of its own, the log.
import * as fc from "fast-check";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { believed, type Card, cardMoves, type Deck, type DeckKind, findDeckKind, makeMoves, type MoveOrder, placeShown, playMoves, readDecks, settled } from "../src/cards/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { moveText, stateLines } from "../src/commands/cards/text.ts";
import { type Context, engineFolder } from "../src/core/context.ts";
import { FileStore, withFiles } from "../src/core/store.ts";
import { inPlay, makeTempFolder, readLogFile, removeFolder, testContext } from "./support.ts";

const small = {
    "deck.yaml": "title: Small deck\nabout: Six cards for a quick game.\nreversible: false\ncards:\n"
        + ["Ace", "Two", "Three", "Four", "Knave"].map((name) => `  - {name: ${name}}\n`).join("")
        + "  - {name: King, look: A king asleep on his throne, meaning: power that rests, reversed: power lost}\n",
    "words/it.yaml": "title: Mazzetto\ncards: {Ace: Asso, King: Re}\n",
};

let folder: string;
let context: Context;

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function refused(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).not.toBe(0);
    return result.output;
}

async function play(...moves: Partial<Omit<MoveOrder, "cards" | "from" | "to"> & Record<"cards" | "from" | "to", string | string[]>>[]): Promise<string>
{
    return ok("cards", "Mazzo", "--moves", JSON.stringify(moves));
}

function refusedPlay(...moves: Record<string, unknown>[]): Promise<string>
{
    return refused("cards", "Mazzo", "--moves", JSON.stringify(moves));
}

function deck(): Card[]
{
    return readDecks(folder)["[[Mazzo]]"].cards;
}

function namesIn(place: string): string[]
{
    return deck().filter((card) => card.place === place).map((card) => card.card);
}

function writeKind(id: string, texts: Record<string, string>): void
{
    for (const [path, text] of Object.entries(texts)) {
        mkdirSync(dirname(join(folder, "decks", id, path)), { recursive: true });
        writeFileSync(join(folder, "decks", id, path), text);
    }
}

beforeEach(async () => {
    folder = makeTempFolder();
    // Always the last of what is left: a shuffle leaves the cards in the order of the kind, a random card is the first.
    context = { ...testContext(folder), random: (sides) => sides };
    await ok("init", "--name", "Prova", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    writeKind("small", small);
    await ok("write", "Kira", "--type", "character", "--set", "role=pc");
    await ok("write", "Varro", "--type", "character", "--set", "role=npc");
    await ok("write", "Mazzo", "--type", "item", "--set", "deck=small");
});

afterEach(() => removeFolder(folder));

describe("the kinds of deck (CRD-1, CRD-2)", () => {
    it("lists the decks of the campaign and the kinds there are, in its language", async () => {
        const listed = await ok("cards");
        expect(listed).toContain("Decks: Mazzo.");
        expect(listed).toContain("- small: Mazzetto. Six cards for a quick game.");
    });

    it("takes a card by its name in either language, and keeps the deck's own", async () => {
        const output = await play({ do: "move", cards: "asso", to: "table", up: true });
        expect(output).toContain("Asso");
        expect(namesIn("table")).toEqual(["Ace"]);
    });

    it("reads the kind through the item a deck derives from", async () => {
        await ok("write", "Mazzo segnato", "--type", "item", "--set", "item=[[Mazzo]]");
        expect(await ok("cards", "Mazzo segnato")).toContain("6 cards in the deck");
    });

    it("refuses an item that is no deck, a kind not there, and one that does not read, which validate lists", async () => {
        await ok("write", "Spada", "--type", "item");
        expect(await refused("cards", "Spada")).toContain("is not a deck of cards");
        await ok("write", "Mazzo perso", "--type", "item", "--set", "deck=lost");
        expect(await refused("cards", "Mazzo perso")).toContain("set its deck to italian, small, tarot");
        writeKind("small", { "deck.yaml": "title: Small\ncards: [{name: Ace}, {name: ace}]\n" });
        expect(await refused("cards", "Mazzo")).toContain("names ace twice");
        writeKind("other", { "deck.yaml": "title: Other\ncards: [{name: Ace}]\n", "words/fr.yaml": "cards: {Asse: As}\n" });
        writeKind("dames", { "deck.yaml": "title: Dames\ncards: [{name: Queen}, {name: Lady}]\n", "words/it.yaml": "cards: {Queen: Dama, Lady: Dama}\n" });
        writeKind("pictures", { "deck.yaml": "title: Pictures\nback: back.svg\ncards: [{name: Ace}]\n" });
        writeKind("outside", { "deck.yaml": "title: Outside\nback: ../../state.svg\ncards: [{name: Ace}]\n" });
        writeKind("My Deck", { "deck.yaml": "title: Mine\ncards: [{name: Ace}]\n" });
        const listed = await ok("cards");
        expect(listed).toContain("- small, which cannot be used: ");
        expect(listed).toContain("- tarot: Tarocchi");
        const problems = (await runCommandLine(["validate"], context)).output;
        expect(problems).toContain("names Queen Dama, as another card is called");
        expect(problems).toContain("decks/pictures links back.svg, which is not in its folder");
        expect(problems).toContain("back: is no picture of the deck's folder");
        expect(problems).toContain("decks/My Deck is no name for a kind of deck");
        expect(problems).toContain("decks/other names Asse in fr, a card it lacks");
        expect(problems).toContain("names ace twice");
        expect(problems).toContain("Mazzo perso is a deck of the kind lost");
    });
});

describe("a deck whose kind changes (CRD-1, CRD-4)", () => {
    it("is one never used, shuffled again", async () => {
        await play({ do: "deal", to: "Varro" });
        await ok("write", "Mazzo", "--set", "deck=italian");
        const now = await ok("cards", "Mazzo");
        expect(now).toContain("Shuffled: 40 cards in the deck.");
        expect(now).not.toContain("Varro");
    });
});

describe("the engine's own decks (CRD-1)", () => {
    it.each([["tarot", 78, "Il Bagatto"], ["italian", 40, "Cavallo di Bastoni"]])("reads %s, %i cards, every one named in Italian", (id, count, title) => {
        const kind = withFiles(new FileStore(), () => findDeckKind([engineFolder], id, "it"));
        expect(kind?.cards).toHaveLength(count);
        expect(kind?.cards.map((card) => card.title)).toContain(title);
        expect(kind?.cards.filter((card) => card.title === card.name)).toEqual([]);
    });
});

describe("the moves (CRD-3, CRD-4)", () => {
    it("shuffles a deck the first time it is used, and never again by itself", async () => {
        expect(await play({ do: "move", to: "Varro" })).toContain("Shuffled: 6 cards in the deck.");
        expect(await play({ do: "move", to: "Varro" })).not.toContain("Shuffled");
    });

    it("deals one card at a time to each, from the top", async () => {
        await play({ do: "deal", to: ["Kira", "Varro"], count: 2 });
        expect(namesIn("[[Kira]]")).toEqual(["Ace", "Three"]);
        expect(namesIn("[[Varro]]")).toEqual(["Two", "Four"]);
        expect(namesIn("deck")).toEqual(["Knave", "King"]);
    });

    it("gives the table its slots, by name or by number, and takes all of a slot", async () => {
        await play({ do: "move", to: "table", count: 2 }, { do: "move", to: "table", slot: "past" }, { do: "move", to: "table" });
        expect(deck().filter((card) => card.place === "table").map((card) => card.slot)).toEqual(["1", "2", "past", "3"]);
        await play({ do: "move", from: "table", cards: ["1", "past"], to: "table", slot: "Varro's tricks" }, { do: "move", from: "table", cards: "varro's tricks", to: "discard" });
        expect(namesIn("discard")).toEqual(["Ace", "Three"]);
    });

    it("takes the first cards of a slot, as many as it counts, and all without a count", async () => {
        await play({ do: "move", to: "table", slot: "fan", count: 3 });
        expect(await play({ do: "turn", cards: "fan", count: 1 })).toContain("Turned on the table: fan: Asso.");
        expect(deck().filter((card) => card.up).map((card) => card.card)).toEqual(["Ace"]);
        await play({ do: "move", from: "table", cards: "fan", to: "discard" });
        expect(namesIn("discard")).toEqual(["Ace", "Two", "Three"]);
    });

    it("puts a card on top of the deck or at its bottom", async () => {
        await play({ do: "move", cards: "King", to: "deck" }, { do: "move", cards: "Ace", to: "bottom" });
        expect(namesIn("deck")).toEqual(["King", "Two", "Three", "Four", "Knave", "Ace"]);
    });

    it("takes and looks at the bottom of the deck, the last card first", async () => {
        expect(await play({ do: "look", from: "bottom", count: 2 })).toContain("Seen from the bottom of the deck: Re, Knave.");
        expect(await play({ do: "move", from: "bottom", to: "Varro" })).toContain("From the bottom of the deck to Varro's hand: Re.");
        expect(namesIn("deck")).toEqual(["Ace", "Two", "Three", "Four", "Knave"]);
    });

    it("refuses moves without their deck, naming those there are", async () => {
        expect(await refused("cards", "--moves", JSON.stringify([{ do: "shuffle" }]))).toContain("These moves name no deck: give deck, one of Mazzo. Nothing changed.");
    });

    it("gathers what a shuffle names, all but what is away", async () => {
        await play({ do: "deal", to: ["Kira", "Varro"] }, { do: "move", to: "discard" }, { do: "move", to: "away" }, { do: "shuffle", from: "discard" });
        expect(namesIn("deck")).toHaveLength(3);
        await play({ do: "shuffle", from: "all" });
        expect(namesIn("deck")).toHaveLength(5);
        expect(namesIn("away")).toEqual(["Four"]);
    });

    it("makes all the moves of a call or none", async () => {
        await play({ do: "deal", to: "Kira" });
        const before = readFileSync(join(folder, "cards.yaml"), "utf8");
        const lines = readLogFile(folder).length;
        expect(await refusedPlay({ do: "deal", to: "Varro" }, { do: "move", count: 9, to: "Varro" })).toContain("Move 2, move: 9 cards are asked of the deck, which has 4. Nothing changed");
        expect(readFileSync(join(folder, "cards.yaml"), "utf8")).toBe(before);
        expect(readLogFile(folder)).toHaveLength(lines);
    });

    it("refuses a place that is none, a face shown in a hand, a card that is not there, a deal of named cards", async () => {
        expect(await refusedPlay({ do: "move", to: "Nessuno" })).toContain("Nessuno is no place for a card");
        expect(await refusedPlay({ do: "move", to: "Varro", up: true })).toContain("lies face up on the table, in the discards, at the bottom of the deck or in a pile, not in Varro's hand");
        expect(await refusedPlay({ do: "move", from: "Varro", cards: "Ace", to: "table" })).toContain("There is no Ace in Varro's hand");
        expect(await refusedPlay({ do: "deal", cards: "Ace", to: "Varro" })).toContain("take a card by its name with move");
        expect(await refusedPlay({ do: "move" })).toContain("takes one place in to");
        expect(await refusedPlay({ do: "deal", to: "table" })).toContain("deal takes no table in to: it gives cards from the top of the deck to hands alone");
        expect(await refusedPlay({ do: "move", to: "all" })).toContain("move takes no all in to");
        expect(await refusedPlay({ do: "turn", from: "Kira" })).toContain("turn takes no Kira's hand in from: it works on the table and the discards; to show a card of a hand, move it to the table with up true");
        expect(existsSync(join(folder, "cards.yaml"))).toBe(false);
    });

    it("refuses what a move does not take, never passing over it", async () => {
        await play({ do: "move", to: "table", slot: "past" }, { do: "move", to: "table", slot: "present" });
        expect(await refusedPlay({ do: "turn", slot: "past" })).toContain("turn takes no slot: it names where on the table move lays its cards; the slot to take them from goes in cards");
        expect(await refusedPlay({ do: "move", from: "table", slot: "past", to: "discard" })).toContain("Only a move to the table takes slot");
        expect(await refusedPlay({ do: "shuffle", count: 3 })).toContain("shuffle takes no count");
        expect(await refusedPlay({ do: "move", cards: "King", count: 2, to: "Varro" })).toContain("count asks 2 of the cards that cards names, which are 1.");
        expect(deck().some((card) => card.up)).toBe(false);
    });

    it("takes a slot before a card of that name, and tells no card by it", async () => {
        await play({ do: "move", to: "deck", cards: "King" }, { do: "shuffle" }, { do: "move", to: "table", slot: "Asso" });
        expect(await play({ do: "move", from: "table", cards: "Asso", to: "discard", up: false })).toContain("1 card you have not seen");
    });

    it("leaves a card that lies face up as it lies, unless it is laid face down", async () => {
        await play({ do: "move", to: "table", up: true, count: 2 }, { do: "move", from: "table", cards: "1", to: "discard" }, { do: "move", from: "table", to: "table", slot: "tricks", up: false });
        expect(deck().filter((card) => card.place !== "deck").map((card) => [card.place, card.up])).toEqual([["discard", true], ["table", undefined]]);
    });

    it("turns cards upside down as it shuffles only where the deck allows it", () => {
        const cards = ["A", "B"].map((card): Card => ({ card, place: "deck" }));
        const order: MoveOrder = { do: "shuffle", cards: [], from: [], to: [] };
        const table = { random: () => 1, viewerOf: () => "master" as const, nameOf: (name: string) => name };
        expect(makeMoves(cards, [order], { ...table, reversible: true }).cards.every((card) => card.reversed)).toBe(true);
        expect(makeMoves(cards, [order], { ...table, reversible: false }).cards.some((card) => card.reversed)).toBe(false);
    });

    it("never loses, doubles or shows a card by any moves", async () => {
        const place = fc.constantFrom("deck", "bottom", "table", "discard", "away", "all", "[[Kira]]", "[[Varro]]", "pile of [[Kira]]", "pile of [[Varro]]");
        const order: fc.Arbitrary<MoveOrder> = fc.record({
            do: fc.constantFrom(...cardMoves),
            cards: fc.array(fc.constantFrom("A", "B", "C", "1", "x"), { maxLength: 2 }),
            count: fc.integer({ min: 1, max: 4 }),
            from: fc.array(place, { maxLength: 1 }),
            to: fc.array(place, { maxLength: 2 }),
            slot: fc.constantFrom("x", "1"),
            up: fc.boolean(),
        }, { requiredKeys: ["do", "cards", "from", "to"] });
        const start = ["A", "A", "B", "C", "D"].map((card): Card => ({ card, place: "deck" }));

        await fc.assert(fc.property(fc.array(order, { maxLength: 12 }), fc.array(fc.nat(), { minLength: 200, maxLength: 200 }), (orders, dice) => {
            let thrown = 0;
            const table = {
                random: (sides: number) => (dice[thrown++ % dice.length] % sides) + 1,
                reversible: true,
                viewerOf: (hand: string) => (hand === "[[Kira]]" ? "player" as const : "master" as const),
                nameOf: (name: string) => name,
            };
            let cards = start;

            for (const one of orders) {
                try {
                    cards = makeMoves(cards, [one], table).cards;
                } catch {
                    // A move refused changes nothing.
                }

                expect(cards.map((card) => card.card).sort()).toEqual(["A", "A", "B", "C", "D"]);
                expect(cards.every((card) => ["deck", "table", "discard", "away", "[[Kira]]", "[[Varro]]", "pile of [[Kira]]", "pile of [[Varro]]"].includes(card.place))).toBe(true);
                expect(cards.every((card) => !card.up || card.seen?.length === 2)).toBe(true);
                expect(cards.every((card) => (card.place === "table") === (card.slot !== undefined))).toBe(true);
            }
        }));
    });
});

describe("a move kept from the player (CRD-8)", () => {
    const table = { random: (sides: number) => sides, reversible: true, viewerOf: (hand: string) => (hand === "[[Kira]]" ? "player" as const : "master" as const), nameOf: (name: string) => name };
    const start: Deck = { cards: ["A", "A", "B", "C", "D"].map((card): Card => ({ card, place: "deck" })) };
    const order = (one: Partial<MoveOrder> & Pick<MoveOrder, "do">): MoveOrder => ({ cards: [], from: [], to: [], ...one });

    const played = (deck: Deck, one: MoveOrder, secret = false): Deck => {
        try {
            return playMoves(deck, [one], table, secret).deck;
        } catch {
            return deck;
        }
    };

    /** What the player can tell of a deck, as their page has it. */
    const seen = (deck: Deck): unknown => {
        const cards = believed(deck).filter((card) => card.place !== "away").map(({ card, place, slot, up, reversed, seen: by }) => (by?.includes("player") ? { card, place, slot, up, reversed } : { place, slot, up }));
        return { deck: cards.filter((card) => card.place === "deck").length, known: cards.filter((card) => card.place === "deck" && "card" in card), others: cards.filter((card) => card.place !== "deck") };
    };

    const place = fc.constantFrom("deck", "bottom", "table", "discard", "away", "all", "[[Kira]]", "[[Varro]]", "pile of [[Kira]]", "pile of [[Varro]]");
    const any: fc.Arbitrary<MoveOrder> = fc.record({
        do: fc.constantFrom(...cardMoves),
        cards: fc.array(fc.constantFrom("A", "B", "C", "1", "x"), { maxLength: 1 }),
        count: fc.integer({ min: 1, max: 3 }),
        from: fc.array(place, { maxLength: 1 }),
        to: fc.array(place, { maxLength: 2 }),
        slot: fc.constantFrom("x", "1"),
        up: fc.boolean(),
    }, { requiredKeys: ["do", "cards", "from", "to"] });

    it("changes nothing the player can tell, faces, order and counts, whatever is done in secret", async () => {
        await fc.assert(
            fc.property(fc.array(fc.tuple(any, fc.boolean()), { maxLength: 14 }), (moves) => {
                let deck = start;

                for (const [one, secret] of moves) {
                    const next = played(deck, one, secret);

                    if (secret) {
                        expect(seen(next)).toEqual(seen(deck));
                    }

                    deck = next;
                    // No card is lost or doubled in what they believe either.
                    expect(believed(deck).map((card) => card.card).sort()).toEqual(["A", "A", "B", "C", "D"]);
                }

                // Nothing done in secret, nothing kept beside the cards.
                expect(moves.some(([, secret]) => secret) || deck.told === undefined).toBe(true);
                // All gathered before them, none is left anywhere for them.
                expect(seen(played(played(deck, order({ do: "move", from: ["away"], to: ["deck"] })), order({ do: "shuffle", from: ["all"] })))).toEqual({ deck: 5, known: [], others: [] });
            }),
            { numRuns: 2000 },
        );
    });

    it("is not given away by the back it moves before them later, wherever the card lay for them", () => {
        const known = (deck: Deck): string[] => believed(deck).filter((card) => card.seen?.includes("player")).map(({ card, place, up }) => `${card} ${place}${up ? " up" : ""}`);
        const trump = playMoves(start, [order({ do: "move", to: ["bottom"], up: true })], table).deck;
        // The trump swapped, then played face down: for them it still lies there.
        const swapped = playMoves(trump, [order({ do: "move", from: ["bottom"], to: ["[[Varro]]"] }), order({ do: "move", to: ["bottom"], up: true })], table, true).deck;
        expect(known(playMoves(swapped, [order({ do: "move", from: ["[[Varro]]"], to: ["table"] })], table).deck)).toEqual(["A deck up"]);
        // Slipped on top of the deck, then dealt: a back like the others, for the log too.
        const slipped = playMoves(trump, [order({ do: "move", from: ["bottom"], to: ["deck"] })], table, true).deck;
        const dealt = playMoves(slipped, [order({ do: "deal", to: ["[[Varro]]"] })], table);
        expect(known(dealt.deck)).toEqual(["A deck up"]);
        expect(dealt.moved[0].cards[0].seen).toEqual(["master"]);
        // Won before them, taken back and played again: still in the pile.
        const won = playMoves(start, [order({ do: "move", to: ["table"], up: true }), order({ do: "move", from: ["table"], to: ["pile of [[Varro]]"] })], table).deck;
        const back = playMoves(won, [order({ do: "move", from: ["pile of [[Varro]]"], to: ["[[Varro]]"] })], table, true).deck;
        expect(known(playMoves(back, [order({ do: "move", from: ["[[Varro]]"], to: ["table"] })], table).deck)).toEqual(["A pile of [[Varro]]"]);
    });

    it("shows a card seen to go before them, and the place it leaves with one card less", async () => {
        await fc.assert(
            fc.property(fc.array(fc.tuple(any, fc.boolean()), { maxLength: 10 }), fc.constantFrom("table", "discard"), (moves, to) => {
                const deck = moves.reduce((now, [one, secret]) => played(now, one, secret), start);
                const from = "[[Varro]]";
                const held = believed(deck).filter((card) => card.place === from).length;
                const next = played(deck, order({ do: "move", from: [from], to: [to], count: 1, up: true }));

                if (next !== deck) {
                    const laid = to === "table" ? believed(next).at(-1) : believed(next)[0];
                    expect(laid).toMatchObject({ place: to, up: true, seen: expect.arrayContaining(["player"]) });
                    expect(laid?.card).toBe((to === "table" ? next.cards.at(-1) : next.cards[0])?.card);
                    expect(believed(next).filter((card) => card.place === from)).toHaveLength(Math.max(0, held - 1));
                }
            }),
            { numRuns: 2000 },
        );
    });

    it("comes to light in a place the player looks at to pick from it, there alone", async () => {
        await fc.assert(
            fc.property(fc.array(fc.tuple(any, fc.boolean()), { maxLength: 10 }), fc.constantFrom("table", "discard", "[[Kira]]", "[[Varro]]", "pile of [[Varro]]"), (moves, where) => {
                const deck = moves.reduce((now, [one, secret]) => played(now, one, secret), start);
                const shown = placeShown(deck, where);
                const there = (cards: Card[]): Card[] => cards.filter((card) => card.place === where);
                expect(there(believed(shown))).toEqual(there(deck.cards));
                expect(shown.cards).toEqual(deck.cards);
                expect(believed(shown).map((card) => card.card).sort()).toEqual(["A", "A", "B", "C", "D"]);
            }),
            { numRuns: 2000 },
        );
    });
});

describe("the places of any game (CRD-10)", () => {
    it("lay a card face up across under the deck, where all see it, and it comes out the last", async () => {
        expect(await play({ do: "move", to: "bottom", up: true })).toContain("the deck: 6 cards, with Asso across under it");
        expect(deck().at(-1)).toEqual({ card: "Ace", place: "deck", up: true, seen: ["master", "player"] });
        await play({ do: "deal", to: "Kira", count: 5 });
        expect(await play({ do: "deal", to: "Varro" })).toContain("Varro's hand: Asso");
        expect(deck().at(-1)).not.toHaveProperty("up");
    });

    it("keep a card across the last to come out, whatever goes to the bottom of the deck after it", async () => {
        await play({ do: "move", to: "bottom", up: true }, { do: "deal", to: "Varro" }, { do: "move", from: "Varro", to: "bottom" });
        expect(deck().map((card) => card.card).slice(-2)).toEqual(["Two", "Ace"]);
    });

    it("keep the cards someone won in their pile, beside their hand, and one of them across", async () => {
        const won = await play({ do: "deal", to: "Varro" }, { do: "move", to: "table", up: true, count: 3 }, { do: "move", from: "table", cards: ["1", "2"], to: "pile of Varro" }, {
            do: "move",
            from: "table",
            to: "Varro's pile",
            up: true,
        });
        expect(won).toMatch(/Varro's hand: Asso\n[^]*Varro's pile: Two, Three, Four \(face up, across\)/);
        expect(deck().filter((card) => card.place === "pile of [[Varro]]").map((card) => card.up)).toEqual([undefined, undefined, true]);
        expect(await refusedPlay({ do: "move", to: "pile of Nessuno" })).toContain("Nessuno is no place for a card");
        await play({ do: "shuffle", from: "pile of Varro" });
        expect(deck().filter((card) => card.place === "deck")).toHaveLength(5);
    });

    it("lose of two copies the one in the pile of who has its item", () => {
        const cards: Card[] = [{ card: "A", place: "[[Varro]]" }, { card: "A", place: "pile of [[Kira]]" }];
        expect(settled(cards, ["A"], [{ card: "A", hands: ["[[Kira]]"] }]).cards).toEqual([cards[0]]);
    });

    it("lay the discards face up, unless told otherwise", async () => {
        await play({ do: "deal", to: "Kira", count: 2 }, { do: "move", from: "Kira", count: 1, to: "discard" }, { do: "move", from: "Kira", to: "discard", up: false });
        expect(deck().filter((card) => card.place === "discard").map((card) => card.up)).toEqual([undefined, true]);
    });
});

describe("what passes over the table (CRD-11)", () => {
    const passed = (): string[][] => (readDecks(folder)["[[Mazzo]]"].passed ?? []).map((cards) => cards.filter((card) => card.place === "table").map((card) => `${card.slot}: ${card.card}`));

    it("is kept as it lay, a trick once whole, until the next moves before the player", async () => {
        await play({ do: "deal", to: ["Kira", "Varro"], count: 2 });
        await play({ do: "move", from: "Kira", to: "table", slot: "Kira", up: true, count: 1 });
        expect(passed()).toEqual([]);
        await play({ do: "move", from: "Varro", to: "table", slot: "Varro", up: true, count: 1 }, { do: "move", from: "table", to: "pile of Varro" }, { do: "move", from: "Varro", to: "table", slot: "Varro", up: true });
        const [[led, answer], ...more] = passed();
        expect([led.startsWith("Kira: "), answer.startsWith("Varro: "), more.length]).toEqual([true, true, 0]);
        // What is done in secret leaves it, as all the player sees.
        await ok("cards", "Mazzo", "--secret", "--moves", JSON.stringify([{ do: "move", to: "away" }]));
        expect(passed()).toEqual([[led, answer]]);
        await play({ do: "deal", to: "Kira" });
        expect(passed()).toEqual([]);
    });

    it("is each trick of a call that plays more, and nothing of cards already there, laid face down or taken in secret", async () => {
        const trick = [{ do: "move", to: "table", up: true, count: 2 }, { do: "move", from: "table", to: "pile of Varro" }] as const;
        await play(...trick, ...trick);
        expect(passed().map((cards) => cards.length)).toEqual([2, 2]);
        await play({ do: "shuffle", from: "all" }, { do: "move", to: "table", up: true });
        await play({ do: "move", from: "table", to: "discard" }, { do: "move", to: "table" }, { do: "move", from: "table", to: "discard" });
        expect(passed()).toEqual([]);
        await ok("cards", "Mazzo", "--secret", "--moves", JSON.stringify(trick));
        expect(passed()).toEqual([]);
    });
});

describe("who sees what (CRD-5)", () => {
    it("tells the master how many cards the player's character holds, never which, until they are shown", async () => {
        const dealt = await play({ do: "deal", to: ["Kira", "Varro"], count: 2 });
        expect(dealt).toContain("Kira's hand: 2 cards you have not seen");
        expect(dealt).toContain("Varro's hand: Two, Four");
        expect(dealt).not.toMatch(/Asso|Three/);
        expect(await play({ do: "move", from: "Kira", cards: "Three", to: "table", up: true })).toContain("1: Three");
    });

    it("tells no one a card laid face down from the deck, and names it once it is turned, with what is seen on it", async () => {
        const laid = await play({ do: "move", cards: "King", to: "deck" }, { do: "shuffle" }, { do: "move", to: "table", slot: "past", count: 6 });
        expect(laid).toContain("past: 6 cards you have not seen");
        expect(await refusedPlay({ do: "turn", cards: "King" })).toContain("name a face-down card by its slot");
        expect(await play({ do: "turn", cards: "past" })).toContain("Re: A king asleep on his throne; meaning power that rests.");
    });

    it("tells what a card means upside down when it lies so", async () => {
        writeKind("small", { "deck.yaml": small["deck.yaml"].replace("reversible: false", "reversible: true") });
        context = { ...context, random: (sides) => (sides === 2 ? 1 : sides) };
        expect(await play({ do: "move", cards: "King", to: "table", up: true })).toContain("Re (reversed). Re: A king asleep on his throne; meaning power lost.");
    });

    it("lets a character look at a card, seen by whoever plays them", async () => {
        expect(await play({ do: "look", to: "Kira" })).toContain("Seen by Kira from the deck: 1 card you have not seen");
        expect(deck()[0].seen).toEqual(["player"]);
        expect(await play({ do: "look" })).toContain("Seen from the deck: Asso.");
    });

    it("forgets who saw a card once it is shuffled", async () => {
        await play({ do: "move", to: "table", up: true }, { do: "shuffle", from: "table" });
        expect(deck().every((card) => card.seen === undefined && card.up === undefined)).toBe(true);
    });

    it("knows a card taken from the deck by its name, and one drawn at random from the player's hand only by whose hand it goes to", async () => {
        expect(await play({ do: "move", cards: "Knave", to: "table" })).toContain("Knave (face down)");
        await play({ do: "deal", to: "Kira", count: 2 });
        expect(await play({ do: "move", from: "Kira", count: 1, to: "Varro" })).toContain("From Kira's hand to Varro's hand: Asso.");
    });
});

describe("the master's texts (CRD-5)", () => {
    const names = ["Ace", "Two", "Three", "Four", "Knave", "King"];
    const kind: DeckKind = { id: "small", folder: "", title: "Small", reversible: false, sealed: false, cards: names.map((name) => ({ name, title: name, count: 1 })) };
    const hand = fc.constantFrom("[[Kira]]", "[[Varro]]");
    const place = fc.oneof(hand, fc.constantFrom("deck", "bottom", "table", "discard", "away", "pile of [[Kira]]", "pile of [[Varro]]"));
    const one = (value: fc.Arbitrary<string>): fc.Arbitrary<string[]> => value.map((given) => [given]);
    const count = fc.integer({ min: 1, max: 2 });
    const none = fc.constant<string[]>([]);
    // Moves that can mostly be made: those a master's hand would ask.
    const order: fc.Arbitrary<MoveOrder> = fc.oneof(
        { weight: 1, arbitrary: fc.record({ do: fc.constant("shuffle" as const), cards: none, from: one(place), to: none }) },
        { weight: 3, arbitrary: fc.record({ do: fc.constant("deal" as const), cards: none, from: none, to: one(hand), count }) },
        { weight: 6, arbitrary: fc.record({ do: fc.constant("move" as const), cards: none, from: one(place), to: one(place), count }) },
        { weight: 3, arbitrary: fc.record({ do: fc.constant("move" as const), cards: none, from: one(place), to: one(fc.constant("table")), slot: fc.constantFrom("past", "1"), up: fc.boolean() }) },
        { weight: 1, arbitrary: fc.record({ do: fc.constant("turn" as const), cards: one(fc.constantFrom("past", "1")), from: none, to: none }) },
        { weight: 1, arbitrary: fc.record({ do: fc.constant("look" as const), cards: none, from: one(place), to: one(hand), count }) },
    );

    it("stay the same when two cards the master has not seen change places", async () => {
        let compared = 0;

        await fc.assert(fc.property(fc.array(order, { maxLength: 15 }), fc.array(fc.nat(), { minLength: 60, maxLength: 60 }), fc.nat(), (orders, dice, pick) => {
            const tableOf = (): Parameters<typeof makeMoves>[2] => {
                let thrown = 0;
                return { random: (sides) => (dice[thrown++ % dice.length] % sides) + 1, reversible: false, viewerOf: (hand) => (hand === "[[Kira]]" ? "player" : "master"), nameOf: (name) => name };
            };

            let cards = names.map((card): Card => ({ card, place: "deck" }));

            for (const asked of orders) {
                const unseen = cards.filter((card) => !card.seen?.includes("master"));
                const [first, other] = [unseen[pick % Math.max(unseen.length, 1)], unseen[(pick + 1) % Math.max(unseen.length, 1)]];
                const swapped = cards.map((card) => (card === first ? { ...card, card: other.card } : card === other ? { ...card, card: first.card } : card));
                const [real, twin] = [tried(cards, asked, tableOf()), tried(swapped, asked, tableOf())];
                expect(typeof real).toBe(typeof twin);

                if (typeof real === "string" || typeof twin === "string") {
                    expect(real).toBe(twin);
                    continue;
                }

                if (first !== undefined && !real.cards.some((card) => [first.card, other.card].includes(card.card) && card.seen?.includes("master"))) {
                    expect([...real.moved.map((move) => moveText(move, kind)), ...stateLines(real.cards, kind)]).toEqual([...twin.moved.map((move) => moveText(move, kind)), ...stateLines(twin.cards, kind)]);
                    compared += 1;
                }

                cards = real.cards;
            }
        }));
        expect(compared).toBeGreaterThan(50);
    });

    function tried(cards: Card[], one: MoveOrder, table: Parameters<typeof makeMoves>[2]): ReturnType<typeof makeMoves> | string
    {
        try {
            return makeMoves(cards, [one], table);
        } catch (error) {
            return String(error);
        }
    }
});

describe("a card seen that goes back in a hand (CRD-5)", () => {
    it("is one of the hand for who does not see which leaves, the master or the player", async () => {
        await play({ do: "deal", to: ["Kira", "Varro"], count: 2 }, { do: "move", to: "table", cards: "King", up: true }, { do: "move", from: "table", to: "Kira" });
        expect(await ok("cards", "Mazzo")).toContain("Kira's hand: Re, 2 cards you have not seen");
        expect(await play({ do: "move", from: "Kira", count: 1, to: "table" })).toContain("From Kira's hand to the table: 1: 1 card you have not seen.");
        expect(await ok("cards", "Mazzo")).toContain("Kira's hand: 2 cards you have not seen");
        await play({ do: "move", to: "table", slot: "shown", up: true }, { do: "move", from: "table", cards: "shown", to: "Varro" }, { do: "move", from: "Varro", cards: "Knave", to: "table" });
        expect(readLogFile(folder).at(-1)).toMatchObject({ data: { moves: [{}, {}, { do: "move", from: "[[Varro]]", count: 1 }] } });
        expect(JSON.stringify((readLogFile(folder).at(-1)?.data as { moves: unknown[]; }).moves[2])).not.toContain("Knave");
    });

    it("stays known where they see the one that leaves", async () => {
        await play({ do: "deal", to: "Kira", count: 2 }, { do: "move", to: "table", cards: "King", up: true }, { do: "move", from: "table", to: "Kira" });
        expect(await play({ do: "move", from: "Kira", cards: "Two", to: "table", up: true })).toContain("Kira's hand: Re, 1 card you have not seen");
    });
});

describe("the hands of who goes away (CRD-3)", () => {
    const goblin = ["--title", "Osteria", "--type", "social", "--with", "Kira", "--creatures", "Goblin=2"];

    beforeEach(() => ok("write", "Goblin", "--type", "creature"));

    it("lay a copy's cards in the discards, unseen, as it leaves the scene and as the scene closes", async () => {
        await ok("scene", "open", ...goblin);
        await play({ do: "deal", to: ["Goblin 1", "Goblin 2"], count: 2 });
        expect(await ok("scene", "leave", "--who", "Goblin 1")).toContain("The cards of Mazzo that Goblin 1 held are in its discards.");
        expect(await ok("scene", "close", "--summary", "Finita.")).toContain("The cards of Mazzo that Goblin 2 held are in its discards.");
        expect(namesIn("discard")).toHaveLength(4);
        expect(JSON.stringify(readLogFile(folder).filter((entry) => entry.type === "cards-moved").at(-1))).not.toContain('"cards"');
    });

    it("can be taken from, of a character deleted too, which validate says", async () => {
        await play({ do: "deal", to: "Varro", count: 2 });
        rmSync(join(folder, "world", "characters", "Varro.md"));
        expect((await runCommandLine(["validate"], context)).output).toContain("Varro holds cards of Mazzo and is no longer in the campaign");
        expect(await refusedPlay({ do: "deal", to: "Varro" })).toContain("Varro is no place for a card");
        expect(await play({ do: "move", from: "Varro", to: "discard" })).toContain("From Varro's hand to the discards");
        expect(namesIn("[[Varro]]")).toEqual([]);
    });
});

describe("a card as an item (CRD-6)", () => {
    it("takes the card out of the deck, wherever it is, until its item is back inside it", async () => {
        await play({ do: "deal", to: "Kira" });
        await ok("write", "Asso del mazzo", "--type", "item", "--set", "card=Asso", "--set", "deck=[[Mazzo]]");
        await ok("move", "Asso del mazzo", "--to", "Varro");
        const without = await ok("cards", "Mazzo");
        expect(without).toContain("Out of the deck: Asso.");
        expect(deck().map((card) => card.card)).not.toContain("Ace");
        await ok("move", "Asso del mazzo", "--to", "Mazzo");
        expect(await ok("cards", "Mazzo")).toContain("Back at the bottom of the deck: Asso.");
        expect(deck().at(-1)).toEqual({ card: "Ace", place: "deck" });
    });

    it("lacks the card from its first shuffle, and refuses one the deck has not", async () => {
        await ok("write", "Asso del mazzo", "--type", "item", "--set", "card=Ace", "--set", "deck=[[Mazzo]]");
        expect(await ok("cards", "Mazzo")).toContain("the deck: 5 cards");
        await ok("write", "Altro asso", "--type", "item", "--set", "card=Ace", "--set", "deck=[[Mazzo]]");
        expect(await refused("cards", "Mazzo")).toContain("is the card Ace of Mazzo, which has no copy left");
    });

    it("settles copies one by one", () => {
        const cards: Card[] = [{ card: "A", place: "deck" }, { card: "A", place: "discard" }, { card: "B", place: "deck" }];
        expect(settled(cards, ["A", "B", "C"], [])).toEqual({ cards: [cards[1], cards[2], { card: "C", place: "deck" }], gone: ["A"], back: ["C"] });
    });

    it("takes the copy of who has the item, never one out of another's hand", async () => {
        writeKind("small", { "deck.yaml": "title: Pair\ncards: [{name: Ace, count: 2}, {name: Two}]\n", "words/it.yaml": "title: Coppia\n" });
        await play({ do: "deal", to: ["Kira", "Varro"] });
        await ok("write", "Asso del mazzo", "--type", "item", "--set", "card=Ace", "--set", "deck=[[Mazzo]]");
        await ok("move", "Asso del mazzo", "--to", "Varro");
        await ok("cards", "Mazzo");
        expect(namesIn("[[Kira]]")).toEqual(["Ace"]);
        expect(namesIn("[[Varro]]")).toEqual([]);
    });

    it("tells a card whose deck is no link to one, and takes one derived from another for a card", async () => {
        await ok("write", "Asso perso", "--type", "item", "--set", "card=Ace", "--set", "deck=small");
        await ok("write", "Asso segnato", "--type", "item", "--set", "item=[[Asso perso]]");
        const problems = (await runCommandLine(["validate"], context)).output;
        expect(problems).toContain("Asso perso is a card of no deck of the campaign");
        expect(problems).toContain("Asso segnato is a card of no deck of the campaign");
        expect(await ok("cards")).toContain("Decks: Mazzo.");
    });
});

describe("a whole game (CRD-3–CRD-5)", () => {
    // Briscola as the master would run it, whose rules are here and nowhere in the engine: three cards each, a trump under the deck, twenty tricks, 120 points.
    it("is played to its last card, with every card in a pile of tricks and none told before it is played", async () => {
        let seed = 7;
        context = { ...context, random: (sides) => ((seed = (seed * 48271) % 2147483647) % sides) + 1 };
        await ok("write", "Mazzo", "--set", "deck=italian");
        await play({ do: "deal", to: ["Kira", "Varro"], count: 3 }, { do: "move", to: "table", slot: "trump", up: true });
        const suitOf = (card: string): string => card.split(" of ")[1];
        const pointsOf = (card: string): number => ({ Ace: 11, Three: 10, King: 4, Knight: 3, Knave: 2 })[card.split(" of ")[0]] ?? 0;
        const trump = suitOf(namesIn("table")[0]);
        const strength = (card: string, led: string): number => (suitOf(card) === trump ? 200 : suitOf(card) === suitOf(led) ? 100 : 0) + pointsOf(card);
        let [first, second] = ["Kira", "Varro"];

        for (let trick = 1; trick <= 20; trick += 1) {
            const [led, answer] = [first, second].map((who) => namesIn(`[[${who}]]`)[0]);
            const held = namesIn("[[Kira]]").slice(1);
            const told = await play({ do: "move", from: first, cards: led, to: "table", slot: first, up: true }, { do: "move", from: second, cards: answer, to: "table", slot: second, up: true });
            expect(told.split("\n").filter((line) => line.startsWith("- Kira's hand")).join("")).toBe(held.length === 0 ? "" : `- Kira's hand: ${held.length} ${held.length === 1 ? "card" : "cards"} you have not seen`);
            [first, second] = strength(answer, led) > strength(led, led) ? [second, first] : [first, second];
            const drawing = namesIn("deck").length;
            await play(
                { do: "move", from: "table", cards: ["Kira", "Varro"], to: "table", slot: `tricks of ${first}`, up: false },
                ...(drawing >= 2 ? [{ do: "deal" as const, to: [first, second] }] : drawing === 1 ? [{ do: "deal" as const, to: first }, { do: "move" as const, from: "table", cards: "trump", to: second }] : []),
            );
        }

        const piles = ["Kira", "Varro"].map((who) => deck().filter((card) => card.slot === `tricks of ${who}`).map((card) => card.card));
        expect(piles.flat()).toHaveLength(40);
        expect(piles.flat().reduce((sum, card) => sum + pointsOf(card), 0)).toBe(120);
        await play({ do: "shuffle", from: "all" });
        expect(namesIn("deck")).toHaveLength(40);
    }, 30_000);
});

describe("what the master is reminded of", () => {
    it("is that the player sees the cards where they lie, while some are out of the deck", async () => {
        expect(await play({ do: "move", to: "table" })).toContain("The player sees the cards lie there until you move them");
        expect(await play({ do: "shuffle", from: "all" })).not.toContain("The player sees");
        expect(await play({ do: "move", to: "away" })).not.toContain("The player sees");
    });

    it("is the back of a deck first used without a picture of its own, only where the campaign wants pictures of what is new (CRD-9)", async () => {
        await ok("write", "Altro", "--type", "item", "--set", "deck=small");
        await ok("write", "Terzo", "--type", "item", "--set", "deck=small");
        expect(await ok("cards", "Altro")).not.toContain("back of");
        await ok("config", "pictures", "new elements");
        expect(await play({ do: "shuffle" })).toContain("Mazzo's cards have the plain back of their kind: have one of their own made with image, page Mazzo");
        expect(await play({ do: "shuffle" })).not.toContain("back of");
        writeFileSync(join(folder, "dorso.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 5"><rect width="3" height="5"/></svg>');
        await ok("image", "Terzo", "dorso.svg");
        expect(await ok("cards", "Terzo", "--moves", '[{"do":"shuffle"}]')).not.toContain("back of");
    });
});

describe("the log and the campaign (CRD-3, CRD-7)", () => {
    it("writes what the player sees in a public line", async () => {
        await play({ do: "deal", to: ["Kira", "Varro"] });
        expect(readLogFile(folder).at(-1)).toMatchObject({
            type: "cards-moved",
            visibility: "public",
            data: { deck: "Mazzo", moves: [{ do: "shuffle", count: 6 }, { do: "deal", to: "[[Kira]]", count: 1, cards: [{ card: "Ace" }] }, { do: "deal", to: "[[Varro]]", count: 1 }] },
        });
        expect(JSON.stringify(readLogFile(folder).at(-1))).not.toContain("Two");
    });

    it("tells a card chosen from the deck from one drawn, and keeps a cheat's move hidden", async () => {
        await play({ do: "move", cards: "King", to: "Varro" });
        expect(readLogFile(folder).at(-1)).toMatchObject({ visibility: "public", data: { moves: [{ do: "shuffle" }, { chosen: true, count: 1 }] } });
        expect(JSON.stringify(readLogFile(folder).at(-1))).not.toContain("King");
        await ok("cards", "Mazzo", "--secret", "--moves", JSON.stringify([{ do: "move", cards: "Ace", to: "Varro" }]));
        expect(readLogFile(folder).at(-1)).toMatchObject({ visibility: "hidden", data: { moves: [{ chosen: true, cards: [{ card: "Ace" }] }] } });
    });

    it("follows a deck and a hand renamed", async () => {
        await play({ do: "deal", to: "Varro" });
        await ok("rename", "Varro", "Varro il Guercio");
        await ok("rename", "Mazzo", "Mazzo consunto");
        expect(await ok("cards", "Mazzo consunto")).toContain("Varro il Guercio's hand: Asso");
    });

    it("is renamed whole or not at all", async () => {
        writeFileSync(join(folder, "cards.yaml"), "'[[Mazzo]]':\n  - {card: Ace, place: '[[Varro]]'}\n");
        await ok("scene", "open", "--title", "Osteria", "--type", "social", "--with", "Kira", "--with", "Varro");
        const state = readFileSync(join(folder, "state.yaml"), "utf8");
        expect(await refused("rename", "Varro", "L'Oste")).toContain("would leave cards.yaml unreadable");
        expect(readFileSync(join(folder, "state.yaml"), "utf8")).toBe(state);
    });

    it("says where cards.yaml does not read", async () => {
        writeFileSync(join(folder, "cards.yaml"), '"[[Mazzo]]":\n  - {card: Ace, place: tabel}\n');
        expect(await refused("cards", "Mazzo")).toContain("cards.yaml cannot be read: [[Mazzo]].cards.0.place: is none of deck, table, discard, away, nor a link to who holds the card, nor pile of that link");
    });

    it("comes back with a save", async () => {
        await play({ do: "deal", to: "Varro" });
        await ok("scene", "open", "--title", "Osteria", "--type", "social", "--with", "Kira");
        await ok("scene", "close", "--summary", "Una partita.");
        await play({ do: "shuffle", from: "all" });
        await ok("config", "saves", "free");
        await ok("save", "load", "1");
        expect(namesIn("[[Varro]]")).toEqual(["Ace"]);
    });
});
