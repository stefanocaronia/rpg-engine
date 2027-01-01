// Order, next, a use of a turn, leaving, and the reminders for whoever acts next
import type { Context } from "../../core/context.ts";
import { appendLogEntry, type LogEntry, readLog } from "../../core/log.ts";
import { comparableText, sameName } from "../../core/text.ts";
import { readCounterText } from "../../counters/index.ts";
import type { Effect } from "../../effects/index.ts";
import { concernsPlayer, findPage, isPlayerCharacter, livingPlayers, type Page, parsePageReference, type World, writePage } from "../../pages/index.ts";
import { actedInRound, nextTurn, type Scene } from "../../scene/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { newStateChecks } from "../shared/campaign/checks.ts";
import { discardHands } from "../shared/campaign/decks.ts";
import { situationPart } from "../shared/campaign/parts.ts";
import { campaignSystem, campaignSystemWords, campaignWorld } from "../shared/campaign/world.ts";
import { packagesTurnStarted } from "../shared/packages/hooks.ts";
import { clearCopies, mapPlaceOf, moveOnMapNote, noMapNote, placeGrid, standing } from "../shared/places/index.ts";
import { countedInRounds, endedByTurn, endEffects, keptBy, systemNamed } from "../shared/scene/effects.ts";
import { foesStillToAct, isFoe, isStanding, stillToCome } from "../shared/scene/foes.ts";
import { turnEffectsNote } from "../shared/scene/reminders.ts";
import { copyCounters, copyPage, readOpenScene, sceneMembers, scenePlace, updateScene } from "../shared/scene/scene.ts";
import { playerName } from "../shared/scene/seen.ts";
import { effectsOf } from "../shared/sheet/effect-layer.ts";
import { counterOfBy, turnUsesOf, useInTurn, usesAtTurn } from "../shared/sheet/turn-uses.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";
import { memberNamed } from "./members.ts";
import type { SceneInput, SceneResult, Turns, Unacted } from "./result.ts";

