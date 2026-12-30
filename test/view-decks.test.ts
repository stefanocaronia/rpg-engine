// The decks of cards as the player sees them (MECCANICHE, VIEW-16, CRD-5, CRD-8): what the dashboard gets of each, and never what the player has not seen.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { ShownDeck } from "../src/commands/view/decks.ts";
import type { ViewResult } from "../src/commands/view/result.ts";
import { view } from "../src/commands/view/view.ts";
import type { Context } from "../src/core/context.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 5"><rect width="3" height="5"/></svg>';
const kind = "title: Mazzetto\nback: images/back.svg\nreversible: true\ncards:\n  - {name: Ace, value: 1, image: images/ace.svg}\n"
    + ["Two", "Three", "Four", "Knave", "King"].map((name) => `  - {name: ${name}}\n`).join("");

let folder: string;
let context: Context;

async function rpg(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

function cards(moves: object[], ...more: string[]): Promise<string>
{
    return rpg("cards", "Mazzo", "--moves", JSON.stringify(moves), ...more);
}

function decks(): ShownDeck[]
{
    return (view.run({ decks: true }, context) as Extract<ViewResult, { kind: "decks"; }>).decks;
}

function writeKind(text: string): void
{
    mkdirSync(join(folder, "decks", "small", "images"), { recursive: true });
    writeFileSync(join(folder, "decks", "small", "deck.yaml"), text);
    writeFileSync(join(folder, "decks", "small", "images", "ace.svg"), svg);
    writeFileSync(join(folder, "decks", "small", "images", "back.svg"), svg);
}

beforeEach(async () => {
    folder = makeTempFolder();
    // A shuffle leaves the cards in the order of the kind, all upright.
    context = { ...testContext(folder), random: (sides) => sides };
    await rpg("init", "--name", "Prova", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    writeKind(kind);
    await rpg("write", "Kira", "--type", "character", "--set", "role=pc");
    await rpg("write", "Varro", "--type", "character", "--set", "role=npc");
    await rpg("write", "Mazzo", "--type", "item", "--set", "deck=small");
});

afterEach(() => removeFolder(folder));

describe("which decks the player sees (VIEW-16)", () => {
    it("are those their character knows and those played before them, by the kind's name until they know the page", async () => {
        expect(decks()).toEqual([]);
        expect(view.run({}, context)).not.toHaveProperty("decks");
        await cards([{ do: "shuffle" }], "--secret");
        expect(decks()).toEqual([]);
        await cards([{ do: "move", to: "table" }]);
        expect(decks()).toMatchObject([{ name: "Mazzetto" }]);
        expect(decks()[0]).not.toHaveProperty("page");
        expect(view.run({}, context)).toMatchObject({ kind: "overview", decks: true });
        const { id } = decks()[0];
        await rpg("move", "Mazzo", "--to", "Kira");
        expect(decks()).toMatchObject([{ id, name: "Mazzo", page: "Mazzo" }]);
    });

    it("leave out one whose kind does not read", async () => {
        await rpg("move", "Mazzo", "--to", "Kira");
        writeKind("title: Mazzetto\n");
        expect(decks()).toEqual([]);
    });

    it("are given alone, and told in a line in the chat", async () => {
        await cards([{ do: "deal", to: ["Kira", "Varro"], count: 1 }, { do: "move", to: "table", slot: "briscola", up: true }]);
        expect(await rpg("view", "--decks")).toBe("Mazzetto: 3 in the deck; briscola: Three; Kira holds Ace; someone holds 1");
        expect((await runCommandLine(["view", "--decks", "--map"], context)).output).toContain("Give decks alone");
    });
});

describe("what the player sees of a deck (VIEW-16, CRD-5)", () => {
    it("is every card where it lies, by its face only once they have seen it", async () => {
        await cards([{ do: "deal", to: ["Kira", "Varro"], count: 1 }, { do: "move", to: "table", slot: "past", up: true }, { do: "move", to: "table", slot: "past" }, { do: "move", to: "discard", up: false }]);
        const [deck] = decks();
        expect(deck).toMatchObject({
            count: 1,
            looked: [],
            table: [{ slot: "past", cards: [{ title: "Three", slot: "past", up: true }, { slot: "past" }] }],
            hands: [
                { who: "Kira", own: true, cards: [{ title: "Ace", value: 1, picture: expect.stringMatching(/^deck\/small\/images%2Face\.svg\?v=\d+$/) }] },
                { who: "someone", stranger: true, cards: [{}] },
            ],
            discard: [{}],
            back: expect.stringMatching(/^deck\/small\/images%2Fback\.svg\?v=\d+$/),
            reversible: true,
        });
        expect(JSON.stringify({ ...deck, faces: [] })).not.toMatch(/Two|Four|Knave|King|Varro/);
    });

    it("names who holds cards once the character knows them", async () => {
        await rpg("write", "Kira", "--set", "knows=[[Varro]]");
        await cards([{ do: "deal", to: "Varro", count: 2 }]);
        expect(decks()[0].hands).toEqual([{ who: "Varro", cards: [{}, {}] }]);
    });

    it("has the cards they looked at in the deck, and one they looked at face down", async () => {
        await cards([{ do: "shuffle" }, { do: "move", to: "table" }, { do: "look", count: 2, to: "Kira" }, { do: "look", from: "table", to: "Kira" }]);
        expect(decks()[0]).toMatchObject({ count: 5, looked: [{ title: "Two" }, { title: "Three" }], table: [{ cards: [{ title: "Ace", slot: "1" }] }] });
        expect(decks()[0].table[0].cards[0]).not.toHaveProperty("up");
    });

    it("has all its cards to have fun with out of play, but those of a sealed deck", async () => {
        await rpg("move", "Mazzo", "--to", "Kira");
        expect(decks()[0].faces?.map((face) => face.title)).toEqual(["Ace", "Two", "Three", "Four", "Knave", "King"]);
        writeKind(kind.replace("reversible: true", "sealed: true"));
        expect(decks()[0]).not.toHaveProperty("faces");
        expect(decks()[0]).not.toHaveProperty("reversible");
    });

    it("has the cards across under the deck, and the pile of each one, by who won it", async () => {
        await cards([
            { do: "move", to: "bottom", up: true },
            { do: "move", to: "table", up: true, count: 2 },
            { do: "move", from: "table", cards: "1", to: "pile of Kira" },
            { do: "move", from: "table", to: "pile of Kira", up: true },
            { do: "move", to: "pile of Varro" },
        ]);
        expect(decks()[0]).toMatchObject({
            count: 3,
            looked: [],
            across: [{ title: "Ace", up: true }],
            piles: [{ who: "Kira", own: true, cards: [{ title: "Two" }, { title: "Three", up: true }] }, { who: "someone", stranger: true, cards: [{}] }],
        });
        expect(await rpg("view", "--decks")).toBe("Mazzetto: 3 in the deck, across under it Ace; Kira won 2; someone won 1");
    });

    it("has for its back the picture of its own page, before its kind's", async () => {
        await rpg("move", "Mazzo", "--to", "Kira");
        mkdirSync(join(folder, "inbox"), { recursive: true });
        writeFileSync(join(folder, "inbox", "dorso.svg"), svg);
        await rpg("image", "Mazzo", "inbox/dorso.svg");
        expect(decks()[0].back).toMatch(/^Mazzo\.svg\?v=\d+$/);
    });

    it("has its kind's back when only the item it derives from has a picture, as the icon of a game system's deck (CRD-9)", async () => {
        mkdirSync(join(folder, "inbox"), { recursive: true });
        writeFileSync(join(folder, "inbox", "icona.svg"), svg);
        await rpg("write", "Mazzo in vendita", "--type", "item", "--set", "deck=small");
        await rpg("image", "Mazzo in vendita", "inbox/icona.svg");
        await rpg("write", "Mazzo di Kira", "--type", "item", "--set", "item=[[Mazzo in vendita]]");
        await rpg("move", "Mazzo di Kira", "--to", "Kira");
        await rpg("write", "Kira", "--add", "knows=[[Mazzo in vendita]]");
        expect(decks().find((deck) => deck.name === "Mazzo di Kira")?.back).toMatch(/^deck\/small\/images%2Fback\.svg/);
    });
});

describe("what a cheat does in secret (CRD-8)", () => {
    const counts = (): object => {
        const [{ count, hands, table, discard }] = decks();
        return { count, hands: hands.map((hand) => hand.cards.length), table: table.length, discard: discard.length };
    };

    // Kira has the Ace and the Three, Varro the Two and the Four; then he palms the King for the Two.
    beforeEach(async () => {
        await cards([{ do: "deal", to: ["Kira", "Varro"], count: 2 }]);
        await cards([{ do: "move", from: "deck", cards: "King", to: "Varro" }, { do: "move", from: "Varro", cards: "Two", to: "away" }], "--secret");
    });

    it("changes nothing the player sees, and a card swapped plays as one of the hand", async () => {
        expect(counts()).toEqual({ count: 2, hands: [2, 2], table: 0, discard: 0 });
        await cards([{ do: "move", from: "Varro", cards: "King", to: "table", up: true }]);
        expect(decks()[0].table).toEqual([{ slot: "1", cards: [{ title: "King", slot: "1", up: true }] }]);
        expect(counts()).toEqual({ count: 2, hands: [2, 1], table: 1, discard: 0 });
    });

    it("leaves no card behind for the player once all are gathered before them", async () => {
        await cards([{ do: "shuffle", from: "all" }]);
        expect(counts()).toEqual({ count: 6, hands: [], table: 0, discard: 0 });
    });

    it("shows on no face, order nor back of the player's page", async () => {
        await cards([{ do: "move", from: "Kira", cards: "Ace", to: "table", slot: "past", up: true }, { do: "move", to: "table", slot: "present" }, { do: "move", from: "Kira", cards: "Three", to: "discard", up: true }]);
        const before = decks();
        // One turned, one slipped into their hand, the one on top of the discards gone, the table gathered and laid again the other way round.
        await cards([
            { do: "turn", cards: "present" },
            { do: "move", from: "discard", to: "Kira" },
            { do: "move", from: "table", cards: "past", to: "Varro" },
            { do: "move", from: "Varro", cards: "Ace", to: "table", slot: "past", up: true },
        ], "--secret");
        expect(decks()).toEqual(before);
    });

    it("leaves no hand behind of who goes with the scene", async () => {
        await rpg("write", "Goblin", "--type", "creature");
        await rpg("scene", "open", "--title", "Bisca", "--type", "social", "--with", "Kira", "--creatures", "Goblin=1");
        await cards([{ do: "move", from: "Varro", cards: "Four", to: "Goblin 1" }]);
        await cards([{ do: "move", from: "Goblin 1", to: "away" }], "--secret");
        expect(decks()[0].hands).toHaveLength(3);
        await rpg("scene", "close", "--summary", "Finita");
        expect(decks()[0].hands).toHaveLength(2);
    });

    it("gives the back of a deck they do not know by no name of its page", async () => {
        mkdirSync(join(folder, "inbox"), { recursive: true });
        writeFileSync(join(folder, "inbox", "dorso.svg"), svg);
        await rpg("image", "Mazzo", "inbox/dorso.svg");
        expect(decks()[0]).toMatchObject({ name: "Mazzetto", back: expect.stringMatching(/^[0-9a-f]{24}\.svg\?v=\d+$/) });
    });
});
