// Someone's sheet (D-273, D-276, D-284): a band with their line and effects, then the system's groups as cards, those of a few short numbers in a rail beside
// the others in columns that stay as the player opens and closes them (D-383), and the page's text the whole width, in two columns where there is room, the
// player character's story in a card of its own, where the player writes their own character's story (D-373); a click on a number the system rolls throws it for fun (D-280), and its tooltip says how it is made
// (FOR-8). While the master asks a roll, the number its check names lights up and answers it (D-330, ASK-12). A companion who keeps no sheet shows the stat
// block of its creature (D-275).
import { type ComponentChildren, Fragment, type RefObject } from "preact";
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import { itemVerbs, thingKey, thingVerbs, verbLabel } from "../acts/acts.ts";
import { ActName, ThingVerbsContext, usePlayerActs } from "../acts/names.tsx";
import { readExplanations } from "../api.ts";
import type { ActVerb, HeadlinePart, Member, SheetCards, SheetGroup, SheetRoll, SheetValue, ShownChoices, ShownScene } from "../data.ts";
import { codeOfModule, ExtensionRoot, figureSize, ModulesContext, pagePropsOf, usePageModule } from "../packages/page-code.tsx";
import { PackageCards, WidgetCards, WidgetsContext } from "../packages/widgets.tsx";
import { CardHeader, useOpen } from "../parts/card.tsx";
import { ChangedLine, ChangedMark } from "../parts/changed.tsx";
import { besideLabel, memberPlaceLabel, notationLabel } from "../parts/game-words.ts";
import { cardIcons, DieIcon, Icon } from "../parts/icons.tsx";
import { fieldLabel, groupLabels, itemLabel, phraseLabel, readableIds, rollLabel, shownNotation, shownText } from "../parts/labels.ts";
import { arrangedGroups, equippedFirst, groupLayout, lineWords, longestWord, orderedValues, widgetOf, withoutEquippedTwice } from "../parts/layout.ts";
import { knowersOf, Markdown, plainLine } from "../parts/markdown.tsx";
import { MoodFace, moodLabel } from "../parts/mood.tsx";
import { PictureSpot } from "../parts/picture.tsx";
import { besideWord, memberStatus } from "../parts/status.tsx";
import { Chips, Effects, KindIcon, ProgressBar, ValueDrawing } from "../parts/widgets.tsx";
import { ChoicesNotice } from "../play/choices.tsx";
import { requestedRow, useRequested } from "../play/requested.ts";
import { FixedColumns } from "../shell/columns.tsx";
import { arrowStep, listText, numberText, systemWord, t } from "../text.ts";
import { OwnGroup, useOwnGroup } from "./own-group.tsx";
import { linkedPage, PageLink } from "./page-link.tsx";
import { MemberToken } from "./party.tsx";
import { PersonBoxes, personBoxes, personFields, PersonPanel, type PersonShown, personShown } from "./person-panel.tsx";
import { StoryBox } from "./story.tsx";

// The cards of the page's text, after the system's groups, the whole width: the player character's story in the player's words, then the rest of the text.
const descriptionCard = "Description";
const backstoryCard = "Backstory";

/** What rolls a number of the sheet for fun: its roll, the number's label, and whose sheet it is. */
export type FreeRoll = (roll: SheetRoll, label: string, who?: string) => void;