/** Takes out who goes (D-114): a copy vanishes with its numbers, a character leaves the scene without changing place. The turn of who leaves passes on. */
export function leave(root: string, world: World, who: string[], context: Context, current: Scene): SceneResult
{
    if (who.length === 0) {
        throw new Error('Give who leaves the scene, such as who "Annegato 2".');
    }

    const members = sceneMembers(current);
    const leaving = [...new Set(who.map((name) => memberNamed(members, name)))];
    const copies = Object.fromEntries(Object.entries(current.copies).filter(([name]) => leaving.includes(name)));
    const staying = Object.keys(current.copies).filter((name) => !leaving.includes(name));
    const changes: [string[], unknown][] = [[["with"], current.with.filter((link) => !leaving.includes(parsePageReference(link).name))]];
    changes.push(...(staying.length === 0 ? [[["copies"], undefined] as [string[], unknown]] : Object.keys(copies).map((name): [string[], unknown] => [["copies", name], undefined])));
    const order = current.order?.filter((name) => !leaving.includes(name));
    const kept = order === undefined || order.length === 0 ? undefined : keptTurn(current, order);
    const turns = order === undefined || kept === undefined ? undefined : { order, ...kept, player: isPlayerTurn(world, kept.turn), ...severalPlayers(world) };

    if (current.order !== undefined) {
        changes.push([["order"], turns?.order], [["turn"], turns?.turn], [["acted"], turns?.acted]);

        if (turns !== undefined) {
            changes.push([["round"], turns.round]);
        }
    }

    changes.push([["left"], [...(current.left ?? []), ...leaving]]);
    // Who leaves is hostile no more (D-415).
    const hostile = current.hostile?.filter((name) => !leaving.includes(name));

    if (current.hostile !== undefined) {
        changes.push([["hostile"], hostile === undefined || hostile.length === 0 ? undefined : hostile]);
    }

    // A copy that leaves, fallen or fled, is kept as it left, without its effects, which go with it (D-145): closing the scene counts what overcoming it gives (DAT-11).
    changes.push(...Object.entries(copies).map(([name, copy]): [string[], unknown] => [["gone", name], Object.fromEntries(Object.entries(copy).filter(([field]) => field !== "effects"))]));

    // It no longer stands in a place inside the scene's (CON-3).
    if (current.within !== undefined) {
        const within = Object.entries(current.within).filter(([name]) => !leaving.some((one) => comparableText(one) === comparableText(name)));
        changes.push([["within"], within.length === 0 ? undefined : Object.fromEntries(within)]);
    }

    updateScene(root, changes);
    clearCopies(world, current, Object.keys(copies));
    const cards = discardHands(root, context, world, Object.keys(copies));
    // The turn it moves to, as next logs it, so that the open scene's log reads the round (SCN-10).
    const moved = turns === undefined || (turns.turn === current.turn && turns.round === (current.round ?? 1)) ? {} : { round: turns.round, turn: turns.turn };
    appendLogEntry(root, newDatedLogEntry(root, context, "scene-changed", "hidden", { title: current.title, left: leaving, copies: Object.keys(copies).length === 0 ? undefined : copies, ...moved }));
    const left = leaving.map((name) => (name in copies ? { name, counters: copyCounters(world, copies[name]) } : { name, counters: {} }));
    // The copies that left are gone with their effects, and with those they kept alive (D-145); the turn may have passed, and with it the end of some effects.
    const remaining = { ...current, copies: Object.fromEntries(Object.entries(current.copies).filter(([name]) => !leaving.includes(name))) };
    const keptByGone = (effect: Effect): boolean => Object.keys(copies).some((name) => keptBy(effect, name));
    const byTurn = (effect: Effect): boolean => turns !== undefined && endedByTurn(effect, turns.round, turns.turn, turns.order);
    const ended = endEffects(root, context, world, remaining, (effect) => keptByGone(effect) || byTurn(effect), (effect) => (keptByGone(effect) ? "who kept it left" : "turn"));
    // The last foe gone with turns still on: the fight is over, and its turns end by themselves, with no order left to forget (SCN-5, T-502).
    const fightOver = current.order !== undefined && foesIn(world, current, current.order, current.hostile) > 0 && foesIn(world, current, order ?? [], hostile) === 0;
    const unacted = leftBeforeTurn(world, campaignSystem(root, context), current, leaving);

    if (fightOver) {
        return { action: "leave", left, noTurns: false, ended: [...ended, ...endFight(root, world, context)], cards, fightOver: true, ...unacted };
    }

    return { action: "leave", left, turns, noTurns: current.order !== undefined && turns === undefined, ended, cards, ...unacted };
}

/**
 * Who of the order leaves before their turn of the round came, the fallen aside (T-564): in playtests foes left behind went with their shots still to come,
 * and a friend drove off in another's turn. One who leaves on their own turn acts by leaving.
 */
function leftBeforeTurn(world: World, system: GameSystem | undefined, current: Scene, leaving: string[]): { unacted?: Unacted; }
{
    const names = stillToCome(current).filter((name) => leaving.includes(name) && isStanding(world, system, current, name));
    return names.length === 0 ? {} : { unacted: { names, round: current.round ?? 1 } };
}

/**
 * How many foes take turns (SCN-5): those marked hostile; in a combat scene none marked, the copies and whoever is not of the party, an ally who is not a
 * companion too, which keeps the turns on until the master ends them.
 */
function foesIn(world: World, scene: Scene, order: string[], hostile: string[] | undefined): number
{
    if ((scene.hostile ?? []).length > 0) {
        return (hostile ?? []).length;
    }

    return order.filter((name) => isFoe(world, scene, name)).length;
}

/** The turns of the open scene ended, as the last foe is gone (SCN-5, SCN-6): the effects that ended with them; none where no turns run. */
export function endFight(root: string, world: World, context: Context): string[]
{
    const scene = readOpenScene(root).scene;

    if (scene?.order === undefined) {
        return [];
    }

    const ended = endTurns(root, world, context, scene, "");
    return ended.action === "order-ended" ? ended.ended : [];
}

