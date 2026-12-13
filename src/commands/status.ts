import { z } from "zod";
import { campaignKind, customSettings, readOneSetting, readSettings, requireCampaign, settingMeaning } from "../campaign/index.ts";
import type { Context } from "../core/context.ts";
import { defineCommand } from "../core/registry.ts";
import { isInParty, isPartyMember, isPlayerCharacter, locate, type Page, pagesWithName, parsePageReference, playerCharacters, type World } from "../pages/index.ts";
import { type Scene, sceneTypes } from "../scene/index.ts";
import { type GameSystem, rulesetSetting } from "../systems/index.ts";
import type { GameDate } from "../time/index.ts";
import { choicesNotes } from "./choices.ts";
import { importLine } from "./import/import.ts";
import { houseRulesLine } from "./shared/books/rules.ts";
import { bookBehind } from "./shared/campaign/book.ts";
import { allStateChecks, type Contradiction, markStateChecksTold } from "./shared/campaign/checks.ts";
import { picturesNote } from "./shared/campaign/images.ts";
import { inboxLine } from "./shared/campaign/inbox.ts";
import { campaignMode, campaignNote } from "./shared/campaign/mode.ts";
import { campaignCoins } from "./shared/campaign/money.ts";
import { heldSystemSettings, isFixedSetting, playedEngineSetting, playedRigor } from "./shared/campaign/offers.ts";
import { adventurePart, firstInChat, situationPart } from "./shared/campaign/parts.ts";
import { campaignProblems, problemsLine } from "./shared/campaign/problems.ts";
import { adventureUnderWay, isTickedOpenQuest, openQuestText } from "./shared/campaign/quests.ts";
import { interruptedLoad } from "./shared/campaign/saves.ts";
import { campaignSystem, campaignWorld, countedByGame, playedSettingValue, systemInStatus } from "./shared/campaign/world.ts";
import { writingStatus } from "./shared/campaign/writing.ts";
import { livingMood, masterMood } from "./shared/characters/moods.ts";
import { quotedOrders } from "./shared/characters/orders.ts";
import { installableSystemsLine } from "./shared/packages/catalog.ts";
import { loadCampaignCode, packageCodeProblems } from "./shared/packages/code.ts";
import { extensionsLine } from "./shared/packages/extensions.ts";
import { type PackageStop, packageStops, stopsText } from "./shared/packages/stops.ts";
import { packageUpdates } from "./shared/packages/updates.ts";
import { journeyText, measuresOf, readJourney, roadsOf, surroundings, surroundingsText } from "./shared/places/index.ts";
import { effectShown, keptEffects } from "./shared/scene/effects.ts";
import { type ClosedScene, closedScenes, copyCounters, copyPage, partyAwayText, readOpenScene } from "./shared/scene/scene.ts";
import { countersText, pageCounters, partyCounters } from "./shared/sheet/counters.ts";
import { effectiveFields, effectsOf } from "./shared/sheet/effect-layer.ts";
import { experienceOf, levelDueNote, levelWay } from "./shared/sheet/experience.ts";
import { missingSheetFields, overLoad, type SheetSummary, sheetSummary } from "./shared/sheet/sheet.ts";
import { clocksToMove, dueAdvice, dueText, isDated, isDue, plannedEvents, plannedText, worldFacts } from "./shared/time/events.ts";
import { datedText, problemText, readPresent, timeBetweenSessions } from "./shared/time/time.ts";
import { translationOffer } from "./translate.ts";

// Lists in the status show this many names, then say how many more there are and how to find them.
const shownNames = 3;

/** A member of the player's party as the status shows them. */
interface Member
{
    name: string;
    /** The containers the member is in, nearest first. */
    where: string[];
    /** The player character the member is with, in the same place: the first living one there (VIEW-12). */
    with?: string;
    counters: string[];
    /** Its effects, with their end: "Spaventato (until round 3, Lena)". */
    effects: string[];
    /** Its mood, when it has one (MOOD-6). */
    mood?: string;
}

