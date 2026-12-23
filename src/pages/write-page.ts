import { join } from "node:path";
import { files } from "../core/store.ts";
import { comparableText, withArticle } from "../core/text.ts";
import { holdRefusal } from "./containers.ts";
import { changeFields, type FieldChange, holdsNestedList, joinPageFile, readFields, splitPageFile } from "./file.ts";
import { baseChain, baseFieldOf, baseValue, derivedPages, ownFieldChange, sameAsBase } from "./inheritance.ts";
import { introductionText, partContent, readSection, repeatedNames, secretNames, sectionTitles, type TextMode, trimBlankLines, writeText } from "./markdown.ts";
import { type ListHolder, pageListType, strayEntry, strayListedMessage } from "./page-lists.ts";
import { isKind, notKindReason } from "./stacks/kinds.ts";
import { checkStackEdits, checkStacks, checkStrayStacks, isKindNamed } from "./stacks/writes.ts";
import { canHold, checkStandardFields, containerFieldOf, containerFields, isFieldName, isStandardField, misspelledStandardField, newPageFields } from "./standard-fields.ts";
import { alwaysInList, alwaysInMessage, heldSystemPageMessage, hidingMessage, readOnlyMessage, systemLabel, titleTakenMessage } from "./system-pages.ts";
import { strayThing, strayThingsMessage } from "./things.ts";
import { type PageType, pageTypeNames, pageTypes, worldFolderName } from "./types.ts";
import {
    checkPageName,
    findPage,
    heldNames,
    holdersOf,
    holdingField,
    holdingFields,
    isCountedItem,
    linksIn,
    locate,
    type Page,
    pagesWithName,
    readPage,
    systemPagesTitled,
    textsIn,
    validHoldersOf,
    withPage,
    type World,
} from "./world/index.ts";

/** What to change on a page: its fields, and the text of its introduction, of one section or of one secret. */
export interface PageChange extends FieldChange
{
    text?: string;
    /** The whole text of the page, its sections and secrets included, in place of the one it has: as its author writes it by hand (D-642). */
    body?: string;
    /** The section or secret that `text` is for; the introduction if left out. */
    section?: string;
    /** Add `text` at the end instead of replacing. */
    append?: boolean;
    /** Create the missing `section` as a secret block, `> [!secret] Name`, instead of a heading. */
    secret?: boolean;
    /** By list, what the packs a write opened add to stacks already there, by kind (STK-14): those counts grow by it, as openPacks merged them. */
    opened?: Record<string, Record<string, number>>;
    /** Whether a stack's count is set with set, as where nothing is played (AUT-5), and never sent to change. */
    setsCounts?: boolean;
}

/**
 * Writes a page: creates it when there is no page with that name and `type` is given, then applies the change. A change that leaves the page as it was writes nothing.
 * Fields keep the names the page gives them, and a list it inherits becomes its own before items are added or removed (INH-5, INH-7).
 */
