// A page of the adventure in the book, whatever it is: its name, what it is, the lines of its own data, its numbers or the page they are on, its text with its
// secrets and its map; and a page of the game system, once for all who use it.
import type { ComponentChildren } from "preact";
import { useContext } from "preact/hooks";
import { typeLabel } from "../adventure/gaps.ts";
import { pictureAddress } from "../api.ts";
import type { PrintEntry, PrintUsed, SheetGroup } from "../data.ts";
import { byDateLabel } from "../parts/game-words.ts";
import { fieldLabel, phraseLabel, shownText } from "../parts/labels.ts";
import { placeKindLabel } from "../parts/map-symbols.ts";
import type { TextPieces } from "../parts/markdown.tsx";
import { capitalized, isolated, listText, numberText, t } from "../text.ts";
import { documentLabel } from "../world/lore.tsx";
import { wayLabel } from "../world/map/key.tsx";
import { MasterMap, TownMap, type World } from "./maps.tsx";
import { BookText, Fact, Names, nameWords, PageNumber, usePieces } from "./names.tsx";
import { Numbers, valueWords } from "./numbers.tsx";
import type { Sheet } from "./sheets.tsx";

/** An entry of a chapter; `sheets`, those for the players printed of it. */
export function Entry({ id, entry, sheets, world }: { id: string; entry: PrintEntry; sheets: Sheet[]; world: World; })
{
    const { map } = entry;
    const mapSheet = sheets.find((sheet) => sheet.of === "map");
    const paper = sheets.find((sheet) => sheet.of === "document");
    const pieces = usePieces(entry.name, map === undefined ? undefined : () => <MasterMap map={map} place={entry.name} sheet={mapSheet} />);
    const text = <BookText text={entry.text} pieces={pieces} />;
    return (
        <article class={isTold(entry) ? "print-entry told" : "print-entry"} id={id}>
            <header class="print-entry-head">
                <h3>
                    <bdi>{entry.name}</bdi>
                </h3>
                <Kind entry={entry} />
            </header>
            {entry.picture !== undefined && <img class={entry.picture.file.endsWith(".svg") ? "print-picture sign" : "print-picture"} src={pictureAddress(entry.picture)} alt="" />}
            <Facts entry={entry} pieces={pieces} />
            {paper !== undefined && (
                <p class="print-fact">
                    <b>{t("For the players")}</b> {t("Sheet {mark}", { mark: paper.mark })} <PageNumber to={paper.id} />
                </p>
            )}
            {entry.type === "place" && <TownMap world={world} place={entry.name} />}
            {entry.numbers !== undefined && <OwnNumbers sheet={entry.numbers} />}
            {entry.playersText === undefined ? text : <div class="print-document">{text}</div>}
        </article>
    );
}

/**
 * Whether an entry opens with what the characters see on meeting it, which print.css marks down to its first heading, box or map: a place, a road, someone or
 * something. Past there an adventure may keep what only its master reads, as it does in its opening, its quests and its events; a document has its sheet.
 */
export function isTold({ type, stops, playersText }: PrintEntry): boolean
{
    return stops !== undefined || playersText === undefined && ["place", "character", "faction", "creature", "item"].includes(type ?? "");
}

/** What an entry is, in the line under its name: its kind, the place that holds it, whether the adventure starts there, by when. */
function Kind({ entry }: { entry: PrintEntry; })
{
    const names = useContext(Names);
    const holder = entry.within === undefined ? undefined : names.of(entry.within);
    const parts: ComponentChildren[] = [
        kindWords(entry),
        entry.within === undefined ? undefined : (
            <>
                {t("in {place}", { place: isolated(entry.within) })}
                {holder !== undefined && (
                    <>
                        {" "}
                        <PageNumber to={holder} />
                    </>
                )}
            </>
        ),
        entry.start === true ? t("It starts here") : undefined,
        entry.main === true ? t("Main") : undefined,
        entry.deadline === undefined ? undefined : byDateLabel(entry.deadline),
    ].filter((part) => part !== undefined);
    return parts.length === 0 ? null : <p class="print-kind">{parts.map((part, index) => <span key={index}>{index > 0 && " · "}{part}</span>)}</p>;
}

/** What an entry is, in a word, where its chapter does not say it already. */
function kindWords({ type, kind, stops }: PrintEntry): string | undefined
{
    if (stops !== undefined) {
        return wayLabel(kind ?? "");
    }

    if (type === "place") {
        return capitalized(placeKindLabel(kind) ?? "") || undefined;
    }

    if (kind !== undefined) {
        return documentLabel(kind);
    }

    return type === undefined || ["character", "creature", "item", "event", "quest"].includes(type) ? undefined : typeLabel(type);
}

