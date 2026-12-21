// How the page draws the values of any game (D-272, D-273): from the kind of each value, never from the names of one game's fields.
import type { Member, SheetCards, SheetGroup, SheetValue, ShownQuest, ShownRoll } from "../data.ts";

/**
 * How a value is drawn: a number on its way from one mark to the next, as the experience toward the next level, with a bar under it (D-284); a counter as pips up
 * to 10, as a bar beyond, as a track centred on zero when it goes below; a list as chips; long text as a paragraph.
 */
export type Widget = "progress" | "pips" | "bar" | "track" | "number" | "list" | "text";

/** How a group is laid out: a few short numbers as tiles, items as a table, anything else as rows. */
export type GroupLayout = "tiles" | "table" | "rows";

// Longer text than this reads as a paragraph, such as a personality trait.
const shortText = 40;

/** The most marks a counter is drawn as: marks up to ten by itself, up to this where the system, or a package's page code, asks for marks. */
export const mostMarks = 20;

/** Up to so many marks are read at a glance: past them their number goes after them, as a bar's. */
export const fewMarks = 5;

// Words longer than this, in characters, have no room on a line beside their label in a narrow card: they go under it there.
const longWords = 20;

// More numbers than this in a group read better as rows, such as the skills.
const mostTiles = 8;

// A label longer than this, in characters, is wider than a tile in its small capitals.
const longLabel = 12;

// The rolls the page shows at first: those of the last half hour (D-302).
const halfHour = 30 * 60 * 1000;

// A number with its progress stays among the numbers, in the system's order.
const widgetOrder: Widget[] = ["number", "bar", "track", "pips", "list", "text"];

export function widgetOf(value: SheetValue): Widget
{
    if (value.progress !== undefined) {
        return "progress";
    }

    const counter = value.counter;

    if (counter?.max !== undefined) {
        // As the system says, where it says: marks up to the most the page draws, a bar past them; else marks for a short one.
        const marks = value.look === "marks" ? counter.max <= mostMarks : value.look === undefined && counter.max <= 10;
        return (counter.min ?? 0) < 0 ? "track" : marks ? "pips" : "bar";
    }

    if (value.items !== undefined || value.always !== undefined) {
        return "list";
    }

    return value.text.length > shortText ? "text" : "number";
}

/**
 * Whether a value on a line is words, not a number: text the system declares, or two words or more where it declares nothing, as a homeland; never what is
 * rolled or counted, nor a number with its unit, as 4.5 m. Words wrap on their line, a number never does; "long" for those that go under their label in a
 * narrow card.
 */
export function lineWords(value: SheetValue): "short" | "long" | undefined
{
    const text = value.text.trim();
    const words = value.kind === "text" || (value.kind === undefined && /\p{L}{2,}\s+\p{L}{2,}/u.test(text));
    return widgetOf(value) !== "number" || value.roll !== undefined || !words || text === "" ? undefined : text.length > longWords ? "long" : "short";
}

/**
 * How a group is laid out, by its values and their labels as the page writes them (`label`, by field): a few short numbers with short labels as tiles, as
 * the abilities; numbers whose labels are mostly long, as skills of several words, as rows, where a label has the card's width.
 */
export function groupLayout(group: SheetGroup, label: (field: string) => string = (field) => field): GroupLayout
{
    if (group.items !== undefined) {
        return "table";
    }

    // A number alone is a row, as the skills of a group of one read as those of the others.
    return group.values.length >= 2 && shortNumbers(group, label) ? "tiles" : "rows";
}

/**
 * Whether a group is a few short numbers: at most so many, each a number, at most one in four of a long label. Words the system declares as text, as the
 * eyes or the hair, are not, even when short: a tile is drawn for a number. A long label or two among short ones, as a proficiency bonus beside the
 * abilities, still lie in tiles; more, and the tile cuts them.
 */
function shortNumbers(group: SheetGroup, label: (field: string) => string): boolean
{
    const numbers = group.values.length >= 1 && group.values.length <= mostTiles && group.values.every((value) => widgetOf(value) === "number" && value.kind !== "text");
    const long = group.values.filter((value) => [...label(value.field)].length > longLabel).length;
    return numbers && long * 4 <= group.values.length;
}

/** The length of the longest word of some labels, in characters: a tile is never narrower than it, so that a label wraps between its words, never inside one. */
export function longestWord(labels: string[]): number
{
    return Math.max(0, ...labels.flatMap((label) => label.split(/\s+/)).map((word) => [...word].length));
}

