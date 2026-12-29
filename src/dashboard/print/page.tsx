// The page that prints the adventure: the bar with the paper and the players' sheets to choose, and under it the book on its sheets of paper, broken as it will
// print. Once it is drawn its maps are made ready for the printer, its columns balanced, its pages counted, their numbers written wherever a name says them.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { AdventurePrint } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { Segmented } from "../parts/segmented.tsx";
import { languageName } from "../settings/languages.ts";
import { useLoadingGone } from "../shell/loading.ts";
import { numberText, pageDirection, pageLocale, t } from "../text.ts";
import { Book, isRealCity } from "./book.tsx";
import { inkMaps } from "./ink.ts";
import type { World } from "./maps.tsx";
import { PageNumbers } from "./names.tsx";
import { balanceColumns, countPages, keepShortEntries, startSheetsInFront, wrapsPages } from "./pages.ts";
import { margins, type PageMargins, pageRules, papers, usualPaper } from "./paper.ts";
import { type Sheet, sheetsOf } from "./sheets.tsx";

// The languages whose script has no italics, as print.css sets them.
const uprightScripts = ["ar", "he", "ja", "zh", "ko", "hi"];

export function PrintPage({ print, world }: { print: AdventurePrint; world: World; })
{
    const [size, setSize] = useState(() => usualPaper(navigator.languages));
    const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
    const [numbers, setNumbers] = useState<ReadonlyMap<string, number>>(new Map());
    const [pages, setPages] = useState<PageMargins[]>([]);
    const [ready, setReady] = useState(false);
    const book = useRef<HTMLDivElement>(null);
    const desk = useRef<HTMLElement>(null);
    const every = useMemo(() => sheetsOf(print, (place) => isRealCity(world, place)), [print, world]);
    const sheets = useMemo(() => every.filter((sheet) => !left.has(sheet.id)), [every, left]);
    // Drawn again only when what it holds changes, never for its numbers, which each number reads by itself: the maps made ready stay as they are.
    const drawn = useMemo(() => <Book print={print} world={world} sheets={sheets} />, [print, world, sheets]);
    const paper = papers[size];
    const scale = useScale(desk, paper.width);
    const wraps = wrapsPages();
    useLoadingGone(ready);

    useEffect(() => {
        let live = true;
        setReady(false);

        const lay = async (laid: HTMLElement): Promise<void> => {
            await drawnWhole(laid);

            if (!live) {
                return;
            }

            inkMaps(laid);
            keepShortEntries(laid, paper);
            balanceColumns(laid, paper);
            startSheetsInFront(laid, paper);
            let counted = countPages(laid, paper, print.title);

            // Each number written may move a word, and the words after it: again until nothing changes.
            for (let turn = 0, before = ""; live && turn < 5 && before !== said(counted.pages); turn++) {
                before = said(counted.pages);
                setNumbers(counted.pages);
                await new Promise((done) => setTimeout(done));
                balanceColumns(laid, paper);
                startSheetsInFront(laid, paper);
                counted = countPages(laid, paper, print.title);
            }

            if (live) {
                const rules = new CSSStyleSheet();
                rules.replaceSync(pageRules(paper, counted.margins, { direction: pageDirection(), italics: !uprightScripts.includes(pageLocale().split("-")[0]), number: numberText }));
                document.adoptedStyleSheets = [rules];
                setPages(counted.margins);
                setReady(true);
            }
        };

        if (book.current !== null) {
            void lay(book.current);
        }

        return () => void (live = false);
    }, [drawn, paper]);

    const measures = {
        "--print-paper-width": `${paper.width}mm`,
        "--print-paper-height": `${paper.height}mm`,
        "--print-width": `${paper.width - margins.side * 2}mm`,
        "--print-height": `${paper.height - margins.top - margins.bottom}mm`,
        "--print-top": `${margins.top}mm`,
        "--print-side": `${margins.side}mm`,
        "--print-bottom": `${margins.bottom}mm`,
        "--print-between": `${margins.between}mm`,
        "--print-scale": String(scale),
        "--print-pages": String(Math.max(pages.length, 1)),
    };
    return (
        <div class="print-app" style={measures}>
            <header class="print-bar">
                <button type="button" class="button gold" aria-disabled={!ready} onClick={() => ready && window.print()}>
                    <Icon name="print" />
                    {t("Print or save as PDF")}
                </button>
                <span class="print-choice">
                    <span id="print-paper">{t("Paper")}</span>
                    <Segmented label="print-paper" options={[{ value: "a4", label: "A4" }, { value: "letter", label: t("US Letter") }]} value={size} onPick={(value) => setSize(value === "letter" ? "letter" : "a4")} />
                </span>
                {every.length > 0 && <SheetsChoice every={every} left={left} onChange={setLeft} />}
                <p class="print-status" role="status">{ready ? pages.length === 1 ? t("1 page") : t("{count} pages", { count: numberText(pages.length) }) : t("Counting the pages…")}</p>
                <p class="print-note">{t("In the browser's print window, take off “Headers and footers”: these pages have their own.")}</p>
                {print.translating !== undefined && (
                    <p class="print-note">{t("The game system's pages are being translated into {language}: they change here as they come.", { language: languageName(print.translating, pageLocale()) ?? print.translating })}</p>
                )}
            </header>
            <main ref={desk} class="print-desk">
                <div class={wraps ? "print-roll" : "print-roll aside"}>
                    {pages.map((page, index) => (
                        <div key={index} class="print-paper" style={{ "--print-at": String(index) }} aria-hidden="true">
                            <span>{page.title}</span>
                            <span>{page.chapters}</span>
                            <span>{page.numbered && numberText(index + 1)}</span>
                        </div>
                    ))}
                    <div ref={book} class="print-book">
                        <PageNumbers.Provider value={numbers}>{drawn}</PageNumbers.Provider>
                    </div>
                </div>
            </main>
        </div>
    );
}

