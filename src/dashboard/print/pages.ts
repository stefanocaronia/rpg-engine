// The pages of the book as the browser breaks them. The book is laid on the screen as columns the size of a page's text, one under the other where the browser
// wraps columns into rows, else side by side: broken by the same engine and the same rules as on paper, so where a thing falls here is the page it prints on.
import { margins, type PageMargins, type Paper } from "./paper.ts";

/** Where something is on the pages: which one, from 0, and how far from its top and its reading side, in millimetres. */
interface Placed
{
    page: number;
    top: number;
    bottom: number;
    start: number;
}

/** The book's pages counted: how many, the page of each thing with an id, from 1, and the chapters on each. */
export interface Counted
{
    total: number;
    pages: Map<string, number>;
    margins: PageMargins[];
}

/** Whether this browser wraps columns into rows, so that the pages stand one under the other as they will print. */
export function wrapsPages(): boolean
{
    return CSS.supports("column-wrap: wrap");
}

/** The pages of the book laid in `book`, whose sections name in data-heads what goes over their pages, and none for a cover or a sheet. */
export function countPages(book: HTMLElement, paper: Paper, title: string): Counted
{
    const placed = placing(book, paper);
    const pages = new Map<string, number>();

    for (const element of book.querySelectorAll<HTMLElement>("[id]")) {
        const [first] = element.closest("svg") === null ? placed(element) : [];

        if (first !== undefined) {
            pages.set(element.id, first.page + 1);
        }
    }

    const sections = [...book.querySelectorAll<HTMLElement>("[data-section]")].map((section) => {
        const parts = placed(section);
        return { heads: section.dataset.section ?? "", first: parts[0]?.page ?? 0, last: Math.max(...parts.map((part) => part.page), 0) };
    });
    const total = 1 + Math.max(0, ...sections.map((section) => section.last));
    return {
        total,
        pages,
        margins: Array.from({ length: total }, (_, page) => {
            const heads = sections.filter((section) => section.heads !== "" && section.first <= page && section.last >= page).map((section) => section.heads);
            return { title: heads.length === 0 ? "" : title, chapters: heads.length < 3 ? heads.join(" · ") : `${heads[0]} – ${heads.at(-1)}`, numbered: heads.length > 0 };
        }),
    };
}

// What the columns of a chapter hold, block by block.
const blocks = ".print-entry, .print-block-place, .print-world";
// What is never parted, whose rules the browser forgets where the height is short.
const whole = ".print-entry[data-short], .lm-plan, .print-world, .print-block-head, .print-entry-head, .print-scores, .md-table";
// How much a column's foot moves at each try, in millimetres, and what is worth moving at all.
const footStep = 3;
const worthMoving = 12;
// How tall an entry is at most to stay whole, in millimetres.
const shortEntry = 45;

/** Marks the entries as short as a few lines, which stay whole in a column, their name with their words. */
export function keepShortEntries(book: HTMLElement, paper: Paper): void
{
    const placed = placing(book, paper);

    for (const entry of book.querySelectorAll<HTMLElement>(".print-entry")) {
        if (placed(entry).reduce((height, part) => height + part.bottom - part.top, 0) < shortEntry) {
            entry.dataset.short = "";
        } else {
            delete entry.dataset.short;
        }
    }
}

/**
 * Evens the foot of each chapter whose last page the browser left with one column full and the other almost empty, as it does with some it cannot balance: the
 * chapter is given less height, from half of what it holds there up, until its two columns hold it. The next chapter then starts higher. A break by hand
 * would do it too, but the browser starts what follows one on another page.
 */
export function balanceColumns(book: HTMLElement, paper: Paper): void
{
    const width = paper.width - margins.side * 2;
    const placed = placing(book, paper);

    // One after the other, as each moves the next.
    for (const flow of book.querySelectorAll<HTMLElement>(".print-flow")) {
        flow.style.maxHeight = "";
        const parts = placed(flow);
        const last = parts.at(-1);
        const [first = 0, other = 0] = last === undefined ? [] : columnFeet(flow, placed, last, width);

        if (last === undefined || first - other < worthMoving) {
            continue;
        }

        const before = parts.slice(0, -1).reduce((sum, part) => sum + part.bottom - part.top, 0);

        for (let foot = (first + other) / 2; foot < first - footStep; foot += footStep) {
            flow.style.maxHeight = `${before + foot}mm`;

            // Held when nothing runs into a third column, nor what goes together is cut to fit.
            if (columnFeet(flow, placed, last, width).length < 3 && placed(flow).at(-1)?.page === last.page && [...flow.querySelectorAll(whole)].every((one) => one.getClientRects().length < 2)) {
                break;
            }

            flow.style.maxHeight = "";
        }
    }
}

/**
 * Starts the players' sheets on the front of a leaf, an odd page: the blank page before the first stays only where the book would end on a front. With a blank
 * page before each other, no sheet has anything on its back.
 */
export function startSheetsInFront(book: HTMLElement, paper: Paper): void
{
    const blanks = [...book.querySelectorAll<HTMLElement>(".print-blank")];
    const lead = blanks.find((blank) => blank.dataset.lead !== undefined);
    const first = book.querySelector(".print-sheet");
    // One that led before the author chose other sheets may be hidden still.
    blanks.forEach((blank) => (blank.hidden = blank === lead));

    if (lead !== undefined && first !== null) {
        lead.hidden = isFront((placing(book, paper)(first)[0]?.page ?? 0) + 1);
    }
}

/** Whether a page, from 1, is the front of its leaf: a book printed on both sides has the odd ones there. */
function isFront(page: number): boolean
{
    return page % 2 === 1;
}

/** How far down each column of a chapter's last page goes, from the top the chapter has there. */
function columnFeet(flow: HTMLElement, placed: (element: Element) => Placed[], last: Placed, width: number): number[]
{
    const feet = [0, 0];

    for (const part of [...flow.querySelectorAll(blocks)].flatMap(placed).filter((one) => one.page === last.page)) {
        const column = part.start < width / 2 - 5 ? 0 : part.start < width - 5 ? 1 : 2;
        feet[column] = Math.max(feet[column] ?? 0, part.bottom - last.top);
    }

    return feet;
}

/** How the parts of an element are placed on the pages of the book. */
function placing(book: HTMLElement, paper: Paper): (element: Element) => Placed[]
{
    const box = book.getBoundingClientRect();
    const width = paper.width - margins.side * 2;
    const height = paper.height - margins.top - margins.bottom;
    // Whatever the page's zoom, the book is as wide as a page's text.
    const unit = box.width === 0 ? 1 : box.width / width;
    const wraps = wrapsPages();
    const reversed = getComputedStyle(book).direction === "rtl";
    const [down, along] = [height + margins.top + margins.bottom + margins.between, width + margins.side * 2 + margins.between];
    return (element) =>
        [...element.getClientRects()].map((rect) => {
            const top = (rect.top - box.top) / unit;
            const start = (reversed ? box.right - rect.right : rect.left - box.left) / unit;
            const page = Math.max(0, Math.floor((wraps ? top / down : start / along) + 0.001));
            const over = wraps ? top - page * down : top;
            return { page, top: over, bottom: over + rect.height / unit, start: wraps ? start : start - page * along };
        });
}
