// What the master does in their turn, as the player sees it: in words, held long enough to be read, and as the motion of the master's die.
import type { MasterShown } from "../data.ts";
import { writing } from "../kind.ts";
import { t } from "../text.ts";

/** What the master is doing in their turn, as the player sees it: asking them something, which they answer on the page; rolling the dice; or answering. */
export type TurnDoing = "asks" | "rolls" | "answers";

/**
 * What the master is doing in their turn: asking, while a question of theirs waits (`waiting`) or the command they use now is `ask`; rolling, with `roll`;
 * with any other command, and none, answering. A command is told by its own name, whatever a host puts before it. Nothing out of a turn.
 */
export function turnDoing(chat: MasterShown["chat"], waiting = false): TurnDoing | undefined
{
    if (chat?.state !== "turn") {
        return undefined;
    }

    const command = chat.tool?.toLowerCase().split(/__|[.:/\s]/).at(-1);
    return waiting || command === "ask" ? "asks" : command === "roll" ? "rolls" : "answers";
}

/**
 * What the master does in their turn, in the player's words: a line for each work of theirs, by the command or the kind of tool, never a name of the
 * story nor of a command; with none, thinking until they wrote in the turn, then answering. A table that does not say whether they wrote, as an older
 * one, says answering. Nothing out of a turn.
 */
export function turnWords(chat: MasterShown["chat"], waiting = false): string | undefined
{
    const doing = turnDoing(chat, waiting);

    if (doing === undefined || chat === undefined) {
        return undefined;
    }

    if (doing !== "answers") {
        // While an adventure is written nothing is rolled: the co-author only waits for the author's choice (D-632).
        if (writing()) {
            return t("The co-author is waiting for your answer…");
        }

        return doing === "asks" ? t("The master is waiting for your answer…") : t("The master is rolling the dice…");
    }

    // The co-author of a campaign for writing works with no game to tell of: its words alone, whatever the tool (AUT-6).
    if (writing()) {
        return chat.tool !== undefined ? (draws(chat) ? t("The co-author is drawing…") : t("The co-author is at work…")) : chat.writes === false ? t("The co-author is thinking…") : t("The co-author is answering…");
    }

    return toolWords(chat) ?? (chat.writes === false ? t("The master is thinking…") : t("The master is answering…"));
}

/** How the master's die moves in their turn, by what they do: thinking, reading, taking notes, moving the story, rolling, writing, drawing, waiting for the player. */
export type TurnMotion = "think" | "read" | "note" | "story" | "roll" | "write" | "draw" | "wait";

/** How the master's die moves now, by the same signs as their words: the tool's command or kind, then whether they wrote. Nothing out of a turn. */
export function turnMotion(chat: MasterShown["chat"], waiting = false): TurnMotion | undefined
{
    const doing = turnDoing(chat, waiting);

    if (doing === undefined || chat === undefined) {
        return undefined;
    }

    if (doing !== "answers") {
        return doing === "asks" ? "wait" : "roll";
    }

    if (chat.tool === undefined) {
        return chat.writes === false ? "think" : "write";
    }

    if (chat.toolKind !== undefined && chat.toolKind !== "rpg") {
        return chat.toolKind === "read" || chat.toolKind === "web" || chat.toolKind === "fetch" ? "read" : chat.toolKind === "image" ? "draw" : "think";
    }

    const command = commandOf(chat.tool);
    return Object.hasOwn(commandMotions, command) ? commandMotions[command]! : "think";
}

/** Whether the tool the master uses now makes a picture: the game's command, or a tool of the host's that draws. */
function draws(chat: NonNullable<MasterShown["chat"]>): boolean
{
    return chat.tool !== undefined && (chat.toolKind !== undefined && chat.toolKind !== "rpg" ? chat.toolKind === "image" : commandOf(chat.tool) === "image");
}

/** A command of the game by the tool's name, as a host names it with its server's prefix. */
function commandOf(tool: string): string
{
    return tool.toLowerCase().split(/__|[.:/\s]/).at(-1) ?? "";
}

// The die's motion of each command of the game; one not here, as setting the table up, is the master thinking.
const commandMotions: Record<string, TurnMotion> = {
    status: "read",
    show: "read",
    find: "read",
    view: "read",
    chats: "read",
    rules: "read",
    instructions: "read",
    inbox: "read",
    import: "read",
    write: "note",
    rename: "note",
    move: "note",
    trade: "note",
    change: "note",
    effect: "note",
    mood: "note",
    thoughts: "note",
    book: "note",
    save: "note",
    validate: "note",
    config: "note",
    scene: "story",
    advance: "story",
    travel: "story",
    route: "story",
    mode: "story",
    reveal: "story",
    choices: "story",
    image: "draw",
};

