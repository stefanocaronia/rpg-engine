// A value of the sheet as it stands in its group: a tile, a row or a number in its box, thrown with a click where the system rolls it.
import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import type { SheetRoll, SheetValue } from "../data.ts";
import { besideLabel } from "../parts/game-words.ts";
import { DieIcon, Icon } from "../parts/icons.tsx";
import { fieldLabel, phraseLabel, rollLabel, shownText } from "../parts/labels.ts";
import { lineWords, widgetOf } from "../parts/layout.ts";
import { Chips, ProgressBar, ValueDrawing } from "../parts/widgets.tsx";
import { listText, numberText, systemWord, t } from "../text.ts";

/** What rolls a number of the sheet for fun: its roll, the number's label, and whose sheet it is. */
export type FreeRoll = (roll: SheetRoll, label: string, who?: string) => void;

/**
 * What is beside a number by its name, as "current EMP 3" beside EMP 6, for its tooltip and a screen reader: from the field shown beside it; none without
 * that field, or with nothing beside.
 */
export function besideLine(value: SheetValue, fields: ReadonlySet<string>): string | undefined
{
    const beside = besideLabel(value);
    return value.besideField === undefined || beside === undefined || beside === "" ? undefined : `${phraseLabel(fieldLabel(value.besideField, fields))} ${shownText(beside)}`;
}

/** What a row shows beside its value, when it says something more: a written speed equal to the one that counts now says nothing, nor does a counter's own most, as 7 beside 3/7. */
export function shownBeside(value: SheetValue): string | undefined
{
    const beside = besideLabel(value);
    return beside === value.text || (value.counter?.max !== undefined && beside === String(value.counter.max)) ? undefined : beside;
}

/** A number of a card: its value, label, tooltip, its stop of the Tab key, what throws it, and the check the master asks that it answers. */
export interface Line
{
    value: SheetValue;
    label: string;
    /** An entry of a list worked out entry by entry: the number written after its name, as 2 in Streetslang 2, and its name, which its roll says. */
    entry?: { number?: number; name: string; };
    fields: ReadonlySet<string>;
    tip?: string;
    tabIndex?: number;
    onRoll: FreeRoll;
    answers?: { check: string; dice: string; answer(): void; };
    /** Its label is its card's title: only a screen reader reads it again. */
    titled?: boolean;
}

/** A short number in a box: what is beside it large, such as a modifier, and the value in a little tab below, as on a paper sheet. */
export function Tile(props: Line)
{
    const { value } = props;
    // Its first letter a capital, as a row's: the small capitals are the style's, and its tooltip and a screen reader read "Body", never "body".
    const label = phraseLabel(props.label);
    const beside = besideLabel(value);
    return (
        <NumberBox {...props} kind="tile" said={beside === undefined ? `${label} ${shownText(value.text, value.kind)}` : `${label} ${shownText(value.text, value.kind)}, ${besideLine(value, props.fields) ?? shownText(beside)}`}>
            <span class="label">{label}</span>
            <Changing text={beside ?? value.text}>
                <span class="big num">{shownText(beside ?? value.text)}</span>
            </Changing>
            <span class="small num">{beside === undefined ? "" : shownText(value.text, value.kind)}</span>
            {value.roll && <RollMark roll={value.roll} />}
        </NumberBox>
    );
}

/**
 * A value as the lines of its card: one line; a list the system works out entry by entry (entry-formulas) under its name, each entry a line as a number the
 * system rolls, its written number after its name, then its entries with no number as a list's.
 */
export function ValueRows({ value, line }: { value: SheetValue; line: (value: SheetValue) => Line; })
{
    const entries = entryValues(value);

    if (entries === undefined) {
        return <Row {...line(value)} />;
    }

    const head = line(value);
    const rest = (value.items ?? []).filter((item) => !(value.entries ?? []).some((entry) => sameEntry(entry.item, item)));
    return (
        <>
            <div class="row row-list entries-head">
                <span class="label">{phraseLabel(head.label)}</span>
            </div>
            {entries.map((entry, index) => {
                const { item, number } = value.entries?.[index] ?? { item: "" };
                return <Row key={entry.field} {...line(entry)} label={item} entry={{ name: item, ...(number === undefined ? {} : { number }) }} />;
            })}
            {rest.length > 0 && (
                <div class="row row-list entries-rest">
                    <Chips value={{ ...value, items: rest }} fields={head.fields} />
                </div>
            )}
        </>
    );
}

/** The lines of a list the system works out entry by entry, each as a number of its own: its value and its roll; none for any other value. */
export function entryValues(value: SheetValue): SheetValue[] | undefined
{
    return value.entries === undefined || value.entries.length === 0
        ? undefined
        : value.entries.map((entry) => ({ field: entryField(value, entry.item), text: entry.text, marks: 0, ...(entry.roll === undefined ? {} : { roll: entry.roll }) }));
}