/**
 * Who of the scene, alive, has no turn, at the hand-back to the first player character of the order: once a round, since a told can give words or acts to one
 * left out and the engine cannot know (T-502, SCN-6).
 */
function handBackNoTurn(world: World, current: Scene, order: string[], turn: string, player: boolean): string[]
{
    if (!player || order.find((name) => isPlayerTurn(world, name)) !== turn) {
        return [];
    }

    return sceneMembers(current).filter((name) => !order.includes(name) && findPage(world, name)?.fields.status !== "dead");
}

/**
 * Who takes turns, in order; those left out take none. A new order in a running scene keeps the round, and the turn if its owner is still in it; none ends the
 * turns and the scene goes on (D-593). The first in a scene of another type than combat gives how a fight is told, as open does for one.
 */
export function setOrder(root: string, world: World, order: string[], context: Context, current: Scene): SceneResult
{
    const members = sceneMembers(current);
    const inScene = members.length === 0 ? "no one yet" : members.join(", ");

    if (order.length === 0) {
        return endTurns(root, world, context, current, inScene);
    }

    const named = order.map((name) => {
        const member = sameName(members, parsePageReference(name).name);

        if (member === undefined) {
            throw new Error(`${name} is not in the scene. In it: ${inScene}.`);
        }

        return member;
    });
    const repeated = named.find((name, index) => named.indexOf(name) !== index);

    if (repeated !== undefined) {
        throw new Error(`${repeated} is in the order twice: give each one once.`);
    }

    refuseOffMap(world, current, named);
    const { round, turn, acted } = keptTurn(current, named);
    updateScene(root, [[["order"], named], [["round"], round], [["turn"], turn], [["acted"], acted]]);
    appendLogEntry(root, newDatedLogEntry(root, context, "scene-changed", "hidden", { title: current.title, order: named }));
    const ended = endEffects(root, context, world, current, (effect) => endedByTurn(effect, round, turn, named), "turn");
    const part = current.order === undefined && current.type !== "combat" ? situationPart("combat", context, campaignSystem(root, context)) : "";
    const result = {
        action: "order" as const,
        order: named,
        round,
        turn,
        ...(acted === undefined ? {} : { acted }),
        player: isPlayerTurn(world, turn),
        ...severalPlayers(world),
        noTurn: members.filter((name) => !named.includes(name)),
        ended,
    };
    // Turns that start: how the fight ends, before the master decides it (T-319); a map to draw, where the place has none (D-606).
    const noMap = current.order === undefined ? noMapNote(world, scenePlace(world, current), campaignSystem(root, context)) : undefined;
    const started = current.order === undefined ? { started: true as const, ...(noMap === undefined ? {} : { noMap }) } : {};
    return part === "" ? { ...result, ...started } : { ...result, ...started, part };
}

/**
 * No more turns, the scene open (D-593): the order, round, turn and what was counted of them go, and the effects counted in rounds end, as they would at close.
 * With none running, as after the last foe left and the engine ended them, nothing to do (T-502).
 */
function endTurns(root: string, world: World, context: Context, current: Scene, inScene: string): SceneResult
{
    if (current.order === undefined) {
        return { action: "no-turns", title: current.title, inScene };
    }

    updateScene(root, [[["order"], undefined], [["round"], undefined], [["turn"], undefined], [["moved"], undefined], [["used"], undefined], [["acted"], undefined]]);
    appendLogEntry(root, newDatedLogEntry(root, context, "scene-changed", "hidden", { title: current.title, order: [] }));
    const ended = endEffects(root, context, world, current, countedInRounds, "turns ended");
    // The foes of the round whose turn was never told, for the master to play them or tell why they do not act (T-564).
    const names = foesStillToAct(world, campaignSystem(root, context), current);
    const unacted = names.length === 0 ? {} : { unacted: { names, round: current.round ?? 1 } };
    return { action: "order-ended", title: current.title, hostile: current.hostile ?? [], ended, ...unacted };
}