/**
 * Whether the chat's line says the master draws, as a picture asked from the page is being drawn (`drawing`, none otherwise): in the turn that answers the
 * request whatever they do there, but wait for the player, and after it, as a line of its own, until it comes; not in another turn, nor in a chat ended or
 * being renewed.
 */
export function drawsNow(chat: MasterShown["chat"], waiting: boolean, drawing: { answering: boolean; } | undefined): boolean
{
    if (drawing === undefined || chat === undefined || chat.state === "ended" || chat.renewing === true || waiting) {
        return false;
    }

    return chat.state !== "turn" || drawing.answering;
}

/** How long a line of what the master does stands at least before the next takes its place, in milliseconds: never a flicker. */
export const turnLineHold = 1500;

/** A line of what the master does, as the chat shows it, and since when. */
export interface HeldLine
{
    words: string;
    since: number;
}

/**
 * The line the chat shows now of what the master does, given the one it shows and the one wanted at `now`: the wanted one once the shown has stood its
 * time, the last wanted only, the ones between never seen; until then the shown, with `again`, in how many milliseconds to look once more. None at once
 * when nothing is wanted, as the turn ends.
 */
export function heldLine(shown: HeldLine | undefined, wanted: string | undefined, now: number): { line: HeldLine | undefined; again?: number; }
{
    if (wanted === undefined) {
        return { line: undefined };
    }

    if (shown === undefined || shown.words === wanted) {
        return { line: shown ?? { words: wanted, since: now } };
    }

    const left = shown.since + turnLineHold - now;
    return left <= 0 ? { line: { words: wanted, since: now } } : { line: shown, again: left };
}

// The words of each command of the game, by its name; scene's by its action.
const commandWords: Record<string, () => string> = {
    status: () => t("The master is taking stock…"),
    show: () => t("The master is going over the notes…"),
    find: () => t("The master is going over the notes…"),
    view: () => t("The master is looking at what you know…"),
    chats: () => t("The master is thinking back on what you said to each other…"),
    rules: () => t("The master is checking the rules…"),
    write: () => t("The master is updating the sheets…"),
    rename: () => t("The master is finding a name…"),
    move: () => t("The master is putting things in their place…"),
    trade: () => t("The master is working out the deal…"),
    change: () => t("The master is keeping the accounts…"),
    effect: () => t("The master is marking the effects…"),
    reveal: () => t("The master is showing you something…"),
    // What the master thinks of the people is never told, not even that they weigh it: as the sheets.
    mood: () => t("The master is updating the sheets…"),
    thoughts: () => t("The master is taking notes…"),
    choices: () => t("The master is preparing some choices for you…"),
    advance: () => t("The master is letting time pass…"),
    travel: () => t("The master is charting the journey…"),
    route: () => t("The master is studying the road…"),
    book: () => t("The master is writing a chapter of the Journal…"),
    save: () => t("The master is saving the game…"),
    image: () => t("The master is drawing…"),
    validate: () => t("The master is putting the papers in order…"),
    config: () => t("The master is adjusting the table…"),
    mode: () => t("The master is opening a new stage…"),
    instructions: () => t("The master is going over the craft…"),
    inbox: () => t("The master is opening what you sent…"),
    import: () => t("The master is reading your document…"),
    package: () => t("The master is sorting out their toolbox…"),
    translate: () => t("The master is translating the page…"),
    init: () => t("The master is setting up the table…"),
    install: () => t("The master is setting up the table…"),
};

// The words of a tool that is no command of the game, by its kind.
const kindWords: Record<string, () => string> = {
    read: () => t("The master is going over the notes…"),
    web: () => t("The master is searching the web…"),
    fetch: () => t("The master is searching the web…"),
    agent: () => t("The master is giving voice to a character…"),
    image: () => t("The master is drawing…"),
};

/** The words of the tool the master uses now, or of the character who speaks for themselves (D-681); none without one. A command or a tool not known is the master at work. */
function toolWords(chat: NonNullable<MasterShown["chat"]>): string | undefined
{
    if (chat.speaks !== undefined) {
        return chat.speaks.name === undefined ? t("Someone is answering…") : t("{name} is answering…", { name: chat.speaks.name });
    }

    if (chat.tool === undefined) {
        return undefined;
    }

    // An older table names the tool alone: a command of the game, by its name.
    if (chat.toolKind !== undefined && chat.toolKind !== "rpg") {
        return (kindWords[chat.toolKind] ?? atWork)();
    }

    const command = chat.tool.toLowerCase().split(/__|[.:/\s]/).at(-1) ?? "";

    if (command === "scene") {
        return chat.action === "open" ? t("The master is setting the scene…") : chat.action === "close" ? t("The master is closing the scene…") : t("The master is moving the scene along…");
    }

    return (Object.hasOwn(commandWords, command) ? commandWords[command] : atWork)();
}

function atWork(): string
{
    return t("The master is at work…");
}
