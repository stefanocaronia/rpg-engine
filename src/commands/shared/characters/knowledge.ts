// What a character knows, as the player's view and a character agent's read it (D-250, VIEW-2, VIEW-3, VIEW-10): the pages it knows and the text of each as it knows it;
// with more than one player character, what any of them knows, and who (VIEW-12).
import { type LogEntry, readLog } from "../../../core/log.ts";
import { comparableText } from "../../../core/text.ts";
import {
    baseChain,
    hidesSections,
    inheritedByBase,
    introductionText,
    isPartyMember,
    isPlayerCharacter,
    type Link,
    links,
    locate,
    type Page,
    pagesWithNameOrAlias,
    parsePageReference,
    partContent,
    playerCharacters,
    readSection,
    secretBlocks,
    secretNames,
    sectionInLanguage,
    sectionsAbove,
    shownPart,
    stacksOf,
    systemPageNamed,
    textParts,
    textsIn,
    withLinksAsWords,
    withoutComments,
    withoutUnreadSecrets,
    type World,
} from "../../../pages/index.ts";
import type { Scene } from "../../../scene/index.ts";
import { type BeenAt, passageBetween, roadsOf, waysBesidePlaces } from "../places/index.ts";
import { readOpenScene } from "../scene/scene.ts";

/** What a character knows: the pages, and the secrets by the page that writes them. */
export interface Knowledge
{
    /** Whose knowledge it is: the player character, the one in the foreground when there are more (VIEW-12), or another character for the character agent voicing them (VIEW-10). */
    pc: Page;
    pages: Set<Page>;
    /** "coppa#veleno": the secrets it discovered, by the page that writes them and their name, as comparable text. */
    secrets: Set<string>;
    /** The ways of a town it knows by having been beside them (CIT-7), each with the points of those places, for the stretches the map shows; none known so if left out. */
    waysBeside?: Map<Page, BeenAt[]>;
    /** With more than one player character, what each of them knows (VIEW-12): the pages and secrets above are what any of them knows. */
    each?: Knowledge[];
    /** The author of a campaign for writing (AUT-6): the texts keep their comments, the author's own notes. */
    author?: true;
}

/** The player character: the first living character with role pc, else the first dead one; undefined before there is one. */
export function playerCharacter(world: World): Page | undefined
{
    const players = playerCharacters(world);
    return players.find((page) => page.fields.status !== "dead") ?? players[0];
}

/**
 * What the player characters know (VIEW-12): with one, its knowledge; with more, what any of them knows, living or dead, with what each does, and the one in the
 * foreground as whose it is. Undefined before there is one.
 */
export function playerKnowledge(root: string, world: World, wanted?: string): Knowledge | undefined
{
    const pc = foregroundCharacter(root, world, wanted);

    if (pc === undefined) {
        return undefined;
    }

    const players = playerCharacters(world);

    if (players.length === 1) {
        return knowledgeOf(root, world, pc);
    }

    // One read of the log for them all.
    const read = { log: readLog(root), scene: readOpenScene(root).scene };
    // A dead one knows what it knew at its death (D-480 (1)), while one of them lives.
    const living = players.some((player) => player.fields.status !== "dead");
    const each = players.map((player) => knowledgeOf(root, world, player, read, living && player.fields.status === "dead"));
    const waysBeside = new Map<Page, BeenAt[]>();

    for (const [way, points] of each.flatMap((one) => [...(one.waysBeside ?? [])])) {
        waysBeside.set(way, [...(waysBeside.get(way) ?? []), ...points]);
    }

    return { pc, pages: new Set(each.flatMap((one) => [...one.pages])), secrets: new Set(each.flatMap((one) => [...one.secrets])), waysBeside, each };
}

/**
 * What the author of a campaign for writing knows (D-625, AUT-6): every page of the campaign and of the game system, its creatures too, and every secret of every
 * page. Its pc is a stand-in, no page of the world: without a name, in no place, carrying nothing; the author's view never shows it.
 */
export function authorKnowledge(world: World): Knowledge
{
    const pages = [...world.pages, ...(world.system?.pages ?? [])];
    const secrets = pages.flatMap((page) => secretNames(page.body).map((name) => secretKey(page.name, name)));
    return { pc: author, pages: new Set(pages), secrets: new Set(secrets), author: true };
}

