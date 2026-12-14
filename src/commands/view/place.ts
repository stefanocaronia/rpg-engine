// Where the player character is and the open scene, as data for the dashboard (VIEW-6, D-310): what the player may see of them, as the character knows them.
import type { Context } from "../../core/context.ts";
import { formatStep } from "../../core/length.ts";
import { files } from "../../core/store.ts";
import { comparableText } from "../../core/text.ts";
import { readCounter } from "../../counters/index.ts";
import type { Effect, EffectEnd } from "../../effects/index.ts";
import { type Grid, reachable, type Square, squareName, squaresApart, withoutMapBlock } from "../../grid/index.ts";
import { hiddenImageName } from "../../images/index.ts";
import { environmentAt, isPlayerCharacter, links, locate, type Page, pagesWithName, pagesWithNameOrAlias, parsePageReference, placesAround, type World } from "../../pages/index.ts";
import type { Scene } from "../../scene/index.ts";
import type { GameSystem, GridRules } from "../../systems/index.ts";
import { imageFile, ownImage, shownImage } from "../shared/campaign/images.ts";
import { campaignSystem } from "../shared/campaign/world.ts";
import { inKnownWords, type Knowledge, knownSecretsApart, knownText, knowsPage, readsLink } from "../shared/characters/knowledge.ts";
import { isTurnOf, mapPlaceOf, type Measures, measuresOf, movedThisTurn, placeGrid, placeLook, sideOf, type Standing, standing, walkingSpeed } from "../shared/places/index.ts";
import { conditionMark, effectParts, keptEffects, type SeenEffect, systemNamed } from "../shared/scene/effects.ts";
import { copyPage, copyPlace, inFight, inSceneReach, readOpenScene, scenePlace } from "../shared/scene/scene.ts";
import { pageCounters } from "../shared/sheet/counters.ts";
import { effectiveFields, effectsOf } from "../shared/sheet/effect-layer.ts";
import { formulaValue } from "../shared/sheet/formula-scope.ts";
import { tokenIcon } from "../shared/sheet/sheet.ts";
import { type TurnMark, turnMarks } from "../shared/sheet/turn-uses.ts";
import { knowsWay, type SceneFigure, type ShownLevels, shownLevels } from "./levels.ts";

/** Someone at the place or in the scene as the player sees them: a name, or someone; their role and picture; for copies of a creature, how many. */
export interface ShownPerson
{
    name: string;
    role: "pc" | "companion" | "other";
    image?: { file: string; version: number; };
    /** The icon on the token of one of the party, as their class (D-414). */
    icon?: string;
    /** In a fight, marked by the master as attacking the party (D-415). */
    hostile?: true;
    /** Someone the character does not know, shown without a name. */
    stranger?: true;
    /** How many copies of a creature, in the open scene. */
    count?: number;
    /** What is on them (D-419): the party's effects with their end, of others only the conditions anyone sees (D-314). */
    effects?: SeenEffect[];
    /** A condition keeps them from acting (D-314). */
    inactive?: true;
    /** At 0, as Combat tells it (D-314): one of the party at the system's down point, another when a foe's counter in words says down. */
    down?: true;
    /** When down, for one the system hears in other words (`combat.in-words-for`), as a construct: their down mark's word, the last of them, and its drawing. */
    downMark?: DownMark;
    dead?: true;
}

/** The down mark of one the system hears in other words than its own (`combat.in-words-for`): the last of them, as broken, and its drawing if the system gives one. */
export interface DownMark
{
    word: string;
    icon?: string;
}

/** Where the player character is, as it knows it (VIEW-6). */
export interface ShownPlace
{
    name: string;
    image?: { file: string; version: number; };
    /** The places that hold it, the outermost first, of those the character knows. */
    within: string[];
    /** What holds there, nearest first: the environment's entries, then the places' effects with their end; each with its place, when the character knows it. */
    around: ({ name: string; value: string; place?: string; } | { effect: string; end?: EffectEnd; place?: string; })[];
    /** Its text as the character knows it (VIEW-3). */
    text: string;
    /** Its secrets in that text that only some of the player characters discovered, each with who (VIEW-12). */
    knownBy?: { secret: string; who: string[]; }[];
    /** The party and the characters the character knows who are there; never someone it does not know, who would give themselves away. */
    here: ShownPerson[];
    /** Its map, when it has one (GRD-6). */
    map?: ShownGrid;
    /** On a level of a structure, the levels the character knows of it and the passages between them (LVL-4). */
    levels?: ShownLevels;
}

/**
 * The map of the place where the party is (GRD-6, D-323): its squares as written, its legend, where its squares lead, the places the character does not know
 * left unnamed, and who stands where as the scene and VIEW-4 name them.
 */
export interface ShownGrid
{
    columns: number;
    rows: number;
    lines: string[];
    /** Each symbol of the map, those every map has too, by the kind it is drawn as; never one not found yet. */
    legend: { symbol: string; name: string; kind: string; blocks?: true; difficult?: true; }[];
    /** How its ground looks (D-325): floor, cave, paving, a biome, or plain. */
    ground: string;
    exits: { square: string; to?: string; }[];
    /** Who stands where: the side of what they fill, when more than a square, and how far from the player character, in the player's units (GRD-4, D-328). */
    at: (ShownPerson & { square: string; side?: number; distance?: string; })[];
    /** On the player character's turn in a fight, the squares it can still reach with what is left of its speed (D-328). */
    reach?: string[];
}

/**
 * Someone in a fight as the player sees them (D-314): their counter, the party's as numbers and a foe's in words, or none; what is on them, the party's as their
 * line gives it, with its end, for others only the conditions anyone sees, by name; whether they cannot act; what they keep alive; whether down.
 */
