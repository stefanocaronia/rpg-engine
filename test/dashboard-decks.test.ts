// The decks' page (D-670, ASK-19): which cards lie on its table and which the player may touch, where each goes from one reading to the next, how they are laid
// in the room there is, and the deck out of play. Pure: the drawing is looked at on the page (test/demo/look.ts --cards).
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { CardsAsked, ShownDeck } from "../src/dashboard/data.ts";
import { canPlayAlone, drawn, shuffled, withFun } from "../src/dashboard/decks/fun.ts";
import { cardRatio, isPiled, layCards, type Spot } from "../src/dashboard/decks/laying.ts";
import { deckAsked, deckOfQuestion, type Lying, lyingCards, placesPicked } from "../src/dashboard/decks/lying.ts";
import { matched, type Sprite } from "../src/dashboard/decks/sprites.ts";

const deck: ShownDeck = {
    id: "d1",
    name: "Mazzo",
    count: 30,
    looked: [],
    table: [{ slot: "briscola", cards: [{ title: "Tre", up: true }] }, { slot: "1", cards: [{}, {}] }],
    hands: [{ who: "Varro", cards: [{}, {}] }, { who: "Kira", own: true, cards: [{ title: "Asso" }, { title: "Re" }] }],
    discard: [{ title: "Due", up: true }, { title: "Quattro", up: true }],
};

const alone: ShownDeck = { id: "d2", name: "Arcani", count: 3, looked: [], table: [], hands: [], discard: [], faces: [{ title: "Il Sole", count: 1 }, { title: "La Luna", count: 2 }], reversible: true };

function asks(more: Partial<CardsAsked>): CardsAsked
{
    return { id: "d1", deck: "Mazzo", from: "deck", least: 1, most: 1, cards: [{}], ...more };
}

function lies(cards: Lying[]): string[]
{
    return cards.map(({ zone, group, card, open, touch }) => [zone, group, card.title ?? "-", open ? "open" : "shut", touch ?? ""].join(" ").trim());
}

describe("the cards on the table of a deck's page", () => {
    it("are those of the slots, the hands and the top of the discards, open where the player reads them", () => {
        expect(lies(lyingCards(deck, undefined, 21))).toEqual([
            "table briscola Tre open",
            "table 1 - shut",
            "table 1 - shut",
            "other 0 - shut",
            "other 0 - shut",
            "hand 1 Asso open",
            "hand 1 Re open",
            "discard  Due open",
        ]);
    });

    it("have their place in the question where the master asks for them, whose cards win over the reading", () => {
        const hand = lyingCards(deck, asks({ from: "hand", hand: 1, cards: [{ title: "Asso" }, { title: "Fante" }] }), 21);
        expect(lies(hand).filter((line) => line.startsWith("hand"))).toEqual(["hand 1 Asso open 0", "hand 1 Fante open 1"]);
        const table = lyingCards(deck, asks({ from: "table", cards: [{ slot: "1", at: 1 }, { slot: "nuova", at: 0 }] }), 21);
        expect(lies(table).filter((line) => /\d$/.test(line) && line.startsWith("table"))).toEqual(["table 1 - shut 0", "table nuova - shut 1"]);
        const discards = lyingCards(deck, asks({ from: "discard", cards: [{ title: "Due", up: true }, { title: "Quattro", up: true }] }), 21);
        expect(lies(discards).filter((line) => line.includes("discard"))).toEqual(["table discard Due open 0", "table discard Quattro open 1"]);
    });

    it("are a fan of the deck's backs when the master asks from it, the deck itself for who holds cards already", () => {
        const pick = asks({ id: "d2", least: 3, most: 3, cards: [{}, {}, {}] });
        expect([deckAsked(alone, pick), deckAsked(deck, pick), deckAsked(deck, undefined)]).toEqual(["fan", "pile", undefined]);
        expect(lyingCards({ ...alone, count: 78 }, pick, 21).filter((card) => card.zone === "fan")).toHaveLength(21);
        expect(lyingCards(alone, pick, 21).filter((card) => card.zone === "fan")).toHaveLength(3);
        // Of the deck the player only says how many: the places are the first ones, whichever backs they touched.
        expect(placesPicked(pick, [17, 4, 9])).toEqual([0, 1, 2]);
        expect(placesPicked(asks({ from: "hand" }), [4, 1])).toEqual([4, 1]);
    });

    it("can be answered from the question alone, whatever it asks, before the deck is read", () => {
        const from: Partial<CardsAsked>[] = [{ from: "deck" }, { from: "bottom" }, { from: "hand", hand: 0 }, { from: "other hand", hand: 2 }, { from: "table" }, { from: "discard" }];

        for (const place of from) {
            const pick = asks({ ...place, cards: [{ slot: "x", at: 0 }, { slot: "x", at: 1 }], most: 2 });
            const places = lyingCards(deckOfQuestion(pick), pick, 21).flatMap(({ touch }) => (touch === undefined ? [] : [touch]));
            expect(places, place.from).toEqual([0, 1]);
        }
    });
});