export const status = defineCommand({
    name: "status",
    writingDescription: "Show where the adventure stands. It gives its title, language, game system and premise, what is still missing to start, the data for whoever runs it, "
        + "said and not yet said, how many pages of each kind it has, and problems. Call it right after instructions at the start of every chat and after a summary, "
        + "and whenever you need to check where the work stands. It shows names and numbers only: read pages with show. Read-only, no parameters.",
    description: "Show where the game stands. "
        + "It gives the campaign's settings, the player character and companions with their counters and whereabouts, who is with them, open quests, "
        + "the game date, the events due and planned, the open scene and the last ones, problems. "
        + "Call it right after instructions at the start of every chat and after a summary, and whenever you need to check where things stand. "
        + "It shows names and numbers only: read pages with show. Read-only, no parameters.",
    group: "game",
    openWhileStopped: true,
    readOnly: true,
    alwaysLoad: true,
    input: z.object({}),

    async run(input, context): Promise<StatusResult>
    {
        const root = requireCampaign(context.folder);
        // The packages that stop the game come first; with a game system that does not read, alone (D-613).
        await loadCampaignCode(context);
        const stops = packageStops(root, context);
        // Where the packages are fixed from, at the dashboard's chat: the page alone (D-658).
        const atTable = context.chat?.atTable === true;

        try {
            // A campaign for writing has a short status of its own, with no game in it (D-627).
            return campaignKind(root) === "writing" ? { stops, atTable, work: await writingStatus(root, context) } : { stops, ...(await campaignStatus(root, context)), atTable };
        } catch (error) {
            if (stops.length === 0) {
                throw error;
            }

            return { stops, atTable };
        }
    },

    format(result)
    {
        const stopped = result.stops.length === 0 ? "" : stopsText(result.stops, result.atTable);

        if ("work" in result) {
            return [stopped, result.work.join("\n")].filter((block) => block !== "").join("\n\n");
        }

        if (!("campaign" in result)) {
            return stopped;
        }

        const companion = (member: Member): string => `${member.name}${member.with === undefined ? whereabouts(member) : `, with ${member.with}`}${memberCounters(member)}`;
        const state = [
            stopped,
            result.dashboardHeld
                ? `The dashboard at ${
                    result.dashboard ?? ""
                } is served by another chat of this campaign that is still open: what the player does on it reaches that chat, not you. Ask the player to close that chat; this one takes the page over within seconds.`
                : result.offerDashboard && result.dashboard !== undefined
                ? `Offer the player their dashboard's link in your first answer: ${result.dashboard}.`
                : "",
            result.campaign.join(" · "),
            ...result.meanings,
            result.note,
            result.systems ?? "",
            result.premise === undefined ? "" : `Premise: ${result.premise}`,
            result.writing.length === 0 ? "" : `Your writing: ${result.writing.join(" · ")}`,
            boundariesLine(result.lines, result.veils),
            result.table.length === 0 ? "" : `Table: ${result.table.join("; ")}`,
            result.precedents.length === 0 ? "" : `Precedents: ${result.precedents.join("; ")}`,
            result.extensions,
            result.updates ?? "",
            result.houseRules,
            timeLine(result),
            result.betweenSessions ?? "",
            ...(result.players.length === 0 ? [`No player character yet.${sheetNote(result.sheet)}`] : result.players.map((member) => `PC: ${member.name}${whereabouts(member)}${memberCounters(member)}`)),
            ...result.around.map((one) => `Around ${one.who.join(" and ")}: ${one.text}`),
            namesLine("Companions", result.companions.map(companion), "find text companion, type character", "; "),
            result.orders.length === 0
                ? ""
                : `Standing orders, the player's to the companions (they follow them as their pages allow, and break one only in the open): ${quotedOrders(result.orders)}.`,
            result.dashboard === undefined || result.offerDashboard || result.dashboardHeld || result.atTable ? "" : `Dashboard: ${result.dashboard}.`,
            result.pictures ?? "",
            result.importing,
            result.inbox ?? "",
            result.translation ?? "",
            result.mood === "neutral" ? "" : `Your mood is ${result.mood}: let your voice follow it.`,
            ...result.incompleteSheets,
            ...result.levelsDue,
            ...result.choices,
            namesLine("Also there", result.alsoThere, result.place === undefined ? "find" : `show ${result.place}`),
            result.scene === undefined ? "" : `Scene: ${result.scene}`,
            result.journey === undefined ? "" : `Journey: ${result.journey}`,
            result.lastScenes.length === 0 ? "" : `Last scenes: ${result.lastScenes.join(" · ")}`,
            result.sceneCounts === "" ? "" : `Scenes so far: ${result.sceneCounts}`,
            result.book ?? "",
            dueLine(result.dueEvents),
            namesLine("Open quests", result.openQuests, "find text open, type quest"),
            namesLine("Planned events", result.plannedEvents, "find text planned, type event"),
            result.clocks.length === 0 ? "" : `Clocks: ${result.clocks.join(" · ")}`,
            result.halfLoaded === undefined ? "" : `The load of save ${result.halfLoaded} stopped halfway: call save load to finish it, before anything else.`,
            ...result.contradictions,
            problemsLine(result.problems),
        ];
        // The opening's line last, after the session's parts, where the master reads it just before writing (T-64).
        const opening = result.opening ? "Write nothing to the player until your message is ready: your first words are the opening itself." : "";
        // At a session's opening with no planned event on a clock, the threats to set in motion, read before the opening's line (T-168).
        const threats = result.sessionParts.length > 0 && result.clocks.length === 0
            ? "No threat is in motion yet: before you open, write two or three, each a planned event with a clock and who makes it happen (by), the adventure's foe among them."
            : "";
        return [state.filter((line) => line !== "").join("\n"), ...result.sessionParts, threats, opening].filter((block) => block !== "").join("\n\n");
    },
});