/**
 * The groups of a sheet as the page lays them out (D-295): in the rail, those the system puts there, in its order, or else those of a few short numbers; the
 * others in the system's order of cards, those it does not name after them as the sheet has them. `labels` writes the fields of a group as the page does.
 */
export function arrangedGroups(groups: SheetGroup[], cards?: SheetCards, labels?: (group: SheetGroup) => (field: string) => string): { rail: SheetGroup[]; others: SheetGroup[]; }
{
    const at = (names: string[], group: SheetGroup): number => names.findIndex((name) => name.toLowerCase() === group.name.toLowerCase());
    const placed = cards !== undefined && cards.rail.length > 0;
    const inRail = (group: SheetGroup): boolean => (placed ? at(cards.rail, group) >= 0 : group.items === undefined && shortNumbers(group, labels?.(group) ?? ((field) => field)));

    const rank = (group: SheetGroup): number => {
        const place = cards === undefined ? -1 : at(cards.order, group);
        return place < 0 ? Number.MAX_SAFE_INTEGER : place;
    };

    const rail = groups.filter(inRail).sort((first, second) => (placed ? at(cards.rail, first) - at(cards.rail, second) : 0));
    const others = groups.filter((group) => !inRail(group)).map((group, index) => ({ group, index }));
    return { rail, others: others.sort((first, second) => rank(first.group) - rank(second.group) || first.index - second.index).map(({ group }) => group) };
}

/** The column of each card, by its height, in its order into the shortest column, the first of the shortest when two are even (D-383). */
export function columnsByHeight(heights: number[], count: number): number[]
{
    const filled = Array.from({ length: Math.max(1, count) }, () => 0);
    return heights.map((height) => {
        const shortest = filled.indexOf(Math.min(...filled));
        filled[shortest] += height;
        return shortest;
    });
}

/**
 * The quests the player follows (D-369), as a video game tracks them: those open of the names this browser kept, in the order they were followed, or of the one
 * name an older page kept; until the player chooses, the main open quest or the only open one; none once they chose none.
 */
export function followedQuests(kept: string | undefined, quests: Pick<ShownQuest, "name" | "status" | "main">[]): string[]
{
    const open = quests.filter((quest) => quest.status === "open");
    const usual = open.find((quest) => quest.main)?.name ?? (open.length === 1 ? open[0].name : undefined);
    const names = kept === undefined ? (usual === undefined ? [] : [usual]) : keptNames(kept);
    return [...new Set(names)].filter((name) => open.some((quest) => quest.name === name));
}

/** The quests followed at the last reading that are done or failed now, in the order they were followed: each told for a moment before it leaves. */
export function endedQuests<Quest extends Pick<ShownQuest, "name" | "status">>(followedBefore: string[], quests: Quest[]): Quest[]
{
    return followedBefore.flatMap((name) => quests.find((quest) => quest.name === name && quest.status !== "open") ?? []);
}

/** What the browser keeps once the player follows a quest or no longer does: the names followed, the new one last, as a list. */
export function keptFollowed(followed: string[], name: string, follow: boolean): string
{
    const others = followed.filter((one) => one !== name);
    return JSON.stringify(follow ? [...others, name] : others);
}

/**
 * The rolls the page shows (D-302): of those read, the ones of the last half hour since the player last cleared the list, and as many older ones as they asked
 * for; how many older ones the page has read, and whether there are more, read or still in the log, unless the list was cleared before them.
 */
export function rollWindow(rolls: ShownRoll[], given: { now: number; cleared: number; older: number; unread: boolean; }): { shown: ShownRoll[]; before: number; more: boolean; }
{
    const since = given.now - halfHour;
    const kept = rolls.filter((roll) => rollTime(roll) >= given.cleared);
    const before = kept.filter((roll) => rollTime(roll) < since);
    const recent = kept.filter((roll) => rollTime(roll) >= since);
    const older = given.older === 0 ? [] : before.slice(-given.older);
    const unread = given.unread && (rolls.length === 0 || rollTime(rolls[0]) >= given.cleared);
    return { shown: [...older, ...recent], before: before.length, more: before.length > older.length || unread };
}

/**
 * A group's values in the order the page shows them: numbers, then counters, then lists, then text, each in the system's order; a group that starts with a
 * list, as a character's roles before what each gives, in the system's order whole.
 */