export function MemberSheet(
    { member, headline, headlineParts, layered, sheet, cards, text, knownBy, story, version, onRoll, scene, choices = [] }: {
        member: Member;
        headline?: string;
        /** The same line in pieces, when a value in it has the system's icon, as an alignment (D-643). */
        headlineParts?: HeadlinePart[] | undefined;
        /** What the sheet shows comes from a page of the game system the campaign changed (D-564). */
        layered?: boolean;
        sheet: SheetGroup[];
        cards?: SheetCards;
        text: string;
        /** The text's secrets that only some of the player characters discovered, each with who (D-480 (7)). */
        knownBy?: { secret: string; who: string[]; }[] | undefined;
        story?: string;
        version: number;
        onRoll: FreeRoll;
        scene?: ShownScene;
        /** The sets of choices the master prepared for them, each a notice in the band (D-556). */
        choices?: ShownChoices[];
    },
)
{
    const fields = sheetFields(member, sheet);
    const { rail, others } = arrangedGroups(sheet, cards, (shown) => labelsOf(shown, fields));
    const group = (shown: SheetGroup) => (
        <Group key={shown.name} member={member.name} gender={member.gender} group={shown} sheet={sheet} fields={fields} version={version} onRoll={onRoll} first={shown === others[0]} page={linkedPage(cards, shown.name)} />
    );
    const widgets = useContext(WidgetsContext);
    const status = memberStatus(member, scene, widgets);
    // At 0 the panels of the packages' widgets that say their state, large, under the name, their counters out of the line (D-310 (7), D-516). The others
    // are small cards of their packages among the line's boxes, the counters they count left out of it.
    const person = personShown(widgets, member.name);
    const boxes = personBoxes(widgets, member.name);
    const shownApart = personFields([...person, ...boxes]);
    // The player character's story has its own card: the rest of the page's text is its description (D-386).
    const described = story !== undefined && story.trim() !== "" && text.startsWith(story) ? text.slice(story.length).trimStart() : text;
    // A thing has the same verbs wherever the sheet has it (D-581 (D)).
    const verbs = thingVerbs(usePlayerActs()?.actions, sheet);
    return (
        <ThingVerbsContext.Provider value={verbs}>
            <section class="sheet" aria-label={member.name}>
                <header class="band">
                    <div class="identity">
                        <PictureSpot page={member.name} has={member.image !== undefined}>
                            <MemberToken member={member} large status={status} />
                        </PictureSpot>
                        <div class="who">
                            <h2>{member.name}</h2>
                            {/* The system's headline, and the mood: only here, its face before its word (D-305, D-419). */}
                            {(headline !== undefined && headline !== "") || member.mood !== undefined
                                ? (
                                    <p class="headline">
                                        {headlineParts === undefined ? headline : <HeadlinePieces parts={headlineParts} />}
                                        {headline !== undefined && headline !== "" && member.mood !== undefined && " · "}
                                        {member.mood !== undefined && (
                                            <span class="mood-word">
                                                <MoodFace mood={member.mood} />
                                                {moodLabel(member.mood)}
                                            </span>
                                        )}
                                    </p>
                                )
                                : null}
                            {member.place && (
                                <p class="place">
                                    <Icon name="place" />
                                    {memberPlaceLabel(member.place)}
                                </p>
                            )}
                            {layered === true && <ChangedLine />}
                        </div>
                    </div>
                    {choices.map((set) => <ChoicesNotice key={set.id} set={set} />)}
                    {person.map((shown) => <PersonPanel key={shown.widget.id} shown={shown} />)}
                    <ValueLine values={member.counters.filter((value) => !shownApart.has(value.field))} fields={fields} boxes={boxes} />
                    <Effects effects={besideWord(member.effects, status.person)} />
                </header>
                <div class="sheet-body">
                    {/* After its groups, the packages' cards that ask for the rail (D-511); a rail with neither stays empty, and takes no room. */}
                    <div class="rail">
                        {rail.map(group)}
                        <PackageCards page="sheet" rail who={member.name} view={member} />
                    </div>
                    <div class="sheet-main">
                        <FixedColumns cards={others.map((shown) => ({ key: shown.name, node: group(shown) }))} />
                        <div class="wide-cards">
                            {story !== undefined && (
                                <Card name={backstoryCard} title={t("Backstory")} icon={cardIcons.backstory} layout="lore" preview={plainLine(story) ?? t("Not written yet")}>
                                    {story.trim() !== "" && <Markdown text={story} />}
                                    <StoryBox story={story} who={member.name} />
                                </Card>
                            )}
                            {described.trim() !== "" && (
                                <Card name={descriptionCard} title={t("Description")} icon={cardIcons.description} layout="lore" preview={plainLine(described)}>
                                    <Markdown text={described} secretKnowers={knowersOf(knownBy)} />
                                </Card>
                            )}
                        </div>
                        <WidgetCards place="page" page="sheet" who={member.name} view={member} />
                    </div>
                </div>
            </section>
        </ThingVerbsContext.Provider>
    );
}