/** The lines of an entry's own data, each once it has something to say. */
function Facts({ entry, pieces }: { entry: PrintEntry; pieces: TextPieces; })
{
    const names = useContext(Names);
    const { clock, coins, fighters, more, numbersOf, start, stops, type, voice } = entry;
    const one = (value: string | undefined): string[] | undefined => (value === undefined ? undefined : [value]);
    // Each coin by its name in the page's language.
    const purse = coins?.replace(/(\d+) (\S+)/g, (_, count, coin) => `${numberText(Number(count))} ${shownText(coin)}`);
    const held = [...(entry.holds ?? []), ...(purse === undefined ? [] : [purse])];
    return (
        <>
            {voice !== undefined && (
                <p class="print-fact print-voice">
                    <b>{t("How they speak")}</b> <span dir="auto">{voice}</span>
                </p>
            )}
            {typeof start === "string" && <Fact name={t("Starts at")} values={[`[[${start}]]`]} pieces={pieces} />}
            <Fact name={t("Given by")} values={one(entry.giver)} pieces={pieces} />
            <Fact name={t("Where")} values={one(entry.place)} pieces={pieces} />
            <Fact name={t("Moved by")} values={entry.by} pieces={pieces} />
            {clock !== undefined && <Clock {...clock} />}
            {stops !== undefined && <Fact name={t("Stops")} values={[stops.map(stopWords).filter((word) => word !== "").join(" → ")]} pieces={pieces} />}
            <Fact name={t("Around")} values={entry.around} pieces={pieces} />
            {numbersOf !== undefined && (
                <p class="print-fact">
                    <b>{t("Numbers")}</b> <bdi>{nameWords(numbersOf, names)}</bdi> {names.of(numbersOf) !== undefined && <PageNumber to={names.of(numbersOf) ?? ""} />}
                </p>
            )}
            <Fact name={type === "character" || type === "creature" ? t("Carries") : t("Holds")} values={held} pieces={pieces} />
            {(more ?? []).map(({ name, value }) => <Fact key={name} name={authorFieldLabel(name)} values={[value]} pieces={pieces} />)}
            {fighters !== undefined && <Fighters fighters={fighters} />}
        </>
    );
}

/** Who may come to blows in a place, a line each: their values at hand in a fight, then the page with all their numbers, named where it is another's. */
function Fighters({ fighters }: { fighters: NonNullable<PrintEntry["fighters"]>; })
{
    const names = useContext(Names);
    return (
        <div class="print-fighters">
            <p class="print-fact">
                <b>{t("In a fight")}</b>
            </p>
            {fighters.map(({ name, values, sheet }) => (
                <p key={name} class="print-fighter">
                    <bdi>{nameWords(name, names)}</bdi>
                    {values.filter((value) => valueWords(value) !== "").map((value) => (
                        <span key={value.field}>
                            {phraseLabel(fieldLabel(value.field))} <b class="num" dir="auto">{valueWords(value)}</b>
                        </span>
                    ))}
                    <span>
                        {sheet !== name && (
                            <>
                                <bdi>{nameWords(sheet, names)}</bdi>
                                {" "}
                            </>
                        )}
                        <PageNumber to={names.of(sheet) ?? ""} />
                    </span>
                </p>
            ))}
        </div>
    );
}

/** A field the author gave a page on their own: those adventures have most often in the page's language, any other as written. */
function authorFieldLabel(name: string): string
{
    const labels: Record<string, string> = { reward: t("Reward"), owner: t("Owner"), events: t("Events") };
    return labels[name] ?? phraseLabel(fieldLabel(name));
}

/** An entry's own numbers: a line each while they are few, as an item's weight, else a block. */
function OwnNumbers({ sheet }: { sheet: SheetGroup[]; })
{
    const values = sheet.flatMap((group) => group.values).filter((value) => valueWords(value) !== "");

    if (values.length > 3) {
        return (
            <div class="print-block own">
                <Numbers sheet={sheet} />
            </div>
        );
    }

    return (
        <>
            {values.map((value) => (
                <p key={value.field} class="print-fact">
                    <b>{phraseLabel(fieldLabel(value.field))}</b> <bdi>{valueWords(value)}</bdi>
                </p>
            ))}
        </>
    );
}

/** A stop of a way, with the km from the one before; one with no place says its km alone. */
function stopWords({ name, km }: { name?: string; km: number; }, index: number): string
{
    const far = index === 0 ? "" : t("{count} km", { count: numberText(km) });
    return name === undefined ? far : far === "" ? `[[${name}]]` : `[[${name}]] (${far})`;
}

/** An event's clock as marks to fill at the table; one with many marks as its numbers. */
function Clock({ value, max, name }: { value: number; max: number; name?: string; })
{
    const words = `${numberText(value)}/${numberText(max)}`;
    return (
        <p class="print-fact print-clock">
            <b dir="auto">{name ?? t("Clock")}</b>
            {max > 16 ? <span class="num">{words}</span> : <span class="print-marks" role="img" aria-label={words}>{Array.from({ length: max }, (_, index) => <i key={index} class={index < value ? "full" : ""} />)}</span>}
        </p>
    );
}

/** A page of the game system the adventure uses: its name in the system's words, who uses it, its numbers, its text. */
export function SystemEntry({ id, one }: { id: string; one: PrintUsed; })
{
    const names = useContext(Names);
    const pieces = usePieces(one.name);
    return (
        <div class="print-block-place">
            <article class="print-block" id={id}>
                <div class="print-block-head">
                    <h3>
                        <bdi>{nameWords(one.name, names)}</bdi>
                    </h3>
                    <Numbers sheet={one.sheet}>
                        <p class="print-fact">
                            <b>{t("Used by")}</b> {listText(one.by.map(isolated))}
                        </p>
                    </Numbers>
                </div>
                <BookText text={one.text} pieces={pieces} />
            </article>
        </div>
    );
}