describe("a card from one reading of the deck to the next", () => {
    const back = (zone: Lying["zone"], group = ""): Lying => ({ zone, group, card: {}, open: false });
    const face = (zone: Lying["zone"], title: string, group = ""): Lying => ({ zone, group, card: { title }, open: true });
    const first = (cards: Lying[]): Sprite[] => matched([], cards, 1);
    const keys = (sprites: Sprite[]): [number, number][] => sprites.map(({ key, nth }) => [key, nth]);

    it("stays the one it was where it lies, and comes from the deck when no other can be it", () => {
        const before = first([face("table", "Tre", "1"), back("other", "0")]);
        expect(keys(matched(before, [face("table", "Tre", "1"), back("other", "0"), face("table", "Re", "2")], 3))).toEqual([[1, 0], [2, 0], [3, 1]]);
        expect(matched(before, [face("table", "Re", "2")], 3).map((sprite) => sprite.isNew)).toEqual([false]);
    });

    it("goes from the hand it was in, by its name or as one back less", () => {
        const mine = first([face("hand", "Asso", "0"), face("hand", "Re", "0")]);
        expect(keys(matched(mine, [face("table", "Re", "1"), face("hand", "Asso", "0")], 3))).toEqual([[2, 1], [1, 0]]);
        const theirs = first([back("other", "0"), back("other", "0")]);
        expect(keys(matched(theirs, [face("table", "Fante", "1"), back("other", "0")], 3))).toEqual([[2, 1], [1, 0]]);
    });

    it("turns where it lies, and waits its turn after those before it", () => {
        const before = first([back("table", "1"), back("table", "2"), back("table", "3")]);
        expect(keys(matched(before, [face("table", "Tre", "1"), back("table", "2"), face("table", "Re", "3")], 4))).toEqual([[1, 1], [2, 0], [3, 2]]);
    });

    it("keeps a key for one card alone, whatever comes and goes", async () => {
        const card = fc.record({ zone: fc.constantFrom("table", "hand", "other", "discard", "fan"), group: fc.constantFrom("0", "1"), title: fc.option(fc.constantFrom("A", "B", "C"), { nil: undefined }), open: fc.boolean() })
            .map(({ zone, group, title, open }): Lying => ({ zone: zone as Lying["zone"], group, card: title === undefined ? {} : { title }, open }));

        await fc.assert(fc.property(fc.array(fc.array(card, { maxLength: 8 }), { maxLength: 6 }), (readings) => {
            let sprites: Sprite[] = [];
            let next = 1;

            for (const reading of readings) {
                sprites = matched(sprites, reading, next);
                next = Math.max(next, ...sprites.map((sprite) => sprite.key + 1));
                expect(sprites.map((sprite) => sprite.lying)).toEqual(reading);
                expect(new Set(sprites.map((sprite) => sprite.key)).size).toBe(sprites.length);
            }
        }));
    });
});