// The author's stand-in as the knowledge's pc: no name a link or a page could have, no path, no fields.
const author: Page = Object.freeze({ name: "", path: "", fields: Object.freeze({}), body: "" });

/** The knowledge with these pages known too, by each player character. */
export function withPagesKnown(knowledge: Knowledge, pages: Page[]): Knowledge
{
    const add = (one: Knowledge): Knowledge => ({ ...one, pages: new Set([...one.pages, ...pages]) });
    return pages.length === 0 ? knowledge : { ...add(knowledge), ...(knowledge.each === undefined ? {} : { each: knowledge.each.map(add) }) };
}

/** Who of the player characters knows a page, when more than one is played and only some of them do (VIEW-12); undefined otherwise. */
export function pageKnownBy(knowledge: Knowledge, page: Page): string[] | undefined
{
    return knownApart(knowledge, (one) => knowsPage(one, page));
}

/** Who of the player characters discovered a secret, by the page that writes it and its name, when more than one is played and only some of them did (VIEW-12). */
export function secretKnownBy(knowledge: Knowledge, page: Page, secret: string): string[] | undefined
{
    return knownApart(knowledge, (one) => one.secrets.has(secretKey(page.name, secret)));
}

/**
 * What a character knows (D-250, VIEW-10), the player's or another: what its knows lists, pages and the pages of its secrets; itself, the party when it is of it, and the
 * creatures they derive from (D-275, D-277), the quests the party took when it is of it, what it carries, the places around it, the characters and places of
 * the scenes it was in, and the places it was moved from and to, with those that hold them (D-316), and the passage between two levels it went across when it
 * is the only one (LVL-3); the pages of the game system but its creatures, which anyone
 * may read (SYS-2). Never a creature of the campaign it was not told of. As it was at its death, for a dead player character beside the living (VIEW-12): the
 * place it died in, never where it was moved after, nor the scenes after.
 */
export function knowledgeOf(root: string, world: World, pc: Page, read?: LogRead, atDeath = false): Knowledge
{
    const lived = read ?? { log: readLog(root), scene: readOpenScene(root).scene };
    const carried = [pc, ...world.pages.filter((page) => locate(world, page).chain.includes(pc))];
    // A link in knows, to a page or to one of its secrets, read with its secret (REV-1).
    const known = knownLinks(world, pc);
    const secrets = new Set(known.flatMap((link) => (link.secret === undefined ? [] : [secretKey(link.name, link.secret)])));
    const member = isPartyMember(pc);
    const where = atDeath ? placesAtDeath(lived, world, pc) : locate(world, pc).chain;
    const until = atDeath ? untilDeath(lived, pc) : lived;
    const been = livedOf(until, world, pc);
    const waysBeside = waysBesidePlaces(world, [...where, ...been].filter((page) => page.type === "place"));
    const pages = new Set<Page>([
        pc,
        // A secret discovered makes its page known, but a creature's: the secret is known, the creature's numbers stay the master's (D-254).
        ...known.flatMap((link) => (link.page === undefined || (link.secret !== undefined && link.page.type === "creature") ? [] : [link.page])),
        // The party, and the creatures its members derive from: the player knows a companion's stat block and the race of the character (D-275, D-277).
        ...[pc, ...(member ? world.pages.filter((page) => page.type === "character" && isPartyMember(page)) : [])].flatMap((page) => [
            page,
            ...baseChain(world, page).filter((base) => base.type === "creature"),
        ]),
        // The quests the player took (D-250).
        ...(member ? world.pages.filter((page) => page.type === "quest" && ["open", "done", "failed"].includes(String(page.fields.status))) : []),
        ...carried.filter((page) => page !== pc),
        // The kinds of the stacks it carries, as the campaign's Lembas (STK-12).
        ...carried.flatMap((holder) => stacksOf(world, holder).map((stack) => stack.kind)).filter((kind) => kind.system === undefined),
        ...where,
        // The places it was in, and those that hold them, as the regions it crossed (D-316).
        ...been.flatMap((page) => (page.type === "place" ? [page, ...locate(world, page).chain] : page.type === "character" ? [page] : [])),
        // The passage between two levels it went across, the only one between them (LVL-3).
        ...crossedOf(until, world, pc),
        // In a town, the ways beside where it has been, with no reveal (CIT-7).
        ...waysBeside.keys(),
    ]);
    return { pc, pages, secrets, waysBeside };
}