/** What of someone's sheet the Combat section keeps at hand (D-315): the fields it names in a line of boxes, as under the name, then the groups it names as their cards. */
export function SheetAtHand({ member, sheet, names, version, onRoll }: { member: Member; sheet: SheetGroup[]; names: string[]; version: number; onRoll: FreeRoll; })
{
    const fields = sheetFields(member, sheet);
    const same = (name: string, wanted: string): boolean => name.toLowerCase() === wanted.toLowerCase();
    // The packages' small cards on them too, as under the name (D-516), the counters they count left out.
    const boxes = personBoxes(useContext(WidgetsContext), member.name);
    const counted = personFields(boxes);
    const line = names.flatMap((wanted) => sheet.flatMap((group) => group.values).filter((value) => same(value.field, wanted) && !counted.has(value.field)));
    const groups = names.flatMap((wanted) => sheet.filter((group) => same(group.name, wanted)));
    // The verbs of the whole sheet, not only of the groups at hand (D-581 (D)).
    const verbs = thingVerbs(usePlayerActs()?.actions, sheet);
    return (
        <ThingVerbsContext.Provider value={verbs}>
            {(line.length > 0 || boxes.length > 0) && <ValueLine values={line} fields={fields} boxes={boxes} />}
            {groups.map((group) => <Group key={group.name} member={member.name} gender={member.gender} group={group} sheet={sheet} fields={fields} version={version} onRoll={onRoll} />)}
        </ThingVerbsContext.Provider>
    );
}

/**
 * Someone's numbers as the author of a campaign for writing reads them (AUT-6): the system's groups as their cards, to read, with no roll, as nothing is
 * played there; each with its head that opens and closes it, `open` at first or not, and remembered for this page in this `place`, apart from the sheets of
 * play.
 */
export function SheetToRead({ name, sheet, version, open = true, place }: { name: string; sheet: SheetGroup[]; version: number; open?: boolean; place: string; })
{
    const plain = sheet.map((group) => ({ ...group, values: group.values.map(withoutRoll), ...(group.items === undefined ? {} : { items: group.items.map((item) => ({ ...item, values: item.values.map(withoutRoll) })) }) }));
    const fields = new Set(plain.flatMap((group) => group.values).map((value) => value.field));
    return (
        <div class="sheet-read">
            {plain.map((group, index) => (
                <Group
                    key={group.name}
                    member={name}
                    group={group}
                    sheet={plain}
                    fields={fields}
                    version={version}
                    onRoll={() => undefined}
                    first={index === 0}
                    kept={{ key: `${place}:${name}:${group.name}`, open }}
                />
            ))}
        </div>
    );
}

/** A value with no roll of its own: a number to read, never one to throw. */
function withoutRoll(value: SheetValue): SheetValue
{
    const plain = { ...value };
    delete plain.roll;
    return plain;
}

/**
 * What is beside a number by its name, as "current EMP 3" beside EMP 6, for its tooltip and a screen reader: from the field shown beside it; none without
 * that field, or with nothing beside.
 */
function besideLine(value: SheetValue, fields: ReadonlySet<string>): string | undefined
{
    const beside = besideLabel(value);
    return value.besideField === undefined || beside === undefined || beside === "" ? undefined : `${phraseLabel(fieldLabel(value.besideField, fields))} ${shownText(beside)}`;
}

/** The labels of a group's fields, as its card writes them: shorter where they share words, as the saving throws. */
function labelsOf(group: SheetGroup, fields: ReadonlySet<string>): (field: string) => string
{
    const labels = groupLabels(group.values.map((value) => value.field), fields);
    return (field) => labels.get(field) ?? fieldLabel(field, fields);
}