export function writePage(world: World, name: string, type: PageType | undefined, requested: PageChange): { page: Page; created: boolean; changed: boolean; mode?: TextMode; retyped?: Page; }
{
    const existing = findPage(world, name);

    // The campaign only reads the pages of its game system, and never hides one with a page of its own (SYS-4, SYS-6).
    if (existing?.system !== undefined) {
        throw new Error(type === undefined || alwaysInList(world, existing) !== undefined ? readOnlyMessage(existing, [], world) : hidingMessage(existing, type));
    }

    // Nor does a new item take the name in the campaign's language of one of the system, a double beside it (CON-13); a creature of the campaign may, as its kind.
    const titled = existing === undefined && type === "item" ? systemPagesTitled(world, name).filter((page) => page.type === "item") : [];

    if (titled.length > 0) {
        throw new Error(`${titleTakenMessage(name.trim(), titled, world.language)} Nothing written.`);
    }

    // A type given to a page that has another changes it (D-159): the file moves to the folder of its new type.
    const retyped = existing !== undefined && type !== undefined && existing.type !== type ? existing : undefined;
    checkChange(existing, type, requested);

    if (retyped !== undefined && type !== undefined) {
        checkRetype(world, retyped, type);
    }

    const pageType = type ?? existing?.type;
    checkStackEdits(world, existing, requested);
    const fields = existing === undefined ? requested : { ...requested, ...ownFieldChange(world, existing, requested) };
    checkUnset(world, existing, requested.unset ?? [], fields.unset ?? []);
    const change = existing === undefined && type !== undefined ? { ...fields, set: { ...newPageFields(type), ...fields.set } } : fields;
    const mode = textMode(change);
    const path = existing !== undefined && retyped === undefined ? existing.path : newPagePath(world, existing?.name ?? name, pageType);
    const fullPath = join(world.root, path);
    const file = existing === undefined ? { body: "" } : splitPageFile(files().fresh(join(world.root, existing.path)) ?? "");
    const changedFields = [...Object.keys(change.set ?? {}), ...Object.keys(change.add ?? {}), ...Object.keys(change.remove ?? {})];
    const frontmatter = withoutBaseValues(world, existing, { name, type: pageType, path }, changedFields, changedFields.length > 0 || change.unset !== undefined ? changeFields(file.frontmatter, change, path) : file.frontmatter);
    const written = { name: existing?.name ?? name, type: pageType, path, fields: readFields(frontmatter, path), body: file.body };
    const body = change.body !== undefined
        ? trimBlankLines(change.body.replaceAll("\r\n", "\n"))
        : change.text === undefined || mode === undefined
        ? file.body
        : writeOwnText(withPage(world, existing, written), written, { ...change, text: change.text, mode });
    checkNames(name, file.body, body);

    if (changedFields.length > 0) {
        const fields = readFields(frontmatter, path);
        checkStandardFields(pageType, fields, changedFields);
        checkContainers(world, existing, { name: existing?.name ?? name, type: pageType }, fields, changedFields, { opened: requested.opened ?? {}, setsCounts: requested.setsCounts === true });
        checkStrayStacks(world, existing, { name: existing?.name ?? name, type: pageType }, fields, changedFields);
        checkEquipped(world, existing, existing?.name ?? name, fields, changedFields);
        checkPageLists(world, existing, { name: existing?.name ?? name, type: pageType, body, fields }, fields, changedFields);
        checkDeepLists(world, existing, { name: existing?.name ?? name, type: pageType }, fields, changedFields);
    }

    const newText = joinPageFile({ frontmatter, body });

    if (existing !== undefined && retyped === undefined && newText === joinPageFile(file)) {
        return { page: existing, created: false, changed: false, mode };
    }

    files().write(fullPath, newText);

    if (retyped !== undefined) {
        files().remove(join(world.root, retyped.path));
    }

    return { page: readPage(world.root, fullPath), created: existing === undefined, changed: true, mode, retyped };
}

/** Checks the fields of a change on a page of a type: names a field can have, no list inside a list, and each field given once. Items may be added to a list and removed from it together. */
export function checkFieldChange(type: PageType | undefined, change: FieldChange): void
{
    for (const name of [...Object.keys(change.set ?? {}), ...Object.keys(change.add ?? {})]) {
        if (!isFieldName(name)) {
            throw new Error(`"${name}" cannot be a field name: start with a letter, and use only letters, digits, - and _.`);
        }
    }

    for (const [name, value] of [...Object.entries(change.set ?? {}), ...Object.entries(change.add ?? {})]) {
        if (holdsNestedList(value)) {
            throw new Error(`"${name}" would hold a list inside a list, which a field cannot hold. Give a list of links or text, such as ["[[A]]", "[[B]]"].`);
        }
    }

    const set = Object.keys(change.set ?? {});
    const unset = change.unset ?? [];

    // Removing a field in two spellings removes both, as written: only giving a value twice is unclear.
    for (const names of [set, Object.keys(change.add ?? {}), Object.keys(change.remove ?? {})]) {
        const [repeated] = repeatedFieldNames(type, names);

        if (repeated !== undefined) {
            throw new Error(`The field ${repeated} is given twice: give each field once.`);
        }
    }

    // A list changed item by item counts once, however many items are added and removed; so does a field removed in several spellings.
    const lists = new Map([...Object.keys(change.add ?? {}), ...Object.keys(change.remove ?? {})].map((name) => [fieldKey(type, name), name]));
    const removed = new Map(unset.map((name) => [fieldKey(type, name), name]));
    const [twice] = repeatedFieldNames(type, [...set, ...removed.values(), ...lists.values()]);

    if (twice !== undefined) {
        throw new Error(`The field ${twice} is given in two ways (set, unset, or add and remove): give it in one.`);
    }
}

