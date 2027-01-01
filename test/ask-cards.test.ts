// The cards of a deck the player picks through ask (MECCANICHE, ASK-19): what the page gets, what moves, and what the master hears of it.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readDecks } from "../src/cards/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { ask } from "../src/commands/ask/ask.ts";
import type { ShownDeck } from "../src/commands/view/decks.ts";
import type { ViewResult } from "../src/commands/view/result.ts";
import { view } from "../src/commands/view/view.ts";
import type { CardsAsked, Context, PickedCards, Player, Said } from "../src/core/context.ts";
import { inPlay, makeTempFolder, readLogFile, removeFolder, testContext } from "./support.ts";

const kind = "title: Small deck\nreversible: false\ncards:\n" + ["Ace", "Two", "Three", "Four", "Knave", "King"].map((name) => `  - {name: ${name}}\n`).join("");

let folder: string;
let context: Context;
let shown: { title: string; change: string; who: string; pick: CardsAsked; }[];

/** A page that shows the cards and gives back those touched, the change of mind, the player's words, or nothing. */
function pagePicking(choice: PickedCards | 0 | Said | undefined | "absent", meanwhile?: () => Promise<unknown>): Player
{
    return {
        choose: async () => undefined,
        chooseCards: async (_question, title, change, who, pick) => {
            shown.push({ title, change, who, pick });
            await meanwhile?.();
            return choice;
        },
    };
}

