// A person in a place as the party sees them: their picture, their state, effects and health in words, whether they are down, hostile or out of the fight.
import type { Context } from "../../../core/context.ts";
import { files } from "../../../core/store.ts";
import { comparableText } from "../../../core/text.ts";
import { readCounter } from "../../../counters/index.ts";
import type { Effect } from "../../../effects/index.ts";
import { hiddenImageName } from "../../../images/index.ts";
import { isPlayerCharacter, type Page, pagesWithNameOrAlias, parsePageReference, type World } from "../../../pages/index.ts";
import type { Scene } from "../../../scene/index.ts";
import type { GameSystem } from "../../../systems/index.ts";
import { imageFile, ownImage, shownImage } from "../../shared/campaign/images.ts";
import { campaignSystem } from "../../shared/campaign/world.ts";
import { knowsPage } from "../../shared/characters/knowledge.ts";
import { conditionMark, effectParts, type SeenEffect, systemNamed } from "../../shared/scene/effects.ts";
import { readOpenScene } from "../../shared/scene/scene.ts";
import { pageCounters } from "../../shared/sheet/counters.ts";
import { effectiveFields, effectsOf } from "../../shared/sheet/effect-layer.ts";
import { formulaValue } from "../../shared/sheet/formula-scope.ts";
import { tokenIcon } from "../../shared/sheet/shown/index.ts";
import { seenOf, shownTurn } from "./names.ts";
import type { DownMark, PlaceSight, ShownPerson } from "./shown.ts";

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

/** The down mark of one the system hears in other words (`combat.in-words-for`); none for one heard in its own. */
export function downMarkOf(world: World, system: GameSystem | undefined, page: Page): { downMark?: DownMark; }
{
    const kind = combatWords(world, system, page).kind;
    return kind === undefined ? {} : { downMark: { word: kind.down, ...(kind.icon === undefined ? {} : { icon: kind.icon }) } };
}

/**
 * The state a token shows (D-419): what is on them, whether a condition keeps them from acting, whether they are at 0 as Combat tells it, or dead; the party in
 * full, the others by what anyone sees (D-314).
 */
export function stateOf(sight: PlaceSight, page: Page): Pick<ShownPerson, "effects" | "inactive" | "down" | "downMark" | "dead">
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
export function strangerState(sight: PlaceSight, scene: Pick<Scene, "seen"> | undefined, page: Page): Pick<ShownPerson, "effects" | "inactive" | "down" | "downMark" | "dead">
{
    return scene === undefined || seenOf(scene, page.name) === undefined ? {} : stateOf(sight, page);
}

/** What is on someone as the player sees it (D-314, D-419): the party's effects as their line gives them, with their end; of the others only the conditions anyone sees. */
export function shownEffects(sight: PlaceSight, system: GameSystem | undefined, page: Page, party: boolean): SeenEffect[]
{
    return effectsOf(page).flatMap((effect) => {
        const mark = conditionMark(system, effect.name, sight.words);
        return party ? [seenEffect(sight, effect)] : mark.condition === true ? [{ name: effect.name, text: effect.name, ...mark }] : [];
    });
}

/** Whether one of these effects is a condition the system says keeps from acting (D-314). */
export function keepsFromActing(system: GameSystem | undefined, effects: SeenEffect[], words: Record<string, string> | undefined): boolean
{
    return effects.some((effect) => systemNamed(system?.combat?.inactive ?? [], effect.name, words) !== undefined);
}

/**
 * Someone's counter in a fight as the player may know it (D-238, D-314): a foe's in the system's words when it gives them, as the 5e's hit points; else as it
 * is, as Ironsworn's progress track (D-314 (7)).
 */
export function healthOf(world: World, system: GameSystem | undefined, page: Page, party: boolean): { word: string; wound?: "low" | "down"; } | undefined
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
export function hostileMark(scene: Pick<Scene, "hostile"> | undefined, name: string): { hostile?: true; }
{
    const hostile = (scene?.hostile ?? []).some((one) => comparableText(one) === comparableText(parsePageReference(name).name));
    return hostile ? { hostile: true } : {};
}

/** Someone's role as the view gives it: a player character or a companion of the party, or other. */
export function partyRole(sight: PlaceSight, page: Page): "pc" | "companion" | "other"
{
    return !sight.party.includes(page) ? "other" : isPlayerCharacter(page) ? "pc" : "companion";
}

/** The party, the player character in the foreground first (VIEW-12). */
export function partyFirst(sight: PlaceSight): Page[]
{
    return [...sight.party.filter((page) => page === sight.knowledge.pc), ...sight.party.filter((page) => page !== sight.knowledge.pc)];
}

/** Someone the character knows, with their picture and their role. */
export function person(sight: PlaceSight, page: Page): ShownPerson
{
    const role = partyRole(sight, page);
    const image = picture(sight, page);
    // Only the party's: what the others are, the character may not know.
    const icon = role === "other" ? undefined : tokenIcon(sight.world, campaignSystem(sight.root, sight.context), page);
    return { name: page.name, role, ...(image === undefined ? {} : { image }), ...(icon === undefined ? {} : { icon }) };
}

/** A page's picture, its own or from a base the character knows (D-267, D-277). */
export function picture(sight: PlaceSight, page: Page): { file: string; version: number; } | undefined
{
    return shownImage(sight.root, sight.context, sight.world, page, (base) => knowsPage(sight.knowledge, base));
}

/**
 * The picture of one the character does not know, by their name or a copy's creature (D-420): the page's own, of the campaign, made from what is seen; never
 * one from a page it derives from, nor a game system's, which would tell what it is.
 */
export function strangerPicture(sight: PlaceSight, name: string | undefined): { file: string; version: number; } | undefined
{
    return strangerImage(sight.root, sight.context, sight.world, name);
}

/** Out of the fight, as a token and Combat mark one: dead, down, or kept from acting by a condition (D-314, D-419). */
export function outMark(state: Pick<ShownPerson, "inactive" | "down" | "dead">): { out?: true; }
{
    return state.dead === true || state.down === true || state.inactive === true ? { out: true } : {};
}