/** What status finds: the packages that stop the game, then where a game stands, or where an adventure being written stands (D-627). */
type StatusResult = { stops: PackageStop[]; atTable: boolean; } | ({ stops: PackageStop[]; } & Awaited<ReturnType<typeof campaignStatus>>) | { stops: PackageStop[]; atTable: boolean; work: string[]; };

/** Where the game stands, for status: it throws when the campaign or its game system does not read. */
async function campaignStatus(root: string, context: Context)
{
    const codeProblems = await packageCodeProblems(root, context);
    const settings = readSettings(root);

    // An engine's setting as the game plays it, none where it plays one value alone, which is no choice to show (DAT-16).
    const played = (name: string): string | undefined => {
        const value = isFixedSetting(root, context, name) ? undefined : playedEngineSetting(root, context, name);
        return typeof value === "string" ? value : undefined;
    };

    // The load is counted by its own level when the rigor is custom (T-132).
    const rigor = playedRigor(root, context, "load");
    const world = campaignWorld(root, context);
    const characters = world.pages.filter((page) => page.type === "character");
    const players = playerCharacters(world);
    // The player characters the party follows: the living, else the first one (VIEW-12).
    const living = players.filter((page) => page.fields.status !== "dead");
    const followed = living.length > 0 ? living : players.slice(0, 1);
    const place = followed.length > 0 ? placeOf(world, followed[0]) : undefined;
    const placesOfPlayers = new Set(followed.map((player) => placeOf(world, player)).filter((at) => at !== undefined));
    // The player character someone is with, in the same place; and what holds around each place of theirs.
    const withPlayer = (page: Page): Page | undefined => (isPlayerCharacter(page) ? undefined : followed.find((player) => placeOf(world, player) !== undefined && placeOf(world, player) === placeOf(world, page)));
    const nearestPlace = (page: Page): Page | undefined => locate(world, page).chain.find((holder) => holder.type === "place");
    const around = [...new Set(followed.map(nearestPlace))].flatMap((at) => {
        const there = followed.filter((player) => nearestPlace(player) === at);
        const text = surroundingsText(surroundings(world, there[0]));
        return text === "" ? [] : [{ who: there.map(characterName), text }];
    });
    const { coins } = campaignCoins(root, context);
    const system = campaignSystem(root, context);
    const openScene = readOpenScene(root);

    const member = (page: Page): Member => {
        const mood = livingMood(page);
        const player = withPlayer(page);
        return {
            name: characterName(page),
            where: locate(world, page).chain.map((holder) => holder.name),
            ...(player === undefined ? {} : { with: characterName(player) }),
            // Under the rigor «rules» or «simulation», a load over the limit (LOAD-3).
            counters: [
                ...Object.entries(partyCounters(world, page, coins, system)).map(([field, value]) => countersText({ [field]: value })),
                ...(rigor === "rules" || rigor === "simulation" ? [overLoad(world, system, page) ?? ""].filter((text) => text !== "") : []),
            ],
            effects: [...effectsOf(page).map((effect) => effectShown(world, effect)), ...keptEffects(world, openScene.scene, page.name).map((kept) => `keeps ${kept}`)],
            ...(mood === "neutral" ? {} : { mood }),
        };
    };

    const present = readPresent(root);
    const now = present.date;
    const events = plannedEvents(world);
    const facts = worldFacts(world);
    const due = events.filter((event) => isDue(event, now, facts));
    const closed = closedScenes(root);
    const mode = campaignMode(root, world);
    // Before a system is chosen, those this computer can install, beside its own (D-513 (1)).
    const systems = settings.system === undefined ? await installableSystemsLine(context) : undefined;
    // The opening of an evening, once in a chat: notes said while the master read the game reached the player (playtests 15, 16).
    const opening = firstInChat(context, "opening");
    // At the start of a session, the campaign's packages npm has newer (D-569): once in a chat, at every status on the command line.
    const updates = opening || context.told === undefined ? await packageUpdates(root, context) : undefined;
    return {
        campaign: [
            settings.name,
            settings.language,
            systemInStatus(root, context),
            named("difficulty", played("difficulty")),
            named("lethality", played("lethality")),
            named("saves", played("saves")),
            // What the master follows in play (D-241).
            named("rigor", played("rigor")),
            named("dice", played("dice")),
            named("units", played("units")),
            // How much the master teaches, only when they do (D-347).
            named("mentor", settings.mentor === "off" ? undefined : settings.mentor),
            // What the system adds to the setup, as advancement xp (DAT-10).
            // The version of the rules is in the system's own words above (VER-1).
            ...heldSystemSettings(root, context).filter((setting) => setting.name !== rulesetSetting).map((setting) => named(setting.name, playedSettingValue(root, context, setting))),
            named("mode", mode),
        ].filter((part) => part !== undefined),
        // What the chosen difficulty and rigor mean in play, one line each (D-263).
        meanings: (["difficulty", "rigor"] as const).flatMap((name) => {
            const value = played(name);
            const meaning = settingMeaning(name, value, countedByGame(system), readOneSetting(root, customSettings[name]));
            return meaning === undefined ? [] : [`${name.charAt(0).toUpperCase()}${name.slice(1)} ${value}: ${meaning}.`];
        }),
        // Before play, what the next mode needs and how to enter it; in play, the settings still missing (MOD-7).
        note: campaignNote(root, context),
        systems,
        premise: settings.premise === undefined ? undefined : `${settings.premise}${premiseWays(settings.preparation, settings.length)}`,
        // How the master writes, as the player chose it, under the eyes at every start (D-395).
        writing: [
            named("prose", settings.author === undefined ? settings.prose : undefined),
            named("story", settings.story),
            settings.author === undefined ? undefined : `like ${settings.author}`,
            settings.style === undefined ? undefined : `the player's words: "${settings.style}"`,
        ].filter((part) => part !== undefined),
        lines: settings.lines ?? [],
        veils: settings.veils ?? [],
        table: settings.table ?? [],
        precedents: settings.precedents ?? [],
        // The extensions it uses, each with what it brings (D-28).
        extensions: extensionsLine(root, context),
        updates,
        houseRules: houseRulesLine(root),
        players: players.map(member),
        companions: characters.filter((page) => page.fields.role === "companion").map(member),
        // The player's standing orders to the companions, in play, for those who come later too (D-563).
        orders: mode === "play" ? settings.orders ?? [] : [],
        dashboard: context.dashboard,
        // What the player does on a page another chat serves reaches that chat, not this one (D-577).
        dashboardHeld: context.dashboardHeld === true,
        // The chat's first status opens with the dashboard, for the master to offer it in their first answer (D-353).
        offerDashboard: offerDashboard(context),
        // The table's own chat is part of the dashboard's page: the player needs no link to it.
        atTable: context.chat?.atTable === true,
        // Whether to ask for the places' pictures, or to have this one made (D-308).
        pictures: picturesNote(root, context, world, followed[0] === undefined ? undefined : nearestPlace(followed[0])),
        // The player's document being made an adventure, or ready to install (D-489).
        importing: importLine(root),
        // The player's own files, attached in the chat or put in the inbox, for the master to look at (D-589 (4)).
        inbox: inboxLine(root),
        // In the setup, the dashboard translated in the chat where nothing here does it in the background (D-423).
        translation: mode === "setup" ? translationOffer(root, context) : undefined,
        mood: masterMood(root),
        place,
        alsoThere: characters.filter((page) => !isPartyMember(page) && placesOfPlayers.has(placeOf(world, page) ?? "")).map(characterName),
        around,
        scene: sceneText(world, openScene.scene),
        journey: journeyText(world, roadsOf(world), readJourney(root), measuresOf(root, system)),
        lastScenes: closed.slice(0, shownNames).map((scene) => `${scene.title} (${scene.type}): ${scene.summary}`),
        sceneCounts: sceneCounts(closed),
        // The book's chapters left behind, once it has begun (T-227).
        book: bookBehind(root),
        openQuests: openQuests(world, now),
        now: now === undefined ? undefined : datedText(root, context, now),
        // In play, the game time to let pass when the last move is an hour old or more and the time runs between sessions (D-133).
        betweenSessions: mode === "play" && now !== undefined ? timeBetweenSessions(root, context, now) : undefined,
        dateProblem: present.problem === undefined ? undefined : problemText(present.problem),
        datedEvents: events.some(isDated),
        dueEvents: due.map(dueText),
        plannedEvents: events.filter((event) => !due.includes(event)).map((event) => plannedText(event, now)),
        clocks: clocksToMove(world, now, facts),
        problems: campaignProblems(root, world, context).length + codeProblems.length,
        // Every contradiction of the state, always, told for the turns that follow (CHK-3).
        contradictions: toldContradictions(context, allStateChecks(root, context)),
        opening,
        // In play, how the session opens, and the adventure to build or to prepare (D-530 (8)).
        sessionParts: opening && mode === "play" ? sessionParts(context, system, world, settings.preparation) : [],
        // A load that stopped halfway leaves the campaign between two times (SAV-5).
        halfLoaded: interruptedLoad(root)?.number,
        sheet: system === undefined ? undefined : sheetSummary(system),
        // A dead character's sheet is no longer kept (D-190); before play, the checklist says what it lacks.
        incompleteSheets: mode !== "play" ? [] : characters.filter(isInParty).flatMap((page) => {
            const missing = missingSheetFields(system, world, page);
            return missing.length === 0 ? [] : [`${characterName(page)}'s sheet still lacks, by these names: ${missing.join(", ")}.`];
        }),
        // A level the points reach, until the classes rise (PRO-6).
        // The choices on the player's dashboard (D-556).
        choices: choicesNotes(root, context, world, system),
        levelsDue: characters.filter(isInParty).flatMap((page) => levelDueNote(characterName(page), experienceOf(world, effectiveFields(world, page)), page.fields.role === "companion", levelWay(root, context, page.name)) ?? []),
    };
}

