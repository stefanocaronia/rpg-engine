// What a write that changed a page tells the master, each note in its place
import { campaignKind } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { comparableText } from "../../core/text.ts";
import type { Coin } from "../../money/index.ts";
import { equippedNotes, type FieldChange, findPage, goodsFieldProblems, hidesSections, isPartyMember, isPlayerCharacter, type Page, parsePageReference, partContent, textParts, type World } from "../../pages/index.ts";
import type { Scene } from "../../scene/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { questPictureNote } from "../shared/campaign/images.ts";
import { campaignMode } from "../shared/campaign/mode.ts";
import { adventurePart, nextAdventureLead, partyPart, situationPart } from "../shared/campaign/parts.ts";
import { adventureUnderWay, logQuestChange, newQuestNotes, tickedQuestNotes } from "../shared/campaign/quests.ts";
import { deathNotes, isPlayerDead, partyDeathNotes } from "../shared/campaign/saves.ts";
import { clockMarkNote, clockOnTable, isClockField } from "../shared/campaign/table-marks.ts";
import { leftOutNote } from "../shared/campaign/world.ts";
import { knowsPage, playerKnowledge } from "../shared/characters/knowledge.ts";
import { diaryDueLine } from "../shared/characters/thoughts.ts";
import { gridNotes, levelMapNotes, mapLookNotes, measuresOf, shortRoadNotes, waterNotes } from "../shared/places/index.ts";
import { bondNotes } from "../shared/sheet/bonds.ts";
import { unseenNumberNotes } from "../shared/sheet/counters.ts";
import { effectiveFields } from "../shared/sheet/effect-layer.ts";
import { experienceOf, leastNotes, levelWay, newLevelNotes, settleChoices } from "../shared/sheet/experience.ts";
import { changedParts } from "../shared/sheet/followers.ts";
import { joiningNotes } from "../shared/sheet/sheet.ts";
import { changedFieldNames } from "./checks.ts";
import { paintedNotes } from "./hexes.ts";
import { bareItemNote, baseNotesOrWeight, baseSecretNotes, droppedFromBaseNotes, keepersNotes, ownValuesNote } from "./inheritance.ts";
import { countedTextNotes, linkNotes, questEndNotes, questEnds, storyNotes, writtenThresholdNotes } from "./notes.ts";
import { featureSectionNotes, firstItemNotes, givenListNotes, progressionNotes } from "./progression.ts";

/** A page written and changed: the world and the page before and after, and what the write gave. */
export interface PageWrite
{
    root: string;
    context: Context;
    world: World;
    now: World;
    existing: Page | undefined;
    page: Page;
    created: boolean;
    fields: FieldChange;
    coins: Coin[] | undefined;
    system: GameSystem | undefined;
    scene: Scene | undefined;
    section: string | undefined;
    secret: boolean | undefined;
    holder: Page | undefined;
}

/**
 * The notes of a page changed: `placing` says where it was put, `others` what the counters' maxima, a real place and the money said while it was written. Told
 * in the order they are worked out, as some set off events or open a choice.
 */
