// Where the cards of a deck's page lie, in the pixels of its table: the others' hands at the top, the player's at the foot, or the fan the master asks to pick
// from, the table between them, its cards as large as they fit, and the deck with the discards at its side. Pure: no drawing here.
import { lookedGroup, type Lying } from "./lying.ts";

/** How tall a card is for its width, the tarots' and the regional decks' alike. */
export const cardRatio = 5 / 3;

/** The table's box, and whether it is a phone's. */
export interface Room
{
    width: number;
    height: number;
    phone: boolean;
}

/** A card's place: its centre, its width, how far it is turned, whether there is room for its name under it, and whether others of its pile cover it whole. */
export interface Spot
{
    x: number;
    y: number;
    width: number;
    turn: number;
    named: boolean;
    covered?: true;
}

/** What lies on the table besides its cards: the deck's pile, and how many empty places wait for the cards picked. */
export interface Around
{
    pile: boolean;
    empty: number;
}

/** Words of the table: whose hand it is, the discards, or the name of a slot, over their middle. */
export interface Label
{
    zone: "table" | "hand" | "other" | "discard";
    group: string;
    x: number;
    y: number;
    width: number;
}

export interface Layout
{
    cards: Spot[];
    pile?: Spot;
    empty: Spot[];
    labels: Label[];
}

interface Box
{
    left: number;
    top: number;
    right: number;
    bottom: number;
}

// The room between things, and under a card that of a name in two lines, of the words that say it lies upside down, and of a slot's name.
const gapOf = (phone: boolean): number => (phone ? 10 : 16);
const nameRoom = 38;
const reversedRoom = 16;
const slotRoom = 18;
const labelRoom = 20;
// Under this width a card has no name under it: its enlargement and its tip say it.
const leastNamed = 62;
// Under this one a slot of the table does not even say its own.
const leastWords = 30;
// How far the edges of a pile show, whatever it holds.
const pileEdge = 8;

/** Lays the cards, in their order. */
export function layCards(lying: Lying[], { pile, empty }: Around, room: Room): Layout
{
    const gap = gapOf(room.phone);
    const box: Box = { left: gap, top: gap, right: room.width - gap, bottom: room.height - gap };
    const spots = new Map<Lying, Spot>();
    const labels: Label[] = [];
    const inZone = (zone: Lying["zone"]): Lying[] => lying.filter((card) => card.zone === zone);
    const [others, own, fan, table, discard] = [inZone("other"), inZone("hand"), inZone("fan"), inZone("table"), inZone("discard")];
    const slots = grouped(table);

    // Alone, the deck stands in the middle, as large as it looks good.
    if (lying.length === 0 && empty === 0) {
        const width = Math.min(room.width / 2.4, (box.bottom - box.top - labelRoom) / cardRatio, 170);
        return { cards: [], ...(pile ? { pile: { x: room.width / 2, y: room.height / 2 - labelRoom / 2, width, turn: 0, named: true } } : {}), empty: [], labels };
    }

    if (others.length > 0) {
        const width = Math.min(room.width / 9, 50);
        const groups = grouped(others);
        layRow(groups, { ...box, bottom: box.top + width * cardRatio }, width, 0.4, 0, spots);
        labels.push(...rowLabels("other", groups, box, box.top + width * cardRatio + labelRoom / 2));
        box.top += width * cardRatio + labelRoom + gap;
    }

    if (own.length > 0) {
        const width = Math.min(room.width / 4.4, (room.height * 0.28) / cardRatio, 118);
        const groups = grouped(own);
        const names = groups.length > 1 ? labelRoom : 0;
        const tall = layRow(groups, { ...box, bottom: box.bottom - names }, width, 1.06, 2.4, spots);
        labels.push(...(names === 0 ? [] : rowLabels("hand", groups, box, box.bottom - labelRoom / 2)));
        // A card picked rises a little.
        box.bottom -= names + tall + width * 0.2 + gap;
    }

    if (fan.length > 0) {
        // Many cards on the table are being read: the fan leaves them the room.
        box.bottom -= layFan(fan, box, room, slots.length > 4 ? 0.24 : 0.36, spots) + gap;
    }

    const side = pile || discard.length > 0 ? layPile(pile, discard, box, room, spots) : undefined;

    if (side !== undefined && discard.length > 0) {
        const { x, y, width } = spots.get(discard[0]) ?? { x: 0, y: 0, width: 0 };
        labels.push({ zone: "discard", group: "", x, y: y + (width * cardRatio) / 2 + labelRoom / 2, width: width + 16 });
    }

    const middle: Box = side === undefined ? box : { ...box, right: side.left - gap };
    const words = table.some((card) => card.open && card.card.reversed === true) ? nameRoom + reversedRoom : nameRoom;
    const emptySpots = slots.length === 0 && empty > 0 ? laySlots(Array.from({ length: empty }, () => ({ count: 1, isNamed: false, isPile: false })), middle, room, 0).flatMap((slot) => slot.cards) : [];
    laySlots(slots.map(({ group, cards }) => ({ count: cards.length, isNamed: isNamedSlot(group), isPile: isPiled(cards) })), middle, room, words).forEach((laid, index) => {
        const { group, cards } = slots[index];
        cards.forEach((card, at) => spots.set(card, laid.cards[at]));

        if (laid.label !== undefined) {
            labels.push({ zone: "table", group, ...laid.label });
        }
    });

    return {
        cards: lying.map((card) => spots.get(card) ?? { x: room.width / 2, y: room.height / 2, width: 0, turn: 0, named: false }),
        ...(side?.pile === undefined ? {} : { pile: side.pile }),
        empty: emptySpots,
        labels,
    };
}