/** The key of an entry's line, apart from every field's: the list's field and the entry's name. */
export function entryField(value: SheetValue, item: string): string
{
    return `${value.field}/${item}`;
}

/** Whether a list's item is an entry, as Streetslang 2 or [[Streetslang]] 2 is Streetslang. */
function sameEntry(entry: string, item: string): boolean
{
    return item.replace(/\[\[|\]\]/g, "").replace(/\s+[+−-]?\d+$/, "").trim().toLowerCase() === entry.trim().toLowerCase();
}

/** A value on a line: its marks, its label as a phrase, its drawing, what is beside it, and under a number's progress its bar; a counter that the band shows as a bar, as hit points, reads here as its number. */
function Row(props: Line)
{
    const { value, label, entry } = props;
    const widget = widgetOf(value);
    // Words, as a homeland, wrap on their line and go under their label in a narrow card; a number keeps its line.
    const words = lineWords(value);
    const shownLabel = phraseLabel(label);
    const beside = shownBeside(value);
    const marks = value.marks === 0 ? null : <span class="marks" aria-label={value.marks === 1 ? t("1 mark") : t("{count} marks", { count: value.marks })}>{"●".repeat(value.marks)}</span>;
    // A list of bonds says how many it holds of the most it may, as 2/3; a load the stage it reaches, as Encumbered.
    const held = value.most === undefined ? undefined : { count: value.items?.length ?? 0, most: value.most };
    const stage = value.load?.stage === undefined ? undefined : systemText(value.load.stage);
    const own = [entry?.number === undefined ? shownLabel : `${shownLabel} ${entry.number}:`, held === undefined ? "" : t("{count} of {most}", held), shownText(value.text, value.kind), stage ?? ""]
        .filter((part) => part !== "")
        .join(" ");
    // What is beside it by its name, as "Speed 9 m" after "Walking 4.5 m"; by itself where the system names no field beside.
    const said = beside === undefined ? own : besideLine(value, props.fields) === undefined ? `${own} ${shownText(beside)}` : `${own}, ${besideLine(value, props.fields)}`;
    return (
        <NumberBox
            {...props}
            label={shownLabel}
            kind={["row", `row-${widget}`, stage === undefined ? "" : "staged", words === undefined ? "" : "row-words", words === "long" ? "long" : ""].filter((name) => name !== "").join(" ")}
            said={said}
        >
            <span class={props.titled === true ? "label visually-hidden" : "label"}>
                {marks}
                {shownLabel}
                {entry?.number !== undefined && <span class="entry-number num">{numberText(entry.number)}</span>}
                {held !== undefined && (
                    <span class={held.count > held.most ? "row-most over num" : "row-most num"}>
                        <span aria-hidden="true">{`${held.count}/${held.most}`}</span>
                        <span class="visually-hidden">{t("{count} of {most}", held)}</span>
                    </span>
                )}
            </span>
            <Changing text={value.text}>
                {value.roll && <RollMark roll={value.roll} />}
                {stage !== undefined && <span class="load-stage" aria-hidden="true">{stage}</span>}
                {widget === "progress" || widget === "bar" ? <span class="num">{shownText(value.text, value.kind)}</span> : <ValueDrawing value={value} label={shownLabel} fields={props.fields} />}
            </Changing>
            {beside !== undefined && <span class="beside num" dir={value.levelNeed === undefined ? undefined : "auto"}>{shownText(beside)}</span>}
            {widget === "progress" && <ProgressBar value={value} label={shownLabel} />}
        </NumberBox>
    );
}

/**
 * What a number is drawn in: a button that throws it for fun when the system rolls it (D-280), or answers the master's check that names it, lit (ASK-12);
 * else, when it has a tooltip, a box the keyboard reaches. Its tooltip says how it is made (FOR-8), shown when pointed at or reached, and read to a screen
 * reader as its description.
 */
function NumberBox({ value, label, entry, fields, tip, tabIndex, onRoll, answers, kind, said, children }: Line & { kind: string; said: string; children: ComponentChildren; })
{
    const described = useId();
    const shared = {
        class: [kind, tip === undefined ? "" : "tip-wide", answers === undefined ? "" : "requested"].filter((name) => name !== "").join(" "),
        "data-field": value.field,
        "data-tip": tip,
        "data-stop": tabIndex === undefined ? undefined : "",
        tabIndex,
        "aria-describedby": tip === undefined ? undefined : described,
    };
    const description = tip !== undefined && <span id={described} class="visually-hidden">{tip}</span>;
    return value.roll === undefined && answers === undefined
        ? (
            <div {...shared} aria-label={tip === undefined ? undefined : said} role={tip === undefined ? undefined : "group"}>
                {children}
                {description}
            </div>
        )
        : (
            <button
                type="button"
                {...shared}
                aria-label={answers === undefined ? said : t("{said}: answer the master", { said })}
                onClick={() => (answers === undefined ? value.roll && onRoll(value.roll, entry?.name ?? rollLabel(value.field, fields)) : answers.answer())}
            >
                {children}
                {description}
            </button>
        );
}