export interface Fighter
{
    name: string;
    role: "pc" | "companion" | "other";
    image?: { file: string; version: number; };
    /** The icon on the token of one of the party, as their class (D-414). */
    icon?: string;
    /** In a fight, marked by the master as attacking the party (D-415). */
    hostile?: true;
    stranger?: true;
    /** Whose turn it is: the one of two strangers seen alike, as two hooded men, whom the turn's name alone cannot tell. */
    acting?: true;
    health?: string;
    /** How hard a foe heard in words is hit: low in the lower half of the system's words, down at the last. */
    wound?: "low" | "down";
    effects: SeenEffect[];
    inactive?: true;
    keeps?: string[];
    /** One of the party at the system's down point (D-516). */
    down?: true;
    /** When down, one of the party or a foe whose counter says down, for one the system hears in other words, as a construct: their down mark. */
    downMark?: DownMark;
}

/** The open scene as the player sees it (VIEW-6): who is in it as in VIEW-4, and the order of the turns. */
export interface ShownScene
{
    title: string;
    type: string;
    /** The game date it opened. */
    since?: string;
    /** What is happening now, as the master wrote it for the player (SCN-11). */
    now?: string;
    place?: string;
    who: ShownPerson[];
    order?: string[];
    turn?: string;
    round?: number;
    /** What who acts has used of the turn (TRN-4). */
    marks?: TurnMark[];
    /** In a fight, each one in it, in the order of the turns when there is one (D-314). */
    fighters?: Fighter[];
}

/** What the view reads to show the place and the scene: the campaign, the world, what the character knows, and who the party are. */
export interface PlaceSight
{
    root: string;
    context: Context;
    world: World;
    knowledge: Knowledge;
    party: Page[];
    /** The game system's words in the campaign's language, by their English (D-403): effects named in it are its conditions too. */
    words?: Record<string, string>;
    /** Whose place the view shows, when not the player character's in the foreground (D-651): one of the party, or where the one acting stands; standOf gives it. */
    stand?: Page;
}

/** One place where some of the living party stands, as the player character knows it, with who is there, the player characters first (D-651). */
export interface PartyPlace
{
    place: string;
    who: string[];
}

/**
 * Whose place the player's view shows (D-651): the one of the party asked, as a tab of the Scene asks; else, while the open scene goes by turns, the one acting,
 * whoever it is, a copy by the place it stands in; else none, for the player character in the foreground.
 */
export function standOf(sight: PlaceSight, asked?: Page): Page | undefined
{
    const scene = readOpenScene(sight.root).scene;
    const turn = (scene?.order ?? []).length === 0 ? undefined : scene?.turn;

    if (asked !== undefined || scene === undefined || turn === undefined) {
        return asked;
    }

    const copy = Object.keys(scene.copies).some((one) => comparableText(one) === comparableText(turn));
    return copy ? mapPlaceOf(sight.world, scene, turn)?.place : (pagesWithNameOrAlias(sight.world, parsePageReference(turn).name)[0] ?? mapPlaceOf(sight.world, scene, turn)?.place);
}

/** The places where the living party stands, when it is split among more than one (D-651): each with who is there; none when they are together. */
export function partyPlaces(sight: PlaceSight): PartyPlace[] | undefined
{
    const groups = new Map<Page, string[]>();

    // In the party's own order, never the foreground's, so that the tabs stay where they are as the player looks from one to another.
    for (const member of sight.party.filter((page) => page.fields.status !== "dead")) {
        const place = knownPlaceOf(sight, member);

        if (place !== undefined) {
            groups.set(place, [...(groups.get(place) ?? []), member.name]);
        }
    }

    return groups.size < 2 ? undefined : [...groups].map(([place, who]) => ({ place: place.name, who }));
}

/**
 * Where the player character is, as it knows it, or the one the view stands with (D-651); none when it is in no place it knows, as in the open on a journey.
 * With a level it looks at from the strip (LVL-4), that level, with the party alone on it: the character is not there to see who else is; so too a place where
 * no player character stands, but the open scene's, where the scene shows who is in it.
 */
export function shownPlace(sight: PlaceSight, looked?: Page): ShownPlace | undefined
{
    const { world, knowledge } = sight;
    const place = knownPlaceOf(sight, looked ?? sight.stand ?? knowledge.pc);

    if (place === undefined) {
        return undefined;
    }

    const places = [place, ...locate(world, place).chain].filter((holder) => holder.type === "place" && knowsPage(knowledge, holder));
    const sceneHere = scenePlace(world, readOpenScene(sight.root).scene) === place;
    const playerHere = [knowledge.pc, ...sight.party.filter((page) => isPlayerCharacter(page) && page.fields.status !== "dead")].some((page) => knownPlaceOf(sight, page) === place);
    const afar = looked !== undefined || (!playerHere && !sceneHere);

    const known = (holder: Page): string | undefined => (knowsPage(knowledge, holder) ? holder.name : undefined);
    const placed = (holder: Page): { place?: string; } => (known(holder) === undefined ? {} : { place: holder.name });
    const around = [
        ...environmentAt(world, place).filter(({ entry }) => !pointsToUnread(sight, entry.value))
            .map(({ entry, place: holder }) => ({ name: entry.name, value: inKnownWords(world, knowledge, entry.value), ...placed(holder) })),
        ...placesAround(world, place).flatMap((holder) => effectsOf(holder).map((effect) => ({ effect: effect.name, ...(effect.end === undefined ? {} : { end: effect.end }), ...placed(holder) }))),
    ];
    const scene = readOpenScene(sight.root).scene;
    // One the open scene gives by what the character sees of them is there in the scene alone, as one it does not know (D-568).
    const present = world.pages.filter((page) =>
        page.type === "character" && page.fields.status !== "dead" && locate(world, page).chain[0] === place
        && (sight.party.includes(page) || (!afar && knowsPage(knowledge, page) && !seenInScene(world, sight.party, scene, page.name)))
    );
    const image = picture(sight, place);
    const grid = placeGrid(place)?.grid;
    const text = knownText(world, knowledge, place);
    const apart = knownSecretsApart(world, knowledge, place);
    const levels = shownLevels(sight, sceneCopies(sight, scene), sceneOthers(sight, scene));
    return {
        name: place.name,
        ...(image === undefined ? {} : { image }),
        within: places.slice(1).map((holder) => holder.name).reverse(),
        around,
        // The map block is drawn, not read.
        text: grid === undefined ? text : withoutMapBlock(text),
        ...(apart.length === 0 ? {} : { knownBy: apart }),
        // The party first, the player character in the foreground at its head (VIEW-12).
        here: [...partyFirst(sight).filter((page) => present.includes(page)), ...present.filter((page) => !sight.party.includes(page))].map((page) => ({
            ...person(sight, page),
            ...hostileMark(scene, page.name),
            ...stateOf(sight, page),
        })),
        ...(grid === undefined ? {} : { map: shownGrid(sight, place, grid, afar) }),
        ...(levels === undefined ? {} : { levels }),
    };
}