/** What a row shows beside its value, when it says something more: a written speed equal to the one that counts now says nothing. */
function shownBeside(value: SheetValue): string | undefined
{
    const beside = besideLabel(value);
    return beside === value.text ? undefined : beside;
}

/** Values in a line of boxes, as under someone's name (D-299): each its label and its drawing, flashing when it changes; then the packages' boxes (D-516). */
function ValueLine({ values, fields, boxes = [] }: { values: SheetValue[]; fields: ReadonlySet<string>; boxes?: PersonShown[]; })
{
    return (
        <div class="line">
            {values.map((value) => (
                <span key={value.field} class="line-value">
                    <span class="label">{phraseLabel(fieldLabel(value.field, fields))}</span>
                    <Changing text={value.text}>
                        <ValueDrawing value={value} label={phraseLabel(fieldLabel(value.field, fields))} />
                    </Changing>
                    {/* What is written beside a number worked out, as the speed written beside the one that counts now. */}
                    {shownBeside(value) !== undefined && widgetOf(value) !== "progress" && <span class="beside num">{shownText(shownBeside(value) ?? "")}</span>}
                </span>
            ))}
            <PersonBoxes shown={boxes} />
        </div>
    );
}

/** A group of the sheet as its card; the `first` after the rail starts open on a phone too, the one play needs most as the system orders them. */
function Group(
    { member, gender, group, sheet, fields, version, onRoll, first, kept, page }: {
        member: string;
        /** Theirs, for the system's drawing of the group. */
        gender?: Member["gender"] | undefined;
        group: SheetGroup;
        /** The whole sheet the group is of, which the system's drawing of a group reads any other value from. */
        sheet: SheetGroup[];
        fields: ReadonlySet<string>;
        version: number;
        onRoll: FreeRoll;
        first?: boolean;
        /** Read by an author, not played: remembered by a name of its own, apart from the same group of a sheet in play, and open at first or not. */
        kept?: { key: string; open: boolean; } | undefined;
        /** The game system's own page its card links to, for the member (T-573). */
        page?: string | undefined;
    },
)
{
    const [explanations, setExplanations] = useState<Map<string, string[]>>();
    const [current, setCurrent] = useState(0);
    const requested = useRequested();
    // The reading asked last, and whether one is on its way: one from before a change is left out.
    const asked = useRef(0);
    const reading = useRef(false);
    // What the card draws of the group: what is equipped said once, by the things carried when they show it.
    const card = withoutEquippedTwice(group);
    const label = labelsOf(card, fields);
    const layout = groupLayout(card, label);
    const values = layout === "rows" ? orderedValues(card.values) : card.values;
    // The game system's own drawing of the group, inside its card; the page's own while it comes or once it broke.
    const own = useOwnGroup(group.name);
    // A thing the system's drawing lists acts as its name does in the page's table: its card with its verbs (D-495, D-581 (D)).
    const acts = usePlayerActs();
    const verbsOf = useContext(ThingVerbsContext);

    const actOn = (name: string): { verbs: string[]; open(from: HTMLElement): void; } | undefined => {
        const item = group.items?.find((one) => one.item === name);

        if (acts === undefined || item === undefined) {
            return undefined;
        }

        const verbs = verbsOf?.get(thingKey(item.item)) ?? itemVerbs(acts.actions, item) ?? [];
        const facts = [item.inside === undefined ? undefined : t("in {container}", { container: itemName(item.inside) }), item.equipped === true ? t("Equipped") : undefined]
            .filter((fact) => fact !== undefined);
        const start = { verbs, item: itemName(item.item), page: item.item, facts, ...(item.image === undefined ? {} : { image: item.image }), ...(item.icon === undefined ? {} : { icon: item.icon }) };
        return { verbs: verbs.map(verbLabel), open: (from) => acts.start(start, from) };
    };

    const [ownBroken, setOwnBroken] = useState(false);

    // How the numbers are made is read again after a change.
    useEffect(() => {
        asked.current++;
        reading.current = false;
        setExplanations(undefined);
    }, [version, member]);

    // How each number is made (FOR-8), read when the pointer or the keyboard first comes into the card: the numbers' tooltips.
    const explain = (): void => {
        if (reading.current) {
            return;
        }

        reading.current = true;
        const question = ++asked.current;
        void readExplanations(member, group.name).then((all) => question === asked.current && setExplanations(all), () => (reading.current = false));
    };

    // The check the master asks that a number answers, on the sheet of whom it is asked of (ASK-12).
    const answersOf = (value: SheetValue): Line["answers"] => {
        const index = requestedRow(requested, member, value.field) ?? (value.besideField === undefined ? undefined : requestedRow(requested, member, value.besideField));
        const check = requested?.checks.find((one) => one.index === index);
        return requested === undefined || index === undefined || check === undefined ? undefined : { check: check.check, dice: check.dice, answer: () => requested.answer(index) };
    };

    const entryFrom = new Map(values.flatMap((value) => (value.entries ?? []).map((entry) => [entryField(value, entry.item), entry.from] as const)));

    // A number's tooltip: the check it answers, how it is made, without its own name, and else its free roll when the system rolls it (D-280).
    const tip = (value: SheetValue): string | undefined => {
        // An entry of a list worked out entry by entry says how it is made from the sheet's own data, never from the card's explanations.
        const parts = (entryFrom.get(value.field) ?? explanations?.get(value.field))?.map((part) => shownText(readableIds(part, fields)));
        const answers = answersOf(value);
        const free = value.roll === undefined || answers !== undefined ? undefined : t("Free roll {dice} · not logged", { dice: shownNotation(value.roll.notation) });
        // What its dice do past rolling, in words, as exploding once (D-292).
        const words = free === undefined ? undefined : notationLabel(value.roll?.words);
        const lines = [answers === undefined ? undefined : t("Answers the master: {check}", { check: answers.check }), besideLine(value, fields), stageLine(value), parts?.join(" · "), oddsLine(value.roll), free, words]
            .filter((line) => line !== undefined);
        return lines.length === 0 ? undefined : lines.join("\n");
    };

    // One stop of the Tab key for a group's numbers; the arrows move among them.
    const onKeyDown = (event: KeyboardEvent): void => {
        const step = arrowStep(event.key);
        const stops = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[data-stop]")];
        const at = stops.indexOf(document.activeElement as HTMLElement);

        if (step !== 0 && at >= 0) {
            event.preventDefault();
            const next = Math.min(stops.length - 1, Math.max(0, at + step));
            setCurrent(next);
            stops[next].focus();
        }
    };

    // A list the system works out entry by entry is a line for each entry, each a stop of the keyboard as a number.
    const reachable = values.flatMap((value) => entryValues(value) ?? [value]).filter((value) => value.roll !== undefined || tip(value) !== undefined).map((value) => value.field);
    const stop = (field: string): number | undefined => (!reachable.includes(field) ? undefined : reachable.indexOf(field) === Math.min(current, reachable.length - 1) ? 0 : -1);
    const throwOf: FreeRoll = (roll, shown) => onRoll(roll, shown, member);
    const title = systemWord("groups", group.name) ?? systemWord("words", group.name);
    // A value alone in its card, named as the card is, as Cyberware in Cyberware, has its name once, in the card's head: a screen reader still hears it.
    const titled = values.length === 1 && card.items === undefined && phraseLabel(label(values[0].field)).toLowerCase() === (title ?? group.name).toLowerCase();
    const line = (value: SheetValue): Line => ({
        value,
        label: label(value.field),
        fields,
        tip: tip(value),
        tabIndex: stop(value.field),
        onRoll: throwOf,
        answers: answersOf(value),
        ...(titled ? { titled } : {}),
    });
    // A card with the number the master asks stays open while it is asked.
    const lit = values.some((value) => answersOf(value) !== undefined);
    return (
        <Card
            name={group.name}
            title={title}
            icon={group.icon ?? cardIcons.plain}
            layout={layout}
            preview={preview(card, label, fields)}
            onReach={explain}
            held={lit}
            first={first}
            kept={kept}
        >
            {own !== undefined && !ownBroken && (
                <ExtensionRoot
                    widget={own.owner}
                    loaded={own.module}
                    kind="ext-group"
                    onBroken={() => setOwnBroken(true)}
                    draw={() => (
                        <OwnGroup
                            owner={own.owner}
                            module={own.module}
                            group={group}
                            sheet={sheet}
                            who={member}
                            gender={gender}
                            fields={fields}
                            onRoll={throwOf}
                            answers={(field) => {
                                const all = [...group.values, ...(group.items ?? []).flatMap((item) => item.values)];
                                const value = all.find((one) => [one.field, one.besideField].some((name) => name?.toLowerCase() === field.trim().toLowerCase()));
                                return value === undefined ? undefined : answersOf(value);
                            }}
                            act={actOn}
                        />
                    )}
                />
            )}
            {(own === undefined || ownBroken) && layout === "table" && values.length > 0 && (
                <div class="rows" onKeyDown={onKeyDown}>
                    {values.map((value) => <ValueRows key={value.field} value={value} line={line} />)}
                </div>
            )}
            {(own === undefined || ownBroken) && layout === "table" && <ItemsTable group={card} fields={fields} onRoll={throwOf} />}
            {(own === undefined || ownBroken) && layout === "tiles" && (
                <div class="tiles" style={{ "--tile-word": String(longestWord(values.map((value) => label(value.field)))) }} onKeyDown={onKeyDown}>
                    {values.map((value) => <Tile key={value.field} {...line(value)} />)}
                </div>
            )}
            {(own === undefined || ownBroken) && layout === "rows" && (
                <div class="rows" onKeyDown={onKeyDown}>
                    {values.map((value) => <ValueRows key={value.field} value={value} line={line} />)}
                </div>
            )}
            {page !== undefined && <PageLink page={page} who={member} />}
        </Card>
    );
}