/** Whether the player character knows a page: one of the campaign it knows, or one of the game system but a creature (D-250). */
export function knowsPage(knowledge: Knowledge, page: Page): boolean
{
    return knowledge.pages.has(page) || (page.system !== undefined && page.type !== "creature");
}

/**
 * A page's text as the player character knows it (VIEW-3): its introduction, or that of its nearest base it knows; its sections and those it shows from the bases
 * it knows (INH-13), never a creature's (D-254), and of someone not of the party only those revealed; of the secrets, only those discovered, recorded by the page
 * that writes them (REV-2), from any base. A secret without a name is never known; comments are left out (LNK-2), but for the author (AUT-6).
 */
export function knownText(world: World, knowledge: Knowledge, page: Page): string
{
    const parts = shownParts(world, knowledge, page);
    return inKnownWords(world, knowledge, commentsShown(knowledge, [knownIntroduction(world, knowledge, page), ...parts.map((part) => part.text)].filter((text) => text !== "").join("\n\n")));
}

/**
 * The sections and secrets of a page the character reads, as knownText shows them (VIEW-3), in the same order: each by its name, whether it is a secret, the
 * page that writes it, and its own words as the character reads them, without the heading or the secret's marks.
 */
export function knownTextParts(world: World, knowledge: Knowledge, page: Page): { name: string; secret: boolean; holder: Page; text: string; }[]
{
    return shownParts(world, knowledge, page).map((part) => {
        const secret = isSecretText(part.text);
        const own = secret ? (secretBlocks(part.text)[0]?.text ?? "") : part.text.split("\n").slice(1).join("\n");
        return { name: part.name, secret, holder: part.holder, text: inKnownWords(world, knowledge, commentsShown(knowledge, own)).trim() };
    });
}

/**
 * A text as the character may read it (VIEW-3): a link to a page it does not know, or to none, written as its words, so that no name tells the page exists; a link
 * to a secret it has not discovered too, so that the secret's name tells nothing, and to a section that tells it nothing but its title, as one over a secret; a
 * secret written so that the engine does not read it as one, left out.
 */
export function inKnownWords(world: World, knowledge: Knowledge, text: string): string
{
    return withLinksAsWords(withoutUnreadSecrets(text), (link) => readsLink(world, knowledge, link));
}

/** Whether the character may read where a link points (VIEW-3): a page it knows, and of it a secret it discovered or a section that tells it more than its title. */
export function readsLink(world: World, knowledge: Knowledge, link: Link): boolean
{
    const known = [...pagesWithNameOrAlias(world, link.page), systemPageNamed(world, link.page)].filter((page): page is Page => page !== undefined && knowsPage(knowledge, page));
    const wanted = comparableText(link.section ?? "");
    const secrets = wanted === "" ? [] : known.flatMap((page) => secretNames(page.body).filter((name) => comparableText(name) === wanted).map((name) => secretKey(page.name, name)));
    const empty = wanted !== "" && secrets.length === 0 && known.length > 0 && known.every((page) => saysNothing(world, knowledge, page, link.section ?? ""));
    // A section of someone not of the party reads as a secret does: only once revealed (VIEW-3).
    const kept = wanted !== "" && secrets.length === 0 && known.length > 0
        && known.every((page) => keptFrom(world, knowledge, page) && shownPart(world, page, link.section ?? "")?.secret === false && knownParts(world, knowledge, page, link.section ?? "") === undefined);
    return known.length > 0 && !empty && !kept && (secrets.length === 0 || secrets.some((key) => knowledge.secrets.has(key)));
}

/**
 * The secrets a page's text shows (VIEW-3) that only some of the player characters discovered, when more than one is played, each by its name and with who
 * (VIEW-12); and the sections revealed so of someone not of the party.
 */
export function knownSecretsApart(world: World, knowledge: Knowledge, page: Page): { secret: string; who: string[]; }[]
{
    const kept = keptFrom(world, knowledge, page);
    const parts = [...partsOf(page), ...inheritedByBase(world, page).flatMap((group) => group.parts.map((part) => ({ ...part, holder: group.base })))];
    return parts.filter((part) => (kept || isSecretText(part.text)) && isShown(knowledge, page, part, kept)).flatMap((part) => {
        const who = isSecretText(part.text) ? secretKnownBy(knowledge, part.holder, part.name) : knownApart(knowledge, (one) => revealedSection(one, part.holder, part.name));
        return who === undefined ? [] : [{ secret: part.name, who }];
    });
}

