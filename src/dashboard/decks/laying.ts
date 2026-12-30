// Where the cards of a deck's page lie, in the pixels of its table: the others' hands at the top, the player's at the foot, or the fan the master asks to pick
// from, the table between them, its cards as large as they fit, and at its side the deck with the discards; the piles no one plays with, as the tricks won,
// come out of the edge by who has them, the player's at the foot. Pure: no drawing here.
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

/** A card's place: its centre, its width, how far it is turned, and whether others of its pile cover it whole. */
export interface Spot
{
    x: number;
    y: number;
    width: number;
    turn: number;
    covered?: true;
}

/** What lies on the table besides its cards: the deck's pile, and how many empty places wait for the cards picked. */
export interface Around
{
    pile: boolean;
    empty: number;
}

/** Words of the table, over their middle: whose hand it is, or how many the discards or a pile are. */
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

// The room between things, and that of the words under them.
const gapOf = (phone: boolean): number => (phone ? 10 : 16);
const labelRoom = 20;
// How much of a pile at the edge is on the table.
const pileShown = 0.6;
// How narrow a few cards side by side may be, rather than larger in two lines.
const leastAbreast = 62;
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
    const slots = grouped(table).filter(({ cards }) => !isPiled(cards));
    const piles = grouped(table).filter(({ cards }) => isPiled(cards));
    const edge = layEdges(piles, room, spots);
    labels.push(...edge.labels);
    // A hand alone stays in the middle, clear of the piles in its corner; more hands share what the piles leave.
    const beside = (groups: unknown[], width: number, side: "left" | "right"): Box => ({
        ...box,
        left: box.left + (groups.length === 1 || side === "left" ? width : 0),
        right: box.right - (groups.length === 1 || side === "right" ? width : 0),
    });

    // Alone, the deck stands in the middle, as large as it looks good.
    if (lying.length === 0 && empty === 0) {
        const width = Math.min(room.width / 2.4, (box.bottom - box.top - labelRoom) / cardRatio, 170);
        return { cards: [], ...(pile ? { pile: { x: room.width / 2, y: room.height / 2 - labelRoom / 2, width, turn: 0 } } : {}), empty: [], labels };
    }

    if (others.length > 0) {
        const width = Math.min(room.width / 9, 50);
        const groups = grouped(others);
        const row = beside(groups, edge.top.width, "right");
        layRow(groups, { ...row, bottom: box.top + width * cardRatio }, width, 0.4, 0, spots);
        labels.push(...rowLabels("other", groups, row, box.top + width * cardRatio + labelRoom / 2));
        box.top += Math.max(width * cardRatio + labelRoom + gap, edge.top.height);
    } else {
        box.top += edge.top.height;
    }

    if (own.length > 0) {
        const width = Math.min(room.width / 4.4, (room.height * 0.28) / cardRatio, 118);
        const groups = grouped(own);
        const names = groups.length > 1 ? labelRoom : 0;
        const row = beside(groups, edge.foot.width, "left");
        const tall = layRow(groups, { ...row, bottom: box.bottom - names }, width, 1.06, 2.4, spots);
        labels.push(...(names === 0 ? [] : rowLabels("hand", groups, row, box.bottom - labelRoom / 2)));
        // A card picked rises a little.
        box.bottom -= Math.max(names + tall + width * 0.2 + gap, edge.foot.height);
    } else {
        box.bottom -= edge.foot.height;
    }

    if (fan.length > 0) {
        // Many cards on the table are being read: the fan leaves them the room.
        box.bottom -= layFan(fan, box, room, slots.length > 4 ? 0.24 : 0.36, spots) + gap;
    }

    const side = laySide(discard, pile, box, room, spots);
    labels.push(...side.labels);
    const middle: Box = { ...box, right: box.right - side.width };
    const emptySpots = slots.length === 0 && empty > 0 ? laySlots(Array.from({ length: empty }, () => 1), middle, room).flat() : [];
    laySlots(slots.map(({ cards }) => cards.length), middle, room).forEach((laid, index) => slots[index].cards.forEach((card, at) => spots.set(card, laid[at])));

    return {
        cards: lying.map((card) => spots.get(card) ?? { x: room.width / 2, y: room.height / 2, width: 0, turn: 0 }),
        ...(side.pile === undefined ? {} : { pile: side.pile }),
        empty: emptySpots,
        labels,
    };
}

/** Whether the cards of a slot lie in a pile, at the edge: more than one, all face down, none asked for, as the tricks won. */
export function isPiled(cards: Lying[]): boolean
{
    return cards.length > 1 && cards.every((card) => !card.open && card.touch === undefined);
}

/** Whether a slot has a name of its own to say, not its number alone. */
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
            spots.set(card, { x: middle + off * apart, y: bottom - deepest + Math.abs(off) * turned * 0.6, width, turn: off * turned });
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
        spots.set(card, { x: middle + radius * Math.sin(angle), y: bottom - low - sag + radius * (1 - Math.cos(angle)), width, turn: (angle * 180) / Math.PI });
    });
    return low + sag + tall / 2 + width * 0.28;
}