/**
 * The parts of a session that opens in play (D-530 (8)): how to open it; how to build an adventure when no quest is open or planned, or, with the preparation
 * on the fly, what the session needs of the one under way.
 */
function sessionParts(context: Context, system: GameSystem | undefined, world: World, preparation: string | undefined): string[]
{
    const lead = !adventureUnderWay(world)
        ? "No quest is open or planned: before this session opens, build the next adventure."
        : preparation === "on the fly"
        ? "The preparation is on the fly: before this session opens, build what it needs of the adventure under way."
        : undefined;
    return [situationPart("session", context, system), lead === undefined ? "" : adventurePart(lead, context, system)].filter((part) => part !== "");
}

/** How a premise's world is made and how long it plays, as " (preparation on the fly, length one evening)"; nothing when neither is chosen. */
function premiseWays(preparation: string | undefined, length: string | undefined): string
{
    const ways = [named("preparation", preparation), named("length", length)].filter((way) => way !== undefined);
    return ways.length === 0 ? "" : ` (${ways.join(", ")})`;
}

/** The lines of the contradictions, marked told in the chat. */
function toldContradictions(context: Context, found: Contradiction[]): string[]
{
    markStateChecksTold(context, found);
    return found.map((one) => one.line);
}

/** The game date; or why it cannot be read; or, before there is one, a reminder to set it when some planned event has a date. */
function timeLine(result: { now?: string; dateProblem?: string; datedEvents: boolean; }): string
{
    if (result.now !== undefined) {
        return `Now: ${result.now}`;
    }

    if (result.dateProblem !== undefined) {
        return result.dateProblem;
    }

    return result.datedEvents ? "No game date yet: at the first scene, set it with advance to, at the scene's hour, such as day 1, 18:00." : "";
}