/** Who of the player characters reads a section of a page by this name, when more than one is played and only some of them do (VIEW-12): of someone not of the party, who had it revealed. */
export function sectionKnownBy(world: World, knowledge: Knowledge, page: Page, section: string): string[] | undefined
{
    return keptFrom(world, knowledge, page) ? knownApart(knowledge, (one) => knowsPage(one, page) && knownParts(world, one, page, section) !== undefined) : pageKnownBy(knowledge, page);
}

/** A page's introduction as the character knows it (VIEW-3): its own, else that of its nearest base it knows; without comments, but for the author (AUT-6). */
export function knownIntroduction(world: World, knowledge: Knowledge, page: Page): string
{
    const introduction = introductionText(page.translated ?? page.body)
        || (baseChain(world, page).filter((base) => knowsPage(knowledge, base)).map((base) => introductionText(base.translated ?? base.body)).find((text) => text !== "") ?? "");
    return inKnownWords(world, knowledge, commentsShown(knowledge, introduction));
}

/**
 * The secrets the character discovered on pages not its own nor its bases', whose text its own page shows (VIEW-10), and the sections revealed of someone not of
 * the party (VIEW-3): each by its page and its name there, with its text; none it cannot read.
 */
export function discoveredSecrets(world: World, knowledge: Knowledge): { page: string; name: string; text: string; }[]
{
    const own = new Set([knowledge.pc, ...baseChain(world, knowledge.pc)]);
    return knownLinks(world, knowledge.pc).flatMap((link) => {
        const page = link.page === undefined || (link.secret ?? "") === "" || own.has(link.page) ? undefined : link.page;
        const part = page === undefined ? undefined : partContent(page.body, link.secret ?? "");
        const learned = part !== undefined && page !== undefined && (part.secret || hidesSections(world, page));
        return learned ? [{ page: link.name, name: link.secret ?? "", text: inKnownWords(world, knowledge, withoutComments(part.content)) }] : [];
    });
}

/** The scenes closed so far that a character was in, as the log keeps them (VIEW-10): with the game date, the title and the summary, the oldest first. */
export function scenesLivedBy(root: string, world: World, page: Page): { date?: string; title: string; summary: string; }[]
{
    const isSelf = (name: string): boolean => pagesWithNameOrAlias(world, parsePageReference(name).name)[0] === page;
    return readLog(root).filter((entry) => entry.type === "scene-closed").flatMap((entry) => {
        const data = entry.data as { title?: unknown; summary?: unknown; with?: unknown; left?: unknown; };
        const present = [...textList(data.with), ...textList(data.left)].some(isSelf);
        return present && typeof data.title === "string" ? [{ ...(entry.date === undefined ? {} : { date: entry.date }), title: data.title, summary: typeof data.summary === "string" ? data.summary : "" }] : [];
    });
}

/** The player character's story as the player sees it on the dashboard (D-373): the opening text of its page, without its secrets and comments, the master's. */
export function playerStory(page: Page): string
{
    return withoutComments(introductionText(page.body));
}

/**
 * The section or secret of a page the player character knows by this name (VIEW-3): a section whole, with its subsections and the secrets in it it discovered;
 * from a base, only one it knows, or a secret it discovered. Undefined when it knows none.
 */
export function knownPart(world: World, knowledge: Knowledge, page: Page, name: string): string | undefined
{
    const kept = knownParts(world, knowledge, page, name);
    return kept === undefined ? undefined : inKnownWords(world, knowledge, commentsShown(knowledge, kept.map((inner) => inner.text).join("\n\n")));
}

/** Whether a page's own text, not its bases', tells the character something: its introduction, or a section or secret of it the character may read (VIEW-3). */
export function writesKnownText(world: World, knowledge: Knowledge, page: Page): boolean
{
    const said = (text: string | undefined): boolean => withoutComments(text ?? "").trim() !== "";
    const kept = keptFrom(world, knowledge, page);
    return said(introductionText(page.body)) || partsOf(page).some((part) => isShown(knowledge, page, part, kept) && said(partContent(page.body, part.name)?.content));
}