/**
 * The round and turn after a new order. A first order starts round 1. In a running scene the round goes on, and who acted in it stays done (T-564): the turn
 * stays with its owner, or, if they left the order, passes to the first of the new one who has not acted, or to a new round when none is.
 */
function keptTurn(current: Scene, named: string[]): { round: number; turn: string; acted?: string[]; }
{
    const round = current.round ?? 1;

    if (current.order === undefined || current.turn === undefined) {
        return { round: 1, turn: named[0] };
    }

    // Kept as a list even when empty: the new order no longer tells by its places who acted.
    const acted = actedInRound(current.order, current.turn, current.acted);

    if (named.includes(current.turn)) {
        return { round, turn: current.turn, acted };
    }

    const next = named.find((name) => !acted.includes(name));
    return next === undefined ? { round: round + 1, turn: named[0] } : { round, turn: next, acted };
}

/** One use of a turn by one in the scene (TRN-1–TRN-3), kept in the scene, with its line in the log. */
export function useOfTurn(root: string, world: World, input: SceneInput, context: Context, current: Scene): SceneResult
{
    const [who, ...others] = input.who ?? [];

    if (who === undefined || input.uses === undefined || input.uses.trim() === "") {
        // The example by the game's own names: a game without uses of a turn has none to give.
        const uses = turnUsesOf(campaignSystem(root, context));
        throw new Error(`Give who and what they use of the turn${uses.length === 0 ? "" : `, one of ${uses.join(", ")}`}.`);
    }

    if (others.length > 0) {
        throw new Error(`One at a time: give who as one name, then use again for ${others.join(", ")}. Nothing changed.`);
    }

    if (current.order === undefined) {
        throw new Error("The scene has no order of turns, so no turn to use: set it with scene order first, after rolling for it if the game does.");
    }

    const name = sceneMembers(current).find((member) => comparableText(member) === comparableText(parsePageReference(who).name));

    if (name === undefined) {
        throw new Error(`${who} is not in the scene ${current.title}: bring them in with scene add, or give one of ${sceneMembers(current).join(", ")}.`);
    }

    const copy = current.copies[name];
    const page = copy === undefined ? findPage(world, name) : copyPage(name, copy);

    if (page === undefined) {
        throw new Error(`There is no page named ${name}. Look for it with the find command.`);
    }

    const by = input.by?.trim() === "" ? undefined : input.by?.trim();
    const system = campaignSystem(root, context);
    const done = useInTurn(world, system, current, { name, page }, input.uses.trim(), by, (field) => paidThisTurn(root, system, current, name, field), justMarked(root, name, by));
    updateScene(root, [[["used", name], done.used]]);
    appendLogEntry(root, newDatedLogEntry(root, context, "turn-used", "hidden", { title: current.title, who: name, use: input.uses.trim(), by }));

    // What gave one more, spent from the sheet that counts it (TRN-5).
    if (done.spends !== undefined) {
        spendOne(root, context, world, { name, copy: copy !== undefined, page }, done.spends, by ?? "");
    }

    // One who cannot act, as Stunned, is said so: the game's rule, which the master applies (pp. 91, 358); by its name in the campaign's language too (D-403).
    const words = campaignSystemWords(root, context);
    const inactive = effectsOf(page).map((effect) => effect.name).filter((effect) => systemNamed(system?.combat?.inactive ?? [], effect, words) !== undefined);
    const warned = inactive.length === 0 ? "" : ` ${name} is ${inactive.join(", ")}: read what it may still do.`;
    return { action: "use", line: `${done.line}${warned}` };
}

/** One of a counter spent, on a page as it writes it or on a copy in the scene, with its line in the log. */
function spendOne(root: string, context: Context, world: World, who: { name: string; copy: boolean; page: Page; }, spends: { field: string; before: number; max?: number; }, why: string): void
{
    const after = spends.before - 1;
    const value = spends.max === undefined ? after : `${after}/${spends.max}`;

    if (who.copy) {
        updateScene(root, [[["copies", who.name, spends.field], value]]);
    } else {
        writePage(world, who.page.name, undefined, { set: { [spends.field]: value } });
    }

    // Seen where the player sees the page, as change writes it: never a foe's count.
    const visibility = who.copy || !concernsPlayer(world, who.page) ? "hidden" : "public";
    appendLogEntry(root, newDatedLogEntry(root, context, "counter-changed", visibility, { page: who.name, field: spends.field, before: String(spends.before), after: String(after), why }));
}