/** "difficulty normal": a setting named, or nothing when it is missing. */
function named(name: string, value: string | undefined): string | undefined
{
    return value === undefined ? undefined : `${name} ${value}`;
}

function boundariesLine(lines: string[], veils: string[]): string
{
    const listed = (items: string[]): string => (items.length > 0 ? items.join("; ") : "none");
    return lines.length === 0 && veils.length === 0 ? "" : `Lines: ${listed(lines)} · Veils: ${listed(veils)}`;
}

function characterName(page: Page): string
{
    return page.fields.status === "dead" ? `${page.name} (dead)` : page.name;
}

function placeOf(world: World, page: Page): string | undefined
{
    return locate(world, page).chain[0]?.name;
}

/** ", in Room › Building › Town", or nothing when the member is in no container. */
function whereabouts(member: Member): string
{
    return member.where.length === 0 ? "" : `, in ${member.where.join(" › ")}`;
}

function memberCounters(member: Member): string
{
    const shown = [...member.counters, ...member.effects, ...(member.mood === undefined ? [] : [`mood ${member.mood}`])];
    return shown.length === 0 ? "" : `: ${shown.join(" · ")}`;
}

/**
 * " The system 5e keeps on a character sheet, by these names: level, xp…; and when they apply: traits…, slots-1…. It works out Skills, str-mod…: never write them.",
 * for status before there is a player character (DAT-2).
 */