/** The open scene as the player sees it; none when no scene is open, or it cannot be read. */
export function shownScene(sight: PlaceSight): ShownScene | undefined
{
    const { scene } = readOpenScene(sight.root);

    if (scene === undefined) {
        return undefined;
    }

    const place = knownPage(sight, scene.place);
    const characters = scene.with.map((link) => {
        const name = parsePageReference(link).name;
        const page = knownInScene(sight, scene, link);
        const hostile = hostileMark(scene, name);
        const written = pagesWithName(sight.world, name)[0];
        const state = written === undefined ? {} : strangerState(sight, scene, written);
        const image = strangerPicture(sight, name);
        return page === undefined
            ? { name: seenName(scene, name), role: "other" as const, stranger: true as const, ...(image === undefined ? {} : { image }), ...hostile, ...state }
            : { ...person(sight, page), ...hostile, ...stateOf(sight, page) };
    });
    // The copies of a creature that entered with words of their own are a kind of their own (D-416).
    const kindOf = (copy: string): string => `${scene.copies[copy].creature}\n${seenOf(scene, copy) ?? ""}`;
    const creatures = [...new Set(Object.keys(scene.copies).map(kindOf))].map((kind) => {
        const copies = Object.keys(scene.copies).filter((copy) => kindOf(copy) === kind);
        const first = copies[0];
        const creature = scene.copies[first].creature;
        const count = copies.length;
        const page = knownCopy(sight, scene, first);
        // A kind the character does not know by the letter its copies have in the scene, as creature B, with more kinds (D-331).
        const name = strangerName(scene, first).replace(/\s*\d+$/, "");
        // A kind is hostile when one of its copies is.
        const hostile = copies.some((copy) => hostileMark(scene, copy).hostile === true) ? { hostile: true as const } : {};
        // A kind of one copy shows its state; of more, each shows its own on the map and in Combat.
        const state = count === 1 ? stateOf(sight, copyPage(first, scene.copies[first])) : {};
        const image = strangerPicture(sight, creature);
        return page === undefined
            ? { name, role: "other" as const, stranger: true as const, ...(image === undefined ? {} : { image }), count, ...hostile, ...state }
            : { ...person(sight, page), count, ...hostile, ...state };
    });
    const turnName = (name: string): string => shownTurn(sight, scene, name);
    // What who acts has used of the turn, as marks beside them, for the party alone: a foe's are the master's to tell (TRN-4, D-453).
    const acting = scene.turn;
    const ours = acting === undefined ? undefined : sight.party.find((page) => comparableText(page.name) === comparableText(acting));
    const marks = acting === undefined || ours === undefined ? [] : turnMarks(sight.world, campaignSystem(sight.root, sight.context), scene, { name: acting, page: ours });
    return {
        title: scene.title,
        type: scene.type,
        ...(scene.opened === undefined ? {} : { since: scene.opened }),
        ...(scene.now === undefined ? {} : { now: scene.now }),
        ...(place === undefined ? {} : { place: place.name }),
        who: [...characters, ...creatures],
        ...(scene.order === undefined ? {} : { order: scene.order.map(turnName) }),
        ...(scene.turn === undefined ? {} : { turn: turnName(scene.turn) }),
        // The round only where the game has rounds (D-314 (3)): Ironsworn has none.
        ...(scene.round === undefined || campaignSystem(sight.root, sight.context)?.roundSeconds === undefined ? {} : { round: scene.round }),
        ...(marks.length === 0 ? {} : { marks }),
        ...(inFight(scene) ? { fighters: fightersOf(sight, scene) } : {}),
    };
}

/**
 * Who is in the open scene, by the words the page gives them (D-416): a character by name when the character knows them, else by what it sees of them, else
 * someone; a copy by its name when it knows its creature, else by what it sees of its kind and its number, else creature 1. Without the one left out, as whose view
 * a character agent's is (VIEW-10).
 */
export function sceneNames(sight: PlaceSight, leftOut?: Page): string[]
{
    const { scene } = readOpenScene(sight.root);
    const characters = scene === undefined ? [] : scene.with.map((link) => parsePageReference(link).name).filter((name) => leftOut === undefined || pagesWithName(sight.world, name)[0] !== leftOut);
    const names = scene === undefined ? [] : [...characters, ...Object.keys(scene.copies)];
    return scene === undefined ? [] : names.map((name) => shownTurn(sight, scene, name));
}