/** The links of a character's knows (REV-1), each with its page and the secret it names, as knownLink finds them. */
export function knownLinks(world: World, character: Page): KnownLink[]
{
    return textsIn(character.fields.knows).flatMap(links).map((link) => knownLink(world, link));
}

/** A link of knows with its page and secret (REV-1), found as knownLinks finds them. */
export interface KnownLink
{
    name: string;
    page?: Page;
    secret?: string;
}

/** One link as knows means it: its page, by a name or an alias (D-417), and the secret it names; of two pages by one name, the one that writes the secret. */
export function knownLink(world: World, link: Link): KnownLink
{
    const pages = pagesWithNameOrAlias(world, parsePageReference(link.page).name);
    const wanted = link.section === undefined || link.section === "" ? undefined : comparableText(link.section);

    for (const page of wanted === undefined ? [] : pages) {
        const secret = secretNames(page.body).find((name) => comparableText(name) === wanted);

        if (secret !== undefined) {
            return { name: page.name, page, secret };
        }
    }

    return { name: pages[0]?.name ?? link.page, ...(pages[0] === undefined ? {} : { page: pages[0] }), ...(link.section === undefined ? {} : { secret: link.section }) };
}

/** The texts of a field, one or a list, without what is not text. */
export function textList(value: unknown): string[]
{
    return (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === "string");
}

/**
 * The player character in the foreground (VIEW-12), whose place, map and squares the view shows: the one named; else, of the living, the one whose turn it is in
 * the open scene, then one in the open scene, then the first; else the first. Undefined before there is one.
 */
function foregroundCharacter(root: string, world: World, wanted?: string): Page | undefined
{
    const players = playerCharacters(world);

    if (wanted !== undefined && wanted.trim() !== "") {
        const page = pagesWithNameOrAlias(world, parsePageReference(wanted).name).find(isPlayerCharacter);

        if (page === undefined) {
            throw new Error(`${wanted.trim()} is not a player character: give one of ${players.map((player) => player.name).join(", ") || "them, once there is one"}.`);
        }

        return page;
    }

    const living = players.filter((page) => page.fields.status !== "dead");
    const { scene } = readOpenScene(root);
    const named = (page: Page, name: string | undefined): boolean => name !== undefined && pagesWithNameOrAlias(world, parsePageReference(name).name)[0] === page;
    return living.find((page) => named(page, scene?.turn)) ?? living.find((page) => (scene?.with ?? []).some((link) => named(page, link))) ?? living[0] ?? players[0];
}

/** The parts of a page's section or secret by this name that the character may read, as knownPart gives them; undefined when it knows none. */
function knownParts(world: World, knowledge: Knowledge, page: Page, name: string): { name: string; text: string; holder: Page; }[] | undefined
{
    const wanted = comparableText(name.trim());
    const hidden = keptFrom(world, knowledge, page);

    for (const holder of [page, ...baseChain(world, page)]) {
        const part = partsOf(holder).find((candidate) => comparableText(candidate.name) === wanted);

        if (part === undefined) {
            continue;
        }

        if (!isShown(knowledge, page, part, hidden)) {
            return undefined;
        }

        const whole = isSecretText(part.text) ? part.text : (readSection(holder.body, part.name) ?? part.text);
        const kept = isSecretText(part.text) ? [part] : partsOf({ ...holder, body: whole }).map((inner) => ({ ...inner, holder })).filter((inner) => isShown(knowledge, page, inner, hidden));
        // A system's page in the campaign's language where it has the section (D-542), as Fighter#Archery read as Tiro (SYS-14); a system's page has no secrets.
        const title = holder.translated === undefined || isSecretText(part.text) ? undefined : sectionInLanguage(world, holder, part.name);
        const translated = title === undefined ? undefined : readSection(holder.translated ?? "", title);
        return translated === undefined ? kept : [{ name: part.name, text: translated, holder }];
    }

    return undefined;
}