/** A card of the sheet the player opens and closes (D-284): its icon and title on the left, what it holds while closed, the chevron on the right. */
export function Card(
    { name, title, icon, layout, preview, onReach, held, first, kept, children }: {
        name: string;
        /** Its title in the page's language, where its name, which keeps it open or closed, is English. */
        title?: string;
        /** Whether it starts open on a phone too. */
        first?: boolean;
        icon: string;
        layout: string;
        preview?: string;
        onReach?: () => void;
        held?: boolean;
        /** Remembered by this name in place of its own, and open at first or not, as a sheet read by an author. */
        kept?: { key: string; open: boolean; } | undefined;
        children: ComponentChildren;
    },
)
{
    const [chosen, toggle] = useOpen(kept?.key ?? name, first, kept?.open);
    const open = chosen || held === true;
    return (
        <details class={`group group-${layout}`} open={open} onPointerEnter={onReach} onFocusIn={onReach}>
            <CardHeader icon={icon} title={<h3>{title ?? name}</h3>} preview={preview} open={open} onToggle={toggle} />
            {children}
        </details>
    );
}

/** The line under the name in pieces: a value with the system's icon has it before its word, as the mood its face (D-643). */
function HeadlinePieces({ parts }: { parts: HeadlinePart[]; })
{
    return (
        <>
            {parts.map((part, index) =>
                part.icon === undefined ? <Fragment key={index}>{part.text}</Fragment> : (
                    <span key={index} class="headline-value">
                        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
                            <path d={part.icon} />
                        </svg>
                        {part.text}
                    </span>
                )
            )}
        </>
    );
}