/**
 * A page changes type only when it still fits where it is and what it holds still fits in it (CON-1, D-159); a creature that pages derive from keeps its type,
 * or they would derive from nothing (INH-2).
 */
function checkRetype(world: World, page: Page, type: PageType): void
{
    const derived = derivedPages(world, page).map((other) => other.name);

    if (derived.length > 0) {
        const kind = page.type ?? "page";
        throw new Error(`${page.name} is the ${kind} that ${derived.join(", ")} ${derived.length === 1 ? "derives" : "derive"} from: as ${withArticle(type)} it would leave them deriving from nothing. Give them another ${kind} first.`);
    }

    if (isCountedItem(world, page)) {
        throw new Error(`${page.name} is a kind, counted in stacks: as ${withArticle(type)} those stacks would count nothing. Give the stacks another kind first.`);
    }

    const holder = validHoldersOf(world, page)[0];

    if (holder !== undefined && !canHold(holder.type, type)) {
        throw new Error(`${page.name} is in ${holder.name}, which holds no ${type}: move it where ${withArticle(type)} can be first, then change its type.`);
    }

    const own = containerFieldOf(page.type);
    const held = own === undefined ? [] : heldNames(page).flatMap((name) => world.pages.filter((other) => comparableText(other.name) === comparableText(name)));
    const misfit = held.find((other) => !canHold(type, other.type));

    if (misfit !== undefined || (held.length > 0 && containerFieldOf(type) !== own)) {
        const what = misfit === undefined ? `the things in its ${own ?? "fields"}` : misfit.name;
        throw new Error(`${page.name} holds ${what}, which ${withArticle(type)} does not hold there: move them out first, then change its type.`);
    }
}

/**
 * Writes the text of a change on the page as it will be written, with its creature. A section or secret, or the introduction, that the page shows only from a base
 * becomes its own, of the same kind: a secret stays a secret, and text added to it starts from the base's text, as items added to an inherited list (INH-13, D-124).
 * The base does not change.
 */
function writeOwnText(world: World, page: Page, change: PageChange & { text: string; mode: TextMode; }): string
{
    const body = page.body;

    if (change.section === undefined) {
        const introducer = change.mode === "append" && introductionText(body) === "" ? baseChain(world, page).find((base) => introductionText(base.body) !== "") : undefined;
        return introducer === undefined ? writeText(body, change.text, { mode: change.mode }) : writeText(body, joinTexts(introductionText(introducer.body), change.text), { mode: "replace" });
    }

    const inherited = readSection(body, change.section) !== undefined ? undefined : basePart(world, page, change.section);

    if (inherited !== undefined && change.mode === "remove") {
        throw new Error(`${page.name} has no section or secret "${change.section}" of its own: it shows the one of ${inherited.base.name}. To remove it for everything that derives from ${inherited.base.name}, remove it there.`);
    }

    const text = inherited === undefined || change.mode !== "append" ? change.text : joinTexts(inherited.content, change.text);
    return writeText(body, text, { section: change.section, mode: change.mode, secret: change.secret === true || inherited?.secret === true });
}