/** Whether a section the character may read tells it nothing but its title, as a heading over secrets it has not discovered (VIEW-3). */
function saysNothing(world: World, knowledge: Knowledge, page: Page, section: string): boolean
{
    const kept = knownParts(world, knowledge, page, section);
    // A section's text begins with its heading; a secret's with its mark, which names it.
    const said = (part: { text: string; }): boolean => withoutComments(isSecretText(part.text) ? part.text : part.text.split("\n").slice(1).join("\n")).trim() !== "";
    return kept !== undefined && !kept.some(said);
}

/**
 * Whether a part shows to the player character: a secret it discovered, or a section of the page or of a base it knows (D-254); when the page's sections are
 * `kept` from it, only one revealed (VIEW-3).
 */
function isShown(knowledge: Knowledge, page: Page, part: { name: string; text: string; holder: Page; }, kept: boolean): boolean
{
    if (isSecretText(part.text)) {
        return knowledge.secrets.has(secretKey(part.holder.name, part.name));
    }

    return (part.holder === page || knowsPage(knowledge, part.holder)) && (!kept || revealedSection(knowledge, part.holder, part.name));
}

/** Whether a page's sections are kept from the character until revealed (VIEW-3, D-657): never its own nor its creatures', the author's never (AUT-6). */
function keptFrom(world: World, knowledge: Knowledge, page: Page): boolean
{
    return knowledge.author !== true && page !== knowledge.pc && hidesSections(world, page) && !baseChain(world, knowledge.pc).includes(page);
}

/** Whether the character had a section revealed, by its name or that of a section it is written under (REV-1). */
function revealedSection(knowledge: Knowledge, holder: Page, name: string): boolean
{
    return [name, ...sectionsAbove(holder.body, name)].some((title) => knowledge.secrets.has(secretKey(holder.name, title)));
}

/** The parts of a page's text, its own and those it shows from its bases (INH-13), that show to the character (VIEW-3), in the order knownText writes them. */
function shownParts(world: World, knowledge: Knowledge, page: Page): { name: string; text: string; holder: Page; }[]
{
    const kept = keptFrom(world, knowledge, page);
    return [
        ...readableParts(page),
        ...inheritedByBase(world, page).flatMap((group) => readableInherited(group).map((part) => ({ ...part, holder: group.base }))),
    ].filter((part) => isShown(knowledge, page, part, kept));
}

/** The sections and secrets of a page's own text, each with the page. */
function partsOf(page: Page): { name: string; text: string; holder: Page; }[]
{
    return textParts(page.body).map((part) => ({ ...part, holder: page }));
}

/** A page's sections as the player reads them: a system's page in the campaign's language where it has it (D-542). */
function readableParts(page: Page): { name: string; text: string; holder: Page; }[]
{
    return textParts(page.translated ?? page.body).map((part) => ({ ...part, holder: page }));
}

/**
 * The sections a page inherits from a base as the player reads them: each in the campaign's language where the base has it (D-542), as the traits of a dwarf
 * for a hill dwarf, found by its place in the base's text, since a section the page has of its own hides one by its English name; the name stays the base's.
 */
function readableInherited(group: { base: Page; parts: { name: string; text: string; }[]; }): { name: string; text: string; }[]
{
    const original = textParts(group.base.body);
    const translated = group.base.translated === undefined ? [] : textParts(group.base.translated);

    if (translated.length !== original.length) {
        return group.parts;
    }

    return group.parts.map((part) => {
        const index = original.findIndex((one) => one.name === part.name && one.text === part.text);
        return index === -1 ? part : { name: part.name, text: translated[index].text };
    });
}

function isSecretText(text: string): boolean
{
    return /^[ \t]{0,3}>[ \t]*\[!secret\]/i.test(text);
}

/** The names of the player characters a test holds for, when more than one is played and not all of them pass it. */
function knownApart(knowledge: Knowledge, knows: (one: Knowledge) => boolean): string[] | undefined
{
    const knowers = knowledge.each?.filter(knows).map((one) => one.pc.name);
    return knowers === undefined || knowers.length === knowledge.each?.length ? undefined : knowers;
}

// A text without its comments, the master's notes (LNK-2); the author keeps them, as their own (AUT-6).
function commentsShown(knowledge: Knowledge, text: string): string
{
    return knowledge.author === true ? text : withoutComments(text);
}

function secretKey(page: string, secret: string): string
{
    return `${comparableText(page)}#${comparableText(secret)}`;
}

