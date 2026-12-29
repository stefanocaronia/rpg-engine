// The players' sheets, at the end of the book: a page each, its back blank, to cut out and give when it is time. A document on its paper, without its secrets; a place's map
// with no name on it; a real city's streets. What each is, only the contents say, which the game master reads.
import type { AdventurePrint, PrintEntry } from "../data.ts";
import { Markdown } from "../parts/markdown.tsx";
import { t } from "../text.ts";
import { documentLook } from "../world/known.ts";
import { CitySheet, liesAcross, PlayersMap, type World } from "./maps.tsx";

/** A sheet: its mark, A, B, C…, the page of the adventure it is of, what of it is drawn. */
export interface Sheet
{
    id: string;
    mark: string;
    entry: PrintEntry;
    of: "document" | "map" | "city";
}

/** Every sheet the adventure can give the players, the documents first. */
export function sheetsOf({ chapters }: Pick<AdventurePrint, "chapters">, isCity: (place: string) => boolean): Sheet[]
{
    const entries = chapters.flatMap((chapter) => chapter.entries);
    const sheets = [
        ...entries.filter((entry) => entry.playersText !== undefined && entry.playersText !== "").map((entry) => ({ entry, of: "document" as const })),
        ...entries.filter((entry) => entry.playersMap !== undefined).map((entry) => ({ entry, of: "map" as const })),
        ...entries.filter((entry) => entry.type === "place" && isCity(entry.name)).map((entry) => ({ entry, of: "city" as const })),
    ];
    return sheets.map((sheet, index) => ({ ...sheet, id: `sheet-${index + 1}`, mark: sheetMark(index) }));
}

/** A sheet's mark: the letters of the alphabet, then two at a time. */
export function sheetMark(index: number): string
{
    return (index < 26 ? "" : sheetMark(Math.floor(index / 26) - 1)) + String.fromCharCode(65 + (index % 26));
}

// The page's own words within a sheet are only words: a name there leads nowhere.
const plainWords = { link: (_target: string, words: string): string => words };

/** A blank page before a sheet, so that printed on both sides each has nothing on its back; the `lead`, before the first, only where pages.ts wants it. */
export function BlankPage({ lead }: { lead: boolean; })
{
    return <section class="print-part print-blank" data-section="" data-lead={lead ? "" : undefined} aria-hidden="true" />;
}

export function PlayersSheet({ sheet: { id, mark, entry, of }, world }: { sheet: Sheet; world: World; })
{
    const across = of === "map" && entry.playersMap !== undefined && liesAcross(entry.playersMap);
    const name = t("Sheet {mark}", { mark });
    return (
        <section class={across ? "print-part print-sheet across" : "print-part print-sheet"} id={id} data-section="" aria-label={name}>
            {of === "document" && (
                <div class={`paper look-${documentLook(entry.kind ?? "")}`}>
                    <span class="paper-mark" aria-hidden="true" />
                    <Markdown text={entry.playersText ?? ""} pieces={plainWords} />
                </div>
            )}
            {of === "map" && entry.playersMap !== undefined && <PlayersMap map={entry.playersMap} mark={name} />}
            {of === "city" && <CitySheet world={world} place={entry.name} />}
            <p class="print-sheet-name">{name}</p>
        </section>
    );
}