export function changeNotes(write: PageWrite, placing: string[], others: { limits: string[]; real: string[]; money: string[]; }): string[]
{
    const { root, context, world, now, existing, page, created, fields, coins, system } = write;
    const names = changedFieldNames(fields);
    const member = isPartyMember(page);
    const own = existing === undefined
        ? [...baseNotesOrWeight(system, now, page), ...bareItemNote(now, page, write.holder)]
        : [...keepersNotes(now, existing, page), ...ownValuesNote(now, existing, page, coins)];
    const dropped = [...droppedFromBaseNotes(now, page, fields.set), ...bondNotes(now, system, existing, page)];
    const story = names.length > 0 ? storyNotes(root, context, world, now, existing, page) : [];
    // Said when the character joins the party, here or by being created in it; then status says it until the sheet is whole (DAT-2).
    const joined = created || existing?.fields.role !== page.fields.role;
    const sheet = joined ? joiningNotes(system, now, page, context) : [];
    const gained = existing === undefined ? [] : progressionNotes(context, system, world, now, existing, page, Object.keys(fields.set ?? {}));
    const thresholds = member ? writtenThresholdNotes(root, system, world, now, existing, page, fields.set ?? {}) : [];
    const levels = member ? levelNotes(write) : [];
    // A field the settings leave out (DAT-10).
    const leftOut = names.flatMap((field) => leftOutNote(root, context, field) ?? []);
    const quest = questNotes(write);
    // A count inside a text, or a field named as goods, as torches: 7: what a stack counts (STK-10, STK-13).
    const counts = [...countedTextNotes(existing, page), ...goodsFieldProblems(now, page, names).map((problem) => `${problem.message} Fix: ${problem.fix}.`)];
    // A number of the party's the player would not see, as a debt written with no coin (DAT-2).
    const unseen = member && counts.length === 0 ? unseenNumberNotes(now, existing, page, names, coins, system) : [];
    // A second living player character: how to run the table for them, once in a chat (D-480).
    // Or one back from the dead (Elena, 24 October).
    const risen = existing?.fields.status === "dead" && page.fields.status !== "dead";
    return [
        ...story,
        ...own,
        ...dropped,
        ...others.limits,
        ...gained,
        ...thresholds,
        ...levels,
        ...leftOut,
        ...quest,
        ...(page.type === "character" ? givenListNotes(now, page, names) : []),
        ...sectionNotes(write),
        ...linkNotes(now, fields),
        ...(page.type === "character" ? carriedNotes(write, names) : []),
        ...counts,
        ...unseen,
        ...placing,
        ...mapNotes(write, names),
        ...others.real,
        ...sheet,
        ...endNotes(write),
        ...others.money,
        ...((joined || risen) && isPlayerCharacter(page) ? noted(partyPart(context, system, now)) : []),
        // At the table, a clock put on the table, or named anew there: its mark, shown at its value (D-586).
        ...(context.chat?.atTable === true && names.some(isClockField) && clockOnTable(page) !== undefined ? [clockMarkNote(page.name)] : []),
    ];
}

/** Points that reach a level the classes have not, or fall short of the level's (PRO-6): the choices they open are kept. */
function levelNotes({ root, context, world, now, existing, page, system }: PageWrite): string[]
{
    const before = existing === undefined ? undefined : experienceOf(world, effectiveFields(world, existing));
    const after = experienceOf(now, effectiveFields(now, page));
    const levelUp = (): string => situationPart("level-up", context, system);
    settleChoices(root, page.name, before, after);
    return [...newLevelNotes(page.name, before, after, page.fields.role === "companion", levelUp, levelWay(root, context, page.name)), ...leastNotes(page.name, before, after)];
}

/** What to do with a quest opened, ticked or ended, which the story tells (D-369). */
function questNotes({ root, context, now, existing, page, system }: PageWrite): string[]
{
    const opened = newQuestNotes(existing, page);
    const picture = opened.length === 0 ? undefined : questPictureNote(root, context, now, page);
    const ends = questEnds(existing, page);
    // A quest that ends is a time to write a diary (DIA-2).
    const diary = ends ? diaryDueLine(root, context, now) : "";
    // The last quest ended: the next adventure is to build (D-530 (8)).
    const next = ends && !adventureUnderWay(now) ? adventurePart(nextAdventureLead(root), context, system) : "";
    const notes = [...questEndNotes(context, system, existing, page), ...noted(diary), ...noted(next), ...tickedQuestNotes(existing, page), ...opened, ...(picture === undefined ? [] : [picture])];
    logQuestChange(root, context, existing, page);
    return notes;
}

function sectionNotes({ root, now, existing, page, section, secret }: PageWrite): string[]
{
    if (section === undefined) {
        return [];
    }

    // A section of someone not of the party is the master's until revealed (VIEW-3); nothing is revealed while an adventure is written.
    const kept = campaignKind(root) !== "writing" && hidesSections(now, page) && partContent(page.body, section)?.secret === false;
    return [...featureSectionNotes(now, page, section), ...baseSecretNotes(now, existing, page, section, secret), ...(kept ? [keptSectionNote(page.name, section)] : []), ...otherPartsNote(root, now, existing, page, section)];
}