/** The players' sheets, each printed or not. */
function SheetsChoice({ every, left, onChange }: { every: Sheet[]; left: ReadonlySet<string>; onChange(left: ReadonlySet<string>): void; })
{
    const toggle = (id: string): void => onChange(left.has(id) ? new Set([...left].filter((one) => one !== id)) : new Set([...left, id]));
    return (
        <details class="print-sheets">
            <summary class="button">{t("Sheets for the players: {count} of {total}", { count: numberText(every.length - left.size), total: numberText(every.length) })}</summary>
            <ul>
                {every.map((sheet) => (
                    <li key={sheet.id}>
                        <label>
                            <input type="checkbox" checked={!left.has(sheet.id)} onChange={() => toggle(sheet.id)} />
                            <span>
                                {`${sheet.mark} · `}
                                <bdi>{sheet.entry.name}</bdi>
                            </span>
                        </label>
                    </li>
                ))}
            </ul>
        </details>
    );
}

/** How large the sheets are shown: whole, or as wide as the window where it is narrower; they are laid at their own size all the same. */
function useScale(desk: { current: HTMLElement | null; }, width: number): number
{
    const [scale, setScale] = useState(1);

    useEffect(() => {
        const fit = (): void => {
            const room = (desk.current?.clientWidth ?? 0) - 24;
            setScale(room <= 0 ? 1 : Math.min(1, room / ((width * 96) / 25.4)));
        };

        const watch = new ResizeObserver(fit);

        if (desk.current !== null) {
            watch.observe(desk.current);
        }

        fit();
        return () => watch.disconnect();
    }, [width]);

    return scale;
}

/** Waits for the faces and the pictures of the book, which make its pages longer. */
async function drawnWhole(book: HTMLElement): Promise<void>
{
    const pictures = [...book.querySelectorAll("img")].filter((image) => !image.complete).map((image) => new Promise((done) => (image.onload = image.onerror = done)));
    await Promise.all([document.fonts.ready, ...pictures]);
}

function said(pages: ReadonlyMap<string, number>): string
{
    return [...pages.values()].join(" ");
}
