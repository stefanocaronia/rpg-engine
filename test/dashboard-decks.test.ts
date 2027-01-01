// The decks' page (D-670, ASK-19): which cards lie on its table and which the player may touch, where each goes from one reading to the next, how they are laid
// in the room there is, and the deck out of play. Pure: the drawing is looked at on the page (test/demo/look.ts --cards).
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { CardsAsked, LyingCards, ShownDeck } from "../src/dashboard/data.ts";
import { canPlayAlone, drawn, shuffled, withFun } from "../src/dashboard/decks/fun.ts";
import { cardRatio, isTight, layCards, type Spot } from "../src/dashboard/decks/laying.ts";
import { deckAsked, deckOfQuestion, type Lying, lyingCards, passing, placesPicked } from "../src/dashboard/decks/lying.ts";
import { matched, type Sprite } from "../src/dashboard/decks/sprites.ts";

const deck: ShownDeck = {
    id: "d1",
    name: "Mazzo",
    count: 30,
    looked: [],
    table: [{ slot: "briscola", cards: [{ title: "Tre", up: true }] }, { slot: "1", cards: [{}, {}] }],
    hands: [{ who: "Varro", cards: [{}, {}] }, { who: "Kira", own: true, cards: [{ title: "Asso" }, { title: "Re" }] }],
    across: [{ title: "Sette", up: true }],
    piles: [{ who: "Kira", own: true, cards: [{ title: "Sei", up: true }, { title: "Cinque" }] }],
    discard: [{ title: "Due", up: true }, { title: "Quattro", up: true }],
};

const alone: ShownDeck = { id: "d2", name: "Arcani", count: 3, looked: [], across: [], table: [], hands: [], piles: [], discard: [], faces: [{ title: "Il Sole", count: 1 }, { title: "La Luna", count: 2 }], reversible: true };

function asks(more: Partial<CardsAsked>): CardsAsked
{
    return { id: "d1", deck: "Mazzo", from: "deck", least: 1, most: 1, cards: [{}], ...more };
}

function lies(cards: Lying[]): string[]
{
    return cards.map(({ zone, group, card, open, touch }) => [zone, group, card.title ?? "-", open ? "open" : "shut", touch ?? ""].join(" ").trim());
}

describe("what passes over the table between two readings (CRD-11)", () => {
    const lay = (slot: string): LyingCards => ({ count: 20, looked: [], across: [], table: [{ slot, cards: [{ title: "Tre", up: true }] }], hands: [], piles: [], discard: [] });

    it("is shown once, in order, each deck in its place", () => {
        const after = { ...deck, passed: [lay("a"), lay("b")] };
        expect(passing([alone, deck], [alone, after]).map((decks) => decks.map((one) => one.table[0]?.slot))).toEqual([[undefined, "a"], [undefined, "b"]]);
        expect([passing([alone, after], [alone, after]), passing([alone], [alone, after]), passing([after], [deck])]).toEqual([[], [], []]);
    });
});

