// The open scene as the party sees it: its fighters in their order, the names in it, and its line in a memory.
import { comparableText, valueNamed } from "../../../core/text.ts";
import { type Page, pagesWithName, parsePageReference } from "../../../pages/index.ts";
import { nextTurn, type Scene } from "../../../scene/index.ts";
import { campaignSystem } from "../../shared/campaign/world.ts";
import { keptEffectHolders } from "../../shared/scene/effects.ts";
import { copyPage, inFight, readOpenScene } from "../../shared/scene/scene.ts";
import { tokenIcon } from "../../shared/sheet/sheet.ts";
import { turnMarks } from "../../shared/sheet/turn-uses.ts";
import { knownCopy, knownInScene, knownPage, seenName, seenOf, shownTurn, strangerName } from "./names.ts";
import { downMarkOf, healthOf, hostileMark, isDown, keepsFromActing, partyRole, person, picture, shownEffects, stateOf, strangerPicture, strangerState } from "./people.ts";
import type { Fighter, PlaceSight, ShownScene } from "./shown.ts";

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

/**
 * Everyone in a fight, in the order of the turns when there is one, else the characters then the copies; those the view cannot name are left out. Who acts
 * is marked, and who comes next as the engine's own rule has it (SCN-6), so the page never works it out again.
 */
function fightersOf(sight: PlaceSight, scene: Scene): Fighter[]
{
    const names = scene.order ?? [...scene.with.map((link) => parsePageReference(link).name), ...Object.keys(scene.copies)];
    const next = nextOf(scene);
    const same = (name: string, other: string | undefined): boolean => other !== undefined && comparableText(name) === comparableText(other);
    return names.flatMap((name) => {
        const fighter = fighterOf(sight, scene, name);
        return fighter === undefined ? [] : [{ ...fighter, ...(same(name, scene.turn) ? { acting: true as const } : {}), ...(same(name, next) ? { next: true as const } : {}) }];
    });
}

/** Who comes after the one whose turn it is; none with no order, no one acting, or only them in it. */
function nextOf(scene: Scene): string | undefined
{
    if (scene.order === undefined || scene.order.length < 2 || scene.turn === undefined) {
        return undefined;
    }

    return nextTurn(scene.order, scene.turn, scene.round ?? 1, scene.acted).turn;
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
    const keeps = party && system?.keeping !== undefined ? keptShown(sight, scene, page.name) : [];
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

/**
 * "Trattenuto (brigante incappucciato 1)": what someone keeps alive, as the page shows it, a condition named in the system's English in the campaign's words, as
 * its chips; who holds it as the rows name them, by what is seen while the scene gives them so (D-568).
 */
function keptShown(sight: PlaceSight, scene: Pick<Scene, "with" | "copies" | "gone" | "seen">, name: string): string[]
{
    return keptEffectHolders(sight.world, readOpenScene(sight.root).scene, name).map((kept) => {
        const word = sight.words === undefined ? undefined : valueNamed(sight.words, kept.effect);
        return `${typeof word === "string" ? word : kept.effect} (${kept.holders.map((holder) => shownTurn(sight, scene, holder)).join(", ")})`;
    });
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
