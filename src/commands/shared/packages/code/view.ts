import { resolve } from "node:path";
import { readTextSetting } from "../../../../campaign/index.ts";
import type { Context } from "../../../../core/context.ts";
import { type Formula, parseFormula } from "../../../../core/formula/index.ts";
import { readLog } from "../../../../core/log.ts";
import type { GameMoment, GamePage, GameView } from "../../../../core/packages/api.ts";
import { files, isInside } from "../../../../core/store.ts";
import { sameWord, valueNamed } from "../../../../core/text.ts";
import { readCounter } from "../../../../counters/index.ts";
import type { CodePackage } from "../../../../extensions/index.ts";
import {
    carriesNamed,
    environmentAt,
    hidesSections,
    holdingFields,
    introductionText,
    isInParty,
    isPartyMember,
    isPlayerCharacter,
    locate,
    type Page,
    pagesWithName,
    pagesWithNameOrAlias,
    parsePageReference,
    playerCharacters,
    readEntry,
    systemPageNamed,
    textsIn,
    withLinksAsWords,
    withoutComments,
    withoutSecretBlocks,
    withoutUnreadSecrets,
    type World,
} from "../../../../pages/index.ts";
import type { Scene } from "../../../../scene/index.ts";
import { formatGameDate, type GameDate } from "../../../../time/index.ts";
import { campaignSystemWords, campaignWorld, playedSettingValue, systemSetting } from "../../campaign/world.ts";
import { type Knowledge, knowsPage, playerKnowledge } from "../../characters/knowledge.ts";
import { realTownOf } from "../../places/index.ts";
import { copyName, copyPage, copyPlace, readOpenScene, sceneMembers } from "../../scene/scene.ts";
import { effectiveFields, effectsOf } from "../../sheet/effect-layer.ts";
import { formulaValue } from "../../sheet/formula-scope.ts";
import { hasSheet } from "../../sheet/system-fields.ts";
import { calendarDayOf, presentDate } from "../../time/time.ts";
import { readPackageState } from "./state.ts";

/**
 * The game as a widget of a package reads it (D-502, D-505): the time, where the party is and who is in it, a page, the scene, the campaign's settings and the
 * package's state.
 */
export function gameViewOf(root: string, context: Context, code: CodePackage): GameView
{
    return {
        now: () => {
            const now = presentDate(root);
            return now === undefined ? undefined : momentOf(root, context, now);
        },
        clock: () => context.now().getTime(),
        calendarDay: (day) => calendarDayOf(root, context, day),
        units: () => (readTextSetting(root, "units") === "imperial" ? "imperial" : "metric"),
        party: () => {
            const world = campaignWorld(root, context);
            const player = playerCharacters(world).find(isInParty);
            return player === undefined
                ? undefined
                : {
                    places: locate(world, player).chain.filter((page) => page.type === "place").map((page) => page.name),
                    environment: Object.fromEntries(environmentAt(world, player).map(({ entry }) => [entry.name, entry.value])),
                    members: world.pages.filter(isInParty).map((page) => ({ name: page.name, pc: isPlayerCharacter(page), sheet: hasSheet(world, page) })),
                    ...earthOf(world, player),
                };
        },
        page: (name) => {
            const world = campaignWorld(root, context);
            const scene = readOpenScene(root).scene;
            const copy = sceneCopyOf(world, scene, name);
            const found = copy === undefined ? pagesWithNameOrAlias(world, name) : [copy];
            // A page of the campaign wins over the system's by the same name.
            const system = found.length === 0 ? systemPageNamed(world, name) : undefined;
            const page = system ?? (found.length === 1 ? found[0] : undefined);
            return page === undefined ? undefined : gamePage(root, world, page, campaignSystemWords(root, context), page === copy ? scene : undefined);
        },
        scene: () => {
            const scene = readOpenScene(root).scene;
            return scene === undefined ? undefined : {
                ...sceneId(root, scene),
                title: scene.title,
                ...(scene.opened === undefined ? {} : { opened: scene.opened }),
                ...(scene.round === undefined ? {} : { round: scene.round }),
                ...(scene.turn === undefined ? {} : { turn: scene.turn }),
                with: sceneMembers(scene),
                ...(scene.order === undefined ? {} : { order: [...scene.order] }),
                ...(scene.hostile === undefined ? {} : { hostile: [...scene.hostile] }),
            };
        },
        setting: (name) => {
            const own = systemSetting(root, context, name);
            return own === undefined ? readTextSetting(root, name) : playedSettingValue(root, context, own);
        },
        // A name in the campaign's language is the system's by its words, Prono its Prone (D-403).
        sameName: (one, other) => sameWord(one, other, campaignSystemWords(root, context)),
        state: { read: () => readPackageState(root, code) },
    };
}

/** Which opening of a scene is open, by its line of the log: two of one title, opened at the same time of the game, are two; none when written by hand. */
function sceneId(root: string, scene: Scene): { id?: string; }
{
    const last = readLog(root).findLast((entry) => entry.type === "scene-opened" || entry.type === "scene-closed");
    return last?.type === "scene-opened" && last.data.title === scene.title ? { id: last.id } : {};
}

/** The real city a character is in, by the name it was looked up by, with its centre; nothing elsewhere, or before the city was found. */
function earthOf(world: World, player: Page): { earth?: { name: string; lat: number; lon: number; }; }
{
    const place = locate(world, player).chain.find((page) => page.type === "place");
    const city = place === undefined ? undefined : realTownOf(world, place);
    return city?.anchor === undefined ? {} : { earth: { name: city.real, lat: city.anchor.lat, lon: city.anchor.lon } };
}