describe("the cards on the table of a deck's page", () => {
    it("are those of the slots, the hands, the piles, across under them and the top of the discards, open where the player reads them", () => {
        expect(lies(lyingCards(deck, undefined, 21))).toEqual([
            "across deck Sette open",
            "across 0 Sei open",
            "pile 0 Cinque shut",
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

    it("lie in the player's hand in the deck's order, each with its own place in the question", () => {
        const faces = ["Asso", "Fante", "Re"].map((title) => ({ title, count: 1 }));
        const hand = lyingCards({ ...deck, faces }, asks({ from: "hand", hand: 1, cards: [{ title: "Re" }, {}, { title: "Asso" }, { title: "Fante" }] }), 21);
        expect(lies(hand).filter((line) => line.startsWith("hand"))).toEqual(["hand 1 Asso open 2", "hand 1 Fante open 3", "hand 1 Re open 0", "hand 1 - shut 1"]);
    });

    it("have their place in the question where the master asks for them, whose cards win over the reading", () => {
        const hand = lyingCards(deck, asks({ from: "hand", hand: 1, cards: [{ title: "Asso" }, { title: "Fante" }] }), 21);
        expect(lies(hand).filter((line) => line.startsWith("hand"))).toEqual(["hand 1 Asso open 0", "hand 1 Fante open 1"]);
        const table = lyingCards(deck, asks({ from: "table", cards: [{ slot: "1", at: 1 }, { slot: "nuova", at: 0 }] }), 21);
        expect(lies(table).filter((line) => /\d$/.test(line) && line.startsWith("table"))).toEqual(["table 1 - shut 0", "table nuova - shut 1"]);
        const discards = lyingCards(deck, asks({ from: "discard", cards: [{ title: "Due", up: true }, { title: "Quattro", up: true }] }), 21);
        expect(lies(discards).filter((line) => /\d$/.test(line) && line.includes("open"))).toEqual(["table \0asked Due open 0", "table \0asked Quattro open 1"]);
        const won = lyingCards(deck, asks({ from: "pile", cards: [{ title: "Cinque" }, {}] }), 21);
        expect(lies(won).filter((line) => line.startsWith("table \0asked"))).toEqual(["table \0asked Cinque open 0", "table \0asked - shut 1"]);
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
        const from: Partial<CardsAsked>[] = [{ from: "deck" }, { from: "bottom" }, { from: "hand", hand: 0 }, { from: "other hand", hand: 2 }, { from: "table" }, { from: "discard" }, { from: "pile" }];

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
        const card = fc.record({
            zone: fc.constantFrom("table", "hand", "other", "discard", "fan", "pile", "across"),
            group: fc.constantFrom("0", "1"),
            title: fc.option(fc.constantFrom("A", "B", "C"), { nil: undefined }),
            open: fc.boolean(),
        })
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
                    piles: fc.array(fc.record({ mine: fc.boolean(), many: fc.integer({ min: 0, max: 30 }), across: fc.integer({ min: 0, max: 12 }) }), { maxLength: 4 }),
                    trumps: fc.integer({ min: 0, max: 2 }),
                    discard: fc.boolean(),
                    pile: fc.boolean(),
                    room: fc.constantFrom({ width: 616, height: 690, phone: false }, { width: 616, height: 420, phone: false }, { width: 1100, height: 700, phone: false }, { width: 343, height: 560, phone: true }, {
                        width: 328,
                        height: 380,
                        phone: true,
                    }),
                }),
                ({ slots, others, own, piles, trumps, fan, discard, pile, room }) => {
                    const cards = [
                        ...slots.flatMap((slot, index) => lying("table", `${slot.name}${index}`, slot.many)),
                        ...others.flatMap((many, index) => lying("other", `o${index}`, many)),
                        ...(fan > 0 ? [] : own.flatMap((many, index) => lying("hand", `h${index}`, many))),
                        ...lying("fan", "", fan),
                        ...lying("discard", "", discard ? 1 : 0),
                        ...lying("across", "deck", trumps),
                        ...piles.flatMap(({ mine, many, across }, index) => [...lying("across", `${index}`, across), ...lying("pile", `${index}`, many)].map((card) => ({ ...card, ...(mine && { mine: true as const }) }))),
                    ];
                    const laid = layCards(cards, { pile: pile && fan === 0, empty: 0 }, room);
                    expect(laid.cards).toHaveLength(cards.length);

                    // Those won come out of the edge, with what lies across under them.
                    const isWon = ({ zone, group }: Lying): boolean => zone === "pile" || (zone === "across" && group !== "deck");
                    const played = laid.cards.filter((_, index) => !isWon(cards[index]));

                    for (const spot of [...played, ...(laid.pile === undefined ? [] : [laid.pile])]) {
                        for (const corner of corners(spot)) {
                            expect(corner.x).toBeGreaterThanOrEqual(-1);
                            expect(corner.x).toBeLessThanOrEqual(room.width + 1);
                            expect(corner.y).toBeGreaterThanOrEqual(-1);
                            expect(corner.y).toBeLessThanOrEqual(room.height + 1);
                        }
                    }

                    const boxes = (zone: Lying["zone"]): { x: number; y: number; }[] => cards.flatMap((card, index) => (card.zone === zone ? corners(laid.cards[index]) : []));
                    const table = boxes("table");
                    const won = cards.flatMap((card, index) => (isWon(card) ? [corners(laid.cards[index])] : []));
                    const [top, foot] = [Math.max(0, ...boxes("other").map((at) => at.y)), Math.min(room.height, ...boxes("hand").map((at) => at.y), ...boxes("fan").map((at) => at.y))];
                    const side = Math.min(
                        room.width,
                        ...boxes("discard").map((at) => at.x),
                        ...cards.flatMap((card, index) => (card.zone === "across" && card.group === "deck" ? corners(laid.cards[index]).map((at) => at.x) : [])),
                        ...(laid.pile === undefined || cards.length === 0 ? [] : corners(laid.pile).map((at) => at.x)),
                    );

                    for (const at of table) {
                        expect(at.y).toBeGreaterThanOrEqual(top - 1);
                        expect(at.y).toBeLessThanOrEqual(foot + 1);
                        expect(at.x).toBeLessThanOrEqual(side + 1);
                    }

                    for (const box of won) {
                        const [low, high] = [Math.min(...box.map((at) => at.y)), Math.max(...box.map((at) => at.y))];
                        expect(low < 0 || high > room.height || (low >= 0 && high <= room.height)).toBe(true);
                        expect(table.every((at) => at.y >= high - 1 || at.y <= low + 1)).toBe(true);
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

    it("come out of the edge where someone won them, the player's at the foot, and lie across under what covers them", () => {
        const room = { width: 616, height: 560, phone: false };
        const open = (group: string): Lying => ({ zone: "table", group, card: { title: group }, open: true });
        const around = { pile: true, empty: 0 };
        const theirs = lying("pile", "0", 24);
        const mine = [...lying("across", "1", 1), ...lying("pile", "1", 4)].map((card): Lying => ({ ...card, mine: true }));
        const laid = layCards([open("x"), ...theirs, ...mine, ...lying("across", "deck", 1)], around, room);
        const [their, sweep, own, trump] = [laid.cards[24], laid.cards[25], laid.cards[29], laid.cards[30]];
        expect(laid.cards.slice(1, 25).filter((card) => card.covered === true)).toHaveLength(20);
        // The others' at the top right, the player's at the foot left, less than half of each on the table.
        expect([their.x > room.width * 0.8, their.y < 0, own.x < room.width * 0.2, own.y > room.height]).toEqual([true, true, true, true]);
        expect([Math.abs(sweep.turn), sweep.x > own.x, Math.abs(trump.turn), trump.x < (laid.pile?.x ?? 0), trump.y === laid.pile?.y]).toEqual([90, true, 90, true, true]);
    });

    it("keep a long hand as wide as with no pile, the others' piles in the order of their hands, and a trump that can be read in a low room", () => {
        const phone = { width: 343, height: 560, phone: true };
        const around = { pile: true, empty: 0 };
        const mine = lying("pile", "0", 6).map((card): Lying => ({ ...card, mine: true }));

        const apart = (cards: Lying[]): number => {
            const laid = layCards(cards, around, phone).cards;
            return laid[1].x - laid[0].x;
        };

        expect(apart([...lying("hand", "0", 10), ...mine])).toBeCloseTo(apart(lying("hand", "0", 10)));
        const low = layCards([...lying("pile", "1", 4), ...lying("pile", "2", 4), ...lying("discard", "", 1), ...lying("across", "deck", 1), ...lying("hand", "0", 3), ...lying("other", "1", 3)], around, {
            width: 616,
            height: 400,
            phone: false,
        });
        expect(low.cards[0].x).toBeLessThan(low.cards[4].x);
        expect(low.cards[8].x).toBeGreaterThan(low.pile?.x ?? Infinity);
        expect(low.cards[9].width).toBeGreaterThan(45);
    });

    it("leave a hand its room beside the player's pile, on a phone too", () => {
        const pile = [...lying("across", "0", 1), ...lying("pile", "0", 4)].map((card): Lying => ({ ...card, mine: true }));
        const { cards } = layCards([...lying("hand", "0", 3), ...pile], { pile: true, empty: 0 }, { width: 343, height: 400, phone: true });
        expect(cards[1].x - cards[0].x).toBeGreaterThan(cards[0].width * 0.6);
        expect(cards[0].x - cards[0].width / 2).toBeGreaterThan(cards[3].x);
    });

    it("lie too close for a finger to be sure in a long hand on a phone alone, never among backs, which are all alike", () => {
        const phone = { width: 343, height: 560, phone: true };
        const asked = (zone: Lying["zone"], many: number, title?: string): Lying[] => lying(zone, "0", many).map((card, touch) => ({ ...card, card: title === undefined ? {} : { title }, touch }));
        const tight = (cards: Lying[], room = phone): boolean => isTight(cards, layCards(cards, { pile: true, empty: 0 }, room).cards, room);
        expect([3, 5, 7, 10, 13].map((many) => tight(asked("hand", many, "Asso")))).toEqual([false, false, false, true, true]);
        expect([tight(asked("hand", 13, "Asso"), { width: 616, height: 560, phone: false }), tight(asked("fan", 13)), tight(lying("hand", "0", 13))]).toEqual([false, false, false]);
    });

    it("lie one on the other on the table where all are face down, and spread to be picked from", () => {
        const room = { width: 616, height: 560, phone: false };

        const widthOf = (cards: Lying[]): number => {
            const { cards: spots } = layCards(cards, { pile: true, empty: 0 }, room);
            return spots[23].x - spots[0].x;
        };

        const pot = lying("table", "pot", 24);
        expect(widthOf(pot)).toBeLessThan(12);
        expect(widthOf(pot.map((card, touch) => ({ ...card, touch })))).toBeGreaterThan(300);
    });

    it("lie apart, each whole, when they are few, though the master laid them in one slot: a reading turned one by one", () => {
        const reading = lying("table", "spread", 3).map((card, at) => ({ ...card, open: at === 1 }));

        for (const room of [{ width: 616, height: 560, phone: false }, { width: 343, height: 500, phone: true }]) {
            const { cards } = layCards(reading, { pile: true, empty: 0 }, room);
            expect(cards[1].x - cards[0].x).toBeGreaterThan(cards[0].width);
            expect(cards[2].x - cards[1].x).toBeGreaterThan(cards[1].width);
        }
    });
});

describe("the deck out of play (D-670)", () => {
    it("is the player's to have fun with while all its cards are in it and none is a secret", () => {
        expect(canPlayAlone(alone)).toBe(true);
        expect(canPlayAlone({ ...deck, faces: alone.faces })).toBe(false);
        expect(canPlayAlone({ ...alone, faces: undefined })).toBe(false);
        expect(canPlayAlone({ ...alone, piles: deck.piles })).toBe(false);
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