/** Whether someone of the party is down (D-516): at the value of the counter the system names, as hp 0, or below it; never the dead. */
export function isDown(world: World, system: GameSystem | undefined, page: Page): boolean
{
    const down = system?.down;
    const value = readCounter(pageCounters(world, page)[down?.field ?? ""])?.value;
    return down !== undefined && page.fields.status !== "dead" && value !== undefined && value <= down.value;
}

/** An effect on someone of the party as the player sees it: an end at someone's turn names them as the character knows them (VIEW-4), as creature 2. */
export function seenEffect(sight: PlaceSight, effect: Effect): SeenEffect
{
    const end = effect.end;
    const system = campaignSystem(sight.root, sight.context);

    if (end === undefined || !("turn" in end)) {
        return effectParts(sight.world, system, effect, sight.words);
    }

    const scene = readOpenScene(sight.root).scene ?? { with: [], copies: {} };
    return effectParts(sight.world, system, { ...effect, end: { ...end, turn: shownTurn(sight, scene, end.turn) } }, sight.words);
}

/** The picture of one the character does not know, as strangerPicture gives it, for the scene and for the rolls (D-420, D-421). */
export function strangerImage(root: string, context: Context, world: World, name: string | undefined): { file: string; version: number; } | undefined
{
    // A roll keeps a renamed page by its old name, among its aliases (D-417).
    const page = name === undefined ? undefined : pagesWithNameOrAlias(world, parsePageReference(name).name)[0];
    const file = page === undefined || page.system !== undefined ? undefined : imageFile(root, context, ownImage(page));
    // By a name of its bytes: the file's own is the page's, which the character does not know.
    const hidden = file === undefined ? undefined : hiddenImageName(file);
    return file === undefined || hidden === undefined ? undefined : { file: hidden, version: Math.trunc(files().modified(file) ?? 0) };
}

/**
 * Whether the open scene gives someone by what the character sees of them (D-568), by their name, a copy's or its creature's: one in the scene the master gave
 * seen for, known by name or not, while the scene keeps them; never one of the party.
 */
export function seenInScene(world: World, party: Page[], scene: Pick<Scene, "with" | "copies" | "gone" | "seen"> | undefined, name: string): boolean
{
    if (scene === undefined) {
        return false;
    }

    const copies = { ...scene.gone, ...scene.copies };
    const copy = Object.keys(copies).find((copyName) => comparableText(copyName) === comparableText(name));

    // A copy that entered with words of its own is given by them, whatever is seen of its creature (D-416).
    if (copy !== undefined && seenOf(scene, copy) !== undefined) {
        return true;
    }

    const key = parsePageReference(copy === undefined ? name : copies[copy].creature).name;
    const inScene = [...scene.with, ...Object.values(copies).map((one) => one.creature)].some((link) => comparableText(parsePageReference(link).name) === comparableText(key));
    const page = pagesWithName(world, key)[0];
    return inScene && seenOf(scene, key) !== undefined && (page === undefined || !party.includes(page));
}

/**
 * A place's map as the player sees it (GRD-6): who stands where, the party and the characters the character knows by name, the others of the open scene as
 * someone, its copies as the scene names them; a character it does not know outside the scene is not shown, as in VIEW-6. Looked at from afar, the party alone.
 */
function shownGrid(sight: PlaceSight, place: Page, written: Grid, afar = false): ShownGrid
{
    const { grid, ground } = placeLook(sight.world, place, written);
    // What is not found yet looks like what lies under it: a hidden door like the wall, anything else like the floor (GRD-6).
    const hidden = new Map(grid.features.filter((feature) => feature.hidden).map((feature) => [feature.symbol, ["door", "open-door", "secret-door", "opening", "window"].includes(feature.kind) ? "#" : "."]));
    const lines = grid.lines.map((line) => [...line].map((symbol) => hidden.get(symbol) ?? symbol).join(""));
    const used = new Set(lines.join(""));
    const scene = afar ? undefined : readOpenScene(sight.root).scene;
    // The scene's place, or one inside it, or another level of its structure, as a deck of a ship where the scene is (CON-3).
    const here = inSceneReach(sight.world, scene, place) ? scene : undefined;
    const inScene = new Set((here?.with ?? []).map((link) => comparableText(parsePageReference(link).name)));
    const system = campaignSystem(sight.root, sight.context);
    const measures = measuresOf(sight.root, system);
    const standings = standing(sight.world, place, here).filter((one) => !afar || (one.page !== undefined && sight.party.includes(one.page)));
    const self = standings.find((one): one is Standing & { square: Square; } => one.page === sight.knowledge.pc && one.square !== undefined);
    const at = standings.flatMap((one): ShownGrid["at"] => {
        const square = one.square === undefined ? undefined : squareName(one.square);

        if (square === undefined) {
            return [];
        }

        const measured = { square, ...(system?.grid === undefined ? {} : measuredFrom(sight, system.grid, measures, here, self, one)) };

        if (one.copy !== undefined && here !== undefined) {
            const copy = here.copies[one.copy];
            const creature = knownCopy(sight, here, one.copy);
            const image = creature === undefined ? strangerPicture(sight, copy?.creature) : picture(sight, creature);
            const state = copy === undefined ? {} : stateOf(sight, copyPage(one.copy, copy));
            return [
                creature === undefined
                    ? { name: strangerName(here, one.copy), role: "other", stranger: true, ...(image === undefined ? {} : { image }), ...hostileMark(here, one.copy), ...state, ...measured }
                    : { name: one.copy, role: "other", ...(image === undefined ? {} : { image }), ...hostileMark(here, one.copy), ...state, ...measured },
            ];
        }

        const page = one.page;

        if (page === undefined || page.type !== "character" || page.fields.status === "dead") {
            return [];
        }

        if (sight.party.includes(page) || knownInScene(sight, here, page.name) !== undefined) {
            return [{ ...person(sight, page), ...hostileMark(here, page.name), ...stateOf(sight, page), ...measured }];
        }

        const image = strangerPicture(sight, page.name);
        return inScene.has(comparableText(page.name))
            ? [{ name: seenName(here, page.name), role: "other", stranger: true, ...(image === undefined ? {} : { image }), ...hostileMark(here, page.name), ...strangerState(sight, here, page), ...measured }]
            : [];
    });
    const reach = system?.grid === undefined || here === undefined || self === undefined || !isTurnOf(here, self.name) ? [] : reachOf(sight, system.grid, measures, here, self, { ...grid, lines });
    return {
        columns: grid.columns,
        rows: grid.rows,
        lines,
        legend: grid.features.filter((feature) => !feature.hidden && used.has(feature.symbol)).map((feature) => ({
            symbol: feature.symbol,
            name: feature.name,
            kind: feature.kind,
            ...(feature.blocks ? { blocks: true as const } : {}),
            ...(feature.difficult ? { difficult: true as const } : {}),
        })),
        ground,
        exits: grid.exits.filter((exit) => !hidden.has(grid.lines[exit.square.row]?.[exit.square.column] ?? "")).map(
            (exit) => {
                const to = knownPage(sight, exit.to);
                return { square: squareName(exit.square), ...(to === undefined || !knowsWay(sight, place, to) ? {} : { to: to.name }) };
            },
        ),
        at,
        ...(reach.length === 0 ? {} : { reach }),
    };
}