export function passTurn(root: string, world: World, context: Context, current: Scene): SceneResult
{
    const { turn, round, order } = turnAfter(world, current);
    // Who has had their turn in the round, the one whose turn ends included; a new round starts with none (T-564).
    const acted = round !== (current.round ?? 1) || current.turn === undefined ? undefined : [...actedInRound(current.order ?? [], current.turn, current.acted), current.turn];
    updateScene(root, [[["round"], round], [["turn"], turn], [["acted"], acted]]);
    appendLogEntry(root, newDatedLogEntry(root, context, "scene-changed", "hidden", { title: current.title, round, turn }));
    const ended = endEffects(root, context, world, current, (effect) => endedByTurn(effect, round, turn, order), "turn");
    const player = isPlayerTurn(world, turn);
    return { action: "next", order, round, turn, ...(acted === undefined ? {} : { acted }), player, ...severalPlayers(world), noTurn: handBackNoTurn(world, current, order, turn, player), ended };
}

/**
 * Whether `name`'s counter `field` went down in this turn by more than the uses marked by it took: spent with change before its use was marked, as in
 * playtest 25, where the use was refused at 0 and the master gave it back to spend it again (T-565).
 */
function paidThisTurn(root: string, system: GameSystem | undefined, scene: Scene, name: string, field: string): boolean
{
    const log = readLog(root);
    const ofScene = (entry: LogEntry): boolean => entry.type === "scene-changed" && entry.data.title === scene.title;
    const from = log.findLastIndex((entry) => ofScene(entry) && (entry.data.turn === scene.turn || Array.isArray(entry.data.order)));

    if (from < 0) {
        return false;
    }

    const turn = log.slice(from + 1);
    const mine = (entry: LogEntry): boolean => sameName([name], String(entry.data.page ?? entry.data.who)) !== undefined;
    const fell = turn.filter((entry) => entry.type === "counter-changed" && mine(entry) && comparableText(String(entry.data.field)) === comparableText(field))
        .reduce((sum, entry) => sum + (readCounterText(String(entry.data.before))?.value ?? 0) - (readCounterText(String(entry.data.after))?.value ?? 0), 0);
    const uses = turn.filter((entry) => entry.type === "turn-used" && mine(entry) && counterOfBy(system, typeof entry.data.by === "string" ? entry.data.by : undefined) === field).length;
    return fell > uses;
}

/** Whether the last thing the log has is a use `name` marked, by the same or with no `by` given now, but for the counter it spent (T-625). */
function justMarked(root: string, name: string, by: string | undefined): boolean
{
    const log = readLog(root);
    const at = log.findLastIndex((entry) => entry.type === "turn-used");
    const marked = log[at]?.data;
    return marked?.who === name && (by === undefined || marked.by === by)
        && log.slice(at + 1).every((entry) => entry.type === "counter-changed" && entry.data.page === name && marked.by !== undefined && entry.data.why === marked.by);
}

/** The turn scene next passes to, refused as passTurn would refuse it, before anything is written or told (T-565). */
export function turnAfter(world: World, current: Scene): { turn: string; round: number; order: string[]; }
{
    const order = current.order;

    if (order === undefined) {
        throw new Error("The scene has no order of turns: set it with scene order, after rolling for it if the game does.");
    }

    const next = nextTurn(order, current.turn, current.round ?? 1, current.acted);
    refuseOffMap(world, current, [next.turn]);
    return { ...next, order };
}

/**
 * The result of a change of turn, with the effects on who ends the turn and on who starts the next (EFF-15), read after the effects that the turn ends have
 * ended; nothing when the turn stays where it was.
 */