/** A game date as the API gives it: as written, its day and minute, and its day of the calendar. */
export function momentOf(root: string, context: Context, date: GameDate): GameMoment
{
    const calendar = calendarDayOf(root, context, date.day);
    return { date: formatGameDate(date), day: date.day, ...(date.minute === undefined ? {} : { minute: date.minute }), ...(calendar === undefined ? {} : { calendar }) };
}

/**
 * A page as a package reads it (D-505): in the party or not, the player's or not, its fields as show gives them, effects and what the system works out included;
 * an effect it has by the system's name or its word in the campaign's language (D-403); `copyIn`, the open scene, when the page is a copy in it.
 */
function gamePage(root: string, world: World, page: Page, words: Record<string, string> | undefined, copyIn?: Scene): GamePage
{
    const fields = effectiveFields(world, page);
    return {
        name: page.name,
        party: isPartyMember(page),
        pc: isPlayerCharacter(page),
        value: (field) => plainValue(valueNamed(fields, field)),
        counter: (field) => {
            const counter = readCounter(valueNamed(fields, field));
            return counter === undefined ? undefined : { value: counter.value, ...(counter.max === undefined ? {} : { max: counter.max }) };
        },
        has: (effect) => effectsOf(page).some((one) => sameWord(effect, one.name, words)),
        carries: (thing) => carriesNamed(world, page, thing, (one, other) => sameWord(one, other, words)),
        formula: (text) => {
            let formula: Formula;

            try {
                formula = parseFormula(text);
            } catch (error) {
                throw new Error(`The formula ${text} does not read: ${error instanceof Error ? error.message : String(error)} Write it as the game system's computed fields are written.`);
            }

            return formulaValue(world, fields, formula);
        },
        text: () => publicText(world, page),
        inside: () => (copyIn === undefined ? locate(world, page).chain : copyHolders(world, copyIn, page.name)).map((holder) => holder.name),
        holds: () => heldEntries(world, page),
        known: () => {
            const knowledge = playerKnowledgeOn(root, world);
            // A copy is known as the map names it: by its creature (D-325).
            const shown = copyIn === undefined ? page : pagesWithName(world, parsePageReference(copyIn.copies[page.name].creature).name)[0];
            return knowledge !== undefined && shown !== undefined && knowsPage(knowledge, shown);
        },
    };
}

/**
 * What the player characters know of this world (VIEW-2, VIEW-12), worked out once for it, as the store keeps the world: until a file of the campaign changes,
 * the log and the open scene among them, which the store forgets it at.
 */
function playerKnowledgeOn(root: string, world: World): Knowledge | undefined
{
    const campaign = resolve(root);
    const dependsOn = (path: string): boolean => path === campaign || isInside(campaign, path) || isInside(path, campaign);
    // By world: a page read before a write keeps the world it was read on, and the knowledge that names its pages.
    const known = files().remember(`player knowledge ${campaign}`, dependsOn, () => new WeakMap<World, { knowledge: Knowledge | undefined; }>());
    let kept = known.get(world);

    if (kept === undefined) {
        kept = { knowledge: playerKnowledge(root, world) };
        known.set(world, kept);
    }

    return kept.knowledge;
}

/** What holds a copy of the open scene (CON-3): the place it stands in, then the places that hold that one; none when the scene is in no place. */
function copyHolders(world: World, scene: Scene, copy: string): Page[]
{
    const place = copyPlace(world, scene, copy);
    return place === undefined ? [] : [place, ...locate(world, place).chain];
}

/**
 * A page's own text as anyone reading it sees it (D-542, LNK-2): translated where the system has it, without secrets, comments, or links but as their words; of
 * someone not of the party, the introduction alone (VIEW-3).
 */
function publicText(world: World, page: Page): string
{
    const text = page.translated ?? page.body;
    const shown = hidesSections(world, page) ? introductionText(text) : withoutSecretBlocks(text);
    return withLinksAsWords(withoutComments(withoutUnreadSecrets(shown)), () => false).trim();
}

/** The copy in the open scene a name gives, as a page that derives from its creature (INH-14); undefined for none, and for a copy a page shares its name with. */
function sceneCopyOf(world: World, scene: Scene | undefined, name: string): Page | undefined
{
    try {
        const copy = copyName(world, scene, name);
        return scene === undefined || copy === undefined ? undefined : copyPage(copy, scene.copies[copy]);
    } catch {
        return undefined;
    }
}

/** A field's value as the API gives it: a number, text, or a list as text; undefined for anything else, as a map. */
function plainValue(value: unknown): number | string | string[] | undefined
{
    if (typeof value === "number" || typeof value === "string") {
        return value;
    }

    if (typeof value === "boolean") {
        return String(value);
    }

    return Array.isArray(value) ? value.map((item) => (typeof item === "object" && item !== null ? JSON.stringify(item) : String(item))) : undefined;
}

/** What a page holds, as GamePage.holds gives it: its container field (CON-1), then its deep lists (SYS-15); each thing by name, a stack with its count. */
function heldEntries(world: World, page: Page): { name: string; count?: number; }[]
{
    return holdingFields(world, page).flatMap((field) => textsIn(page.fields[field])).flatMap((entry) => {
        const read = readEntry(entry);
        return read.shape === "stack" ? [{ name: read.page, count: read.count }] : read.shape === "link" && read.section === undefined ? [{ name: read.page }] : [];
    });
}