function sheetNote(sheet: SheetSummary | undefined): string
{
    if (sheet === undefined) {
        return "";
    }

    const also = sheet.whenTheyApply.length === 0 ? "" : `; and when they apply: ${sheet.whenTheyApply.join(", ")}`;
    const worked = sheet.workedOut.length === 0 ? "" : ` It works out ${sheet.workedOut.join(", ")}: never write them.`;
    const lists = sheet.lists.length === 0 ? "" : ` Only its names go in ${sheet.lists.join(", ")}, as it writes them: write lists them if a name is not one.`;
    return ` The system ${sheet.system} keeps on a character sheet, by these names: ${sheet.written.join(", ")}${also}.${worked}${lists}`;
}

/** The planned events due, all of them: the master plays each one first (D-135). */
function dueLine(events: string[]): string
{
    return events.length === 0 ? "" : `Due: ${events.join(" · ")}. ${dueAdvice(events.length)}`;
}

/** "Scontro all'ossario (combat) at Ossario; round 1, Lena's turn; copies: Annegato 1: hp 22/22; Annegato 2: hp 13/22". */
function sceneText(world: World, scene: Scene | undefined): string | undefined
{
    if (scene === undefined) {
        return undefined;
    }

    const place = scene.place === undefined ? "" : ` at ${parsePageReference(scene.place).name}`;
    const characters = scene.with.length === 0 ? "" : `, with ${scene.with.map((link) => sceneMemberText(world, parsePageReference(link).name)).join(", ")}`;
    const turn = scene.turn === undefined ? "" : `; round ${scene.round ?? 1}, ${scene.turn}'s turn`;
    const copies = Object.entries(scene.copies).map(([name, copy]) => {
        const counters = [countersText(copyCounters(world, copy)), ...effectsOf(copyPage(name, copy)).map((effect) => effectShown(world, effect))].filter((part) => part !== "").join(" · ");
        return counters === "" ? name : `${name}: ${counters}`;
    });
    const away = partyAwayText(world, scene);
    // What happened in it so far is in its log, which show gives (SCN-10).
    const told = `. show ${scene.title} for what happened so far`;
    return `${scene.title} (${scene.type})${place}${characters}${turn}${copies.length === 0 ? "" : `; copies: ${copies.join("; ")}`}${away === "" ? "" : `; ${away}`}${told}`;
}

