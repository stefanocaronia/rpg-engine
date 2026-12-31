// The view command
import { basename } from "node:path";
import { z } from "zod";
import { campaignKind, readSettings, requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { type LogEntry, readLog } from "../../core/log.ts";
import { defineCommand } from "../../core/registry.ts";
import { comparableText } from "../../core/text.ts";
import type { Coin } from "../../money/index.ts";
import { isPartyMember, isPlayerCharacter, livingPlayers, locate, ownField, type Page, pagesWithNameOrAlias, parsePageReference, playerCharacters, secretNames, systemPagesTitled, titledMessage, type World } from "../../pages/index.ts";
import type { GameSystem, SystemWords } from "../../systems/index.ts";
import { formatGameDate } from "../../time/index.ts";
import { offeredPages } from "../choices.ts";
import { type PlayerSetting, setupQuestions, shownPlayerSettings } from "../config/dashboard.ts";
import { translatingTexts, wantTexts } from "../shared/books/system-texts.ts";
import { campaignBook, storyScenes } from "../shared/campaign/book.ts";
import { shownImage } from "../shared/campaign/images.ts";
import { blockingMode, campaignMode, modes } from "../shared/campaign/mode.ts";
import { campaignCoins } from "../shared/campaign/money.ts";
import { campaignProblems } from "../shared/campaign/problems.ts";
import { campaignSystem, campaignWorld, systemWordsOf } from "../shared/campaign/world.ts";
import { type Knowledge, knowledgeOf, knownPart, knowsPage, playerKnowledge, secretKnownBy, sectionKnownBy, withPagesKnown } from "../shared/characters/knowledge.ts";
import { lastMoment, livingMood, masterMood } from "../shared/characters/moods.ts";
import { thoughtsIn, thoughtsType } from "../shared/characters/thoughts.ts";
import { importShown } from "../shared/imports/progress.ts";
import { measuresOf, readJourney } from "../shared/places/index.ts";
import { readOpenScene } from "../shared/scene/scene.ts";
import { countersText, lineCounters } from "../shared/sheet/counters.ts";
import { effectsOf } from "../shared/sheet/effect-layer.ts";
import { sheetGroup, sheetHeadline, sheetText, tokenIcon } from "../shared/sheet/shown/index.ts";
import { calendarDayOf, readPresent, realDate } from "../shared/time/time.ts";
import { fuelLeft } from "../shared/time/upkeep.ts";
import { adventureText } from "./adventure.ts";
import { authorSetup, authorView } from "./author.ts";
import { deckText, seenDecks, shownDecks } from "./decks.ts";
import { questText, type ShownDiarist, shownJournal, thoughtStory } from "./journal.ts";
import { pageKnown, strangersKnown } from "./known/index.ts";
import { shownLayers } from "./layers.ts";
import { knownLevel } from "./levels.ts";
import { mapText, shownMap } from "./map.ts";
import { characterNamed, memoryOf, memoryText } from "./memory.ts";
import { fightMarks, knownNamedPage, knownPage, lineValues, placeLook, shownName, shownPage, valueCoins } from "./page.ts";
import { isDown, partyPlaces, type PlaceSight, sceneLine, seenEffect, seenInScene, shownPlace, type ShownScene, shownScene, standOf, strangerImage } from "./place/index.ts";
import { printText } from "./print.ts";
import type { PartyMember, ShownRoll, ViewResult } from "./result.ts";
import { shownSaves } from "./saves.ts";
import { diaryCount, diaryLine, diaryLines, isCopyName, rollCount, rollsShown, seenByRoll, shownRoll, storyFact } from "./story.ts";
import { streetsShown } from "./streets.ts";
import { shownWords } from "./words.ts";
import { knownDocuments, knownEntries, knownEntryText, shownCalendar } from "./world.ts";

export const view = defineCommand({
    name: "view",
    description: "What the player may see, without spoilers: use it, not show, when the player asks what their character knows, remembers or carries. "
        + "Alone, it gives the player character and the companions, where they are and their numbers, the open quests, the open scene and the diary, without your reasons. "
        + "With a page, the page as the player character knows it: its introduction and public sections, of someone not of the party only those revealed, only the secrets they discovered, and the whole sheet of the character or a companion; "
        + "a page they do not know reads as one that does not exist. "
        + "With as, the same for another character, for the character agent voicing them: alone, their page, now, the pages they know in a line, the secrets they discovered and the scenes they lived. "
        + "Example: page Varro; or diary 30.",
    writingDescription: "What the author sees on the dashboard: every page whole, secrets and numbers included, every quest, the map with every place; no character's view, "
        + "as nothing is played here. With adventure, its chapters in order, their pages and what each lacks; page gives a page's text. Use show to read a page as you write it. "
        + "Example: page Varro; or map.",
    group: "game",
    readOnly: true,
    positionals: ["page"],
    input: z.object({
        page: z.string().optional().describe("a page as the player character knows it, or Page#Name for one section or discovered secret; none for the whole view"),
        diary: z.string().optional().describe(`how many lines of the diary, from the last; ${diaryLines} if left out; all only when the player asks for the whole story`),
        rolls: z.string().optional().describe(`for the dashboard: how many of the last public rolls; ${rollsShown} if left out`),
        map: z.boolean().optional().describe("the world map as the player character knows it: the places it knows, nearest first, with kind, distance and direction, and the regions"),
        streets: z.string().optional().describe("for the dashboard's map: a real city's streets the player character sees, by the city's name, as the map's version of them changes"),
        look: z.string().optional().describe(
            "for the dashboard: a level the player character knows of the structure it stands in, by name, shown as its place is, with the party alone on it; while an adventure is written, any place with a map",
        ),
        settings: z.boolean().optional().describe("for the dashboard: the player's settings and what each value means"),
        saves: z.boolean().optional().describe("for the dashboard: the saves, and what the player may do with each"),
        setup: z.boolean().optional().describe("for the dashboard: the campaign's mode and name, what the next mode needs, and the setup's questions"),
        journal: z.boolean().optional().describe("for the dashboard: the quests the character knows, with goals, counters, clock and deadline, and the story by scenes"),
        world: z.boolean().optional().describe("for the dashboard: the pages the character knows, each with the opening of its text, the documents it has or read, and the calendar with the deadlines it knows"),
        decks: z.boolean().optional().describe("for the dashboard: the decks of cards the player sees, with their table, hands, discards and back; cards plays them"),
        adventure: z.boolean().optional().describe("while an adventure is written: its chapters in order, their pages and what each still lacks"),
        print: z.boolean().optional().describe("for the dashboard, while an adventure is written: all it prints"),
        as: z.string().optional().describe("for a character agent: the character whose view this is, other than the player's; alone or with page"),
        focus: z.string().optional().describe(
            "for the dashboard: one of the party whose place, map and squares it gives; a player character also comes to the foreground; if left out, the place of whose turn it is, else of a player character in the open scene",
        ),
    }),

    run(input, context): ViewResult
    {
        const root = requireCampaign(context.folder);

        if (input.as !== undefined && [input.diary, input.rolls, input.map, input.look, input.settings, input.saves, input.setup, input.journal, input.world].some((given) => given !== undefined)) {
            throw new Error("Give as alone or with page: it is what that character knows, apart from the diary, the rolls, the map, a level looked at, the settings, the saves, the setup, the journal and the world.");
        }

        // The player's settings, with or without a player character (D-341).
        if (input.settings === true) {
            if ([input.page, input.diary, input.rolls, input.map, input.journal, input.world].some((given) => given !== undefined)) {
                throw new Error("Give settings alone: they are the player's settings, apart from the page, the diary, the rolls, the map, the journal and the world.");
            }

            return { kind: "settings", settings: shownPlayerSettings(root, context) };
        }

        // The setup, with or without a player character (D-370).
        if (input.setup === true) {
            if ([input.page, input.diary, input.rolls, input.map, input.settings, input.saves, input.journal, input.world].some((given) => given !== undefined)) {
                throw new Error("Give setup alone: it is the campaign's setup, apart from the page, the diary, the rolls, the map, the settings, the saves, the journal and the world.");
            }

            // A campaign for writing has no mode (AUT-6).
            if (campaignKind(root) === "writing") {
                return authorSetup(root);
            }

            return setupView(root, context);
        }

        if (input.saves === true) {
            if ([input.page, input.diary, input.rolls, input.map, input.settings, input.journal, input.world].some((given) => given !== undefined)) {
                throw new Error("Give saves alone: they are the campaign's saves, apart from the page, the diary, the rolls, the map, the settings, the journal and the world.");
            }

            return shownSaves(root, context);
        }

        // In a campaign for writing, the author's view: everything in the clear, nothing played (AUT-6).
        if (campaignKind(root) === "writing") {
            return authorView(root, context, input);
        }

        if (input.adventure !== undefined || input.print !== undefined) {
            throw new Error(`${input.adventure === undefined ? "print" : "adventure"} is the document of a campaign for writing, made with init kind writing: a game's view has none. Leave it out.`);
        }

        if (input.as !== undefined && input.focus !== undefined) {
            throw new Error("Give as or focus, not both: focus is the player character in the foreground of the player's view, as another character's view.");
        }

        const world = campaignWorld(root, context);
        // The one of the party the view stands with (D-651): a player character comes to the foreground, a companion gives only its place.
        const focused = focusedMember(world, input.focus);
        // Whose view it is: the player characters', with one in the foreground (VIEW-12), or another character's for the character agent voicing them (VIEW-10).
        const knowledge = input.as === undefined
            ? playerKnowledge(root, world, focused !== undefined && isPlayerCharacter(focused) ? focused.name : undefined)
            : knowledgeOf(root, world, characterNamed(world, input.as));

        // An import under way, which the dashboard tells the player (D-491 (11)); never the character agent.
        const importing = input.as === undefined ? importShown(root) : undefined;

        // Before a player character, as in the setup, the system's words still name its own questions, as its Outcomes.
        if (knowledge === undefined) {
            const language = readSettings(root).language;
            const words = shownWords(root, context, world, language);
            return { kind: "none", ...(language === undefined ? {} : { language }), ...(words === undefined ? {} : { words }), ...(importing === undefined ? {} : { importing }) };
        }

        const pc = knowledge.pc;
        // Who of the party the view gives: the player characters, the living first, or the one whose view it is for a character agent, and the companions (VIEW-12).
        const players = input.as === undefined ? livingFirst(world) : [pc];

        // What the character knows and the calendar (VIEW-11).
        if (input.world === true) {
            if ([input.page, input.diary, input.rolls, input.map, input.journal].some((given) => given !== undefined)) {
                throw new Error("Give world alone: it is what the character knows and the calendar, apart from the page, the diary, the rolls, the map and the journal.");
            }

            return worldView(root, context, world, knowledge, input.as === undefined);
        }

        // The journal (D-367, VIEW-8, VIEW-9).
        if (input.journal === true) {
            if ([input.page, input.diary, input.rolls, input.map].some((given) => given !== undefined)) {
                throw new Error("Give journal alone: it is the quests and the story, apart from the page, the diary, the rolls and the map.");
            }

            return journalView(root, context, world, knowledge, players);
        }

        // The decks of cards (VIEW-16).
        if (input.decks === true) {
            if ([input.as, input.page, input.diary, input.rolls, input.map].some((given) => given !== undefined)) {
                throw new Error("Give decks alone: they are the decks of cards as the player sees them, apart from the page, the diary, the rolls, the map and another character's view.");
            }

            return { kind: "decks", decks: shownDecks(playerSight(root, context, world, knowledge, players, systemWordsHere(root, context))) };
        }

        if ((input.map === true || input.streets !== undefined) && [input.page, input.diary, input.rolls].some((given) => given !== undefined)) {
            throw new Error("Give map alone: it is the world map, apart from the page, the diary and the rolls.");
        }

        if (input.look !== undefined && [input.page, input.diary, input.rolls, input.map, input.streets].some((given) => given !== undefined)) {
            throw new Error("Give look alone: it is a level's map, apart from the page, the diary, the rolls and the world map.");
        }

        if (input.page !== undefined && input.page.trim() !== "") {
            if (input.diary !== undefined) {
                throw new Error("Give page or diary, not both: diary goes with the whole view.");
            }

            return pageView(root, context, world, knowledge, input.page, input.as === undefined);
        }

        const system = campaignSystem(root, context);
        const memberWords = systemWordsHere(root, context);
        const sight = standing(playerSight(root, context, world, knowledge, players, memberWords), input.as === undefined ? focused : undefined, input.as === undefined);

        if (input.as !== undefined) {
            return memoryOf({ ...sight, party: isPartyMember(pc) ? world.pages.filter((page) => page.type === "character" && isPartyMember(page)) : [pc] });
        }

        // A level of the strip looked at from afar, its map with the party alone on it (LVL-4, D-641).
        if (input.look !== undefined) {
            const level = knownLevel(sight, input.look);
            const place = level === undefined ? undefined : shownPlace(sight, level);

            if (place === undefined) {
                throw new Error(`${input.look} is no level the player character knows of the structure it stands in: look takes one of those the dashboard's strip of the levels shows.`);
            }

            return { kind: "look", place };
        }

        if (input.map === true) {
            return { kind: "map", ...shownMap(sight, measuresOf(root, system), readSettings(root).name) };
        }

        // A real city's streets, asked apart from the map, once for each version of them (CIT-12).
        if (input.streets !== undefined) {
            const streets = streetsShown(sight, input.streets);

            if (streets === undefined) {
                throw new Error(`${input.streets} is no real city the player character knows: the map's real names those it knows.`);
            }

            return { kind: "streets", ...streets };
        }

        return overview(sight, { system, words: memberWords, importing, diary: input.diary, rolls: input.rolls });
    },

    format(result)
    {
        switch (result.kind) {
            case "none":
                return "There is no player character yet: the player's view starts with one.";
            case "unknown":
                return result.text;
            case "page":
                return [
                    result.title,
                    sheetText(result.sheet).join("\n"),
                    result.text,
                    result.whoKnows === undefined ? "" : whoKnowsText(result.whoKnows, result.unaware ?? []),
                    ...(result.knownBy ?? []).map((one) => `Secret ${one.secret}: known to ${one.who.join(" and ")} alone.`),
                ].filter((block) => block !== "").join("\n\n");
            case "section":
                return [result.title, result.lines.join("\n"), result.text, result.knownBy === undefined ? "" : `Known to ${result.knownBy.join(" and ")} alone.`].filter((block) => block !== "").join("\n\n");
            case "memory":
                return memoryText(result);
            case "decks":
                return result.decks.length === 0 ? "No deck of cards yet." : result.decks.map(deckText).join("\n");
            case "map":
                return mapText(result);
            case "streets":
                return `${result.town}: ${result.lines.length} lines of its streets, version ${result.version} (${result.credit}).`;
            case "look":
                return [result.place.name, result.place.text].filter((block) => block !== "").join("\n\n");
            case "settings":
                return result.settings.map((setting) => `${setting.name}: ${settingText(setting)}`).join("\n");
            case "setup":
                return [
                    `${result.name}: ${result.mode ?? "an adventure being written"}${result.missing.length === 0 ? "" : `; still missing: ${result.missing.join(", ")}`}`,
                    ...result.questions.map((question) => `${question.name}: ${question.items === undefined ? (question.value ?? "(not chosen)") : question.items.length === 0 ? "(none)" : question.items.join(", ")}`),
                ].join("\n");
            case "journal":
                return [
                    ...(result.quests.length === 0 ? ["No quests yet."] : result.quests.map(questText)),
                    ...result.chapters.map((chapter) => `${chapter.title ?? "Between scenes"}${chapter.date === undefined ? "" : `, ${chapter.date}`}${chapter.summary === undefined ? "" : `: ${chapter.summary}`}`),
                    ...result.thoughts.map((thought) => `${thought.who}'s diary${thought.date === undefined ? "" : `, ${thought.date}`}: ${thought.text}`),
                    ...(result.book.length === 0 ? [] : [`The book: ${result.book.length} ${result.book.length === 1 ? "chapter" : "chapters"} written; book reads one.`]),
                ].join("\n");
            case "world":
                return [
                    ...(result.known.length === 0 ? ["Known: nothing yet."] : ["Known:", ...result.known.map((entry) => `- ${knownEntryText(entry)}`)]),
                    ...result.documents.map((document) =>
                        `Document: ${document.name} (${document.document}${document.carried ? `, carried${document.carrier === undefined ? "" : ` by ${document.carrier}`}` : ""})${knownByText(document.knownBy)}`
                    ),
                    ...result.calendar.deadlines.map((deadline) => `Deadline of ${deadline.quest}: ${deadline.date}`),
                ].join("\n");
            case "adventure":
                return adventureText(result);
            case "print":
                return printText(result);
            case "saves":
                return [
                    ...result.saves.map((save) => `${save.number} - ${save.label}${save.place === undefined ? "" : `, in ${save.place}`}${save.point === undefined ? "" : ` (${save.point})`}${save.load ? "" : " (not to go back to)"}`),
                    result.rule,
                ].join("\n");

            default: {
                if (result.writing === true) {
                    return `${result.campaign}: an adventure being written. Nothing is played while it is written and no one is a player character: its author sees every page whole, with page, map, journal and world.`;
                }

                const more = result.diary.length < result.total ? ` (the last ${result.diary.length} of ${result.total}: view, diary all gives every one)` : "";
                return [
                    result.party.map((member) => memberLine(member, result.party.filter((one) => one.role === "pc").length > 1)).join("\n"),
                    result.quests.length === 0 ? "" : `Open quests: ${result.quests.join(" · ")}`,
                    result.scene === undefined ? "" : `Scene: ${result.scene}`,
                    result.diary.length === 0 ? "Diary: nothing yet." : `Diary${more}:\n${result.diary.map((line) => `- ${line}`).join("\n")}`,
                ].filter((block) => block !== "").join("\n\n");
            }
        }
    },
});

/** The open scene as the player's view gives it, for who shows it elsewhere, as the table's chat; none before a player character, or with no scene open. */
export function playerScene(root: string, context: Context): ShownScene | undefined
{
    const world = campaignWorld(root, context);
    const knowledge = playerKnowledge(root, world);
    return knowledge === undefined ? undefined : shownScene(playerSight(root, context, world, knowledge, playerCharacters(world), systemWordsHere(root, context)));
}

/**
 * What the player's view shows now of the party, the place, the open scene and the master's face, as the whole view gives them, for who keeps it a while,
 * as the table's chat as a turn of a fight passes; none before a player character.
 */
export function playerSightNow(root: string, context: Context): SightNow | undefined
{
    const world = campaignWorld(root, context);
    const knowledge = playerKnowledge(root, world);

    if (knowledge === undefined) {
        return undefined;
    }

    const players = livingFirst(world);
    const words = systemWordsHere(root, context);
    const sight = standing(playerSight(root, context, world, knowledge, players, words), undefined, true);
    const member = partyMember(sight, campaignSystem(root, context), campaignCoins(root, context).coins, words, readJourney(root)?.at !== undefined);
    const moment = lastMoment(readLog(root).filter((entry) => entry.visibility === "public"));
    const place = shownPlace(sight);
    const openScene = shownScene(sight);
    return {
        master: { mood: masterMood(root), ...(moment === undefined ? {} : { moment }) },
        party: sight.party.map(member),
        ...(livingPlayers(world).length > 1 ? { foreground: knowledge.pc.name } : {}),
        ...(place === undefined ? {} : { place }),
        ...(openScene === undefined ? {} : { openScene }),
    };
}

/** The parts of the player's view a turn of a fight changes. */
export type SightNow = Pick<Extract<ViewResult, { kind: "overview"; }>, "master" | "party" | "foreground" | "place" | "openScene">;

/** The campaign's setup: its mode, what the next one still lacks, and the questions (D-370). */
function setupView(root: string, context: Context): ViewResult
{
    const world = campaignWorld(root, context);
    const mode = campaignMode(root, world);
    const next = modes[modes.indexOf(mode) + 1];
    const blocked = next === undefined ? undefined : blockingMode(next, root, context, world);
    const name = readSettings(root).name;
    return {
        kind: "setup",
        mode,
        name,
        folderName: comparableText(name) === comparableText(basename(root)),
        missing: blocked?.missing ?? [],
        questions: setupQuestions(root, context, world.pages.length > 0),
    };
}

/** The player characters, the living first. */
function livingFirst(world: World): Page[]
{
    return playerCharacters(world).toSorted((one, other) => Number(one.fields.status === "dead") - Number(other.fields.status === "dead"));
}

/** What the character knows, and the calendar (VIEW-11); `player` when it is the player's own view. */
function worldView(root: string, context: Context, world: World, knowledge: Knowledge, player: boolean): ViewResult
{
    const known = (name: unknown): string | undefined => shownName(world, knowledge, name);
    const journal = shownJournal(root, world, knowledge, readPresent(root).date, () => undefined, known, () => ({}));
    // Whom they know only by sight, the player's alone (VIEW-15).
    const strangers = player ? strangersKnown(root, context, world, knowledge) : [];
    return {
        kind: "world",
        known: knownEntries(root, context, world, knowledge),
        documents: knownDocuments(root, context, world, knowledge),
        calendar: shownCalendar(root, context, journal),
        ...(strangers.length === 0 ? {} : { strangers }),
    };
}

/** The quests and the story the character knows (D-367, VIEW-8, VIEW-9). */
function journalView(root: string, context: Context, world: World, knowledge: Knowledge, players: Page[]): ViewResult
{
    const present = readPresent(root).date;
    const known = (name: unknown): string | undefined => shownName(world, knowledge, name);
    const log = readLog(root);
    const lineNamed = namedInLines(root, log, world, [...players, ...companionsOf(world)], known);
    // The diaries the player reads: never a hidden line, as another character's (DIA-4).
    const thoughts = thoughtsIn(root, world).filter((one) => !one.hidden);
    const book = campaignBook(root);
    // Where each line and each scene's opening stand in the log, the line by its words and date, to tell which scene it came after.
    const places = new Map(log.map((entry, index) => [entry.id, index]));
    const scenes = storyScenes(root).map((scene) => ({ ...scene, at: places.get(scene.scene) }));
    const writtenAt = new Map(log.flatMap((entry, index) => (entry.type === thoughtsType ? [[`${entry.date ?? ""}\n${String(entry.data.text)}`, index] as const] : [])));
    return {
        kind: "journal",
        ...(present === undefined ? {} : { now: formatGameDate(present) }),
        ...shownJournal(root, world, knowledge, present, (entry) => storyFact(world, entry, lineNamed(entry)), known, (name) => placeLook(root, context, world, knowledge, name)),
        // The last line first, each with the scene of its day and the book's chapter that tells it (T-491).
        thoughts: thoughts.toReversed().map((one) => {
            const story = thoughtStory(one.date, writtenAt.get(`${one.date ?? ""}\n${one.text}`), scenes, book);
            return { who: known(one.page.name) ?? "someone", ...(one.date === undefined ? {} : { date: one.date }), text: one.text, ...(story === undefined ? {} : { story }) };
        }),
        // Who keeps them, with their picture and mood, for the head of each one's notebook (T-491).
        diarists: [...new Set(thoughts.map((one) => one.page))].map((page) => diarist(root, context, world, knowledge, page, known(page.name) ?? "someone")),
        // The story told as a book, the chapters of the scenes the story holds as it stands (T-227).
        book,
    };
}

/** A page, a section of it or a secret, as the character knows it; `player` when it is the player's own view. */
function pageView(root: string, context: Context, world: World, knowledge: Knowledge, asked: string, player: boolean): ViewResult
{
    const { pc } = knowledge;
    const reference = parsePageReference(asked);
    // The player reads the pages their choices waiting offer, to choose (VIEW-2); never a character agent.
    const readable = player ? withPagesKnown(knowledge, offeredPages(root, world)) : knowledge;
    const page = knownPage(world, readable, reference.name);
    const system = campaignSystem(root, context);

    if (page === undefined) {
        // Pages of the system that share a name in the campaign's language are named, never picked (SYS-13).
        const titled = systemPagesTitled(world, reference.name);
        const which = titled.length > 1 ? ` ${titledMessage(reference.name, titled)}` : "";
        return { kind: "unknown", text: `${knowerText(readable)} ${reference.name}.${which}` };
    }

    // The sheet of the one whose view it is, and of the party when they are of it (VIEW-3, VIEW-10).
    const party = page === pc || (isPartyMember(pc) && isPartyMember(page));

    if (reference.section !== undefined && reference.section !== "") {
        const part = knownPart(world, readable, page, reference.section);
        // A group of the sheet of the character or a companion, as show gives it (DAT-2).
        const group = part === undefined && party ? sheetGroup(world, system, page, reference.section) : undefined;

        if (part === undefined && group === undefined) {
            return { kind: "unknown", text: `${readable.each === undefined ? `${pc.name} knows nothing` : "No player character knows anything"} of ${page.name} called ${reference.section}.` };
        }

        // Who knows the secret, or the page, when not all the player characters do (VIEW-12).
        const secret = secretNames(page.body).find((name) => comparableText(name) === comparableText(reference.section ?? ""));
        const knownBy = part === undefined ? undefined : secret === undefined ? sectionKnownBy(world, readable, page, reference.section) : secretKnownBy(readable, page, secret);
        return { kind: "section", title: `${page.name}#${group?.name ?? reference.section}`, lines: group?.lines ?? [], text: part ?? "", ...(knownBy === undefined ? {} : { knownBy }) };
    }

    // The system's pages it shows, in the campaign's language where the system has no translation (D-539).
    wantTexts(root, context, world, [page]);
    const shown = shownPage(root, context, world, readable, page, party);
    // Of a person, a place or a thing, what the player characters know and lived of it (VIEW-14): the dashboard's alone, never the chat's text.
    return player ? { ...shown, ...pageKnown(root, context, world, readable, page) } : shown;
}

/** The whole view: the party, where it is, the open scene, the quests, the diary and the rolls. */
function overview(sight: PlaceSight, shown: { system?: GameSystem; words?: SystemWords; importing: ReturnType<typeof importShown>; diary?: string; rolls?: string; }): ViewResult
{
    const { root, context, world, knowledge, party } = sight;
    const { system, words, importing } = shown;
    const member = partyMember(sight, system, campaignCoins(root, context).coins, words, readJourney(root)?.at !== undefined);
    const real = realDate(root, context);
    const now = real ?? readPresent(root).date;
    const named = (name: unknown): string | undefined => shownName(world, knowledge, name);

    const log = readLog(root);
    const lineNamed = namedInLines(root, log, world, party, named);

    // The picture of someone the log names, as the player character knows them; of a stranger, as the scene shows them, a copy by its creature (D-420, D-421).
    const picture = (name: unknown, known = named): ShownRoll["image"] => {
        const page = known(name) === undefined ? undefined : knownNamedPage(world, knowledge, name);
        const who = String(name ?? "").trim();
        return page !== undefined
            ? shownImage(root, context, world, page, (base) => knowsPage(knowledge, base))
            : strangerImage(root, context, world, isCopyName(world, who) ? who.replace(/ \d+$/, "") : who);
    };

    const seenAt = seenByRoll(log, readOpenScene(root).scene?.seen);
    const shownLines = log.filter((entry) => entry.visibility === "public");
    const moment = lastMoment(shownLines);
    const diary = shownLines.flatMap((entry) => diaryLine(world, entry, lineNamed(entry)));
    const lines = shown.diary?.trim().toLowerCase() === "all" ? diary.length : diaryCount(shown.diary);
    const shownRolls = shownLines.filter((entry) => entry.type === "roll");
    const place = shownPlace(sight);
    const openScene = shownScene(sight);
    const split = partyPlaces(sight);
    const settings = readSettings(root);
    const today = now === undefined ? undefined : calendarDayOf(root, context, now.day);
    const titled = shownWords(root, context, world, settings.language);
    // The system's pages of the party's sheets, in the campaign's language where the system has no translation (D-539).
    wantTexts(root, context, world, party);
    const textsTranslating = translatingTexts(context, world);
    const layers = shownLayers(world, knowledge, system, measuresOf(root, system));
    return {
        kind: "overview",
        campaign: settings.name,
        ...(settings.language === undefined ? {} : { language: settings.language }),
        ...(titled === undefined ? {} : { words: titled }),
        ...(system === undefined || Object.keys(system.sheetVerbs).length === 0 ? {} : { verbs: system.sheetVerbs }),
        ...(system === undefined ? {} : { system: { name: system.name, title: system.title, ...(system.attribution === undefined ? {} : { attribution: system.attribution }) } }),
        ...(now === undefined ? {} : { now: formatGameDate(now) }),
        ...(today === undefined ? {} : { calendar: today }),
        ...(real === undefined ? {} : { real: true as const }),
        master: { mood: masterMood(root), ...(moment === undefined ? {} : { moment }) },
        party: party.map(member),
        // The page speaks of them by name while more than one lives; with one living, as of one (VIEW-12).
        ...(party.filter((page) => isPlayerCharacter(page) && page.fields.status !== "dead").length > 1 ? { foreground: knowledge.pc.name } : {}),
        ...(place === undefined ? {} : { place }),
        ...(split === undefined ? {} : { split }),
        ...(openScene === undefined ? {} : { openScene }),
        quests: world.pages.filter((page) => page.type === "quest" && page.fields.status === "open").map((page) => page.name),
        scene: sceneLine(sight, named),
        diary: diary.slice(Math.max(0, diary.length - lines)),
        total: diary.length,
        rolls: shownRolls.slice(-rollCount(shown.rolls)).map((entry) => shownRoll(world, entry, lineNamed(entry), (name) => picture(name, lineNamed(entry)), seenAt.get(entry.id))),
        rollsTotal: shownRolls.length,
        problems: campaignProblems(root, world, context).length,
        ...(importing === undefined ? {} : { importing }),
        ...(textsTranslating === undefined ? {} : { textsTranslating }),
        ...(layers.length === 0 ? {} : { layers }),
        ...(seenDecks(sight, log).length === 0 ? {} : { decks: true as const }),
    };
}

/** The sight standing with the one asked of the party, or, for the player's view, with the one acting while the scene goes by turns (D-651). */
function standing(sight: PlaceSight, asked: Page | undefined, player: boolean): PlaceSight
{
    const stand = player ? standOf(sight, asked) : undefined;
    return stand === undefined ? sight : { ...sight, stand };
}

/** The one of the party focus names, a player character or a companion (D-651); a name of no one of the party is refused with those it takes. */
function focusedMember(world: World, focus: string | undefined): Page | undefined
{
    if (focus === undefined || focus.trim() === "") {
        return undefined;
    }

    const member = pagesWithNameOrAlias(world, parsePageReference(focus).name).find(isPartyMember);

    if (member === undefined) {
        const party = [...playerCharacters(world), ...companionsOf(world)].map((page) => page.name);
        throw new Error(`${focus.trim()} is not one of the party: give one of ${party.join(", ") || "them, once there is one"}.`);
    }

    return member;
}

/** What the player's view reads to show the place and the scene: the party of the player characters given and the companions, and the system's words. */
function playerSight(root: string, context: Context, world: World, knowledge: Knowledge, players: Page[], words: SystemWords | undefined): PlaceSight
{
    return { root, context, world, knowledge, party: [...players, ...companionsOf(world)], ...(words === undefined ? {} : { words: words.words }) };
}

/** Someone of the party as the player sees them (VIEW-1): where they are as far as the character knows the places, elsewhere when it knows none (D-254). */
function partyMember(sight: PlaceSight, system: GameSystem | undefined, coins: Coin[] | undefined, words: SystemWords | undefined, open: boolean): (page: Page) => PartyMember
{
    const { root, context, world, knowledge } = sight;

    return (page) => {
        const chain = locate(world, page).chain;
        const where = chain.filter((holder) => knowsPage(knowledge, holder)).map((holder) => holder.name);
        // In no place at all while a journey stopped in the open (TRV-13).
        const place = where.length > 0 ? where : chain.length > 0 ? "elsewhere" : open ? "open" : undefined;
        const image = shownImage(root, context, world, page, (base) => knowsPage(knowledge, base));
        const mood = livingMood(page);
        const down = isDown(world, system, page);
        const headline = sheetHeadline(world, system, page, words);
        const icon = tokenIcon(world, system, page);
        const gender = genderOf(page);
        return {
            name: page.name,
            role: isPlayerCharacter(page) ? "pc" : "companion",
            dead: page.fields.status === "dead",
            ...(image === undefined ? {} : { image }),
            ...(icon === undefined ? {} : { icon }),
            ...(gender === undefined ? {} : { gender }),
            ...(place === undefined ? {} : { place }),
            counters: lineValues(world, page, lineCounters(world, page, coins, system)).map((value) => fightMarks(world, system, page, valueCoins(value, coins, system))),
            effects: effectsOf(page).map((effect) => {
                const burns = fuelLeft(system, world, page, effect.name);
                return { ...seenEffect(sight, effect), ...(burns === undefined ? {} : { burns }) };
            }),
            ...(mood === "neutral" ? {} : { mood }),
            ...(down ? { down: true as const } : {}),
            ...(headline === undefined ? {} : { headline }),
        };
    };
}

/** A character's gender, the field of their own page, written in any case; undefined when it does not say one of the three. */
function genderOf(page: Page): PartyMember["gender"]
{
    const field = ownField(page, "gender");
    const value = field === undefined ? "" : comparableText(String(page.fields[field] ?? ""));
    return value === "male" || value === "female" || value === "other" ? value : undefined;
}

/** A companion whose diary the journal shows (T-491): their picture as the character knows it, their mood but a neutral one, and whether they died. */
function diarist(root: string, context: Context, world: World, knowledge: Knowledge, page: Page, who: string): ShownDiarist
{
    const image = shownImage(root, context, world, page, (base) => knowsPage(knowledge, base));
    const mood = livingMood(page);
    return { who, ...(image === undefined ? {} : { image }), ...(mood === "neutral" ? {} : { mood }), ...(page.fields.status === "dead" ? { dead: true as const } : {}) };
}

/** The game system's words in the campaign's language, where it has both. */
function systemWordsHere(root: string, context: Context): SystemWords | undefined
{
    const system = campaignSystem(root, context);
    const language = readSettings(root).language;
    return system === undefined || language === undefined ? undefined : systemWordsOf(root, system, language, context);
}

function companionsOf(world: World): Page[]
{
    return world.pages.filter((page) => page.type === "character" && page.fields.role === "companion");
}

/**
 * How each line of the log names people: those of the open scene name one it gives by what the character sees of them as one it does not know, while it keeps
 * them (D-568); the lines before it as the character knows them.
 */
function namedInLines(root: string, log: LogEntry[], world: World, party: Page[], named: (name: unknown) => string | undefined): (entry: LogEntry) => (name: unknown) => string | undefined
{
    const scene = readOpenScene(root).scene;
    const opened = scene === undefined ? -1 : log.findLastIndex((entry) => entry.type === "scene-opened");
    const inScene = new Set(opened < 0 ? [] : log.slice(opened + 1).map((entry) => entry.id));
    const hiding = (name: unknown): string | undefined => (typeof name === "string" && seenInScene(world, party, scene, name) ? undefined : named(name));
    return (entry) => (inScene.has(entry.id) ? hiding : named);
}

/** "Known to Bruna alone: Ettore plays as not knowing it, though all at the screen may read it.": who knows a page, and how the others are played (VIEW-12). */
function whoKnowsText(who: string[], unaware: string[]): string
{
    const others = unaware.length === 0 ? "" : `: ${unaware.join(" and ")} ${unaware.length === 1 ? "plays" : "play"} as not knowing it, though all at the screen may read it`;
    return `Known to ${who.join(" and ")} alone${others}.`;
}

/** "; known to Ettore alone": who of the player characters knows something, when not all of them do (VIEW-12). */
function knownByText(who: string[] | undefined): string
{
    return who === undefined ? "" : `; known to ${who.join(" and ")} alone`;
}

/** "Ettore does not know": who the view is of, for a page it does not know; no player character, when it is of more than one. */
function knowerText(knowledge: Knowledge): string
{
    return knowledge.each === undefined ? `${knowledge.pc.name} does not know` : "No player character knows";
}

/** "Lena (companion, worried), in Locanda: hp 9/15 · Poisoned until day 2, 14:20": someone of the party as the chat reads them. */
function memberLine(member: PartyMember, players: boolean): string
{
    // A dead companion's line says so, and with more than one player character a dead one's (VIEW-12); a lone player character's never did.
    const told = [member.role === "pc" ? "" : "companion", member.dead && (member.role === "companion" || players) ? "dead" : member.mood ?? ""].filter((part) => part !== "");
    const role = told.length === 0 ? "" : ` (${told.join(", ")})`;
    const counters = countersText(Object.fromEntries(member.counters.map((value) => [value.field, value.beside === undefined ? value.text : `${value.text} (${value.beside})`])));
    const shown = [counters, ...member.effects.map((effect) => effect.text)].filter((part) => part !== "");
    const place = member.place === undefined ? "" : `, ${Array.isArray(member.place) ? `in ${member.place.join(" › ")}` : member.place === "open" ? "in the open" : "elsewhere"}`;
    return `${member.name}${role}${place}${shown.length === 0 ? "" : `: ${shown.join(" · ")}`}`;
}

/** A setting of the player's in the chat: a list's items, none for an empty one, or its value; not chosen while it has none. */
function settingText(setting: PlayerSetting): string
{
    return setting.items === undefined ? (setting.value ?? "(not chosen)") : setting.items.length === 0 ? "(none)" : setting.items.join(", ");
}