async function rpg(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

function cards(...moves: object[]): Promise<string>
{
    return rpg("cards", "Mazzo", "--moves", JSON.stringify(moves));
}

async function asked(pick: object, choice: Parameters<typeof pagePicking>[0], more: object = {}, meanwhile?: () => Promise<unknown>): Promise<string>
{
    return ask.format(await ask.run(ask.input.parse({ question: "Quale carta?", pick: { deck: "Mazzo", ...pick }, ...more }), { ...context, page: pagePicking(choice, meanwhile) }));
}

function namesIn(place: string): string[]
{
    return readDecks(folder)["[[Mazzo]]"].cards.filter((card) => card.place === place).map((card) => card.card);
}

beforeEach(async () => {
    folder = makeTempFolder();
    shown = [];
    // A shuffle leaves the cards in the order of the kind.
    context = { ...testContext(folder), random: (sides) => sides };
    await rpg("init", "--name", "Prova", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    mkdirSync(join(folder, "decks", "small"), { recursive: true });
    writeFileSync(join(folder, "decks", "small", "deck.yaml"), kind);
    await rpg("write", "Kira", "--type", "character", "--set", "role=pc");
    await rpg("write", "Varro", "--type", "character", "--set", "role=npc");
    await rpg("write", "Mazzo", "--type", "item", "--set", "deck=small");
});

afterEach(() => removeFolder(folder));

describe("a card the player plays from their hand (ASK-19)", () => {
    beforeEach(() => cards({ do: "deal", to: "Kira", count: 3 }));

    it("shows them their cards, and moves the one they touch as cards does", async () => {
        const told = await asked({ from: "Kira", to: "table", up: true }, { cards: [1] });
        expect(shown).toEqual([{
            title: "Carte",
            change: "Cambio idea",
            who: "Kira",
            pick: { id: expect.any(String), deck: "Small deck", from: "hand", hand: 0, toTable: true, least: 1, most: 1, cards: [{ title: "Ace" }, { title: "Two" }, { title: "Three" }] },
        }]);
        expect(told).toContain("The player made their choice.\nFrom Kira's hand to the table: 1: Two.");
        expect(told).toContain("- Kira's hand: 2 cards you have not seen");
        expect(namesIn("table")).toEqual(["Two"]);
        // A card of a hand is one of a game: the master hears its pace, and not for a card drawn from the deck.
        expect(told).toContain("in one short sentence");
        expect(await asked({ to: "table", up: true }, { cards: [0] })).not.toContain("in one short sentence");
    });

    it("tells the master the same, in words and in the log, whichever card is played face down", async () => {
        const told = new Set<string>();
        const logged = new Set<string>();

        for (const at of [0, 1, 2]) {
            await cards({ do: "shuffle", from: "all" }, { do: "deal", to: "Kira", count: 3 });
            const held = namesIn("[[Kira]]");
            told.add(await asked({ from: "Kira", to: "table" }, { cards: [at] }));
            expect(namesIn("table")).toEqual([held[at]]);
            const [answered, moved] = readLogFile(folder).slice(-2);
            expect(answered).toMatchObject({ type: "asked", by: "player", visibility: "public", data: { question: "Quale carta?", answer: "Carte: 1" } });
            expect(moved).toMatchObject({ type: "cards-moved", by: "player" });
            logged.add(JSON.stringify(answered.data));
        }

        expect([...told]).toHaveLength(1);
        expect([...told][0]).toContain("From Kira's hand to the table: 1: 1 card you have not seen.");
        expect(logged.size).toBe(1);
    });

    it("moves as many as they like up to most, in the order they touch them, or none", async () => {
        await asked({ from: "Kira", to: "discard", most: 5 }, { cards: [2, 0] });
        expect(shown[0].pick).toMatchObject({ least: 0, most: 3 });
        expect(namesIn("discard")).toEqual(["Three", "Ace"]);
        expect(await asked({ from: "Kira", to: "discard", most: 5 }, { cards: [] })).toBe("The player took no card.");
        expect(namesIn("[[Kira]]")).toEqual(["Two"]);
    });

    it("moves none when they change their mind, say their own words or give no answer, and has the master ask in words without a page", async () => {
        const pick = { from: "Kira", to: "table" };
        expect(await asked(pick, 0)).toBe("The player changed their mind: no card moved. Ask what they do instead, and stop.");
        expect(await asked(pick, { said: "Butto le carte e me ne vado" })).toContain("«Butto le carte e me ne vado»");
        expect(await asked(pick, undefined)).toContain("No answer from the buttons");
        expect(await asked(pick, "absent")).toContain("Quale carta? (1 card from Kira's hand; then make the move with cards)");
        expect(namesIn("[[Kira]]")).toHaveLength(3);
    });

    it("moves none, and logs none, when the cards moved meanwhile", async () => {
        const answers = (): number => readLogFile(folder).filter((entry) => entry.type === "asked").length;
        await expect(asked({ from: "Kira", to: "table" }, { cards: [0] }, {}, () => cards({ do: "move", from: "Kira", to: "Varro", count: 1 }))).rejects.toThrow("changed while the player chose: nothing moved");
        expect(answers()).toBe(0);
        expect(namesIn("table")).toEqual([]);
    });
});

describe("the other cards the player picks (ASK-19)", () => {
    it("points at the hand their page has there, after a card swapped in secret too (CRD-8)", async () => {
        await cards({ do: "deal", to: ["Varro", "Kira"], count: 2 });
        await rpg("cards", "Mazzo", "--secret", "--moves", JSON.stringify([{ do: "move", from: "Varro", cards: "Ace", to: "away" }, { do: "move", cards: "King", to: "Varro" }]));
        await cards({ do: "move", from: "Varro", cards: "Three", to: "table", up: true });
        await asked({ from: "Kira", to: "table", up: true }, 0);
        const handsNow = (): ShownDeck["hands"] => (view.run({ decks: true }, context) as Extract<ViewResult, { kind: "decks"; }>).decks[0].hands;
        expect(handsNow()[shown[0].pick.hand ?? -1]).toMatchObject({ who: "Kira", own: true, cards: shown[0].pick.cards });
        // Whichever card moves, each hand keeps its place on the page.
        await cards({ do: "move", from: "Kira", count: 1, to: "table" }, { do: "move", to: "Kira" });
        expect(handsNow().map((hand) => hand.own)).toEqual([true, undefined]);
    });

    it("know who picks from a pile by whose it is", async () => {
        await rpg("write", "Bruna", "--type", "character", "--set", "role=pc");
        await cards({ do: "move", to: "pile of Bruna", count: 2 });
        await asked({ from: "pile of Bruna", to: "table" }, 0);
        expect(shown[0]).toMatchObject({ who: "Bruna", pick: { from: "pile", cards: [{}, {}] } });
    });

    it("shows a place as it is to who picks from it, whatever was done there in secret (CRD-8)", async () => {
        await cards({ do: "deal", to: "Varro", count: 2 });
        await rpg("cards", "Mazzo", "--secret", "--moves", JSON.stringify([{ do: "move", cards: "King", to: "Varro" }, { do: "move", cards: "Knave", to: "Kira" }]));
        expect(await rpg("view", "--decks")).toContain("someone holds 2");
        await asked({ from: "Varro", to: "Kira" }, { cards: [2] });
        expect(shown[0].pick).toMatchObject({ from: "other hand", hand: 0, cards: [{}, {}, {}] });
        expect(namesIn("[[Kira]]")).toEqual(["Knave", "King"]);
        // A hand the player believed empty, with a card slipped in.
        await asked({ from: "Kira", to: "table" }, { cards: [0] });
        expect(shown[1].pick).toMatchObject({ from: "hand", hand: 0, cards: [{ title: "Knave" }, { title: "King" }] });
    });

    it("refuses cards put away, out of play for the player", async () => {
        await cards({ do: "move", to: "away", count: 2 });
        await expect(asked({ from: "away", to: "table" }, { cards: [0] })).rejects.toThrow("none for the player to pick");
        expect(shown).toEqual([]);
    });

    it("draws the top of the deck, whichever back they touch, from a deck shuffled only once", async () => {
        const told = await asked({ to: "Kira", most: 2 }, { cards: [1] });
        expect(shown[0].pick).toEqual({ id: expect.any(String), deck: "Small deck", from: "deck", least: 0, most: 2, cards: [{}, {}] });
        expect(told).toContain("From the deck to Kira's hand: 1 card you have not seen.");
        expect(namesIn("[[Kira]]")).toEqual(["Ace"]);
        expect(readLogFile(folder).filter((entry) => entry.type === "cards-moved").map((entry) => (entry.data as { moves: { do: string; }[]; }).moves.map((move) => move.do))).toEqual([["shuffle"], ["move"]]);
    });

    it("chooses from a fan of backs in a slot of the table, and turns it", async () => {
        await cards({ do: "move", to: "table", slot: "past", up: true }, { do: "move", to: "table", slot: "fan", count: 4 });
        await asked({ do: "turn" }, 0);
        // Those that lie face up already are not to turn.
        expect(shown.pop()?.pick.cards).toHaveLength(4);
        const told = await asked({ do: "turn", among: "fan" }, { cards: [2] });
        expect(shown[0].pick).toMatchObject({ from: "table", cards: [{ slot: "fan" }, { slot: "fan" }, { slot: "fan" }, { slot: "fan" }] });
        expect(told).toContain("Turned on the table: fan: Four.");
    });

    it("takes one of another's hand by its back, which no one names", async () => {
        await cards({ do: "deal", to: "Varro", count: 2 });
        const told = await asked({ from: "Varro", to: "Kira" }, { cards: [1] });
        expect(shown[0].pick.cards).toEqual([{}, {}]);
        expect(told).toContain("From Varro's hand to Kira's hand: Two.");
    });

    it("looks at a card where it lies, without the master", async () => {
        await cards({ do: "move", to: "table", count: 2 });
        expect(await asked({ do: "look", from: "table" }, { cards: [1] })).toContain("Seen by Kira from the table: 2: 1 card you have not seen.");
        expect(readDecks(folder)["[[Mazzo]]"].cards.find((card) => card.card === "Two")?.seen).toEqual(["player"]);
    });

    it("asks the one whose hand it is, with more than one player character", async () => {
        await rpg("write", "Bruna", "--type", "character", "--set", "role=pc");
        await cards({ do: "deal", to: ["Kira", "Bruna"] });
        await asked({ from: "Bruna", to: "table" }, 0);
        expect(shown[0].who).toBe("Bruna");
        await asked({ from: "[[Bruna]]", to: "table" }, 0);
        expect(shown[1].who).toBe("Bruna");
        await expect(asked({ to: "Varro" }, 0)).rejects.toThrow("Give who rolls: ");
        // The living one takes from the hand of the dead.
        await rpg("write", "Bruna", "--set", "status=dead");
        await asked({ from: "Bruna", to: "Kira" }, 0);
        expect(shown[2]).toMatchObject({ who: "Kira", pick: { from: "other hand" } });
    });
});

describe("what the player and the master may not learn by a question (ASK-19)", () => {
    it("never names to the page a deck or someone their character does not know", async () => {
        await rpg("write", "Mazzo truccato", "--type", "item", "--set", "deck=small");
        await rpg("cards", "Mazzo truccato", "--moves", '[{"do":"deal","to":"Varro","count":2}]');
        await asked({ deck: "Mazzo truccato", from: "Varro", to: "Kira" }, 0);
        expect(JSON.stringify(shown)).not.toMatch(/truccato|Varro/);
    });

    it("names the deck their character carries", async () => {
        await rpg("move", "Mazzo", "--to", "Kira");
        await asked({ to: "Kira" }, 0);
        expect(shown[0].pick.deck).toBe("Mazzo");
    });

    it("tells the master the cards that left the deck as items, with the move that settles them", async () => {
        await cards({ do: "shuffle" });
        await rpg("write", "Re", "--type", "item", "--set", "card=King", "--set", "deck=[[Mazzo]]");
        expect(await asked({ to: "Kira" }, 0)).toContain("changed their mind");
        expect(await asked({ to: "Kira" }, { cards: [0] })).toContain("Out of the deck: King.");
    });

    it.each([
        ["shuffled back", () => cards({ do: "shuffle", from: "all" })],
        ["of another kind", () => rpg("write", "Mazzo", "--set", "deck=italian")],
        ["of someone renamed", () => rpg("rename", "Kira", "Lena")],
        ["of a deck that is one no more", () => rpg("write", "Mazzo", "--unset", "deck")],
    ])("moves none of the cards %s meanwhile, and says so", async (_what, meanwhile) => {
        await cards({ do: "deal", to: "Kira", count: 2 });
        await expect(asked({ from: "Kira", to: "table" }, { cards: [0] }, {}, meanwhile)).rejects.toThrow("changed while the player chose: nothing moved. Ask again, and stop.");
        expect(readLogFile(folder).filter((entry) => entry.type === "asked")).toEqual([]);
    });
});

describe("what ask refuses before the player sees any card (ASK-19)", () => {
    it.each([
        [{ to: "Kira", up: true }, {}, "A card lies face up on the table, in the discards"],
        [{ to: "Kira", count: 2, most: 3 }, {}, "Give count or most, not both"],
        [{ to: "Kira", count: 7 }, {}, "The player would pick 7 of 6 cards from the deck."],
        [{ from: "Kira", to: "table" }, {}, "The player would pick 1 of 0 cards from Kira's hand."],
        [{ do: "turn", to: "table" }, {}, "turn takes no table in to"],
        [{ from: "deck", to: "table", among: ["King", "Ace"] }, {}, "among names slots of the table, not cards of the deck"],
        [{ do: "turn", from: "table", slot: "1" }, {}, "or in among for the player to pick"],
        [{ to: "cantina" }, {}, "cantina is no place for a card"],
        [{}, {}, "This move takes one place in to."],
        [{ deck: "Kira", to: "Kira" }, {}, "Kira is not a deck of cards"],
        [{ to: "Kira" }, { options: ["Sì", "No"] }, "Give pick without options, square, recipe or toss"],
        [{ to: "Kira" }, { target: ">= 3" }, "a square and cards reach no number"],
        [{ to: "Kira" }, { who: "Varro" }, "Varro is not the player's character"],
    ])("%j %j", async (pick, more, why) => {
        await expect(asked(pick, { cards: [0] }, more)).rejects.toThrow(why);
        expect(shown).toEqual([]);
        // A deck never used stays so.
        expect(readDecks(folder)).toEqual({});
    });

    it("refuses the master's guesses at the player's hand", async () => {
        await cards({ do: "deal", to: "Kira", count: 3 });
        await expect(asked({ from: "Kira", to: "table", among: ["Ace", "Two", "Three"] }, { cards: [1] })).rejects.toThrow("among names slots of the table, not cards of Kira's hand");
    });

    it("reads the pick an app sends as JSON text", async () => {
        await ask.run(ask.input.parse({ question: "Peschi?", pick: '{"deck": "Mazzo", "to": "Kira"}' }), { ...context, page: pagePicking({ cards: [0] }) });
        expect(namesIn("[[Kira]]")).toEqual(["Ace"]);
    });
});