/** The die inside a number the system rolls, a click throws it; an arrow up when the roll is better, down when worse, both when the two cancel out. */
export function RollMark({ roll }: { roll: SheetRoll; })
{
    const odds = oddsOf(roll);
    return (
        <span class={odds === undefined ? "roll-mark" : `roll-mark ${odds}`} aria-hidden="true">
            <DieIcon sides={roll.dice[0] ?? 20} />
            {odds !== undefined && <Icon name={odds} />}
        </span>
    );
}

/** Whether a roll is better, worse, or both, which cancel out; undefined when nothing changes it. */
function oddsOf(roll: SheetRoll): "better" | "worse" | "even" | undefined
{
    const better = (roll.odds?.better.length ?? 0) > 0;
    const worse = (roll.odds?.worse.length ?? 0) > 0;
    return better && worse ? "even" : better ? "better" : worse ? "worse" : undefined;
}

/** Why a roll is better or worse, in the system's words, for its tooltip: Rolled worse: Poisoned; both, and that they cancel out. */
export function oddsLine(roll: SheetRoll | undefined): string | undefined
{
    const odds = roll === undefined ? undefined : oddsOf(roll);
    const better = listText((roll?.odds?.better ?? []).map(systemText));
    const worse = listText((roll?.odds?.worse ?? []).map(systemText));
    return odds === undefined
        ? undefined
        : odds === "even"
        ? t("Better for {better} and worse for {worse}: they cancel out", { better, worse })
        : odds === "better"
        ? t("Rolled better: {why}", { why: better })
        : t("Rolled worse: {why}", { why: worse });
}

/** The stage a load reaches, for its tooltip: the system's word, and that the master knows what it brings. */
export function stageLine(value: SheetValue): string | undefined
{
    return value.load?.stage === undefined ? undefined : t("{stage}, by the weight you carry: the master knows what it brings", { stage: systemText(value.load.stage) });
}

/** A word of the system, as a load's stage or what makes a roll worse, in the campaign's language. */
function systemText(word: string): string
{
    return systemWord("words", word) ?? word;
}

/**
 * The counters of a thing carried, at the end of its line, under its name where the line has no room: each its name in the system's words, then its value
 * over its most with the gauge under them.
 */
export function OwnCounters({ counters, fields }: { counters: SheetValue[]; fields: ReadonlySet<string>; })
{
    return (
        <span class="item-own">
            {counters.flatMap((value) =>
                value.counter?.max === undefined ? [] : [
                    <span key={value.field} class="item-own-counter">
                        <span class="eyebrow">{phraseLabel(fieldLabel(value.field, fields))}</span>
                        <span class="item-own-value">
                            <CounterMarks counter={{ ...value.counter, max: value.counter.max }} />
                        </span>
                    </span>,
                ]
            )}
        </span>
    );
}

/** A counter of a thing's row, as a magazine's rounds: its value and its most apart, a thin gauge under them, and unless quiet "7 of 25" for a screen reader. */
export function CounterMarks({ counter, quiet = false }: { counter: { value: number; max: number; }; quiet?: boolean; })
{
    const share = counter.max === 0 ? 0 : Math.min(1, Math.max(0, counter.value / counter.max));
    return (
        <>
            <span class="item-count-value" aria-hidden="true">
                {numberText(counter.value)}
                <span class="item-count-most">{`/${numberText(counter.max)}`}</span>
            </span>
            <span class="item-gauge" aria-hidden="true">
                <span class="fill" style={{ "--fill": String(share) }} />
            </span>
            {!quiet && <span class="visually-hidden">{t("{value} of {max}", { value: counter.value, max: counter.max })}</span>}
        </>
    );
}

/** Flashes its content once when its text changes, as when a number goes down. */
export function Changing({ text, children }: { text: string; children: ComponentChildren; })
{
    const before = useRef(text);
    const [flash, setFlash] = useState(0);

    useEffect(() => {
        if (before.current !== text) {
            before.current = text;
            setFlash((count) => count + 1);
        }
    }, [text]);

    return <span key={flash} class={flash === 0 ? "changing" : "changing changed"}>{children}</span>;
}