/** The deck at the side of the table, under the discards; how much of the table's width they take. */
function laySide(discard: Lying[], hasDeck: boolean, { right, top, bottom }: Box, room: Room, spots: Map<Lying, Spot>): { width: number; pile?: Spot; labels: Label[]; }
{
    const many = (discard.length > 0 ? 1 : 0) + (hasDeck ? 1 : 0);

    if (many === 0) {
        return { width: 0, labels: [] };
    }

    const width = Math.max(24, Math.min(room.phone ? 54 : 78, ((bottom - top) / many - labelRoom - 8) / cardRatio));
    const tall = width * cardRatio;
    const each = tall + labelRoom + 8;
    const x = right - width / 2 - pileEdge / 2;
    const first = (top + bottom) / 2 - ((many - 1) * each) / 2 - labelRoom / 2;
    discard.forEach((card) => spots.set(card, { x, y: first, width, turn: 0 }));
    return {
        width: width + pileEdge + gapOf(room.phone),
        ...(hasDeck ? { pile: { x, y: first + (many - 1) * each, width, turn: 0 } } : {}),
        labels: discard.length === 0 ? [] : [{ zone: "discard", group: "", x, y: first + tall / 2 + labelRoom / 2, width: width + 16 }],
    };
}

/** The corner a side's piles take: how wide, and how far it comes in from the edge, words included. */
interface Corner
{
    width: number;
    height: number;
}

/** The piles that come out of the table's edges: the player's own at the foot, from the left; the others' at the top, from the right. */
function layEdges(piles: { group: string; cards: Lying[]; }[], room: Room, spots: Map<Lying, Spot>): { top: Corner; foot: Corner; labels: Label[]; }
{
    const gap = gapOf(room.phone);
    const labels: Label[] = [];

    const lay = (some: typeof piles, isFoot: boolean): Corner => {
        if (some.length === 0) {
            return { width: 0, height: 0 };
        }

        const width = Math.min(room.phone ? 46 : 70, room.width / 3 / some.length - pileEdge);
        const tall = width * cardRatio;
        const shown = tall * pileShown;
        const y = isFoot ? room.height - shown + tall / 2 : shown - tall / 2;
        some.forEach(({ group, cards }, at) => {
            const across = gap + (width + pileEdge) * (at + 0.5);
            const x = isFoot ? across : room.width - across;
            const step = Math.min(1.6, pileEdge / (cards.length - 1));
            cards.forEach((card, index) => spots.set(card, { x: x + (index - (cards.length - 1) / 2) * step, y, width, turn: 0, ...(index < cards.length - 4 ? { covered: true as const } : {}) }));
            labels.push({ zone: "table", group, x, y: isFoot ? room.height - shown - labelRoom / 2 : shown + labelRoom / 2, width: width + pileEdge });
        });
        return { width: some.length * (width + pileEdge) + gap, height: shown + labelRoom + gap / 2 };
    };

    return { top: lay(piles.filter(({ cards }) => cards[0].mine !== true), false), foot: lay(piles.filter(({ cards }) => cards[0].mine === true), true), labels };
}

/** The slots of the table in lines, as large as they fit the box, each one's cards over one another; `slots`, how many cards each has. */
function laySlots(slots: number[], box: Box, room: Room): Spot[][]
{
    const gap = gapOf(room.phone);
    const across = box.right - box.left;
    const stepOf = (count: number, width: number): number => (count < 2 ? 0 : Math.min(width * (count < 4 ? 0.3 : 0.5), (across - width) / (count - 1)));
    const widthOf = (count: number, width: number): number => width + stepOf(count, width) * (count - 1);
    const tallOf = (width: number): number => width * cardRatio + 4;

    const linesOf = (width: number): number[][] => {
        const lines: number[][] = [[]];
        let used = 0;
        slots.forEach((count, index) => {
            const wide = widthOf(count, width);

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
    const abreast = (across - gap * (slots.length - 1)) / slots.reduce((sum, count) => sum + 1 + (count < 2 ? 0 : 0.3 * (count - 1)), 0);
    let width = Math.min(room.phone ? 118 : room.width > 900 ? 190 : 150, across, slots.length < 5 && abreast >= leastAbreast ? abreast : Infinity);

    while (width > 8 && linesOf(width).length * (tallOf(width) + gap) - gap > box.bottom - box.top) {
        width -= 2;
    }

    const lines = evened(linesOf(width), (line) => line.reduce((sum, index) => sum + widthOf(slots[index], width) + gap, -gap) <= across + 0.5);
    const tall = tallOf(width);
    const top = box.top + (box.bottom - box.top - (lines.length * (tall + gap) - gap)) / 2;
    const laid: Spot[][] = [];
    lines.forEach((line, row) => {
        const wide = line.reduce((sum, index) => sum + widthOf(slots[index], width) + gap, -gap);
        // In the middle of the table where the deck at its side lets it.
        let left = Math.max(box.left, Math.min(room.width / 2 - wide / 2, box.right - wide));

        for (const index of line) {
            const own = widthOf(slots[index], width);
            const step = stepOf(slots[index], width);
            const y = top + row * (tall + gap) + (width * cardRatio) / 2;
            laid[index] = Array.from({ length: slots[index] }, (_, at) => ({ x: left + width / 2 + at * step, y, width, turn: 0 }));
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
