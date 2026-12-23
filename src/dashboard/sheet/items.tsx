// The things someone carries, as a table: a row each with its cells, what each holds folding under it; the rows stand as boxes where the columns do not fit.
import { type ComponentChildren, Fragment, type RefObject } from "preact";
import { useContext, useLayoutEffect, useRef, useState } from "preact/hooks";
import { itemVerbs, thingKey } from "../acts/acts.ts";
import { ActName, ThingVerbsContext, usePlayerActs } from "../acts/names.tsx";
import type { ActVerb, SheetGroup, SheetValue } from "../data.ts";
import { codeOfModule, ExtensionRoot, figureSize, ModulesContext, pagePropsOf, usePageModule } from "../packages/page-code.tsx";
import { ChangedMark } from "../parts/changed.tsx";
import { notationLabel } from "../parts/game-words.ts";
import { Icon } from "../parts/icons.tsx";
import { fieldLabel, groupLabels, phraseLabel, rollLabel, shownNotation, shownText } from "../parts/labels.ts";
import { equippedFirst, widgetOf } from "../parts/layout.ts";
import { KindIcon } from "../parts/widgets.tsx";
import { systemWord, t } from "../text.ts";
import { CounterMarks, type FreeRoll, oddsLine, OwnCounters, RollMark } from "./values.tsx";

/**
 * A group the items of a list give, as the attacks: a head with the labels of their values, then an item a line, with its values. What is inside another
 * thing stands under it, a step in for each level, and its container opens and closes it, as a tree of files (D-431).
 */