/** A number of a card: its value, label, tooltip, its stop of the Tab key, what throws it, and the check the master asks that it answers. */
interface Line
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
function Tile(props: Line)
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
function ValueRows({ value, line }: { value: SheetValue; line: (value: SheetValue) => Line; })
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
function entryValues(value: SheetValue): SheetValue[] | undefined
{
    return value.entries === undefined || value.entries.length === 0
        ? undefined
        : value.entries.map((entry) => ({ field: entryField(value, entry.item), text: entry.text, marks: 0, ...(entry.roll === undefined ? {} : { roll: entry.roll }) }));
}

/** The key of an entry's line, apart from every field's: the list's field and the entry's name. */
function entryField(value: SheetValue, item: string): string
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
function RollMark({ roll }: { roll: SheetRoll; })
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
function oddsLine(roll: SheetRoll | undefined): string | undefined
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
function stageLine(value: SheetValue): string | undefined
{
    return value.load?.stage === undefined ? undefined : t("{stage}, by the weight you carry: the master knows what it brings", { stage: systemText(value.load.stage) });
}

/** A word of the system, as a load's stage or what makes a roll worse, in the campaign's language. */
function systemText(word: string): string
{
    return systemWord("words", word) ?? word;
}

/**
 * A group the items of a list give, as the attacks: a head with the labels of their values, then an item a line, with its values. What is inside another
 * thing stands under it, a step in for each level, and its container opens and closes it, as a tree of files (D-431).
 */
