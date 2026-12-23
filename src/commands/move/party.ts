import type { Context } from "../../core/context.ts";
import { appendLogEntry } from "../../core/log.ts";
import { comparableText, sameName } from "../../core/text.ts";
import { isInParty, locate, nearestPlace, type Page, pagesWithName, parsePageReference, type World } from "../../pages/index.ts";
import type { Scene } from "../../scene/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { campaignSystem } from "../shared/campaign/world.ts";
import { clearCopies, noMapNote, offMapNote } from "../shared/places/index.ts";
import { isFoe, isStanding, stillToCome, unactedText } from "../shared/scene/foes.ts";
import { copyPlace, inReachOf, inSceneReach, readOpenScene, sceneNowText, updateScene } from "../shared/scene/scene.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";

/**
 * The open scene follows the party (CON-6): when all its living members in the scene went, by themselves or aboard a place that moved, into the destination and out
 * of the scene's place, the scene goes there, copies and all; when only some of them left the scene's place, they may have left the scene. Onto another level of
 * the structure that holds the scene's place, as down to the hold, it stays where it is, as its copies may go there too (D-649).
 */
export function followParty(root: string, context: Context, world: World, scene: Scene, went: Page[], destination: Page): string | undefined
{
    // Read without stopping at names two pages share: the move is already done.
    const pageCalled = (link: string): Page | undefined => pagesWithName(world, parsePageReference(link).name)[0];
    const party = scene.with.map(pageCalled).filter((page): page is Page => page !== undefined && isInParty(page));
    const gone = party.filter((page) => went.some((other) => other.path === page.path));
    const place = scene.place === undefined ? undefined : pageCalled(scene.place);

    const outside = (page: Page): boolean => {
        const where = nearestPlace(world, page);
        return place === undefined || where === undefined || !inSceneReach(world, scene, where);
    };

    if (gone.length === 0) {
        return undefined;
    }

    // A scene is in a place: into an item, such as a cart, it goes to the place the item is in.
    const spot = [destination, ...locate(world, destination).chain].find((holder) => holder.type === "place");

    if (spot !== undefined && party.every((page) => locate(world, page).chain.includes(destination) && outside(page))) {
        // A copy standing inside the new place stays there, square and all (CON-3); the others go with the scene, off its squares, and the master puts them on the new map (GRD-3).
        const copies = Object.keys(scene.copies);
        const standsIn = (copy: string): Page | undefined => copyPlace(world, scene, copy);
        const inside = (place: Page | undefined): boolean => place !== undefined && (place === spot || locate(world, place).chain.includes(spot));
        // In a fight whose turns go on, every copy stays on its square and the scene keeps the place it went out of (CON-3, CON-6, T-518).
        const fight = scene.order !== undefined && (scene.hostile ?? []).length > 0;
        const staying = copies.filter((copy) => fight || inside(standsIn(copy)));
        const going = copies.filter((copy) => !staying.includes(copy));
        const within = staying.flatMap((copy) => (standsIn(copy) === spot ? [] : [[copy, `[[${standsIn(copy)?.name ?? ""}]]`]]));
        const behind = fight ? leftBehind(world, scene, place, spot) : undefined;
        const moved = { ...scene, place: `[[${spot.name}]]`, within: within.length === 0 ? undefined : Object.fromEntries(within), behind };
        clearCopies(world, scene, going);
        updateScene(root, [[["place"], moved.place], [["within"], moved.within], [["behind"], behind]]);
        appendLogEntry(root, newDatedLogEntry(root, context, "scene-changed", "hidden", { title: scene.title, place: `[[${spot.name}]]` }));
        const onTheMap = offMapNote(world, spot, moved, going);

        // Who has not yet acted was told to close the scene and lost their turn (T-518): the fight goes on where the party went.
        if (fight) {
            const notes = [fightGoesOn(world, campaignSystem(root, context), scene, went, place), onTheMap ?? noMapNote(world, spot, campaignSystem(root, context))].filter((note) => note !== undefined).join(" ");
            return `The open scene, ${scene.title}, goes with them: now at ${spot.name}. ${notes}${sceneNowText(scene.now)}`;
        }

        const copiesToo = copies.length === 0 ? "" : `, with ${copies.join(", ")}`;
        const ended = `Close it if it ended${place === undefined ? "" : ` in ${place.name}`}; scene leave whoever stays behind.`;
        return `The open scene, ${scene.title}, goes with them: now at ${spot.name}${copiesToo}. ${ended}${sceneNowText(scene.now)}${onTheMap === undefined ? "" : ` ${onTheMap}`}`;
    }

    if (place === undefined) {
        return undefined;
    }

    const left = gone.filter(outside).map((page) => page.name);
    const who = left.length === 1 ? left[0] : `[${left.join(", ")}]`;
    return left.length === 0 ? undefined : `${left.join(", ")} left ${place.name}, where the open scene is: if they left the scene, scene leave, who ${who}.`;
}