describe("the cards laid in the room there is", () => {
    const corners = ({ x, y, width, turn }: Spot): { x: number; y: number; }[] => {
        const angle = (turn * Math.PI) / 180;
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([right, down]) => {
            const [across, tall] = [(right * width) / 2, (down * width * cardRatio) / 2];
            return { x: x + across * Math.cos(angle) - tall * Math.sin(angle), y: y + across * Math.sin(angle) + tall * Math.cos(angle) };
        });
    };

    const lying = (zone: Lying["zone"], group: string, many: number): Lying[] => Array.from({ length: many }, () => ({ zone, group, card: {}, open: group.endsWith("0") }));

    it("are all inside it, those of the table clear of the hands, the fan and the deck, on a computer and on a phone", async () => {
        await fc.assert(
            fc.property(
                fc.record({
                    slots: fc.array(fc.record({ name: fc.constantFrom("", "past", "trump"), many: fc.integer({ min: 1, max: 8 }) }), { maxLength: 12 }),
                    others: fc.array(fc.integer({ min: 1, max: 10 }), { maxLength: 4 }),
                    own: fc.array(fc.integer({ min: 1, max: 12 }), { maxLength: 2 }),
                    fan: fc.constantFrom(0, 0, 1, 13, 21),
                    discard: fc.boolean(),
                    pile: fc.boolean(),
                    room: fc.constantFrom({ width: 616, height: 690, phone: false }, { width: 616, height: 420, phone: false }, { width: 1100, height: 700, phone: false }, { width: 343, height: 560, phone: true }, {
                        width: 328,
                        height: 380,
                        phone: true,
                    }),
                }),
                ({ slots, others, own, fan, discard, pile, room }) => {
                    const cards = [
                        ...slots.flatMap((slot, index) => lying("table", `${slot.name}${index}`, slot.many)),
                        ...others.flatMap((many, index) => lying("other", `o${index}`, many)),
                        ...(fan > 0 ? [] : own.flatMap((many, index) => lying("hand", `h${index}`, many))),
                        ...lying("fan", "", fan),
                        ...lying("discard", "", discard ? 1 : 0),
                    ];
                    const laid = layCards(cards, { pile: pile && fan === 0, empty: 0 }, room);
                    expect(laid.cards).toHaveLength(cards.length);

                    const isPile = (card: Lying): boolean => isPiled(cards.filter((other) => other.zone === card.zone && other.group === card.group));
                    const played = laid.cards.filter((_, index) => !isPile(cards[index]));

                    for (const spot of [...played, ...(laid.pile === undefined ? [] : [laid.pile])]) {
                        for (const corner of corners(spot)) {
                            expect(corner.x).toBeGreaterThanOrEqual(-1);
                            expect(corner.x).toBeLessThanOrEqual(room.width + 1);
                            expect(corner.y).toBeGreaterThanOrEqual(-1);
                            expect(corner.y).toBeLessThanOrEqual(room.height + 1);
                        }
                    }

                    const boxes = (zone: Lying["zone"]): { x: number; y: number; }[] => cards.flatMap((card, index) => (card.zone === zone ? corners(laid.cards[index]) : []));
                    const table = cards.flatMap((card, index) => (card.zone === "table" && !isPile(card) ? corners(laid.cards[index]) : []));
                    const [top, foot] = [Math.max(0, ...boxes("other").map((at) => at.y)), Math.min(room.height, ...boxes("hand").map((at) => at.y), ...boxes("fan").map((at) => at.y))];
                    const side = Math.min(room.width, ...boxes("discard").map((at) => at.x), ...(laid.pile === undefined || cards.length === 0 ? [] : corners(laid.pile).map((at) => at.x)));

                    for (const at of table) {
                        expect(at.y).toBeGreaterThanOrEqual(top - 1);
                        expect(at.y).toBeLessThanOrEqual(foot + 1);
                        expect(at.x).toBeLessThanOrEqual(side + 1);
                    }
                },
            ),
            { numRuns: 500 },
        );
    });

    it("are as large as they fit, the deck alone in the middle, with places for those the player picks", () => {
        const room = { width: 616, height: 690, phone: false };
        expect(layCards([], { pile: true, empty: 0 }, room).pile).toMatchObject({ x: 308, width: 170 });
        const three = layCards([..."123"].flatMap((slot) => lying("table", slot, 1)), { pile: true, empty: 0 }, room);
        expect(three.cards[0].width).toBeGreaterThan(140);
        const ten = layCards([..."1234567890"].flatMap((slot) => lying("table", slot, 1)), { pile: true, empty: 0 }, room);
        expect(ten.cards[0].width).toBeLessThan(three.cards[0].width);
        expect(ten.cards[0].width).toBeGreaterThan(75);
        expect(layCards(lying("fan", "", 21), { pile: false, empty: 3 }, room).empty).toHaveLength(3);
    });

    it("come out of the edge in a pile where they are face down and none is asked for, as the tricks won, the player's at the foot", () => {
        const room = { width: 616, height: 560, phone: false };
        const open = (group: string): Lying => ({ zone: "table", group, card: { title: group }, open: true });
        const tricks = lying("table", "prese di Varro", 24);
        const mine = lying("table", "prese di Kira", 4).map((card): Lying => ({ ...card, mine: true }));
        const around = { pile: true, empty: 0 };
        const { cards } = layCards([open("briscola"), ...tricks, ...mine, open("presa")], around, room);
        const [theirs, own] = [cards[24], cards[28]];
        expect(cards.slice(1, 25).filter((card) => card.covered === true)).toHaveLength(20);
        // The others' at the top right, the player's at the foot left, more than half on the table; the middle is of the cards in play.
        expect([theirs.x > room.width * 0.8, theirs.y > 0, theirs.y < theirs.width]).toEqual([true, true, true]);
        expect([own.x < room.width * 0.2, own.y < room.height, own.y > room.height - own.width]).toEqual([true, true, true]);
        const alone = layCards([open("briscola"), open("presa")], around, room);
        expect(cards[0].width).toBeGreaterThan(alone.cards[0].width - 1);
        // To pick from them, they are spread.
        const asked = layCards(tricks.map((card, touch) => ({ ...card, touch })), { pile: true, empty: 0 }, room);
        expect(asked.cards[23].x - asked.cards[0].x).toBeGreaterThan(300);
    });
});

describe("the deck out of play (D-670)", () => {
    it("is the player's to have fun with while all its cards are in it and none is a secret", () => {
        expect(canPlayAlone(alone)).toBe(true);
        expect(canPlayAlone({ ...deck, faces: alone.faces })).toBe(false);
        expect(canPlayAlone({ ...alone, faces: undefined })).toBe(false);
    });

    it("gives every card once, some upside down only where they come so, and never more than there are", () => {
        let fun = shuffled(alone, () => 0.4);
        expect(fun.left).toHaveLength(3);
        expect(fun.left.every((card) => card.reversed)).toBe(true);
        expect(shuffled({ ...alone, reversible: undefined }, () => 0.4).left.some((card) => card.reversed)).toBe(false);

        for (let times = 0; times < 5; times++) {
            fun = drawn(fun);
        }

        expect(fun.left).toEqual([]);
        expect(fun.drawn.map((card) => card.title).sort()).toEqual(["Il Sole", "La Luna", "La Luna"]);
        expect(withFun(alone, fun)).toMatchObject({ count: 0, table: [{ slot: "1", cards: [{ up: true }] }, { slot: "2" }, { slot: "3" }] });
        expect(alone.table).toEqual([]);
    });
});