export function orderedValues(values: SheetValue[]): SheetValue[]
{
    const [first] = values;
    return first !== undefined && widgetOf(first) === "list" ? values : [...values].sort((one, other) => widgetRank(one) - widgetRank(other));
}

/** The counter the party's strip shows for someone: the first of their line with a maximum, such as hit points or health. */
export function stripCounter(member: Member): SheetValue | undefined
{
    return member.counters.find((value) => value.counter?.max !== undefined);
}

/** Where a number is between its two marks, from 0 to 1: full when the marks are one. */
export function progressShare(progress: { value: number; from: number; to: number; }): number
{
    return progress.to > progress.from ? Math.min(1, Math.max(0, (progress.value - progress.from) / (progress.to - progress.from))) : 1;
}

/** Where a value sits on a track from its minimum to its maximum, and where zero is, from 0 to 1. */
export function trackPlaces(counter: { value: number; min?: number; max?: number; }): { zero: number; value: number; }
{
    const min = counter.min ?? 0;
    const span = Math.max(1, (counter.max ?? counter.value) - min);
    const place = (number: number): number => Math.min(1, Math.max(0, (number - min) / span));
    return { zero: place(0), value: place(counter.value) };
}

/** A line of a list of items, as a thing carried. */
export type SheetItem = NonNullable<SheetGroup["items"]>[number];

/**
 * What is carried, what is equipped first (D-581 (6)): each thing equipped at depth 0, in its order, out of the container it is in, so without its `inside`,
 * with what it holds under it at the same depths from it; then the rest as it was. Nothing equipped, all of it is the rest.
 */
export function equippedFirst(items: SheetItem[]): { equipped: SheetItem[]; rest: SheetItem[]; }
{
    const depths = items.map((item) => item.depth ?? 0);
    const taken = new Set<number>();
    const equipped: SheetItem[] = [];

    items.forEach((item, index) => {
        if (taken.has(index) || item.equipped !== true) {
            return;
        }

        // The thing and what it holds: the lines after it deeper than it.
        const top = depths[index];
        let end = index + 1;

        while (end < items.length && depths[end] > top) {
            end++;
        }

        for (let line = index; line < end; line++) {
            taken.add(line);
            equipped.push(movedLine(items[line], depths[line] - top, line === index));
        }
    });

    return { equipped, rest: items.filter((_, index) => !taken.has(index)) };
}

/**
 * A group as its card shows it: where the things carried show what is equipped under their own heading, the list of what is equipped leaves those things
 * out, so the card says them once; the list goes when nothing is left of it.
 */
export function withoutEquippedTwice(group: SheetGroup): SheetGroup
{
    const shown = new Set((group.items ?? []).filter((item) => item.equipped === true).map((item) => plainName(item.item)));

    if (shown.size === 0) {
        return group;
    }

    const values = group.values.flatMap((value) => {
        if (value.field !== "equipped" || value.items === undefined) {
            return [value];
        }

        const rest = value.items.filter((item) => !shown.has(plainName(item)));
        return rest.length === 0 ? [] : [{ ...value, items: rest, text: rest.join(", ") }];
    });
    return { ...group, values };
}

/** A thing's name to compare: without the brackets of a link, in any case. */
function plainName(name: string): string
{
    return name.trim().replace(/^\[\[(.*)\]\]$/, "$1").toLowerCase();
}

/** A line moved to the head of its list: at its depth there, out of its container when it is the thing moved. */
function movedLine(item: SheetItem, depth: number, head: boolean): SheetItem
{
    const moved = { ...item };
    delete moved.depth;

    if (head) {
        delete moved.inside;
    }

    return depth === 0 ? moved : { ...moved, depth };
}

function widgetRank(value: SheetValue): number
{
    const widget = widgetOf(value);
    return widgetOrder.indexOf(widget === "progress" ? "number" : widget);
}

/** When a roll was made, in milliseconds; 0 for a time that cannot be read. */
function rollTime(roll: ShownRoll): number
{
    const time = Date.parse(roll.at);
    return Number.isNaN(time) ? 0 : time;
}

/** The names a browser kept: a list, or the one name an older page kept, or none. */
function keptNames(kept: string): string[]
{
    if (kept === "") {
        return [];
    }

    try {
        const read: unknown = JSON.parse(kept);

        if (Array.isArray(read) && read.every((name) => typeof name === "string")) {
            return read;
        }
    } catch {
        // One name, as an older page kept it.
    }

    return [kept];
}