/**
 * Who went in or out of the reach of a scene that goes by turns out of turn (T-564), as in playtests a driver drove off in another's turn: one who went in
 * without being in the scene, with the call that brings them in; one of the order who went out before their turn of the round, as scene leave names them.
 * Read after the scene may have followed the party; nothing for a scene without turns.
 */
export function byTurns(root: string, context: Context, world: World, went: Page[]): string[]
{
    const { scene } = readOpenScene(root);

    if (scene?.order === undefined) {
        return [];
    }

    const members = scene.with.map((link) => parsePageReference(link).name);
    const reached = (page: Page): boolean => locate(world, page).chain.some((holder) => holder.type === "place" && inSceneReach(world, scene, holder));
    const living = went.filter((page) => page.fields.status !== "dead");
    const names = living.filter((page) => sameName(members, page.name) === undefined && reached(page)).map((page) => page.name);
    const system = campaignSystem(root, context);
    const toCome = stillToCome(scene);
    const gone = living.filter((page) => sameName(toCome, page.name) !== undefined && !reached(page) && isStanding(world, system, scene, page.name)).map((page) => page.name);
    const unacted = gone.length === 0 ? [] : [unactedText({ names: gone, round: scene.round ?? 1 }).trimStart()];

    if (names.length === 0) {
        return unacted;
    }

    const bring = names.length === 1
        ? `${names[0]} is where ${scene.title} goes by turns, but not in it: if they act, bring them in with scene add, with ${names[0]}`
        : `${names.join(", ")} are where ${scene.title} goes by turns, but not in it: whoever of them acts, bring in with scene add, with [${names.join(", ")}]`;
    return [`${bring}, and they take their turn last.`, ...unacted];
}

/** The places a fight keeps after going out to `spot` (CON-3): those it kept, and the one it left, unless the new place already reaches them; none when empty. */
function leftBehind(world: World, scene: Scene, place: Page | undefined, spot: Page): string[] | undefined
{
    const kept = (scene.behind ?? []).flatMap((link) => pagesWithName(world, parsePageReference(link).name).slice(0, 1));
    const places = [...kept, ...(place === undefined ? [] : [place])].filter((one, index, all) => all.indexOf(one) === index && !inReachOf(world, spot, one));
    return places.length === 0 ? undefined : places.map((one) => `[[${one.name}]]`);
}

/**
 * The fight that went with the party goes on (T-518): who has not acted this round acts from where they stand; how to end it only once no foe of the round is
 * left to act, as a master read it as leave to skip three of them (T-564).
 */
function fightGoesOn(world: World, system: GameSystem | undefined, scene: Scene, went: Page[], place: Page | undefined): string
{
    const moved = new Set(went.map((page) => comparableText(page.name)));
    // Who acted in the round, kept done by a new order, acts no more in it (T-564).
    const after = stillToCome(scene).filter((name) => !moved.has(comparableText(name)));
    const round = scene.round === undefined ? "this round" : `round ${scene.round}`;
    const still = after.length === 0 ? "whoever is still in it acts on their turn" : after.length === 1 ? `${after[0]} still acts in ${round},` : `${after.join(", ")} still act in ${round}, each`;
    const behind = place === undefined ? "who stayed behind" : `who stayed behind in ${place.name}`;
    const end = after.some((name) => isFoe(world, scene, name) && isStanding(world, system, scene, name))
        ? `Tell each turn with scene next; those ${behind} leave the scene, with scene leave, only after their turn, once they can reach no one of the party.`
        : `Once it is over, scene leave ${behind}, or end the turns with scene order naming no one.`;
    return `The fight goes on and no one loses a turn: ${still} from where they stand, to follow, act on whom they still see, or stay. ${end}`;
}