/**
 * The sections and secrets of a page that a write of another left as they were, in a campaign in play: a new section does not correct them, and what someone wanted
 * yesterday stays true on their page beside what they did today (T-584). None for a creature, whose parts are its rules.
 */
function otherPartsNote(root: string, now: World, existing: Page | undefined, page: Page, section: string): string[]
{
    if (existing === undefined || page.type === "creature" || campaignKind(root) !== "game" || campaignMode(root, now) !== "play") {
        return [];
    }

    const written = new Set([section, ...changedParts(existing.body, page.body)].map(comparableText));
    const others = textParts(page.body).map((part) => part.name).filter((name) => name !== "" && !written.has(comparableText(name)));
    return others.length === 0 ? [] : [`Left as they were on ${page.name}: ${others.join(", ")}. Rewrite now those that this makes untrue.`];
}

/** What a character has equipped and does not carry, as after its armor left its inventory (CON-12); what a formula reads of two items (PRO-5). */
function carriedNotes({ world, now, existing, page }: PageWrite, names: string[]): string[]
{
    const equipped = names.some((field) => ["inventory", "equipped"].includes(comparableText(field))) ? equippedNotes(now, page) : [];
    return [...equipped, ...firstItemNotes(world, now, existing, page)];
}

function mapNotes({ root, world, now, existing, page, scene, system }: PageWrite, names: string[]): string[]
{
    const isPlace = page.type === "place";
    return [
        ...(["stops", "position"].some((field) => names.includes(field)) ? shortRoadNotes(now, page) : []),
        ...mapLookNotes(world, existing, now, page),
        ...(isPlace ? [...paintedNotes(existing, page), ...levelMapNotes(world, now, page)] : []),
        ...waterNotes(world, existing, now, page, measuresOf(root, system)),
        ...(isPlace ? gridNotes(existing, page, now, scene, system) : []),
    ];
}

function endNotes({ root, world, now, existing, page, scene }: PageWrite): string[]
{
    const died = existing !== undefined && page.fields.status === "dead" && existing.fields.status !== "dead";
    // The death of the last living player character: what the saves allow, said at once (SAV-7).
    const death = isPlayerDead(now) && !isPlayerDead(world) ? deathNotes(root, page.name) : died && isPlayerCharacter(page) ? partyDeathNotes(root, page.name) : [];
    // Someone the player characters know, dead where none of them saw it: the player does not know it until reveal with status (REV-2).
    return [...death, ...(died && !isPartyMember(page) ? unseenDeathNotes(root, now, page, scene) : [])];
}

/** A note, or none for an empty one. */
function noted(note: string): string[]
{
    return note === "" ? [] : [note];
}

/**
 * What write says of a character or a creature the player characters know, written dead out of a scene where it is with one of them: the player does not know
 * it, and how the character learns it (REV-2).
 */
function unseenDeathNotes(root: string, world: World, page: Page, scene: Scene | undefined): string[]
{
    const knowledge = page.type === "character" || page.type === "creature" ? playerKnowledge(root, world) : undefined;

    if (knowledge === undefined || !knowsPage(knowledge, page)) {
        return [];
    }

    const players = (knowledge.each ?? [knowledge]).map((one) => one.pc);
    const there = [...(scene?.with ?? []), ...(scene?.left ?? [])].map((name) => findPage(world, parsePageReference(name).name));

    if (there.includes(page) && there.some((one) => one !== undefined && players.includes(one))) {
        return [];
    }

    return [`${page.name} died where ${players.map((one) => one.name).join(" and ")} did not see it: the player does not know it. When the character learns it, reveal ${page.name}, status.`];
}

/** What write says of a section of someone not of the party: the player does not read it until it is revealed, and how (VIEW-3, REV-2). */
function keptSectionNote(page: string, section: string): string
{
    return `"${section.trim()}" stays behind your screen: of ${page}, not of the party, the player reads only the introduction until your story tells it and you reveal ${page}#${section.trim()}.`;
}