/** How big one on the map is, when more than a square, and how far from the player character, in the player's units (GRD-4, D-328). */
function measuredFrom(sight: PlaceSight, rules: GridRules, measures: Measures, scene: Scene | undefined, self: Standing & { square: Square; } | undefined, one: Standing): { side?: number; distance?: string; }
{
    const side = sideOf(sight.world, rules, scene, one);
    const apart = self === undefined || one === self || one.square === undefined
        ? undefined
        : squaresApart({ square: self.square, side: sideOf(sight.world, rules, scene, self) }, { square: one.square, side }, rules);
    // On the player character's own square no distance: the page says they are next to it.
    return { ...(side > 1 ? { side } : {}), ...(apart === undefined || apart === 0 ? {} : { distance: formatStep(apart * rules.square, measures.units, measures.imperial) }) };
}

/**
 * The squares the player character can still reach on its turn in a fight (D-328), with what is left of its speed, on the map as the player sees it: what is
 * hidden counts as what lies under it, so that the way round a trap never gives it away (GRD-6).
 */
function reachOf(sight: PlaceSight, rules: GridRules, measures: Measures, scene: Scene, self: Standing & { square: Square; }, grid: Grid): string[]
{
    const speed = walkingSpeed(sight.world, rules, measures, scene, self).metres;
    const left = speed === undefined ? 0 : speed / rules.square - movedThisTurn(scene);
    return left <= 0 ? [] : reachable(grid, self.square, left + 1e-9, rules).filter((one) => one.cost > 0).map((one) => squareName(one.square));
}

/** Everyone in a fight, in the order of the turns when there is one, else the characters then the copies; those the view cannot name are left out. */
function fightersOf(sight: PlaceSight, scene: Scene): Fighter[]
{
    const names = scene.order ?? [...scene.with.map((link) => parsePageReference(link).name), ...Object.keys(scene.copies)];
    return names.flatMap((name) => {
        const fighter = fighterOf(sight, scene, name);
        return fighter === undefined ? [] : [scene.turn !== undefined && comparableText(name) === comparableText(scene.turn) ? { ...fighter, acting: true as const } : fighter];
    });
}

/** One in the fight (D-314): a copy as the character knows its creature, a character as it knows them; the party in full, the others by what anyone sees. */
function fighterOf(sight: PlaceSight, scene: Pick<Scene, "with" | "copies" | "gone" | "hostile" | "seen">, name: string): Fighter | undefined
{
    const system = campaignSystem(sight.root, sight.context);
    const copy = Object.entries(scene.copies).find(([copyName]) => comparableText(copyName) === comparableText(name));
    const page = copy === undefined ? pagesWithName(sight.world, parsePageReference(name).name)[0] : copyPage(copy[0], copy[1]);

    if (page === undefined) {
        return undefined;
    }

    const party = sight.party.includes(page);
    // A copy is named when the character knows its creature; a character when it knows them; neither while the scene gives them by what is seen (D-568).
    const creature = copy === undefined ? undefined : knownCopy(sight, scene, copy[0]);
    const stranger = copy === undefined ? !party && knownInScene(sight, scene, page.name) === undefined : creature === undefined;
    const shown = !stranger ? page.name : copy === undefined ? seenName(scene, page.name) : strangerName(scene, copy[0]);
    const image = stranger ? strangerPicture(sight, copy === undefined ? page.name : copy[1].creature) : picture(sight, creature ?? page);
    const effects = shownEffects(sight, system, page, party);
    const health = healthOf(sight.world, system, page, party);
    // What someone keeps alive shows where the system says what breaks it, as concentration; elsewhere each effect shows where it is.
    const keeps = party && system?.keeping !== undefined ? keptEffects(sight.world, readOpenScene(sight.root).scene, page.name) : [];
    const down = party && isDown(sight.world, system, page);
    const mark = down || health?.wound === "down" ? downMarkOf(sight.world, system, page) : {};
    const icon = party ? tokenIcon(sight.world, system, page) : undefined;
    return {
        name: shown,
        role: partyRole(sight, page),
        ...(image === undefined ? {} : { image }),
        ...(icon === undefined ? {} : { icon }),
        ...(stranger ? { stranger: true as const } : {}),
        ...hostileMark(scene, name),
        ...(health === undefined ? {} : { health: health.word }),
        ...(health?.wound === undefined ? {} : { wound: health.wound }),
        effects,
        ...(keepsFromActing(system, effects, sight.words) ? { inactive: true as const } : {}),
        ...(keeps.length === 0 ? {} : { keeps }),
        ...(down ? { down: true as const } : {}),
        ...mark,
    };
}

