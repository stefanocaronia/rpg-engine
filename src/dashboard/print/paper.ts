// The sheets a print is laid on, and the rules of the printed page: its size, its margins, and in them the title, the chapters and the number of each page.
// A browser that prints counts its pages but cannot say what is on them: the words of each page's head are given as the marks of a counter, one a page.

/** A size of paper, in millimetres; `size` as a style sheet names it. */
export interface Paper
{
    size: "A4" | "letter";
    width: number;
    height: number;
}

export const papers: Record<"a4" | "letter", Paper> = {
    a4: { size: "A4", width: 210, height: 297 },
    letter: { size: "letter", width: 215.9, height: 279.4 },
};

/** The page's margins, and on the screen the room between a page and the next, in millimetres. */
export const margins = { top: 21, side: 17, bottom: 19, between: 8 };

/** What a page has in its margins: the adventure's title and its chapters over it, its number under it; a cover or a players' sheet, nothing. */
export interface PageMargins
{
    title: string;
    chapters: string;
    numbered: boolean;
}

// The countries that print on letter paper; the others on A4.
const letterCountries = ["US", "CA", "MX", "PH", "CL", "CO", "VE", "GT", "CR", "PA", "DO", "PR"];

/** The paper of the reader's country, the first the browser's languages name. */
export function usualPaper(languages: readonly string[]): "a4" | "letter"
{
    const country = languages.find((language) => language.includes("-"))?.split("-").at(-1)?.toUpperCase();
    return country !== undefined && letterCountries.includes(country) ? "letter" : "a4";
}

/**
 * The rules of the printed page: its size and margins, and what each page has in them, `pages` from the first. The title leads and
 * the chapters follow, as the page reads; `italics`, where its script has them; `number`, a page's number in its language.
 */
export function pageRules(paper: Paper, pages: PageMargins[], { direction, italics, number }: { direction: "ltr" | "rtl"; italics: boolean; number(page: number): string; }): string
{
    const [leading, trailing] = direction === "rtl" ? ["right", "left"] : ["left", "right"];
    const head = `font: ${italics ? "italic " : ""}8.5pt ${bookFace}; color: #5a554d; vertical-align: bottom; padding-bottom: 4mm;`;
    // A counter needs a mark at least.
    const marks = (words: string[]): string => (words.length === 0 ? '""' : words.map(quoted).join(" "));
    const style = (name: string, words: string[]): string => `@counter-style ${name} { system: fixed; symbols: ${marks(words)}; suffix: ""; }`;
    return [
        style("print-title", pages.map((page) => page.title)),
        style("print-chapters", pages.map((page) => page.chapters)),
        style("print-number", pages.map((page, index) => (page.numbered ? number(index + 1) : ""))),
        `@page { size: ${paper.size}; margin: ${margins.top}mm ${margins.side}mm ${margins.bottom}mm;`,
        `@top-${leading} { content: counter(page, print-title); ${head} }`,
        `@top-${trailing} { content: counter(page, print-chapters); ${head} }`,
        `@bottom-center { content: counter(page, print-number); font: 9pt ${bookFace}; color: #1d1a16; } }`,
    ].join("\n");
}

// The face of the page's margins, which read none of the page's own names for its faces.
const bookFace = '"Palatino Linotype", Palatino, Georgia, serif';

/** Words as a style sheet's string. */
function quoted(words: string): string
{
    return `"${words.replace(/[\\"]/g, "\\$&").replace(/\s+/g, " ")}"`;
}