/**
 * The pages of what the player character lived, as the log keeps it: the characters and places of the scenes it was in, those closed and the open one, and where
 * it was moved from and to; never one the master gave only by what the character sees of them, in any scene (D-416, VIEW-2).
 */
function livedOf({ log, scene }: LogRead, world: World, pc: Page): Page[]
{
    const pageOf = (name: string): Page | undefined => pagesWithNameOrAlias(world, parsePageReference(name).name)[0];
    const isPc = (name: string): boolean => pageOf(name) === pc;
    const closed = log.filter((entry) => entry.type === "scene-closed").map((entry) => entry.data as { place?: unknown; with?: unknown; left?: unknown; unnamed?: unknown; });
    const scenes = [...closed, ...(scene === undefined ? [] : [{ place: scene.place, with: scene.with, left: scene.left, unnamed: Object.keys(scene.seen ?? {}) }])];
    const unnamed = new Set(scenes.flatMap((one) => textList(one.unnamed).flatMap((name) => pageOf(name) ?? [])));
    const met = scenes.flatMap((one) => {
        const people = [...textList(one.with), ...textList(one.left)];
        return people.some(isPc) ? [...people, ...textList(one.place)] : [];
    });
    const moved = movesOf(log, world, pc).flatMap((one) => [...textList(one.from), ...textList(one.to)]);
    return [...met, ...moved].flatMap((name) => pageOf(name) ?? []).filter((page) => !unnamed.has(page));
}

/** The passages between two levels of a structure the character went across with a move, each the only one between those levels (LVL-3, VIEW-2). */
function crossedOf({ log }: LogRead, world: World, pc: Page): Page[]
{
    const roads = roadsOf(world);
    const pageOf = (name: unknown): Page | undefined => (typeof name === "string" ? pagesWithNameOrAlias(world, parsePageReference(name).name)[0] : undefined);
    return movesOf(log, world, pc).flatMap((one) => {
        const [from, to] = [pageOf(one.from), pageOf(one.to)];
        return from === undefined || to === undefined ? [] : (passageBetween(world, roads, from, to) ?? []);
    });
}

/** Where the character was moved from and to, by each line of the log that moved it, as written. */
function movesOf(log: LogEntry[], world: World, pc: Page): { from?: unknown; to?: unknown; }[]
{
    const isPc = (name: string): boolean => pagesWithNameOrAlias(world, parsePageReference(name).name)[0] === pc;
    return log.filter((entry) => entry.type === "moved" && textList(entry.data.pages).some(isPc)).map((entry) => {
        const from = entry.data.from !== null && typeof entry.data.from === "object" ? Object.entries(entry.data.from).find(([name]) => isPc(name))?.[1] : undefined;
        return { from, to: entry.data.to };
    });
}

/** The log up to a character's death, the last line that wrote it dead, and no open scene; the whole log when no line did, as for one written dead by hand. */
function untilDeath({ log }: LogRead, page: Page): LogRead
{
    const died = log.findLastIndex((entry) => {
        const set = entry.data.set as Record<string, unknown> | undefined;
        return ["page-created", "page-updated"].includes(entry.type) && comparableText(String(entry.data.page ?? "")) === comparableText(page.name) && set?.status === "dead";
    });
    return { log: died < 0 ? log : log.slice(0, died), scene: undefined };
}

/** Where a dead character lay when it died, and what holds it: where it was moved from by the first move after its death, else where it is. */
function placesAtDeath(read: LogRead, world: World, page: Page): Page[]
{
    const before = untilDeath(read, page).log.length;
    const named = (name: unknown): boolean => comparableText(String(name)) === comparableText(page.name);
    const moved = read.log.slice(before).find((entry) => entry.type === "moved" && textList(entry.data.pages).some(named));
    const from = moved?.data.from !== null && typeof moved?.data.from === "object" ? Object.entries(moved.data.from).find(([name]) => named(name))?.[1] : undefined;
    const holder = typeof from === "string" ? pagesWithNameOrAlias(world, parsePageReference(from).name)[0] : undefined;
    return moved === undefined ? locate(world, page).chain : holder === undefined ? [] : [holder, ...locate(world, holder).chain];
}

/** The log and the open scene, read once for what several characters lived. */
interface LogRead
{
    log: LogEntry[];
    scene: Scene | undefined;
}