/** The down mark of one the system hears in other words (`combat.in-words-for`); none for one heard in its own. */
function downMarkOf(world: World, system: GameSystem | undefined, page: Page): { downMark?: DownMark; }
{
    const kind = combatWords(world, system, page).kind;
    return kind === undefined ? {} : { downMark: { word: kind.down, ...(kind.icon === undefined ? {} : { icon: kind.icon }) } };
}

/**
 * The state a token shows (D-419): what is on them, whether a condition keeps them from acting, whether they are at 0 as Combat tells it, or dead; the party in
 * full, the others by what anyone sees (D-314).
 */
function stateOf(sight: PlaceSight, page: Page): Pick<ShownPerson, "effects" | "inactive" | "down" | "downMark" | "dead">
{
    const system = campaignSystem(sight.root, sight.context);
    const party = sight.party.includes(page);
    const effects = shownEffects(sight, system, page, party);
    const dead = page.fields.status === "dead";
    const down = !dead && (party ? isDown(sight.world, system, page) : healthOf(sight.world, system, page, false)?.wound === "down");
    return {
        ...(effects.length === 0 ? {} : { effects }),
        ...(keepsFromActing(system, effects, sight.words) ? { inactive: true as const } : {}),
        ...(down ? { down: true as const, ...downMarkOf(sight.world, system, page) } : {}),
        ...(dead ? { dead: true as const } : {}),
    };
}

/** The state of a character in the scene the character does not know (D-419): as anyone sees it when the master said what it sees of them, none for someone. */
function strangerState(sight: PlaceSight, scene: Pick<Scene, "seen"> | undefined, page: Page): Pick<ShownPerson, "effects" | "inactive" | "down" | "downMark" | "dead">
{
    return scene === undefined || seenOf(scene, page.name) === undefined ? {} : stateOf(sight, page);
}

/** What is on someone as the player sees it (D-314, D-419): the party's effects as their line gives them, with their end; of the others only the conditions anyone sees. */
function shownEffects(sight: PlaceSight, system: GameSystem | undefined, page: Page, party: boolean): SeenEffect[]
{
    return effectsOf(page).flatMap((effect) => {
        const mark = conditionMark(system, effect.name, sight.words);
        return party ? [seenEffect(sight, effect)] : mark.condition === true ? [{ name: effect.name, text: effect.name, ...mark }] : [];
    });
}

/** Whether one of these effects is a condition the system says keeps from acting (D-314). */
function keepsFromActing(system: GameSystem | undefined, effects: SeenEffect[], words: Record<string, string> | undefined): boolean
{
    return effects.some((effect) => systemNamed(system?.combat?.inactive ?? [], effect.name, words) !== undefined);
}

/**
 * Someone's counter in a fight as the player may know it (D-238, D-314): a foe's in the system's words when it gives them, as the 5e's hit points; else as it
 * is, as Ironsworn's progress track (D-314 (7)).
 */
function healthOf(world: World, system: GameSystem | undefined, page: Page, party: boolean): { word: string; wound?: "low" | "down"; } | undefined
{
    const track = system?.combat === undefined ? undefined : readCounter(pageCounters(world, page)[system.combat.track]);
    const heard = combatWords(world, system, page);
    const words = party ? [] : heard.words;

    if (track === undefined) {
        return undefined;
    }

    if (words.length === 0) {
        return { word: `${track.value}${track.max === undefined ? "" : `/${track.max}`}` };
    }

    return healthInWords(words, track.value, track.max, heard.below === true);
}

/**
 * The words someone's counter in a fight is heard in: those of the first of the system's `in-words-for` whose formula gives more than 0 on their page, as a
 * construct's, with the drawing of their down mark; else its `in-words`, `kind` none.
 */
export function combatWords(world: World, system: GameSystem | undefined, page: Page): { words: string[]; below?: true; kind?: { down: string; icon?: string; }; }
{
    const combat = system?.combat;
    const kinds = combat?.inWordsFor ?? [];
    const fields = kinds.length === 0 ? {} : effectiveFields(world, page);
    const kind = kinds.find((one) => (formulaValue(world, fields, one.when) ?? 0) > 0);
    const below = combat?.inWordsBelow === true ? { below: true as const } : {};
    return kind === undefined
        ? { words: combat?.inWords ?? [], ...below }
        : { words: kind.words, ...below, kind: { down: kind.words[kind.words.length - 1], ...(kind.downIcon === undefined ? {} : { icon: kind.downIcon }) } };
}

/**
 * A counter in a fight heard in the system's words (combat in-words): its word, low in the lower half of them, down at the last; with `below`, a word starts
 * only below its share, as less than half.
 */
export function healthInWords(words: string[], value: number, most: number | undefined, below = false): { word: string; wound?: "low" | "down"; }
{
    const index = healthIndex(words.length, value, most, below);
    const wound = index === words.length - 1 ? "down" : index > 0 && index >= words.length / 2 ? "low" : undefined;
    return { word: words[index], ...(wound === undefined ? {} : { wound }) };
}

/**
 * Which of so many words a counter is heard in: the first full, the last at 0 or less, those between at equal shares of what is lost, as half or less the
 * third of four; with `below`, less than half.
 */