export function withActing(root: string, context: Context, before: Scene, result: SceneResult): SceneResult
{
    if (result.action !== "leave" && result.action !== "order" && result.action !== "next") {
        return result;
    }

    const turns = result.action === "leave" ? result.turns : result;

    if (turns === undefined || (turns.turn === before.turn && turns.round === (before.round ?? 1))) {
        return result;
    }

    // A turn that begins gives back what its one used, and every turn what lasts only a turn (TRN-4).
    const used = readOpenScene(root).scene?.used;

    if (used !== undefined) {
        updateScene(root, [[["used"], usesAtTurn(campaignSystem(root, context), used, turns.turn)]]);
    }

    const world = campaignWorld(root, context);
    const system = campaignSystem(root, context);
    const scene = readOpenScene(root).scene;
    const effects = turnEffectsNote(world, scene, before.turn, turns.turn);
    // The player character's turn reminds what to mark of it, which the player sees on the dashboard (TRN-1); a companion's counts went right without (playtest
    // 08); dying, the death save it starts with (DIE-5).
    const member = findPage(world, turns.turn);
    const turn = packagesTurnStarted(root, context, turns.turn);
    const dying = turn.lines.join(" ");
    // Who cannot act, as one stable but still Unconscious, marks nothing.
    const words = campaignSystemWords(root, context);
    const inactive = member !== undefined && effectsOf(member).some((effect) => systemNamed(system?.combat?.inactive ?? [], effect.name, words) !== undefined);
    const pc = member !== undefined && isPlayerCharacter(member);
    const uses = !pc || dying !== "" || inactive ? [] : turnUsesOf(system);
    const mark = uses.length > 0 ? `Mark with scene use what ${turns.turn} uses of the turn, as it happens: ${uses.join(", ")}.` : "";
    // Notes written between the calls of another's turn reached the player (playtests 06, 08, 09, 11); the master then wrote the turn in its thinking and the
    // player one line of it (T-502): the turn is told in the call that ends it (SCN-12).
    const quiet = turnLine(turns.turn, pc, playerName(world));
    // What cannot be true together, once in a chat, after the system's code had its say (CHK-3).
    const checks = newStateChecks(root, context).join(" ");
    const seen = pc ? "" : stillSeen(scene, turns.turn, playerName(world));
    const since = pc && result.action !== "order" && scene !== undefined ? sinceLastTurn(root, scene, turns.turn) : "";
    // The extensions' lines come after the engine's reminder, which only the system's take the place of (D-514).
    const acting = [effects, dying, mark, ...turn.added, offTheMap(world, scene, turns.turn), turn.problem ?? "", checks, seen, quiet, since].filter((line) => line !== "").join(" ");
    return acting === "" ? result : { ...result, acting };
}

/**
 * How the turn that begins is told: in scene next's told, the player's character's too once their action ended; nothing between calls, as a line written
 * there reached the player as work and, in playtest 25, a result before the story (T-565).
 */
function turnLine(turn: string, pc: boolean, player: string): string
{
    return pc
        ? `Once ${turn}'s action is done, after any dice, tell what it did in scene next's told, as ${turn} lives it, never their words again.`
        : `Write nothing between the calls of this turn: tell it in scene next's told, what ${turn} does and how it ends, as ${player} sees and hears it. What they try that can fail, an attack above all, is rolled before you tell it, whatever they aim at.`;
}

/**
 * Whether the player still sees the one whose turn begins by the words of seen (D-568), and how the master changes them as the turn tells more (T-502): by
 * its own name, a copy's too (VIEW-4), or naming it, a copy by its creature. Given on the turn of the one it names, which the master tells next: on the
 * player's turn it was read 0 times out of 2 (proof of 11 December).
 */
