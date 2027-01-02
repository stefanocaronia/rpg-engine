// The scene command: input check, actions dispatched, results formatted; now, hostile and calm
import { z } from "zod";
import { requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { appendLogEntry } from "../../core/log.ts";
import { defineCommand } from "../../core/registry.ts";
import { files } from "../../core/store.ts";
import { leastStoryWords, sameName, storyWords } from "../../core/text.ts";
import { findPage, isEmptyField, isInParty, linkListItems, type World } from "../../pages/index.ts";
import { type Scene, sceneTypes } from "../../scene/index.ts";
import { commitCampaign } from "../shared/campaign/git.ts";
import { turnsMarkNote } from "../shared/campaign/table-marks.ts";
import { campaignSystem, campaignWorld } from "../shared/campaign/world.ts";
import { textList } from "../shared/inputs.ts";
import { noMapNote, offMapNote } from "../shared/places/index.ts";
import { unactedText } from "../shared/scene/foes.ts";
import { openScene, sceneMembers, scenePlace, updateScene } from "../shared/scene/scene.ts";
import { playerName, refuseSeenNamed } from "../shared/scene/seen.ts";
import { countersText } from "../shared/sheet/counters.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";
import { diariesAtEnd } from "../voice/diary.ts";
import { close, closedText } from "./close.ts";
import { memberNamed, membersText, namedMembers } from "./members.ts";
import { addTo, openNew } from "./open.ts";
import { type Action, actions, type Brought, type SceneInput, type SceneResult, type Unacted } from "./result.ts";
import { endFight, isPlayerTurn, leave, passTurn, setOrder, turnAfter, turnText, useOfTurn, withActing } from "./turns.ts";

// The parameters each action takes; any other is refused, so that nothing given is silently ignored.
const actionParameters: Record<Action, string[]> = {
    open: ["title", "type", "place", "with", "creatures", "now", "seen"],
    add: ["with", "creatures", "seen"],
    leave: ["who"],
    order: ["order"],
    next: ["told"],
    use: ["who", "uses", "by"],
    now: ["now", "type"],
    hostile: ["who"],
    calm: ["who"],
    close: ["summary"],
};

/** The input as given: a list may come as one text. */
type GivenInput = Omit<SceneInput, "with" | "creatures" | "who" | "order" | "seen"> & {
    with?: string | string[];
    creatures?: string | string[] | Record<string, number>;
    who?: string | string[];
    order?: string | string[];
    seen?: string | string[] | Record<string, string>;
};

export const scene = defineCommand({
    name: "scene",
    description: "Open, run and close a scene of the story. "
        + "A scene is one stretch of play around one question, typed by what it mainly is: a threat or a fight that breaks out in it stays in it, by turns with order; "
        + "close it when its question is settled for good or the story cuts to another place or time, never when its mood or kind changes. "
        + "Creatures come as numbered copies, such as Annegato 1: a copy holds only what changes, the rest is read from the creature. "
        + "At open, whoever of the party is elsewhere moves to the scene's place, except in a travel scene. "
        + "order sets who takes turns, after rolling for it if the game does; next passes the turn, with told, the turn that ends told to the player; use marks what one uses of a turn: the engine counts the uses the game declares and refuses one too many. "
        + "now is the line the player's dashboard shows: give it at open too, and change it as the scene turns; with type, the scene goes on as another kind, as a fight over that goes on as talk. "
        + "hostile marks who attacks the party, calm takes the mark off; seen gives what the character sees of someone, which the player sees instead of the name, "
        + "even one they know, until the scene closes or reveal names them; the player's dashboard shows both. "
        + "close ends the scene with a summary the player may read. Change a copy's counters with change, as for a page. "
        + 'Example: action open, title "Scontro all\'ossario", type combat, creatures {"Annegato": 2}.',
    group: "game",
    playOnly: true,
    positionals: ["action"],
    input: z.object({
        action: z.enum(actions).describe("open, add, leave, order, next, use, now, hostile, calm or close"),
        title: z.string().optional().describe("open: the scene's title"),
        type: z.enum(sceneTypes).optional().describe(`open, now: what the scene mainly is, ${sceneTypes.join(", ")}; at now, what it goes on as, as a fight over that goes on as social`),
        place: z.string().optional().describe("open: the place, such as [[Ossario]]; the character's if left out"),
        with: textList.optional().describe("open, add: the characters in the scene, the player character included, such as [[Lena]]; at open, the character and the companions with them if left out"),
        creatures: z.union([textList, z.record(z.string(), z.number().int())]).optional().describe('open, add: creatures as numbered copies: Annegato=2 (Annegato alone is one), or through MCP an object such as {"Annegato": 2}'),
        who: textList.optional().describe("leave: who leaves the scene; hostile, calm: who attacks the party, or stops; use: who uses it; characters or copies, such as Annegato 2"),
        uses: z.string().optional().describe("use: what of a turn, by the game's names, such as {{uses}}"),
        by: z.string().optional().describe("use: what gives one more, or lets it in another's turn, such as a feature"),
        order: textList.optional().describe("order: who takes turns, in order; those left out (fallen, fled) take none; none given ends the turns, and the scene goes on"),
        now: z.string().optional().describe('open, now: what is happening now, in one line as the player sees it, such as "The bandits overturn the tables"; never what they cannot see'),
        summary: z.string().optional().describe("close: what happened, in one or two sentences, as the player saw it"),
        seen: z.union([textList, z.record(z.string(), z.string())]).optional().describe(
            "open, add: what the character sees of someone in the scene, by its page or creature, in two or three words, never its kind when that is a secret; the player sees it instead of the name: "
                + 'Bandito=brigante incappucciato, or through MCP an object such as {"Varro": "il mugnaio"}; at add, a copy in the scene by its own name too, such as Bandito 2=ragazzo col cappuccio',
        ),
        told: z.string().optional().describe(
            "next: the turn that ends, told to the player as a great game master tells it: of a party member what they see, think and do, with their words; "
                + "of a foe or an ally what they do, as the player's character sees and hears it; and how it ends. The player reads this and nothing of your thinking. "
                + "Every next needs it, the player's character's turn too: what their action did, after any dice, as they live it, never their words again. "
                + 'Such as "The bandit vaults the table, blade low; Lena takes it on her shield and shoves him back into the hearth, and he comes up roaring."',
        ),
    }),

    run(given, context): SceneResult
    {
        const root = requireCampaign(context.folder);
        const input = asLists(given);
        checkParameters(input);
        const world = campaignWorld(root, context);

        if (input.action === "close") {
            const diaries = diariesAtEnd(root, context, world);
            const closed = close(root, world, input.summary ?? "", context);
            // Who spoke for themselves in it writes their diary, apart from the call (D-681).
            diaries();
            // The save made at the end of the scene commits it already; a scene closed with no save is committed here (D-576).
            const firstLine = input.summary?.trim().split(/\r?\n/)[0] ?? "";
            void commitCampaign(root, firstLine === "" ? "rpg: scene closed" : `rpg: scene closed, ${firstLine}`);
            return closed;
        }

        const current = openScene(root);

        if (input.action === "open") {
            return openNew(root, world, input, context, current);
        }

        if (current === undefined) {
            throw new Error("No scene is open: open one with scene open, giving its title and type.");
        }

        // Names written as one text with commas, as "Bruno, Ottone", are the scene's members they name (T-357).
        const members = sceneMembers(current);
        input.who = input.who === undefined ? undefined : namedMembers(input.who, members);
        input.order = input.order === undefined ? undefined : namedMembers(input.order, members);

        return input.action === "next"
            ? toldTurn(context, world, current, input.told, () => files().allOrNothing(() => atTable(context, withActing(root, context, current, passTurn(root, world, context, current)))))
            : files().allOrNothing(() => changeScene(root, world, input, context, current));
    },

    format(result)
    {
        switch (result.action) {
            case "open": {
                const when = result.opened === undefined ? "" : `, ${result.opened}`;
                const where = result.place === undefined ? "" : ` at ${result.place}`;
                const members = result.members.length === 0 ? "No one in it yet: add who is there with scene add." : `In it: ${membersText(result.members)}.`;
                const around = result.around === "" ? undefined : `Here: ${result.around}.`;
                const part = result.part === "" ? undefined : result.part;
                return `Scene opened${when}: ${result.title} (${result.type})${where}. ${members}${broughtText(result, result.place)}${lineOf(seenText(result.seen))}${lineOf(around)}${lineOf(part)}`;
            }

            case "add": {
                const last = result.ordered ? " They take their turns last: change the order with scene order if needed." : "";
                const added = result.members.length === 0 ? "" : `Added to ${result.title}: ${membersText(result.members)}.${last}`;
                return `${[added, seenText(result.seen) ?? "", seenAsText(result.seenAs)].filter((line) => line !== "").join(" ")}${broughtText(result, result.place)}`;
            }

            case "leave": {
                const turns = result.fightOver === true
                    ? `\n${fightOverText}`
                    : result.turns === undefined
                    ? (result.noTurns ? "\nNo one takes turns now." : "")
                    : `\n${turnText(result.turns)}`;
                const left = result.left.map((member) => (Object.keys(member.counters).length === 0 ? member.name : `${member.name} (${countersText(member.counters)})`));
                const acting = result.fightOver === true ? "" : actingText(result.acting);
                return `${left.join(", ")} left the scene.${unactedText(result.unacted)}${turns}${acting}${endedText(result.ended)}${(result.cards ?? []).map((line) => `\n${line}`).join("")}`;
            }

            case "order": {
                // Who is left out, and who takes a turn: in a playtest the innkeeper with a betrayal of his own was left out, and could not even try it (T-502).
                const fightEnd = result.started === true ? `\n${fightEndText}${result.noMap === undefined ? "" : `\n${result.noMap}`}` : "";
                return `Order: ${result.order.join(" · ")}.${noTurnText(result.noTurn)}${unmarkedText(result.unmarked)}\n${turnText(result)}${turnsMark(result)}${actingText(result.acting)}${endedText(result.ended)}${fightEnd}${
                    lineOf(result.part)
                }`;
            }

            case "order-ended":
                return turnsEndedText(result);
            case "no-turns":
                return `No turns run in ${result.title}: nothing to end, and the scene goes on. To start turns, give who takes them, in order. In the scene: ${result.inScene}.`;
            case "next":
                return `${turnText(result, true)}${noTurnText(result.noTurn)}${turnsMark(result)}${actingText(result.acting)}${endedText(result.ended)}`;

            // The player read the told already: "go on in your messages" had a master tell a surrender twice (T-564).
            case "told-after":
                return `No turns run in ${result.title}, so no turn passed: the player has already read what you told, as your words: tell none of it again, and go on from where it ends; `
                    + "if the fight is over, close the scene once its question is settled, or go on with it as another kind, with scene now and type.";

            case "now": {
                const shows = result.now === undefined ? "" : `: the player's dashboard now shows "${result.now}"`;
                const type = result.type === undefined ? "" : ` It goes on as a ${result.type} scene.`;
                return `${result.title}, with ${result.members.length === 0 ? "no one" : result.members.join(", ")}${shows}.${type} `
                    + "If the story has cut to another place or time, close this scene and open the next; a fight breaking out here stays in it, with turns by `scene order`.";
            }

            case "use":
                return result.line;
            case "hostile":
            case "calm":
                return markedText(result);

            default:
                return closedText(result);
        }
    },
});

/** What the actions on an open scene do, but its close and the pass of a turn. */
function changeScene(root: string, world: World, input: SceneInput, context: Context, current: Scene): SceneResult
{
    switch (input.action) {
        case "now":
            return tellNow(root, input, context, current);
        case "add":
            return addTo(root, world, input, context, current);
        case "leave":
            return withActing(root, context, current, leave(root, world, input.who ?? [], context, current));
        case "hostile":
        case "calm":
            return markHostile(root, input.who ?? [], input.action === "hostile", context, current);
        case "order":
            return atTable(context, withActing(root, context, current, withUnmarked(world, current, setOrder(root, world, input.order ?? [], context, current))));
        default:
            return useOfTurn(root, world, input, context, current);
    }
}

/** Lists as lists: one text is a list of one, or of its links when it gives them separated by commas; an empty text, list or object counts as left out (SCN-8). */
function asLists(given: GivenInput): SceneInput
{
    const items = (texts: string[]): string[] => texts.flatMap((text) => linkListItems(text) ?? [text]);

    const list = <Value extends object>(value: string | Value | undefined): Value | string[] | undefined => {
        if (isEmptyField(value) || (typeof value === "object" && Object.keys(value as object).length === 0)) {
            return undefined;
        }

        return typeof value === "string" ? items([value]) : Array.isArray(value) ? items(value) : value;
    };

    return { ...given, with: list(given.with), creatures: list(given.creatures), who: list(given.who), order: list(given.order), seen: list(given.seen) };
}

function checkParameters(input: SceneInput): void
{
    const allowed = actionParameters[input.action];

    const given = (name: string): boolean => {
        const value = input[name as keyof SceneInput];
        return !isEmptyField(value) && !(Array.isArray(value) && value.length === 0) && !(typeof value === "object" && Object.keys(value).length === 0);
    };

    const extra = Object.keys(input).filter((name) => name !== "action" && given(name) && !allowed.includes(name));

    if (extra.length > 0) {
        throw new Error(`scene ${input.action} does not take ${extra.join(", ")}: it takes ${allowed.length === 0 ? "nothing else" : allowed.join(", ")}.`);
    }
}

/** The line of what is happening now, which the player's dashboard shows (SCN-11): a public line of the log, out of the diary. */
function tellNow(root: string, input: SceneInput, context: Context, current: Scene): SceneResult
{
    const now = input.now?.trim() ?? "";
    const type = input.type as (typeof sceneTypes)[number] | undefined;

    if (now === "" && type === undefined) {
        throw new Error('Give now: what is happening, in one line as the player sees it, such as "The bandits overturn the tables"; or type, what the scene goes on as.');
    }

    if (type !== undefined && type !== current.type) {
        // The scene goes on as another kind, as a fight over that goes on as talk (SCN-11): the page follows its type.
        updateScene(root, [[["type"], type]]);
        appendLogEntry(root, newDatedLogEntry(root, context, "scene-changed", "hidden", { title: current.title, type }));
    }

    if (now !== "") {
        updateScene(root, [[["now"], now]]);
        appendLogEntry(root, newDatedLogEntry(root, context, "scene-now", "public", { title: current.title, now }));
    }

    return { action: "now", title: current.title, ...(now === "" ? {} : { now }), ...(type === undefined ? {} : { type }), members: sceneMembers(current) };
}

/**
 * Marks who attacks the party, or takes the mark off (D-415), in a scene of any type, as a fight breaks out in it (D-593); only who is in the scene. The player's
 * dashboard shows it, so that a token changes only when the master says so.
 */
function markHostile(root: string, who: string[], hostile: boolean, context: Context, current: Scene): SceneResult
{
    if (who.length === 0) {
        throw new Error(`Give who ${hostile ? "attacks the party" : "stops attacking"}, such as who "Annegato 2".`);
    }

    const members = sceneMembers(current);
    const marked = [...new Set(who.map((name) => memberNamed(members, name)))];
    const before = current.hostile ?? [];
    const now = hostile ? [...before, ...marked.filter((name) => !before.includes(name))] : before.filter((name) => !marked.includes(name));
    updateScene(root, [[["hostile"], now.length === 0 ? undefined : now]]);
    appendLogEntry(root, newDatedLogEntry(root, context, "scene-changed", "hidden", { title: current.title, [hostile ? "hostile" : "calm"]: marked }));
    const turns = (current.order ?? []).length > 0;
    const map = hostile && before.length === 0 ? fightMapNote(root, context, current, members) : undefined;
    const result = { action: hostile ? "hostile" as const : "calm" as const, title: current.title, marked, hostile: now, ...(map === undefined ? {} : { map }) };

    // The last foe calmed with turns on, as by surrender, flight or a parley: the fight is over, and its turns end as when the last foe leaves (SCN-6).
    if (!hostile && turns && before.length > 0 && now.length === 0) {
        const world = campaignWorld(root, context);
        const unmarked = unmarkedFighters(world, current, current.order ?? [], before);
        return { ...result, fightOver: true, ended: endFight(root, world, context), ...(unmarked.length === 0 ? {} : { unmarked }) };
    }

    return { ...result, ...(turns ? { turns: true as const } : {}) };
}

/** As a fight breaks out without turns: who stands on no square of the place's map, or the map to draw where it has none (D-606, GRD-3). */
function fightMapNote(root: string, context: Context, current: Scene, members: string[]): string | undefined
{
    const world = campaignWorld(root, context);
    const place = scenePlace(world, current);
    return offMapNote(world, place, current, members) ?? noMapNote(world, place, campaignSystem(root, context));
}

// As turns start: how the fight ends, the scene open (D-593, T-319); never as leave to skip the foes still to act in a round (T-564).
const fightEndText = "When the fight ends, with no foe left to act in the round, end its turns with `scene order` naming no one: the scene goes on; close it only when the story moves to another place or time.";

// Who takes a turn, said when some in the scene have none (SCN-6).
/** Who of the scene has no turn, and who should: " No turn: Il Corvo. Who has a will…" (T-502). */
function noTurnText(noTurn: string[]): string
{
    return noTurn.length === 0 ? "" : ` No turn: ${noTurn.join(", ")}. ${whoTakesTurns}`;
}

const whoTakesTurns = "Who has a will at stake, a companion, an ally or someone with an aim of their own, takes a turn; only who just watches stays out.";

/**
 * Who of an order is outside the party and not marked hostile while someone is: the turns end by themselves once the last hostile is calmed or gone, and in
 * a playtest the guards with their guns up were never marked, so the fight ended under them (T-515).
 */
function unmarkedFighters(world: World, current: Scene, order: string[], hostile: string[]): string[]
{
    if (hostile.length === 0) {
        return [];
    }

    return order.filter((name) => {
        const page = name in current.copies ? undefined : findPage(world, name);
        return sameName(hostile, name) === undefined && (page === undefined || !isInParty(page));
    });
}

/** An order with those outside the party it leaves unmarked, as hostile ones remain to end the fight by. */
function withUnmarked(world: World, current: Scene, result: SceneResult): SceneResult
{
    if (result.action !== "order") {
        return result;
    }

    const unmarked = unmarkedFighters(world, current, result.order, current.hostile ?? []);
    return unmarked.length === 0 ? result : { ...result, unmarked };
}

/** " Not marked hostile: Desi, Mirko. …": the turns end once no one is hostile. */
function unmarkedText(unmarked: string[] | undefined): string
{
    return unmarked === undefined
        ? ""
        : ` Not marked hostile: ${unmarked.join(", ")}. The turns end by themselves once no one is hostile: mark with scene hostile whoever of them attacks the party.`;
}

// The last foe gone or calmed, the turns ended by themselves: what the scene is now (SCN-5, SCN-6, T-502).
const fightOverText = "No one is hostile now: the fight is over, and its turns ended. Close the scene once its question is settled, "
    + "or go on with it as another kind, with scene now and type, such as type social.";

// With turns on and someone still hostile marked calm: the turns go on until the last foe is gone or calmed.
const restartText = " If the fight breaks out again, mark who attacks with scene hostile and set the turns with scene order.";

/** "Marked hostile: Annegato 1. Hostile now: Annegato 1, Annegato 2." (D-415); the last calmed with turns on, the fight over and its turns ended (SCN-6). */
function markedText(result: { action: "hostile" | "calm"; marked: string[]; hostile: string[]; turns?: true; map?: string; fightOver?: true; ended?: string[]; unmarked?: string[]; }): string
{
    const restart = result.unmarked === undefined
        ? restartText
        : ` ${result.unmarked.join(", ")} had turns and ${result.unmarked.length === 1 ? "is" : "are"} not marked hostile: `
            + "if they still fight, mark them with scene hostile and set the turns again with scene order.";
    const now = result.fightOver === true ? `${fightOverText}${restart}` : result.hostile.length === 0 ? "No one is hostile now." : `Hostile now: ${result.hostile.join(", ")}.`;
    const map = result.map === undefined ? "" : ` ${result.map}`;
    return `${result.action === "hostile" ? "Marked hostile" : "Calm"}: ${result.marked.join(", ")}. ${now}${map}${endedText(result.ended ?? [])}`;
}

/** Copies that entered with no words of their own, shown by their creature's (VIEW-4): how to give them theirs. */
function seenAsText(seenAs: { copies: string[]; creature: string; words: string; } | undefined): string
{
    return seenAs === undefined
        ? ""
        : `${seenAs.copies.join(", ")} show as "${seenAs.words}", as ${seenAs.creature} does: give ${seenAs.copies.length === 1 ? "it" : "each"} words of ${seenAs.copies.length === 1 ? "its" : "their"} own with scene add seen ${
            seenAs.copies[0]
        }=<what the character sees>.`;
}

/** "Turns ended in Cena da Bertoldo: the scene goes on. Still hostile: Brigante 1, until calm takes the mark off." (D-593). */
function turnsEndedText(result: { title: string; hostile: string[]; ended: string[]; unacted?: Unacted; }): string
{
    const hostile = result.hostile.length === 0 ? "" : ` Still hostile: ${result.hostile.join(", ")}, until calm takes the mark off.`;
    return `Turns ended in ${result.title}: the scene goes on, until its question is settled or the story cuts to another place or time.${hostile}${unactedText(result.unacted)}${endedText(result.ended)}`;
}

/** "\nMoved into Ossario: Ennio, Lena.", with what that set off, or nothing when no one moved (CON-6). */
function broughtText(result: Brought, place: string | undefined): string
{
    const moved = result.moved.length === 0 ? [] : [`Moved into ${place ?? "the scene's place"}: ${result.moved.join(", ")}.`];
    return [...moved, ...result.notes].map((line) => `\n${line}`).join("");
}

function actingText(acting: string | undefined): string
{
    return acting === undefined ? "" : `\n${acting}`;
}

/** "\nEnded: Spaventato on Annegato 2.", or nothing when no effect ended. */
function endedText(ended: string[]): string
{
    return ended.length === 0 ? "" : `\nEnded: ${ended.join(" · ")}.`;
}

/**
 * The turn that ends, told in the call that ends it (SCN-12): at the table required, refused with too few words of story, then handed to the page before the
 * turn passes, so that its line names whose turn it was and the view it keeps is the one it left, and shown at once when it has; on the command line, with
 * no page, not asked.
 */
function toldTurn(context: Context, world: World, current: Scene, told: string | undefined, pass: () => SceneResult): SceneResult
{
    const atTable = context.chat?.atTable === true;

    // The turns ended a moment ago, as the last foe fled: what the master told of it still reaches the player, and no turn passes (SCN-12).
    if (atTable && current.order === undefined && storyWords(told ?? "") >= leastStoryWords) {
        refuseSeenNamed(world, current, told);
        context.page?.askTold?.(told ?? "");
        return { action: "told-after", title: current.title };
    }

    if (!atTable || current.order === undefined || current.turn === undefined) {
        return pass();
    }

    if (storyWords(told ?? "") < leastStoryWords) {
        const players = isPlayerTurn(world, current.turn);
        const what = players ? `what ${current.turn}'s action did, after any dice, as they live it, never their words again` : `${current.turn}'s turn, what they do and how it ends, as ${playerName(world)} sees and hears it`;
        throw new Error(
            `Not passed: scene next takes told, the turn that ends told to the player: ${what}, whole, as a great game master tells it. `
                + "The player reads told and nothing of your thinking. Call scene next again with it.",
        );
    }

    // Who the player knows only by sight is told so, never by name (D-657, T-533); a turn that cannot pass shows nothing of told (T-565).
    refuseSeenNamed(world, current, told);
    turnAfter(world, current);
    const show = context.page?.turnTold?.(told ?? "");
    const passed = pass();
    show?.();
    return passed;
}

/** Who the player knows only by what the character sees of them, as the page shows them (D-416): the story calls them so too, until they are revealed (D-657). */
function seenText(seen: Record<string, string> | undefined): string | undefined
{
    return seen === undefined
        ? undefined
        : `Seen: ${Object.entries(seen).map(([name, said]) => `${name} as ${said}`).join(", ")}. The story calls them so, never by name, until the character learns it and you reveal them.`;
}

/** A note on a line of its own, or nothing. */
function lineOf(note: string | undefined): string
{
    return note === undefined ? "" : `\n${note}`;
}

/** At the table, a new order or a turn that passes reminds the master the page writes whose turn it was above each told (D-586, SCN-12). */
function atTable(context: Context, result: SceneResult): SceneResult
{
    return context.chat?.atTable === true && (result.action === "order" || result.action === "next") ? { ...result, atTable: true } : result;
}

/** The line on the turns' mark, on a line of its own, for a result handed it at the table. */
function turnsMark(result: { atTable?: true; }): string
{
    return result.atTable === true ? `\n${turnsMarkNote()}` : "";
}