/** Whether the cards of a slot lie in a pile: more than one, all face down, none asked for, as the tricks won. */
export function isPiled(cards: Lying[]): boolean
{
    return cards.length > 1 && cards.every((card) => !card.open && card.touch === undefined);
}

/** Whether a slot has a name of its own to show, not its number alone. */
export function isNamedSlot(group: string): boolean
{
    return group === lookedGroup || !/^\d*$/.test(group);
}

function grouped(cards: Lying[]): { group: string; cards: Lying[]; }[]
{
    return [...new Set(cards.map((card) => card.group))].map((group) => ({ group, cards: cards.filter((card) => card.group === group) }));
}

/**
 * Hands in a row at the foot of a box, each in its share of the width, its cards over one another as far as they must; bent like a held hand by `bend` degrees a
 * card. How tall the row is, its corners inside the box.
 */
function layRow(groups: { group: string; cards: Lying[]; }[], { left, right, bottom }: Box, width: number, step: number, bend: number, spots: Map<Lying, Spot>): number
{
    const shares = sharesOf(groups, left, right);
    const tall = width * cardRatio;
    const shapes = groups.map(({ cards }) => {
        const outer = (cards.length - 1) / 2;
        const turned = Math.min(bend, 24 / Math.max(cards.length, 1));
        const angle = (outer * turned * Math.PI) / 180;
        // The last cards, turned the most, are the widest and the lowest.
        return { cards, outer, turned, sag: outer * turned * 0.6, across: width * Math.cos(angle) + tall * Math.sin(angle), low: (width * Math.sin(angle) + tall * Math.cos(angle)) / 2 };
    });
    const deepest = Math.max(...shapes.map(({ low, sag }) => low + sag));

    shapes.forEach(({ cards, outer, turned, across }, at) => {
        const { middle, share } = shares[at];
        const most = cards.length < 2 ? 0 : (share - across - (groups.length > 1 ? 10 : 0)) / (cards.length - 1);
        const apart = Math.min(width * step, most);
        cards.forEach((card, index) => {
            const off = index - outer;
            spots.set(card, { x: middle + off * apart, y: bottom - deepest + Math.abs(off) * turned * 0.6, width, turn: off * turned, named: false });
        });
    });
    return deepest + tall / 2;
}

function rowLabels(zone: "hand" | "other", groups: { group: string; cards: Lying[]; }[], { left, right }: Box, y: number): Label[]
{
    return sharesOf(groups, left, right).map(({ middle, share }, at) => ({ zone, group: groups[at].group, x: middle, y, width: share - 8 }));
}

/** The width of each hand of a row, and its middle: alike, but for the one the player picks from, which takes most. */
function sharesOf(groups: { cards: Lying[]; }[], left: number, right: number): { middle: number; share: number; }[]
{
    const weights = groups.map(({ cards }) => (cards.some((card) => card.touch !== undefined) ? 2.4 : 1));
    const one = (right - left) / weights.reduce((sum, weight) => sum + weight, 0);
    let from = left;
    return weights.map((weight) => {
        const share = weight * one;
        from += share;
        return { middle: from - share / 2, share };
    });
}

/** The backs of the deck in a fan at the foot, within the box, each at `most` a share of the table's height; how tall it is, with the room for one that rises. */
function layFan(cards: Lying[], { left, right, bottom }: Box, room: Room, most: number, spots: Map<Lying, Spot>): number
{
    const width = Math.min(room.width / (room.phone ? 4.2 : 4.6), (room.height * most) / cardRatio, 134);
    const tall = width * cardRatio;
    const half = cards.length < 2 ? 0 : ((room.phone ? 22 : 26) * Math.PI) / 180;
    // The last cards turned as they are take more than their width: the corners stay inside.
    const across = width * Math.cos(half) + tall * Math.sin(half);
    const radius = half === 0 ? 0 : (right - left - across) / 2 / Math.sin(half);
    const sag = radius * (1 - Math.cos(half));
    const low = (width * Math.sin(half) + tall * Math.cos(half)) / 2;
    const middle = (left + right) / 2;
    cards.forEach((card, index) => {
        const angle = cards.length < 2 ? 0 : ((index / (cards.length - 1)) * 2 - 1) * half;
        spots.set(card, { x: middle + radius * Math.sin(angle), y: bottom - low - sag + radius * (1 - Math.cos(angle)), width, turn: (angle * 180) / Math.PI, named: false });
    });
    return low + sag + tall / 2 + width * 0.28;
}

