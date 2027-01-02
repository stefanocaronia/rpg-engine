// Someone's sheet (D-273, D-276, D-284): a band with their line and effects, then the system's groups as cards, those of a few short numbers in a rail beside
// the others in columns that stay as the player opens and closes them (D-383), and the page's text the whole width, in two columns where there is room, the
// player character's story in a card of its own, where the player writes their own character's story (D-373); a click on a number the system rolls throws it for fun (D-280), and its tooltip says how it is made
// (FOR-8). While the master asks a roll, the number its check names lights up and answers it (D-330, ASK-12). A companion who keeps no sheet shows the stat
// block of its creature (D-275).
import { type ComponentChildren, Fragment } from "preact";
import { useContext, useEffect, useRef, useState } from "preact/hooks";
import { itemVerbs, thingKey, thingVerbs, verbLabel } from "../acts/acts.ts";
import { ThingVerbsContext, usePlayerActs } from "../acts/names.tsx";
import { readExplanations } from "../api.ts";
import type { HeadlinePart, Member, SheetCards, SheetGroup, SheetValue, ShownChoices, ShownScene } from "../data.ts";
import { ExtensionRoot } from "../packages/page-code.tsx";
import { PackageCards, WidgetCards, WidgetsContext } from "../packages/widgets.tsx";
import { CardHeader, useOpen } from "../parts/card.tsx";
import { ChangedLine } from "../parts/changed.tsx";
import { besideLabel, memberPlaceLabel, notationLabel } from "../parts/game-words.ts";
import { cardIcons, Icon } from "../parts/icons.tsx";
import { fieldLabel, groupLabels, itemLabel, phraseLabel, readableIds, shownNotation, shownText } from "../parts/labels.ts";
import { arrangedGroups, groupLayout, longestWord, orderedValues, widgetOf, withoutEquippedTwice } from "../parts/layout.ts";
import { knowersOf, Markdown, plainLine } from "../parts/markdown.tsx";
import { MoodFace, moodLabel } from "../parts/mood.tsx";
import { PictureSpot } from "../parts/picture.tsx";
import { besideWord, memberStatus } from "../parts/status.tsx";
import { Effects, ValueDrawing } from "../parts/widgets.tsx";
import { ChoicesNotice } from "../play/choices.tsx";
import { requestedRow, useRequested } from "../play/requested.ts";
import { FixedColumns } from "../shell/columns.tsx";
import { arrowStep, listText, systemWord, t } from "../text.ts";
import { itemName, ItemsTable } from "./items.tsx";
import { OwnGroup, useOwnGroup } from "./own-group.tsx";
import { linkedPage, PageLink } from "./page-link.tsx";
import { MemberToken } from "./party.tsx";
import { PersonBoxes, personBoxes, personFields, PersonPanel, type PersonShown, personShown } from "./person-panel.tsx";
import { StoryBox } from "./story.tsx";
import { besideLine, Changing, entryField, entryValues, type FreeRoll, type Line, oddsLine, shownBeside, stageLine, Tile, ValueRows } from "./values.tsx";

// The cards of the page's text, after the system's groups, the whole width: the player character's story in the player's words, then the rest of the text.
const descriptionCard = "Description";

const backstoryCard = "Backstory";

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
                    {/* Around its groups, the packages' cards that ask for the rail (D-511), first those below 0 (API 34); a rail with neither stays empty, and takes no room. */}
                    <div class="rail">
                        <PackageCards page="sheet" rail lead who={member.name} view={member} />
                        {rail.map(group)}
                        <PackageCards page="sheet" rail who={member.name} view={member} />
                    </div>
                    <div class="sheet-main">
                        {/* The packages' cards below 0, as who works for the character: seen with no scroll (API 34). */}
                        <WidgetCards place="page" page="sheet" who={member.name} view={member} lead />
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
                        <WidgetCards place="page" page="sheet" who={member.name} view={member} lead={false} />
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

/** The labels of a group's fields, as its card writes them: shorter where they share words, as the saving throws. */
function labelsOf(group: SheetGroup, fields: ReadonlySet<string>): (field: string) => string
{
    const labels = groupLabels(group.values.map((value) => value.field), fields);
    return (field) => labels.get(field) ?? fieldLabel(field, fields);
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