function healthIndex(count: number, value: number, most: number | undefined, below: boolean): number
{
    if (value <= 0) {
        return count - 1;
    }

    const between = count - 2;

    if (most === undefined || value >= most || between === 0) {
        return 0;
    }

    const shares = ((most - value) * between) / most;
    // At a share's exact mark the word before it still holds, when the rule says below.
    const passed = below ? Math.max(0, Math.ceil(shares) - 1) : Math.floor(shares);
    return 1 + Math.min(between - 1, passed);
}

/** The mark of one the master says attacks the party (D-415), in a scene of any type (D-593); nothing for anyone else. */
function hostileMark(scene: Pick<Scene, "hostile"> | undefined, name: string): { hostile?: true; }
{
    const hostile = (scene?.hostile ?? []).some((one) => comparableText(one) === comparableText(parsePageReference(name).name));
    return hostile ? { hostile: true } : {};
}

/** Someone's role as the view gives it: a player character or a companion of the party, or other. */
function partyRole(sight: PlaceSight, page: Page): "pc" | "companion" | "other"
{
    return !sight.party.includes(page) ? "other" : isPlayerCharacter(page) ? "pc" : "companion";
}

/** The party, the player character in the foreground first (VIEW-12). */
function partyFirst(sight: PlaceSight): Page[]
{
    return [...sight.party.filter((page) => page === sight.knowledge.pc), ...sight.party.filter((page) => page !== sight.knowledge.pc)];
}

/** The nearest place the character knows that holds a page, the page itself when it is one; none in the open. */
function knownPlaceOf(sight: PlaceSight, page: Page): Page | undefined
{
    return [page, ...locate(sight.world, page).chain].find((holder) => holder.type === "place" && knowsPage(sight.knowledge, holder));
}

/** Whether an entry of the environment is only a link to a section or secret the character cannot read, as the master's encounter table: it tells the player nothing. */
function pointsToUnread(sight: PlaceSight, value: string): boolean
{
    const pointed = links(value);
    return /^\[\[[^\]]*\]\]$/.test(value.trim()) && pointed.length === 1 && pointed[0].section !== undefined && !readsLink(sight.world, sight.knowledge, pointed[0]);
}

/** Someone the character knows, with their picture and their role. */
function person(sight: PlaceSight, page: Page): ShownPerson
{
    const role = partyRole(sight, page);
    const image = picture(sight, page);
    // Only the party's: what the others are, the character may not know.
    const icon = role === "other" ? undefined : tokenIcon(sight.world, campaignSystem(sight.root, sight.context), page);
    return { name: page.name, role, ...(image === undefined ? {} : { image }), ...(icon === undefined ? {} : { icon }) };
}

/** A page's picture, its own or from a base the character knows (D-267, D-277). */
function picture(sight: PlaceSight, page: Page): { file: string; version: number; } | undefined
{
    return shownImage(sight.root, sight.context, sight.world, page, (base) => knowsPage(sight.knowledge, base));
}

/**
 * The picture of one the character does not know, by their name or a copy's creature (D-420): the page's own, of the campaign, made from what is seen; never
 * one from a page it derives from, nor a game system's, which would tell what it is.
 */
function strangerPicture(sight: PlaceSight, name: string | undefined): { file: string; version: number; } | undefined
{
    return strangerImage(sight.root, sight.context, sight.world, name);
}

/** The page the character knows by a link or a name, of the campaign or of the system. */
function knownPage(sight: PlaceSight, name: string | undefined): Page | undefined
{
    if (name === undefined) {
        return undefined;
    }

    const page = pagesWithName(sight.world, parsePageReference(name).name)[0];
    return page !== undefined && knowsPage(sight.knowledge, page) ? page : undefined;
}

/**
 * Whose turn it is, as the character knows them: a character it knows by name, a copy by its own name when it knows the creature, else creature and its number;
 * by what is seen while the scene gives them so (D-568).
 */
function shownTurn(sight: PlaceSight, scene: Pick<Scene, "with" | "copies" | "gone" | "seen">, name: string): string
{
    const copy = Object.entries(scene.copies).find(([copyName]) => comparableText(copyName) === comparableText(name));

    if (copy === undefined) {
        return knownInScene(sight, scene, name)?.name ?? seenName(scene, name);
    }

    return knownCopy(sight, scene, copy[0]) === undefined ? strangerName(scene, copy[0]) : copy[0];
}

/** The page the character knows by a name in the open scene: none while the scene gives them by what is seen (D-568), known or not. */
function knownInScene(sight: PlaceSight, scene: Pick<Scene, "with" | "copies" | "gone" | "seen"> | undefined, name: string | undefined): Page | undefined
{
    return name === undefined || seenInScene(sight.world, sight.party, scene, name) ? undefined : knownPage(sight, name);
}

/** The creature of a copy of the open scene, as the character knows it: none while the scene gives the copy, or its creature, by what is seen (D-568). */
function knownCopy(sight: PlaceSight, scene: Pick<Scene, "with" | "copies" | "gone" | "seen">, copy: string): Page | undefined
{
    const creature = Object.entries({ ...scene.gone, ...scene.copies }).find(([name]) => name === copy)?.[1].creature;
    return creature === undefined || seenInScene(sight.world, sight.party, scene, copy) ? undefined : knownPage(sight, creature);
}