function joinTexts(first: string, second: string): string
{
    return [first, second.trim()].filter((part) => part !== "").join("\n\n");
}

/** The nearest base that has a section or secret with this name, with its own text and kind. */
function basePart(world: World, page: Page, name: string): { base: Page; secret: boolean; content: string; } | undefined
{
    for (const base of baseChain(world, page)) {
        const part = partContent(base.body, name);

        if (part !== undefined) {
            return { base, ...part };
        }
    }

    return undefined;
}

/** The frontmatter without the changed fields whose value the page would read from its bases all the same: a page holds only its differences (INH-9, D-125). */
function withoutBaseValues(world: World, existing: Page | undefined, page: { name: string; type?: PageType; path: string; }, changed: string[], frontmatter: string | undefined): string | undefined
{
    if (changed.length === 0) {
        return frontmatter;
    }

    // When the base changes, its creature or its item, every value the page holds is checked against the new one.
    const written = { name: existing?.name ?? page.name, type: existing?.type ?? page.type, path: page.path, fields: readFields(frontmatter, page.path), body: "" };
    const now = withPage(world, existing, written);
    const base = baseFieldOf(written.type);
    const checked = base !== undefined && changed.some((field) => comparableText(field) === base) ? Object.keys(written.fields) : changed;
    const same = checked.filter((field) => Object.hasOwn(written.fields, field) && sameAsBase(now, written, field));
    return same.length === 0 ? frontmatter : changeFields(frontmatter, { unset: same }, page.path);
}

/** How a change writes its text: added at the end, in place of the old text, or, empty for a section or secret, removing it. */
function textMode(change: PageChange): TextMode | undefined
{
    if (change.text === undefined) {
        return undefined;
    }

    if (change.append) {
        return "append";
    }

    return change.section !== undefined && change.text.trim() === "" ? "remove" : "replace";
}

function checkChange(existing: Page | undefined, type: PageType | undefined, change: PageChange): void
{
    // A new type alone is a change: the page moves to the folder of that type (D-159).
    const changesSomething = [change.set, change.unset, change.add, change.remove, change.text, change.body].some((part) => part !== undefined) || (type !== undefined && existing?.type !== type);

    if (existing !== undefined && !changesSomething) {
        throw new Error(`Nothing to write on ${existing.name}: give fields to set, add or remove, or text.`);
    }

    if (change.body !== undefined && (change.text !== undefined || change.section !== undefined || change.append === true)) {
        throw new Error("Give the page's whole text alone, or its introduction, a section or a secret with text: not both.");
    }

    if (change.section?.trim() === "") {
        throw new Error("Give the title of the section, or leave the section out to write the introduction.");
    }

    if (/\[!secret\]/i.test(change.section ?? "")) {
        throw new Error("Give only the secret's name, as Page#Name, and add secret to create it: the [!secret] mark is written for you.");
    }

    if (/[\r\n]/.test(change.section ?? "")) {
        throw new Error("A section or secret name must be one line: write the name without line breaks.");
    }

    if (change.secret && change.section === undefined) {
        throw new Error("Give the secret's name, as Page#Name, to write a secret.");
    }

    if (change.append && change.text?.trim() === "") {
        throw new Error("Give the text to add. To remove a section or secret, write empty text without append.");
    }

    checkSecretOverIntroduction(existing, change);
    checkFieldChange(existing?.type ?? type, change);
}

/**
 * An introduction with text of its own is never replaced by a text that is only a secret: the master meant to add the secret, and the text would be lost (D-245).
 * A new page, or one without such text, may hold a secret alone.
 */