/** The deck and the discards at the side of the table, one over the other; where their column begins. */
function layPile(hasPile: boolean, discard: Lying[], { right, top, bottom }: Box, room: Room, spots: Map<Lying, Spot>): { left: number; pile?: Spot; }
{
    const many = (hasPile ? 1 : 0) + (discard.length > 0 ? 1 : 0);
    const width = Math.max(24, Math.min(room.phone ? 54 : 78, ((bottom - top) / many - labelRoom - 8) / cardRatio));
    const each = width * cardRatio + labelRoom + 8;
    const first = (top + bottom) / 2 - ((many - 1) * each) / 2 - labelRoom / 2;
    const spot = (at: number): Spot => ({ x: right - width / 2 - 3, y: first + at * each, width, turn: 0, named: false });
    discard.forEach((card) => spots.set(card, spot(0)));
    return { left: right - width - 6, ...(hasPile ? { pile: spot(many - 1) } : {}) };
}

/** A slot to lay: how many cards, whether its name goes under them, and whether they lie in a pile. */
interface ToLay
{
    count: number;
    isNamed: boolean;
    isPile: boolean;
}

interface Slot
{
    cards: Spot[];
    label?: { x: number; y: number; width: number; };
}

/** The slots of the table in lines, as large as they fit the box, each one's cards over one another, its name and its slot's under them. */
function laySlots(slots: ToLay[], box: Box, room: Room, names: number): Slot[]
{
    const gap = gapOf(room.phone);
    const across = box.right - box.left;
    // Cards crowded to a mark leave no room for words.
    const wordsOf = (width: number): number => (width >= leastWords && slots.some((slot) => slot.isNamed) ? slotRoom : 0);
    const stepOf = ({ count, isPile }: ToLay, width: number): number => (count < 2 ? 0 : isPile ? Math.min(1.6, pileEdge / (count - 1)) : Math.min(width * (count < 4 ? 0.3 : 0.5), (across - width) / (count - 1)));
    const widthOf = (slot: ToLay, width: number): number => width + stepOf(slot, width) * (slot.count - 1);
    const tallOf = (width: number): number => width * cardRatio + (width < leastNamed ? 4 : names) + wordsOf(width);

    const linesOf = (width: number): number[][] => {
        const lines: number[][] = [[]];
        let used = 0;
        slots.forEach((slot, index) => {
            const wide = widthOf(slot, width);

            if (used > 0 && used + gap + wide > across + 0.5) {
                lines.push([]);
                used = 0;
            }

            lines.at(-1)?.push(index);
            used += (used > 0 ? gap : 0) + wide;
        });
        return lines;
    };

    // A few cards side by side, as a hand of tarots is read, rather than larger in two lines.
    const abreast = (across - gap * (slots.length - 1)) / slots.reduce((sum, slot) => sum + 1 + (slot.count < 2 || slot.isPile ? 0 : 0.3 * (slot.count - 1)), 0);
    let width = Math.min(room.phone ? 118 : room.width > 900 ? 190 : 150, across, slots.length < 5 && abreast >= leastNamed ? abreast : Infinity);

    while (width > 8 && linesOf(width).length * (tallOf(width) + gap) - gap > box.bottom - box.top) {
        width -= 2;
    }

    const lines = evened(linesOf(width), (line) => line.reduce((sum, index) => sum + widthOf(slots[index], width) + gap, -gap) <= across + 0.5);
    const tall = tallOf(width);
    const top = box.top + (box.bottom - box.top - (lines.length * (tall + gap) - gap)) / 2;
    const laid: Slot[] = [];
    lines.forEach((line, row) => {
        const wide = line.reduce((sum, index) => sum + widthOf(slots[index], width) + gap, -gap);
        // In the middle of the table where the deck at its side lets it.
        let left = Math.max(box.left, Math.min(room.width / 2 - wide / 2, box.right - wide));

        for (const index of line) {
            const { count, isNamed, isPile } = slots[index];
            const step = stepOf(slots[index], width);
            const y = top + row * (tall + gap) + (width * cardRatio) / 2;
            const own = widthOf(slots[index], width);
            laid[index] = {
                cards: Array.from({ length: count }, (_, at) => ({ x: left + width / 2 + at * step, y, width, turn: 0, named: width >= leastNamed && at === count - 1, ...(isPile && at < count - 4 ? { covered: true as const } : {}) })),
                ...(isNamed && width >= leastWords ? { label: { x: left + own / 2, y: y + (width * cardRatio) / 2 + tall - width * cardRatio - slotRoom / 2, width: own + gap - 4 } } : {}),
            };
            left += own + gap;
        }
    });
    return laid;
}

/** The same cards in as many lines, as even as they can be, where each line still fits: five and five, not nine and one. */
function evened(lines: number[][], fits: (line: number[]) => boolean): number[][]
{
    const all = lines.flat();
    const each = Math.ceil(all.length / lines.length);
    const even = lines.map((_, row) => all.slice(row * each, (row + 1) * each));
    return even.every((line) => line.length > 0 && fits(line)) ? even : lines;
}