function ItemsTable({ group, fields, onRoll }: { group: SheetGroup; fields: ReadonlySet<string>; onRoll: FreeRoll; })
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
 * The counters of a thing carried, at the end of its line, under its name where the line has no room: each its name in the system's words, then its value
 * over its most with the gauge under them.
 */
function OwnCounters({ counters, fields }: { counters: SheetValue[]; fields: ReadonlySet<string>; })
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
function CounterMarks({ counter, quiet = false }: { counter: { value: number; max: number; }; quiet?: boolean; })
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
function itemName(name: string): string
{
    // A thing of the system, as Unarmed Strike, in the campaign's language (playtest 15).
    const said = systemWord("words", name) ?? name;
    return said.charAt(0).toLocaleUpperCase() + said.slice(1);
}

/** Flashes its content once when its text changes, as when a number goes down. */
function Changing({ text, children }: { text: string; children: ComponentChildren; })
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

/** The fields of someone's line and sheet, which the labels read to tell a field's short name. */
function sheetFields(member: Member, sheet: SheetGroup[]): ReadonlySet<string>
{
    return new Set([...member.counters, ...sheet.flatMap((group) => group.values)].map((value) => value.field));
}

/** What a closed group says of itself: its first values, or its items, in the words its open card writes them. */
function preview(group: SheetGroup, label: (field: string) => string, fields: ReadonlySet<string>): string
{
    if (group.items !== undefined) {
        // The group's own values first, as the money above the things carried: their text alone, as the card is narrow.
        return [...group.values.map((value) => valueWords(value, fields)), ...group.items.map((item) => itemName(item.item))].join(" · ");
    }

    // A value named as the card is, as Features in Features, by its words alone.
    const title = (systemWord("groups", group.name) ?? group.name).toLocaleLowerCase();
    return group.values.slice(0, 4).map((value) => {
        const name = phraseLabel(label(value.field));
        const words = valueWords(value, fields);
        return name.toLocaleLowerCase() === title ? words : `${name} ${words}`;
    }).join(" · ");
}

/** A value in a line of words, as its card writes it: a list's items by their names, money by its coins, any other its text. */
function valueWords(value: SheetValue, fields: ReadonlySet<string>): string
{
    if (widgetOf(value) === "list") {
        return listText((value.items ?? []).map((item) => itemLabel(item, fields)));
    }

    if (value.coins !== undefined && value.coins.length > 0) {
        return value.coins.map(({ coin, count }) => `${count} ${shownText(coin)}`).join(" ");
    }

    // A counter by what is left of it, as 3/5, never the field beside it, as the most it holds written there.
    if (value.counter !== undefined) {
        return shownText(value.text, value.kind);
    }

    return shownText(besideLabel(value) ?? value.text, value.kind);
}