function checkSecretOverIntroduction(existing: Page | undefined, change: PageChange): void
{
    const text = change.text?.replace(/\r\n/g, "\n") ?? "";

    if (existing === undefined || change.section !== undefined || change.append || !/\[!secret\]/i.test(text) || introductionText(text) !== "" || introductionText(existing.body) === "") {
        return;
    }

    const name = text.match(/\[!secret\][ \t]*([^\n]*)/i)?.[1].trim() || "Name";
    throw new Error(
        `The introduction of ${existing.name} would hold only a secret, and its text would be lost: write the secret as ${existing.name}#${name} with secret, or give append to add it. Nothing changed.`,
    );
}

/** Only a field the page writes can be removed: one it only inherits is held by its base, which the message names. `written` are the names as the page writes them. */
function checkUnset(world: World, existing: Page | undefined, requested: string[], written: string[]): void
{
    requested.forEach((name, index) => {
        if (existing === undefined || !Object.hasOwn(existing.fields, written[index] ?? name)) {
            const base = existing === undefined ? undefined : baseValue(world, existing, name);
            const from = base === undefined ? "" : ` It reads ${base.name} from ${base.base.name}: remove it there, or set it on ${existing?.name} to hold a value of its own.`;
            throw new Error(`${existing?.name ?? "A new page"} has no field "${name}" to remove.${from}`);
        }
    });
}

/** The names that give the same field more than once. */
function repeatedFieldNames(type: PageType | undefined, names: string[]): string[]
{
    const keys = names.map((name) => fieldKey(type, name));
    return names.filter((_, index) => keys.indexOf(keys[index]) !== index);
}

/** How fields are told apart: a free field in any case (INH-5); a standard one only as written, since in another case it is another field, which the engine does not read. */
function fieldKey(type: PageType | undefined, name: string): string
{
    return isStandardField(type, name) || misspelledStandardField(type, name) !== undefined ? name : comparableText(name);
}

/** Sections and secrets need unique names within a page, so that Page#Name always finds one place. */
function checkNames(page: string, oldBody: string, newBody: string): void
{
    const alreadyRepeated = repeatedNames(oldBody).map(comparableText);
    const [repeated] = repeatedNames(newBody).filter((name) => !alreadyRepeated.includes(comparableText(name)));

    if (repeated === undefined) {
        return;
    }

    if (sectionAndSecretNames(oldBody).includes(comparableText(repeated))) {
        throw new Error(`${page} already has a section or secret named "${repeated}", and names must be unique in a page. To change it, write ${page}#${repeated}; for a new one, pick another name.`);
    }

    throw new Error(`The text names "${repeated}" twice: give each section or secret of ${page} its own name.`);
}

function sectionAndSecretNames(body: string): string[]
{
    return [...sectionTitles(body), ...secretNames(body)].map(comparableText);
}

/**
 * A container lists only what it can hold, never what holds it, nor what is already elsewhere (CON-1, CON-3, CON-7). Only the entries a write adds are checked:
 * the others are validate's.
 */
function checkContainers(
    world: World,
    existing: Page | undefined,
    page: { name: string; type?: PageType; },
    fields: Record<string, unknown>,
    changedFields: string[],
    counts: { opened: Record<string, Record<string, number>>; setsCounts: boolean; },
): void
{
    const own = containerFieldOf(page.type);

    for (const field of containerFields.filter((candidate) => changedFields.includes(candidate))) {
        const before = new Set(linksIn(existing?.fields[field]).map(comparableText));
        const added = linksIn(fields[field]).filter((name) => !before.has(comparableText(name)));

        // In a field the type does not use, taking things out is always allowed: it is how such a field is cleaned.
        if (field !== own) {
            if (added.length > 0) {
                throw new Error(wrongContainerField(page, field));
            }

            continue;
        }

        const holder = existing ?? { ...page, path: "", fields: {}, body: "" };
        checkStacks(world, holder, field, existing?.fields[field], fields[field], { opened: counts.opened[field] ?? {}, setsCounts: counts.setsCounts });

        // A link alone to a kind is a stack of 1 (STK-1), never a page in this container.
        for (const target of added.filter((name) => !isKindNamed(world, name))) {
            const problem = holdProblem(world, holder, target);

            if (problem !== undefined) {
                throw new Error(problem);
            }
        }
    }
}