/** "Varro (hp 23/30 · Prono · mood angry)": a character in the scene who is not of the party, with counters, effects (EFF-10) and mood (MOOD-6). */
function sceneMemberText(world: World, name: string): string
{
    const page = pagesWithName(world, name)[0];

    if (page === undefined || isPartyMember(page)) {
        return name;
    }

    const mood = livingMood(page);
    const shown = [countersText(pageCounters(world, page)), ...effectsOf(page).map((effect) => effectShown(world, effect)), mood === "neutral" ? "" : `mood ${mood}`].filter((part) => part !== "");
    return shown.length === 0 ? name : `${name} (${shown.join(" · ")})`;
}

/** "4 social, 2 exploration, 1 combat": the closed scenes by type, most first, then in the order of the list of types. */
function sceneCounts(scenes: ClosedScene[]): string
{
    const counts = new Map<string, number>();

    for (const scene of scenes) {
        counts.set(scene.type, (counts.get(scene.type) ?? 0) + 1);
    }

    const rank = (type: string): number => (sceneTypes as readonly string[]).indexOf(type);
    return [...counts].sort((first, second) => second[1] - first[1] || rank(first[0]) - rank(second[0])).map(([type, count]) => `${count} ${type}`).join(", ");
}

/** The open quests, those whose goals are all ticked first, with what to do about them (D-239). */
function openQuests(world: World, now: GameDate | undefined): string[]
{
    const open = world.pages.filter((page) => page.type === "quest" && page.fields.status === "open");
    return [...open.filter(isTickedOpenQuest), ...open.filter((page) => !isTickedOpenQuest(page))].map((page) => openQuestText(page, now));
}

/** "Label: A · B · C, and 2 more: find …", or nothing when there are none. */
function namesLine(label: string, names: string[], more: string, separator = " · "): string
{
    if (names.length === 0) {
        return "";
    }

    const shown = names.slice(0, shownNames).join(separator);
    return names.length > shownNames ? `${label}: ${shown}, and ${names.length - shownNames} more: ${more}` : `${label}: ${shown}`;
}

/** Whether this status is the chat's first with a dashboard, which has the master offer it; the next ones only give its link (D-353). Never at the table. */
function offerDashboard(context: Context): boolean
{
    const first = context.dashboard !== undefined && context.chat?.dashboardOffered !== true && context.chat?.atTable !== true;

    // In the chat's own state, which each call's copy of the context shares.
    if (first && context.chat !== undefined) {
        context.chat.dashboardOffered = true;
    }

    return first;
}