function stillSeen(scene: Scene | undefined, turn: string, player: string): string
{
    const seen = scene?.seen ?? {};
    const copy = scene?.copies[turn];
    const creature = copy === undefined ? undefined : parsePageReference(copy.creature).name;
    const own = Object.keys(seen).find((key) => sameName([turn], key) !== undefined);
    const shared = creature === undefined ? undefined : Object.keys(seen).find((key) => sameName([creature], key) !== undefined);
    const key = own ?? shared;

    if (key === undefined) {
        return "";
    }

    const named = creature === undefined ? `reveal ${turn}` : `reveal ${creature}, which names every ${creature}`;
    return `The player knows ${turn} only as "${seen[key]}". If this turn shows more of them, give it before scene next with scene add seen ${turn}=<what ${player} now sees>, or ${named}.`;
}

/**
 * What happened since the player's character `pc` last began a turn of the scene, or since its turns began, as the log has it (D-656, T-502): what they
 * learned, who left, the effects given and who moved, for the master to check their story told each one the character saw or heard; never a refusal.
 */
function sinceLastTurn(root: string, scene: Scene, pc: string): string
{
    const log = readLog(root);
    const ofScene = (entry: LogEntry): boolean => entry.type === "scene-changed" && entry.data.title === scene.title;
    const turnOf = (entry: LogEntry): boolean => ofScene(entry) && typeof entry.data.turn === "string" && sameName([pc], entry.data.turn) !== undefined;
    const now = log.findLastIndex(turnOf);
    const from = log.slice(0, Math.max(0, now)).findLastIndex((entry) => turnOf(entry) || (ofScene(entry) && Array.isArray(entry.data.order)));

    if (now < 0 || from < 0) {
        return "";
    }

    const happened = log.slice(from + 1, now);
    const texts = (value: unknown): string[] => (Array.isArray(value) ? value.map((item) => String(item).replace(/^\[\[|\]\]$/g, "")) : []);
    // With reveal's status, how a page stands too (REV-2).
    const stood = (value: unknown): string[] => (typeof value === "object" && value !== null ? Object.entries(value).map(([name, status]) => `${name} is ${String(status)}`) : []);
    const learned = happened.filter((entry) => entry.type === "learned" && sameName([pc], String(entry.data.page)) !== undefined).map((entry) => `${pc} learned ${[...texts(entry.data.knows), ...stood(entry.data.status)].join(", ")}`);
    const left = happened.filter((entry) => ofScene(entry) && Array.isArray(entry.data.left)).map((entry) => `${texts(entry.data.left).join(", ")} left the scene`);
    // An effect as the log writes it, its values and end after its name.
    const effects = happened.filter((entry) => entry.type === "effect-added").map((entry) => `${String(entry.data.page)}: ${String(entry.data.effect).split(/ \(| until /)[0]}`);
    const moved = happened.filter((entry) => entry.type === "moved" && typeof entry.data.to === "string").map((entry) => `${texts(entry.data.pages).join(", ")} moved to ${String(entry.data.to)}`);
    const items = [...learned, ...left, ...effects, ...moved];

    if (items.length === 0) {
        return "";
    }

    const more = items.length > mostSince ? `, and ${items.length - mostSince} more` : "";
    return `Since ${pc}'s last turn: ${items.slice(0, mostSince).join(" · ")}${more}. Tell each one ${pc} saw or heard, if your story has not yet.`;
}

// How many things that happened since the player's character last acted the hand-back names: the rest are counted.
const mostSince = 6;

/**
 * Where who acts stands on a map, on it (GRD-3, playtest 07): put on its square when it stands on none, else moved as the story moves it (T-333), as where it
 * stands decides reach, cover and the way, and the player sees it.
 */
function offTheMap(world: World, scene: Scene | undefined, name: string): string
{
    const off = offMap(world, scene, [name]);
    return off.length === 0 ? moveOnMapNote(world, scene, name) ?? "" : `${offText(off)}: put it on its square with ${putText(off[0])}, such as E4, before telling its turn.`;
}

/** Turns go only to who stands on a square of the map they act on (GRD-3): which one is the master's to choose, never the engine's. */
function refuseOffMap(world: World, scene: Scene, names: string[]): void
{
    const off = offMap(world, scene, names);

    if (off.length > 0) {
        throw new Error(`${offText(off)}: choose where each stands and put them there with ${putText(off[0])}, such as E4, one at a time; then give the turn again.`);
    }
}