/** The entries a write adds to the system's page lists (SYS-14): pages of the list's type that exist, or sections; the others refused at once, with what each may mean. */
function checkPageLists(world: World, existing: Page | undefined, holder: ListHolder, fields: Record<string, unknown>, changedFields: string[]): void
{
    for (const field of changedFields) {
        const type = pageListType(world, field);
        const written = new Set(textsIn(existing?.fields[field]).map((entry) => entry.trim()));
        const strays = type === undefined ? [] : textsIn(fields[field]).filter((entry) => !written.has(entry.trim())).flatMap((entry) => strayEntry(world, holder, field, entry) ?? []);

        if (type !== undefined && strays.length > 0) {
            throw new Error(`${strayListedMessage(holder, field, type, strays)} Nothing changed.`);
        }
    }
}

/**
 * A deep list holds its things (SYS-15): a thing of the campaign it adds is in no other place, nor in another field of the same page, nor what holds the
 * holder (CON-3, CON-7); a kind, of the system or counted in stacks, may be listed in many. Only the entries a write adds are checked.
 */
function checkDeepLists(world: World, existing: Page | undefined, page: { name: string; type?: PageType; }, fields: Record<string, unknown>, changedFields: string[]): void
{
    const deep = world.system?.deepLists ?? [];
    const holder = existing ?? { ...page, path: "", fields: {}, body: "" };

    for (const field of changedFields.filter((one) => deep.some((list) => comparableText(list) === comparableText(one)))) {
        const before = new Set(linksIn(existing?.fields[field]).map(comparableText));
        const added = linksIn(fields[field]).filter((name) => !before.has(comparableText(name)) && pagesWithName(world, name).length > 0 && !isKindNamed(world, name));

        for (const target of added) {
            // As the write leaves the page: taking it out of the other field in the same call fits it.
            const other = holdingFields(world, { ...holder, fields }).find((one) => comparableText(one) !== comparableText(field) && linksIn(fields[one]).some((name) => comparableText(name) === comparableText(target)));
            const problem = other !== undefined
                ? `${target} is already in ${other} of ${holder.name}: a thing can be in one place only. To fit it, take it out first: write ${holder.name}, remove ${other}=[[${target}]], add ${field}=[[${target}]].`
                : holdProblem(world, holder, target, field);

            if (problem !== undefined) {
                throw new Error(problem.endsWith("Nothing changed.") ? problem : `${problem} Nothing changed.`);
            }
        }
    }
}

/**
 * What a character equips is an item of the campaign or a kind it carries a stack of (CON-12, STK-11), never another page of the game system, which no one holds (SYS-6),
 * nor text or a link to no page (CON-13).
 */
function checkEquipped(world: World, existing: Page | undefined, name: string, fields: Record<string, unknown>, changedFields: string[]): void
{
    if (!changedFields.includes("equipped")) {
        return;
    }

    const written = new Set(textsIn(existing?.fields.equipped).map((entry) => entry.trim()));
    const holder = { name, type: "character" as const, path: existing?.path ?? "" };
    const strays = textsIn(fields.equipped).filter((entry) => !written.has(entry.trim())).flatMap((entry) => strayThing(world, holder, "equipped", entry) ?? []);

    if (strays.length > 0) {
        throw new Error(`${strayThingsMessage(holder, "equipped", strays)} Nothing changed.`);
    }

    const before = new Set(linksIn(existing?.fields.equipped).map(comparableText));
    const kind = linksIn(fields.equipped).filter((link) => !before.has(comparableText(link))).map((link) => findPage(world, link)).find((page) => page?.system !== undefined && !isKind(world, page));

    // The unarmed strike is in every sheet's equipped without writing it (DAT-13): a page of the campaign derived from it would count twice.
    if (kind !== undefined && alwaysInList(world, kind) !== undefined) {
        throw new Error(`${alwaysInMessage(kind, alwaysInList(world, kind) ?? "")} Nothing changed.`);
    }

    if (kind !== undefined) {
        throw new Error(
            `${kind.name} is ${systemLabel(kind)}, a kind: no one wears or wields it. To equip ${name} with one, create it under a name of its own, such as "<name> of <whose>": `
                + `write "<name>", type item, set item=[[${kind.name}]], in ${name}; then add it to equipped. Nothing changed.`,
        );
    }
}