export function ItemsTable({ group, fields, onRoll }: { group: SheetGroup; fields: ReadonlySet<string>; onRoll: FreeRoll; })
{
    const acts = usePlayerActs();
    const verbsOf = useContext(ThingVerbsContext);
    const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
    // What is equipped first, under its own heading, then a rule and the rest (D-581 (6)).
    const { equipped, rest } = equippedFirst(group.items ?? []);
    const items = [...equipped, ...rest];
    // Every item's fields, in the order they come: one an item lacks, as a knife's magazine, is an empty cell of its row.
    const columns = [...new Set(items.flatMap((item) => item.values.map((value) => value.field)))];
    const labels = groupLabels(columns, fields);
    const depths = items.map((item) => item.depth ?? 0);
    const holds = (index: number): boolean => (depths[index + 1] ?? 0) > depths[index];
    // Two of the same thing in one place, as two ropes, are two lines: each its key by how many came before it.
    const bases = items.map((item, index) => `${depths[index]} ${item.inside ?? ""} ${item.item}`);
    const keys = bases.map((base, index) => `${base} ${bases.slice(0, index).filter((other) => other === base).length}`);
    const key = (index: number): string => keys[index];
    const toggle = (index: number): void => setClosed((before) => (before.has(key(index)) ? new Set([...before].filter((one) => one !== key(index))) : new Set([...before, key(index)])));
    const shown = shownLines(depths, (index) => closed.has(key(index)));
    // When something is equipped or holds other things, every name has its picture, golden on what is equipped; a container's chevron stands where the
    // picture of a thing at its level would, so that only what is inside steps in (Stefano, 15 October).
    const marked = items.some((item, index) => item.equipped === true || holds(index));
    // What is carried tells how many after its name, as Torce (6), with no column of its own (Stefano, 15 October).
    const carried = columns.length === 1 && columns[0] === "quantity";
    const count = (item: typeof items[number]): string => (carried ? item.values[0]?.text ?? "" : "");
    const span = carried ? 1 : columns.length + 1;
    // The verbs of a thing, the same wherever the sheet has it (D-581 (D)).
    const verbsFor = (item: typeof items[number]): ActVerb[] => verbsOf?.get(thingKey(item.item)) ?? itemVerbs(acts?.actions, item) ?? [];
    const frame = useRef<HTMLDivElement>(null);
    const stacked = useStacked(frame);
    return (
        // More than three columns, as an attack's rounds and rate of fire beside it, are set closer; past the card's width each thing is a block of its own,
        // its name on a line, its numbers under it each with its heading, never a column out of reach.
        <div class={stacked ? "items-frame stacked" : "items-frame"} ref={frame}>
            <table class={["items", marked ? "marked" : "", carried ? "carried" : "", !carried && columns.length > 3 ? "dense" : ""].filter((name) => name !== "").join(" ")}>
                <thead class={carried ? "visually-hidden" : undefined}>
                    <tr>
                        <th scope="col">
                            <span class="visually-hidden">{t("Name")}</span>
                        </th>
                        {!carried && columns.map((field) => <th key={field} scope="col">{phraseLabel(labels.get(field) ?? fieldLabel(field, fields))}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {equipped.length > 0 && (
                        <tr class="items-head">
                            <th scope="colgroup" colSpan={span} class="eyebrow">{t("Equipped")}</th>
                        </tr>
                    )}
                    {items.map((item, index) => {
                        if (!shown[index]) {
                            return null;
                        }

                        const name = itemName(item.item);
                        const bonds = (item.bonds ?? []).map((list) => fieldLabel(list, fields));
                        const parts = [
                            item.inside === undefined ? undefined : t("in {container}", { container: itemName(item.inside) }),
                            item.equipped === true ? t("Equipped") : undefined,
                            ...bonds,
                        ].filter((part) => part !== undefined);
                        const said = parts.map((part) => `, ${part}`).join("");
                        // What the thing's card says under its name: how many, where it is, whether equipped.
                        const facts = [...(count(item) === "" ? [] : [`×${count(item)}`]), ...parts];
                        const words = (
                            <>
                                {/* The thing's own picture, in the colour of its words, else a thing's; in gold when it is equipped (D-431). */}
                                {marked && <ItemPicture image={item.image} icon={item.icon} equipped={item.equipped === true} />}
                                <span>{name}</span>
                                {count(item) !== "" && <span class="item-count">{` (${count(item)})`}</span>}
                                {/* In a list of bonds, as attuned: a mark after its name, the list's name in its tooltip. */}
                                {bonds.length > 0 && (
                                    <span class="item-bond" data-tip={bonds.join(", ")} aria-hidden="true">
                                        <Icon name="bond" />
                                    </span>
                                )}
                                {said !== "" && <span class="visually-hidden">{said}</span>}
                            </>
                        );
                        // The campaign changed its page of the game system (D-564): an asterisk after its name, outside what acts.
                        const changed = item.layered === true && <ChangedMark />;
                        // The name opens the thing's card, with its verbs when the system names some; a container's opens and closes what it holds, and its info
                        // icon opens its card (D-495, D-581).
                        const about = t("About {item}", { item: name });
                        const line = (
                            <tr key={key(index)} class={item.depth === undefined ? undefined : "inside"}>
                                <th scope="row" class={holds(index) ? "holds" : undefined} style={item.depth === undefined ? undefined : { "--depth": item.depth }}>
                                    {holds(index)
                                        ? (
                                            <>
                                                <button type="button" class="fold" aria-expanded={!closed.has(key(index))} onClick={() => toggle(index)}>
                                                    <Icon name="fold" />
                                                    {words}
                                                </button>
                                                {acts !== undefined && (
                                                    <button
                                                        type="button"
                                                        class="icon-button item-info"
                                                        aria-label={about}
                                                        data-tip={about}
                                                        onClick={(event) =>
                                                            acts.start({
                                                                verbs: verbsFor(item),
                                                                item: name,
                                                                page: item.item,
                                                                facts,
                                                                ...(item.image === undefined ? {} : { image: item.image }),
                                                                ...(item.icon === undefined ? {} : { icon: item.icon }),
                                                            }, event.currentTarget)}
                                                    >
                                                        <Icon name="info" />
                                                    </button>
                                                )}
                                            </>
                                        )
                                        : acts === undefined
                                        ? words
                                        : (
                                            <ActName
                                                verbs={verbsFor(item)}
                                                item={name}
                                                page={item.item}
                                                facts={facts}
                                                image={item.image}
                                                icon={item.icon}
                                                {...(item.document === true ? { document: true as const } : {})}
                                                said={`${count(item) === "" ? "" : ` (${count(item)})`}${said}`}
                                            >
                                                {words}
                                            </ActName>
                                        )}
                                    {changed}
                                    {/* A thing carried with counters of its own, as a car's structure, shows them at the end of its line, current over most (T-519). */}
                                    {(item.counters?.length ?? 0) > 0 && <OwnCounters counters={item.counters ?? []} fields={fields} />}
                                </th>
                                {!carried && columns.map((field) => (
                                    <ItemCell
                                        key={field}
                                        value={item.values.find((value) => value.field === field)}
                                        label={`${name} · ${rollLabel(field, fields)}`}
                                        heading={phraseLabel(labels.get(field) ?? fieldLabel(field, fields))}
                                        onRoll={onRoll}
                                    />
                                ))}
                            </tr>
                        );
                        // A rule between what is equipped and the rest, when both have lines.
                        return index === equipped.length && index > 0
                            ? (
                                <Fragment key={key(index)}>
                                    <tr class="items-rule" aria-hidden="true">
                                        <td colSpan={span} />
                                    </tr>
                                    {line}
                                </Fragment>
                            )
                            : line;
                    })}
                </tbody>
            </table>
        </div>
    );
}

/**
 * A cell of a thing's row: its value as the sheet writes it; a number the system rolls, as an attack, a button that throws it for fun with its die (D-280),
 * its roll in the tooltip; a counter, as a magazine's rounds, its value and its most apart, with a thin gauge, or the system's figure where it gives one; a
 * dash, said as none, when the thing has none.
 */
function ItemCell({ value, label, heading, onRoll }: { value: SheetValue | undefined; label: string; heading: string; onRoll: FreeRoll; })
{
    if (value === undefined) {
        return (
            <td class="num item-none" data-label={heading}>
                <span aria-hidden="true">—</span>
                <span class="visually-hidden">{t("None")}</span>
            </td>
        );
    }

    const plain = <PlainCell value={value} label={label} heading={heading} onRoll={onRoll} />;
    return value.figure === undefined ? plain : <FigureCell figure={value.figure} said={value} plain={plain} heading={heading} />;
}

/**
 * A counter's cell the game system draws with a figure of its page module, as a magazine's rounds and where its burst starts: the drawing hidden from a
 * screen reader, which hears the value as the plain cell says it. The plain cell while the module comes, without it or the figure, and once it breaks; in a
 * sheet as narrow as a phone's, the plain cell's number and gauge in its place, as the figure would push the row out of its card.
 */
function FigureCell({ figure, said, plain, heading }: { figure: NonNullable<SheetValue["figure"]>; said: SheetValue; plain: ComponentChildren; heading: string; })
{
    const system = useContext(ModulesContext).find((module) => module.kind === "system");
    const owner = system === undefined ? undefined : codeOfModule(system);
    const loaded = usePageModule(owner);
    const [broken, setBroken] = useState(false);

    if (owner === undefined || loaded === undefined || loaded instanceof Error || loaded.figures?.[figure.name] === undefined || broken) {
        return <>{plain}</>;
    }

    const size = figureSize(owner, figure.name);
    const counter = said.counter;
    const text = shownText(said.text, said.kind);
    return (
        <td class="num item-figure" data-label={heading}>
            <span class="item-figure-plain">{counter?.max === undefined ? <span aria-hidden="true">{text}</span> : <CounterMarks counter={{ ...counter, max: counter.max }} quiet />}</span>
            <div class="item-figure-drawing" aria-hidden="true">
                <ExtensionRoot
                    widget={owner}
                    loaded={loaded}
                    kind="ext-figure at-sheet"
                    size={size}
                    onBroken={() => setBroken(true)}
                    draw={(module) => {
                        const Drawing = module.figures?.[figure.name];
                        return Drawing === undefined ? null : <Drawing {...pagePropsOf(owner)} name={figure.name} data={figure.data} place="sheet" size={size} />;
                    }}
                />
            </div>
            <span class="visually-hidden">{counter?.max === undefined ? text : t("{value} of {max}", { value: counter.value, max: counter.max })}</span>
        </td>
    );
}

/** A cell of a thing's row as the page writes it, without a figure of the system's. */
function PlainCell({ value, label, heading, onRoll }: { value: SheetValue; label: string; heading: string; onRoll: FreeRoll; })
{
    const text = shownText(value.text, value.kind);
    const counter = value.counter;

    if (value.roll !== undefined) {
        const { roll } = value;
        const tip = [t("Free roll {dice} · not logged", { dice: shownNotation(roll.notation) }), oddsLine(roll), notationLabel(roll.words)].filter((line) => line !== undefined).join("\n");
        return (
            <td class="num" data-label={heading}>
                <button type="button" class="item-roll tip-wide" data-tip={tip} aria-label={`${label} ${text}`} onClick={() => onRoll(roll, label)}>
                    <RollMark roll={roll} />
                    {text}
                </button>
            </td>
        );
    }

    if (counter?.max !== undefined) {
        return (
            <td class="num item-counter" data-label={heading}>
                <CounterMarks counter={{ ...counter, max: counter.max }} />
            </td>
        );
    }

    return <td class={widgetOf(value) === "text" ? undefined : "num"} data-label={heading}>{text}</td>;
}

/**
 * A thing's picture, one colour as the words beside it, gold when equipped: the game's drawing of its kind as a mask, or the page's own of any thing; else the
 * icon of its kind by the system's value-icons, else the plain one of any thing.
 */
function ItemPicture({ image, icon, equipped }: { image?: { file: string; version: number; } | undefined; icon?: string | undefined; equipped: boolean; })
{
    const kind = ["item-picture", image === undefined ? "" : "drawn", equipped ? "equipped" : ""].filter((name) => name !== "").join(" ");
    const title = equipped ? t("Equipped") : undefined;
    return image === undefined
        ? (
            <span class={kind} title={title} aria-hidden="true">
                {icon === undefined ? <Icon name="thing" /> : <KindIcon path={icon} />}
            </span>
        )
        : <span class={kind} title={title} aria-hidden="true" style={{ "--picture-url": `url("/images/${encodeURIComponent(image.file)}?v=${image.version}")` }} />;
}

/**
 * Whether a table is wider than its frame, by the width it took the last time it was laid out as a table: each of its things is then a block of its own,
 * until the frame is wide enough again.
 */
function useStacked(frame: RefObject<HTMLDivElement | null>): boolean
{
    const [stacked, setStacked] = useState(false);
    const needed = useRef(0);

    useLayoutEffect(() => {
        const element = frame.current;
        const table = element?.querySelector("table");

        if (element === null || element === undefined || table === null || table === undefined) {
            return undefined;
        }

        const measure = (): void => {
            if (!element.classList.contains("stacked")) {
                needed.current = table.scrollWidth;
            }

            setStacked(needed.current > element.clientWidth + 1);
        };

        const observer = new ResizeObserver(measure);
        observer.observe(element);
        observer.observe(table);
        return () => observer.disconnect();
    }, []);

    return stacked;
}

/** Which lines of a list show: those whose containers are all open, by the lines' depths. */
function shownLines(depths: number[], isClosed: (index: number) => boolean): boolean[]
{
    // The containers above the line, as the index of each, from the outermost.
    const above: number[] = [];
    return depths.map((depth, index) => {
        above.splice(depth);
        const shown = above.every((container) => !isClosed(container));
        above[depth] = index;
        return shown;
    });
}

/** A thing's name as the page writes it, with a capital, whatever the page that has it says: "torce" as "Torce". */
export function itemName(name: string): string
{
    // A thing of the system, as Unarmed Strike, in the campaign's language (playtest 15).
    const said = systemWord("words", name) ?? name;
    return said.charAt(0).toLocaleUpperCase() + said.slice(1);
}