/** The copies of the open scene as the map shows them, each with the place it stands in (CON-3) and whether out of the fight, for the strip of the levels. */
function sceneCopies(sight: PlaceSight, scene: Scene | undefined): SceneFigure[]
{
    return scene === undefined ? [] : Object.entries(scene.copies).map(([name, copy]) => {
        const place = copyPlace(sight.world, scene, name);
        const seen = knownCopy(sight, scene, name) === undefined ? strangerName(scene, name) : name;
        return { name: seen, ...hostileMark(scene, name), ...outMark(stateOf(sight, copyPage(name, copy))), ...(place === undefined ? {} : { where: place }) };
    });
}

/**
 * The characters of the open scene with a page, out of the party, for the strip of the levels: by the name the scene's line gives them (VIEW-4), with their
 * picture, hostile and out of the fight as their token on the map marks them, a stranger's state only when the master said what is seen of them (D-419); the
 * dead left out, as the map leaves them out.
 */
function sceneOthers(sight: PlaceSight, scene: Scene | undefined): SceneFigure[]
{
    return (scene?.with ?? []).flatMap((link) => {
        const page = pagesWithName(sight.world, parsePageReference(link).name)[0];

        if (scene === undefined || page === undefined || sight.party.includes(page) || page.fields.status === "dead") {
            return [];
        }

        const known = knownInScene(sight, scene, page.name) !== undefined;
        const state = known ? stateOf(sight, page) : strangerState(sight, scene, page);
        const image = known ? picture(sight, page) : strangerPicture(sight, page.name);
        return [{
            name: shownTurn(sight, scene, page.name),
            ...(image === undefined ? {} : { image }),
            ...(known ? {} : { stranger: true as const }),
            ...hostileMark(scene, page.name),
            ...outMark(state),
            where: page,
        }];
    });
}

/** Out of the fight, as a token and Combat mark one: dead, down, or kept from acting by a condition (D-314, D-419). */
function outMark(state: Pick<ShownPerson, "inactive" | "down" | "dead">): { out?: true; }
{
    return state.dead === true || state.down === true || state.inactive === true ? { out: true } : {};
}

/**
 * The name the player hears for a copy of a creature its character does not know (D-325, D-331, D-416): what the master said the character sees of its kind and
 * its number, brigante 2; else creature 1, and with more kinds of creature in the scene a letter for each kind, in the order of their names and counting those
 * that left, so that it never changes: creature A1, creature B1.
 */
function strangerName(scene: Pick<Scene, "copies" | "gone" | "seen">, copy: string): string
{
    const all = { ...scene.gone, ...scene.copies };
    const kindOf = (name: string): string | undefined => (all[name] === undefined ? undefined : comparableText(parsePageReference(all[name].creature).name));
    const kinds = [...new Set(Object.keys(all).map(kindOf).filter((kind) => kind !== undefined))].sort();
    const kind = kindOf(copy);
    const number = /\d+$/.exec(copy)?.[0] ?? "";
    const shown = (name: string): string | undefined => seenOf(scene, name) ?? (kindOf(name) === undefined ? undefined : seenOf(scene, kindOf(name) ?? ""));
    const seen = shown(copy);
    // A copy's own words, when the master gave it some (D-416), name it alone, without a number, while no other copy shows by the same (VIEW-4).
    const alone = seenOf(scene, copy) !== undefined && !Object.keys(all).some((name) => name !== copy && comparableText(shown(name) ?? "") === comparableText(seen ?? ""));

    if (seen !== undefined) {
        return alone ? seen : `${seen} ${number}`.trim();
    }

    const letter = kinds.length > 1 && kind !== undefined ? String.fromCharCode(65 + kinds.indexOf(kind)) : "";
    return `creature ${letter}${number}`.trim();
}

/** What the character sees of a character it does not know by name, as the master said (D-416); someone when the master said nothing. */
function seenName(scene: Pick<Scene, "seen"> | undefined, name: string): string
{
    const said = scene === undefined ? undefined : seenOf(scene, name);

    if (scene === undefined || said === undefined) {
        return "someone";
    }

    // Two seen alike are numbered as copies are, in the order the master named them, so that the player and the master tell them apart: uomo incappucciato 2.
    const alike = Object.entries(scene.seen ?? {}).filter(([, words]) => comparableText(words) === comparableText(said)).map(([key]) => comparableText(key));
    return alike.length < 2 ? said : `${said} ${alike.indexOf(comparableText(parsePageReference(name).name)) + 1}`;
}

/** What the master said the character sees of a character or a kind of creature, by its name. */
function seenOf(scene: Pick<Scene, "seen">, name: string): string | undefined
{
    return Object.entries(scene.seen ?? {}).find(([key]) => comparableText(key) === comparableText(parsePageReference(name).name))?.[1];
}

/**
 * "Scontro all'ossario (combat), at Ossario, with Ennio, Lena, uomo col coltello, brigante 1 and brigante 2": the open scene as the player sees it, with the words
 * of the page (D-254, D-416): who the character does not know by what it sees of them, else someone, and two or more of them as others.
 */
export function sceneLine(sight: PlaceSight, named: (name: unknown) => string | undefined, self?: Page): string | undefined
{
    const { scene } = readOpenScene(sight.root);

    if (scene === undefined) {
        return undefined;
    }

    // A character agent's view leaves out the one whose view it is (VIEW-10).
    const names = sceneNames(sight, self);
    const strangers = names.filter((name) => name === "someone").length;
    // Who is someone, counted where the first of them stands.
    const present = names.flatMap((name, index) => (name !== "someone" ? [name] : names.indexOf("someone") === index ? [strangers === 1 ? "someone" : `${strangers} others`] : []));
    const place = named(scene.place);
    const listed = present.length <= 1 ? present.join("") : `${present.slice(0, -1).join(", ")} and ${present.at(-1)}`;
    return `${scene.title} (${scene.type})${place === undefined ? "" : `, at ${place}`}${present.length === 0 ? "" : `, with ${listed}`}`;
}
