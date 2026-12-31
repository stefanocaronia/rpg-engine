// The place the party is in, as its player characters see it: where each stands, the places of the party, what is there and who, the copies and the others
// of its scene.
import { comparableText } from "../../../core/text.ts";
import { withoutMapBlock } from "../../../grid/index.ts";
import { environmentAt, isPlayerCharacter, links, locate, type Page, pagesWithName, pagesWithNameOrAlias, parsePageReference, placesAround } from "../../../pages/index.ts";
import type { Scene } from "../../../scene/index.ts";
import { inKnownWords, knownSecretsApart, knownText, knowsPage, readsLink } from "../../shared/characters/knowledge.ts";
import { isWide, mapPlaceOf, placeGrid } from "../../shared/places/index.ts";
import { copyPage, copyPlace, readOpenScene, scenePlace } from "../../shared/scene/scene.ts";
import { effectsOf } from "../../shared/sheet/effect-layer.ts";
import { type SceneFigure, shownLevels } from "../levels.ts";
import { shownGrid } from "./grid.ts";
import { knownCopy, knownInScene, seenInScene, shownTurn, strangerName } from "./names.ts";
import { hostileMark, outMark, partyFirst, person, picture, stateOf, strangerPicture, strangerState } from "./people.ts";
import type { PartyPlace, PlaceSight, ShownPlace } from "./shown.ts";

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
    const grid = placeGrid(place)?.grid;
    // Somewhere in a town or a quarter is not beside the character, who would take them for near (VIEW-6): in its places, its scenes and on its map they are.
    const apartInIt = grid === undefined && !sceneHere && isWide(world, place);
    // One the open scene gives by what the character sees of them is there in the scene alone, as one it does not know (D-568).
    const present = world.pages.filter((page) =>
        page.type === "character" && page.fields.status !== "dead" && locate(world, page).chain[0] === place
        && (sight.party.includes(page) || (!afar && !apartInIt && knowsPage(knowledge, page) && !seenInScene(world, sight.party, scene, page.name)))
    );
    const image = picture(sight, place);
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