/**
 * Why `holder` cannot list the page named `target` (CON-1, CON-3): it cannot hold its type, it is that page or inside it, the page is already elsewhere,
 * or it is a page of the game system, which is nowhere (SYS-6).
 */
function holdProblem(world: World, holder: Page, target: string, deepList?: string): string | undefined
{
    const page = findPage(world, target);

    if (page?.system !== undefined) {
        return `${heldSystemPageMessage(page, holder, world, notKindReason(world, page))} Nothing changed.`;
    }

    if (page !== undefined && !canHold(holder.type, page.type)) {
        return holdRefusal(holder, page);
    }

    if (comparableText(target) === comparableText(holder.name) || (page !== undefined && locate(world, holder).chain.includes(page))) {
        return `${holder.name} cannot hold ${target}, which ${comparableText(target) === comparableText(holder.name) ? "is itself" : `holds ${holder.name}`}: a thing is never inside itself.`;
    }

    // A page that lists itself holds itself nowhere (CON-3): that is validate's to report.
    const elsewhere = holdersOf(world, target).find((other) => other.path !== holder.path && comparableText(other.name) !== comparableText(target) && (page === undefined || canHold(other.type, page.type)));
    // A page still to create cannot be a destination yet: create it first.
    const how = holder.path === "" ? `create ${holder.name} without it, then move, page ${target}, to ${holder.name}` : `use move, page ${target}, to ${holder.name}`;

    // Into a deep list a thing comes with write alone (SYS-15): taken out of where it is first.
    if (elsewhere !== undefined && deepList !== undefined) {
        const out = holdingField(world, elsewhere, target) ?? containerFieldOf(elsewhere.type) ?? "contains";
        return `${target} is already in ${elsewhere.name}: a thing can be in one place only. To fit it, take it out first: write ${elsewhere.name}, remove ${out}=[[${target}]]; then write ${holder.name}, add ${deepList}=[[${target}]].`;
    }

    return elsewhere === undefined ? undefined : `${target} is already in ${elsewhere.name}: a thing can be in one place only. To move it, ${how}.`;
}

/** Why a type does not list things in this field (CON-1): a character carries in inventory, places and items hold in contains, the other types hold nothing. */
function wrongContainerField(page: { name: string; type?: PageType; }, field: string): string
{
    const own = containerFieldOf(page.type);
    const what = `${page.name} is ${withArticle(page.type ?? "free page")}`;
    return own === undefined
        ? `${what}, which holds nothing, so ${field} would put nothing anywhere. A place holds places, characters and items; a character carries items; an item holds items.`
        : `${what}: what it holds goes in ${own}, not ${field}.`;
}

function newPagePath(world: World, name: string, type: PageType | undefined): string
{
    if (type === undefined) {
        throw new Error(`There is no page named ${name}. To create it, give its type: ${pageTypeNames.join(", ")}.`);
    }

    checkPageName(name);
    const path = `${worldFolderName}/${pageTypes[type]}/${name}.md`;

    if (files().exists(join(world.root, path))) {
        const problem = world.problems.find((candidate) => candidate.includes(path));
        throw new Error(`${path} already exists, but it cannot be read as a page${problem === undefined ? "" : `: ${problem}`}. Fix it or remove it by hand.`);
    }

    return path;
}