/** One who stands on no square of the map they act on. */
interface OffMap
{
    name: string;
    place: string;
    /** Held by no place: it comes onto the scene's map with move --to. */
    into?: true;
}

/**
 * Who of these stands on no square of the map they act on, the one move --at puts them on (GRD-3): a copy on the scene's; who stands in a place without a map,
 * as a deck with no plan or a floor of a network, or in what holds them there, as a prisoner in a cart, takes turns without a square.
 */
function offMap(world: World, scene: Scene | undefined, names: string[]): OffMap[]
{
    return names.flatMap((name) => {
        const on = mapPlaceOf(world, scene, name);

        if (on === undefined || on.held === true || placeGrid(on.place) === undefined) {
            return [];
        }

        const placed = standing(world, on.place, scene).some((one) => one.square !== undefined && sameName([one.name], name) !== undefined);
        return placed ? [] : [{ name, place: on.place.name, ...(on.into === undefined ? {} : { into: true as const }) }];
    });
}

/** "Kira, Bran are not on the map of Locanda; Pece is not on the map of Piano 2", a place's names together. */
function offText(off: OffMap[]): string
{
    const places = [...new Set(off.map((one) => one.place))];
    return places.map((place) => {
        const names = off.filter((one) => one.place === place).map((one) => one.name);
        return `${names.join(", ")} ${names.length === 1 ? "is" : "are"} not on the map of ${place}`;
    }).join("; ");
}

/** The move that puts one on its square: into the scene's place first, for one held by no place. */
function putText(one: OffMap): string
{
    return one.into === true ? `move ${one.name} --to ${one.place} --at` : `move ${one.name} --at`;
}

/**
 * "Round 2 · now Lena (then Annegato 2).", and on the player's character's turn, to stop there (D-139); passed on from others' turns, each already told in
 * its told (SCN-12), to say where things stand in the message that stops.
 */
export function turnText(result: Turns, passed = false): string
{
    // The last of a round who is also first in the order acts again first in the next: no "then" naming themselves.
    const after = result.order.length > 1 ? nextTurn(result.order, result.turn, 1, result.acted).turn : undefined;
    const then = after === result.turn ? undefined : after;
    const now = !result.player ? result.turn : result.several === true ? `${result.turn}, a player character` : `${result.turn}, the player's character`;
    // With more than one, a message that already said what this one does goes on (D-480 (5)); with one, the rest told in one go at their word (D-586 (2)).
    const stop = !result.player
        ? "."
        : result.several === true
        ? `: stop here and hand ${result.turn} the turn, by name, unless the player already said what ${result.turn} does.`
        : ": stop here and hand them the turn, unless they asked you to tell the rest in one go.";
    // The master's message began from the last thing it worked out, and the player's own hits went untold (playtest of the boarding, T-461); a turn
    // went by in a line, and the player was handed the turn without where things stood (T-502, D-656).
    // Each turn was told in its told (SCN-12): the message tells where things stand, and answers an off-game question left over (T-537).
    const told = !result.player || !passed
        ? ""
        : ` The player has already read in the chat each turn you told: tell none of it again. Now hand it over in a few lines of story, never a list or a roll call: what threatens ${result.turn} nearest, who calls on them; end on what asks them to act, never a bare question or a bare "your turn". If the player asked something off-game you have not answered, answer it first, in one *[OOC: …]* line.`;
    return `Round ${result.round} · now ${now}${then === undefined ? "" : ` (then ${then})`}${stop}${told}`;
}

/** Whether more than one player character is alive, each handed their turn by name (D-480 (5)). */
function severalPlayers(world: World): { several?: true; }
{
    return livingPlayers(world).length > 1 ? { several: true } : {};
}

/** Whether the turn is the player's character's, which only the player plays; a dead one's is no one's. */
export function isPlayerTurn(world: World, name: string): boolean
{
    const page = findPage(world, name);
    return page !== undefined && isPlayerCharacter(page) && page.fields.status !== "dead";
}
