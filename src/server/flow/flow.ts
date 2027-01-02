// The flow of the table's chats with the master as the campaign keeps it: a file a chat in sessions/table-chats, named by when the chat was opened, one message
// a line as JSON, written once each is complete, and a line where each turn of the master's ended; read back when the chat is taken up again. Each line is
// appended whole, so that a table cut short leaves at most a last line that does not read.
import { join } from "node:path";
import { sessionsFolderName } from "../../campaign/index.ts";
import type { TableChatKept } from "../../core/context.ts";
import { isObject } from "../../core/objects.ts";
import { FileStore } from "../../core/store.ts";
import type { LineMark, MarkedClock, MarkedTurns, ModelMark, PageMessage, StoryMarks, Voiced } from "../dashboard/index.ts";

/** The folder of the campaign's `sessions/` where the table keeps its chats. */
export const flowFolderName = "table-chats";

const flowExtension = ".jsonl";
const senders = ["player", "master", "table", "asked", "roll"];
const questionStates = ["waiting", "answered", "left"];

/** The line that says a turn of the master's ended, which a chat cut short by its table's end lacks. */
export const turnEnded = { turn: "ended" } as const;

/** A line of a chat's file: a message as it is now, the end of a turn, or the session of the host's app the chat is held in, once the host says it. */
export type FlowLine = PageMessage | typeof turnEnded | { session: string; };

/** A chat's file read back: its last messages; the questions it left waiting, now left; whether its table ended in the middle of it; whether it ends torn. */
export interface FlowRead
{
    messages: PageMessage[];
    left: PageMessage[];
    cutShort: boolean;
    torn: boolean;
}

/** A name for the file of a chat opened at `time`, which no file of the campaign's table chats has yet: `2026-11-25 21-04-17.jsonl`. */
export function newFlowName(root: string, time: number): string
{
    const stamp = new Date(time).toISOString().slice(0, 19).replace("T", " ").replaceAll(":", "-");
    const store = new FileStore();
    let name = `${stamp}${flowExtension}`;

    for (let count = 2; store.exists(flowPath(root, name)); count++) {
        name = `${stamp} ${count}${flowExtension}`;
    }

    return name;
}

/** Whether `name` may be the name of a chat's file: a plain file name of ours, never a path. */
export function isFlowName(name: unknown): name is string
{
    return typeof name === "string" && name.endsWith(flowExtension) && name.length <= 100 && !/[\\/:\u0000-\u001f]/.test(name) && !name.startsWith(".");
}

/** Whether the campaign keeps the file of the chat named `name`. */
export function hasFlow(root: string, name: string): boolean
{
    return new FileStore().exists(flowPath(root, name));
}

/**
 * Adds lines, messages as they are now or the end of a turn, at the end of the chat's file in one write, when they were `at`; after a torn last line where
 * `mend`, on a line of their own; a line that holds its own `at`, as words begun before they were complete, keeps it. What fails is thrown, for the caller to tell.
 */
export function writeFlow(root: string, name: string, lines: (FlowLine & { at?: string; })[], at: number, mend = false): void
{
    const store = new FileStore();
    const when = new Date(at).toISOString();
    store.makeFolder(join(root, sessionsFolderName, flowFolderName));
    store.append(flowPath(root, name), `${mend ? "\n" : ""}${lines.map((line) => `${JSON.stringify({ at: when, ...line })}\n`).join("")}`);
}

/**
 * A chat's file read back: the messages in order, each in the last state written, the last `most` of them; a line that does not read is left out, and a file
 * that does not read gives none. A question still waiting was left: whoever asked it is gone with its table. The chat was cut short where a question was left
 * so, or where the player's last words have no end of a turn after them.
 */
export function readFlow(root: string, name: string, most: number): FlowRead
{
    let text: string;

    try {
        text = new FileStore().text(flowPath(root, name)) ?? "";
    } catch {
        return { messages: [], left: [], cutShort: false, torn: false };
    }

    const read = new Map<number, PageMessage>();
    let lastSaid = -1;
    let lastTurnEnd = -1;

    text.split("\n").forEach((line, index) => {
        if (isTurnEnd(line)) {
            lastTurnEnd = index;
            return;
        }

        const message = flowMessage(line);

        if (message !== undefined) {
            read.set(message.id, message);
            lastSaid = message.from === "player" ? index : lastSaid;
        }
    });

    // By id, as the chat made them: the master's words of a turn are written once complete, after what came while they wrote.
    // A master's message left with no word, as one a fight's turn told said again (SCN-12), is no message.
    const all = [...read.values()].filter((message) => message.from !== "master" || /[\p{L}\p{N}]/u.test(message.text)).sort((one, other) => one.id - other.id);
    const left = all.filter((message) => message.from === "asked" && message.state === "waiting").map((message) => ({ ...message, state: "left" as const }));
    const messages = all.map((message) => left.find((question) => question.id === message.id) ?? message).slice(-most);
    return { messages, left, cutShort: left.length > 0 || lastSaid > lastTurnEnd, torn: text !== "" && !text.endsWith("\n") };
}

/** A message as the page gets it: never what the campaign alone keeps of it, as who a stranger who speaks is and what someone did not hear (D-681). */
export function forPage<Message extends PageMessage>(message: Message): Message
{
    if (!("voice" in message) && !("unheard" in message)) {
        return { ...message };
    }

    const { voice, unheard: _, ...rest } = message as Message & { voice?: Voiced; unheard?: unknown; };
    return { ...rest, ...(voice === undefined ? {} : { voice: voice.shown === undefined ? {} : { shown: voice.shown } }) } as Message;
}

/** The messages of the campaign's chats since `from`, in milliseconds, in order, each with its chat's file and when it was written: across the chats one story goes on in. */
export function flowsSince(root: string, from: number): { flow: string; at: number; message: PageMessage; }[]
{
    const names = new FileStore().entries(join(root, sessionsFolderName, flowFolderName)).filter((entry) => !entry.isFolder && isFlowName(entry.name)).map((entry) => entry.name).sort();
    // A chat's file is named by when the chat was opened: the last one opened before, and those after it.
    const first = names.findLastIndex((name) => openedAt(name) <= from);
    return names.slice(Math.max(0, first)).flatMap((flow) => {
        const times = flowTimes(root, flow);
        return readFlow(root, flow, Number.MAX_SAFE_INTEGER).messages.flatMap((message) => {
            const at = Date.parse(times.get(message.id) ?? "");
            return at >= from ? [{ flow, at, message }] : [];
        });
    });
}

/** When the chat of a file was opened, as its name says; never for a name of another shape. */
function openedAt(name: string): number
{
    const [, day, hours, minutes, seconds] = /^(\d{4}-\d{2}-\d{2}) (\d{2})-(\d{2})-(\d{2})/.exec(name) ?? [];
    return day === undefined ? Infinity : Date.parse(`${day}T${hours}:${minutes}:${seconds}Z`);
}

/** When each message of a chat's file was first written, by its id, ISO 8601: what the Journal tells a load undid by (D-652). */
export function flowTimes(root: string, name: string): Map<number, string>
{
    const times = new Map<number, string>();

    for (const line of (new FileStore().text(flowPath(root, name)) ?? "").split("\n")) {
        try {
            const parsed: unknown = JSON.parse(line);

            if (isObject(parsed) && Number.isSafeInteger(parsed.id) && typeof parsed.at === "string" && !times.has(parsed.id as number)) {
                times.set(parsed.id as number, parsed.at);
            }
        } catch {
            // A line that does not read, as a torn last one, says no time.
        }
    }

    return times;
}

/** The campaign's chats at the table, the player's words and the story's alone, each passage of a character's with whose it is. */
export function tableChats(root: string): TableChatKept[]
{
    return new FileStore().entries(join(root, sessionsFolderName, flowFolderName)).filter((entry) => !entry.isFolder && isFlowName(entry.name)).map(({ name }) => {
        const times = flowTimes(root, name);
        const messages = readFlow(root, name, Number.MAX_SAFE_INTEGER).messages.flatMap((message) => {
            const who = message.from;
            return (who === "player" || (who === "master" && message.work !== true)) && message.text.trim() !== "" ? [{ who, at: times.get(message.id) ?? "", text: voicedText(message) }] : [];
        });
        return { host: "table", id: name.slice(0, -flowExtension.length), messages, sessions: flowSessions(root, name) };
    });
}

/** A message's text as the master reads it back: with who wrote it, where it is a character's own (D-681). */
export function voicedText(message: { text: string; voice?: Voiced; }): string
{
    return message.voice?.page === undefined ? message.text : `(${message.voice.page}, in their own words) ${message.text}`;
}

/** The sessions of the host's apps a chat was held in, as their copies of it are named: what tells a copy of the same chat (D-652). */
export function flowSessions(root: string, name: string): string[]
{
    const sessions = new Set<string>();

    for (const line of (new FileStore().text(flowPath(root, name)) ?? "").split("\n")) {
        try {
            const parsed: unknown = JSON.parse(line);

            if (isObject(parsed) && typeof parsed.session === "string" && parsed.id === undefined) {
                sessions.add(parsed.session);
            }
        } catch {
            // A line that does not read says no session.
        }
    }

    return [...sessions];
}

function flowPath(root: string, name: string): string
{
    return join(root, sessionsFolderName, flowFolderName, name);
}

function isTurnEnd(line: string): boolean
{
    try {
        const parsed: unknown = JSON.parse(line);
        return isObject(parsed) && parsed.turn === turnEnded.turn && parsed.id === undefined;
    } catch {
        return false;
    }
}

/** A line of a chat's file as a message, or undefined where it is none. */
function flowMessage(line: string): PageMessage | undefined
{
    let parsed: unknown;

    try {
        parsed = JSON.parse(line);
    } catch {
        return undefined;
    }

    if (!isObject(parsed) || !Number.isSafeInteger(parsed.id) || (parsed.id as number) < 1 || !senders.includes(parsed.from as string) || typeof parsed.text !== "string") {
        return undefined;
    }

    const { id, from, text } = parsed as { id: number; from: PageMessage["from"]; text: string; };

    if (from === "asked") {
        const { title, options, state, answer } = parsed;
        const valid = optionalText(title) && Array.isArray(options) && options.every((option) => typeof option === "string") && questionStates.includes(state as string)
            && optionalText(answer);
        return valid
            ? {
                id,
                from,
                text,
                ...(title === undefined ? {} : { title: title as string }),
                options: options as string[],
                state: state as "waiting" | "answered" | "left",
                ...(answer === undefined ? {} : { answer: answer as string }),
            }
            : undefined;
    }

    if (from === "roll") {
        const roll = parsed.roll;
        return isObject(roll) && typeof roll.id === "string" && typeof roll.at === "string" ? { id, from, text, roll: roll as unknown as Extract<PageMessage, { from: "roll"; }>["roll"] } : undefined;
    }

    if (from === "master") {
        const marks = keptMarks(parsed.marks);
        const voice = keptVoice(parsed.voice);
        // The master's work between calls (T-511); a character's own words (D-681).
        return { id, from, text, ...(marks === undefined ? {} : { marks }), ...(parsed.work === true ? { work: true as const } : {}), ...(voice === undefined ? {} : { voice }), ...keptUnheard(parsed.unheard) };
    }

    if (from === "player") {
        const files = parsed.files;
        const kept = Array.isArray(files) && files.length > 0 && files.every((file) => typeof file === "string") ? { files: [...files] as string[] } : {};
        // Who of the player characters said them, where more than one plays (T-273).
        return { id, from, text, ...kept, ...(typeof parsed.speaker === "string" && parsed.speaker !== "" ? { speaker: parsed.speaker } : {}), ...keptUnheard(parsed.unheard) };
    }

    return from === "table" ? { id, from, text, ...lineMark(parsed) } : { id, from, text };
}

/** The character who wrote a passage of the story, as the file keeps them; none where it does not read. */
function keptVoice(value: unknown): Voiced | undefined
{
    return isObject(value) && typeof value.page === "string"
        ? { page: value.page, ...(typeof value.shown === "string" ? { shown: value.shown } : {}), ...(typeof value.keeps === "string" ? { keeps: value.keeps } : {}) }
        : undefined;
}

/** What of a message some characters did not hear, by their pages, as the file keeps it. */
function keptUnheard(value: unknown): { unheard?: Record<string, string[]>; }
{
    const entries = isObject(value) ? Object.entries(value).filter((entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every((one) => typeof one === "string")) : [];
    return entries.length === 0 ? {} : { unheard: Object.fromEntries(entries) };
}

/** The values a master's message keeps of its marks, as the file keeps them; none where it holds none, or they are not well formed. */
function keptMarks(value: unknown): StoryMarks | undefined
{
    if (!isObject(value)) {
        return undefined;
    }

    const { clocks, turns } = value;
    const clocksValid = clocks === undefined || (Array.isArray(clocks) && clocks.every(isMarkedClock));
    const turnsValid = turns === undefined || isMarkedTurns(turns);

    if (!clocksValid || !turnsValid || (clocks === undefined && turns === undefined)) {
        return undefined;
    }

    return {
        ...(clocks === undefined ? {} : { clocks: (clocks as MarkedClock[]).map(({ page, name, value, max }) => ({ page, name, value, max })) }),
        ...(turns === undefined ? {} : { turns: markedTurns(turns as MarkedTurns) }),
    };
}

function isMarkedClock(clock: unknown): boolean
{
    return isObject(clock) && typeof clock.page === "string" && typeof clock.name === "string" && Number.isSafeInteger(clock.value) && Number.isSafeInteger(clock.max)
        && (clock.max as number) >= 1;
}

function isMarkedTurns(turns: unknown): boolean
{
    return isObject(turns) && Array.isArray(turns.order) && turns.order.length > 0 && turns.order.every((name) => typeof name === "string") && typeof turns.turn === "string"
        && (turns.round === undefined || Number.isSafeInteger(turns.round));
}

function markedTurns({ order, turn, round }: MarkedTurns): MarkedTurns
{
    return { order: [...order], turn, ...(round === undefined ? {} : { round }) };
}

/**
 * The mark of a line of the table, as the file keeps it: a line about the master's model with its own fields; any other with its code and the code's values;
 * none where the line holds none, or one not well formed, and the page then says the line's own words.
 */
function lineMark(parsed: Record<string, unknown>): LineMark
{
    const { code, values } = parsed;

    if (code === "model" || code === "model-kept") {
        return modelMark(code, parsed);
    }

    if (typeof code !== "string" || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(code) || code.length > 60) {
        return {};
    }

    if (values === undefined) {
        return { code };
    }

    return isObject(values) && Object.values(values).every((value) => typeof value === "string") ? { code, values: { ...values } as Record<string, string> } : {};
}

function modelMark(code: "model" | "model-kept", parsed: Record<string, unknown>): ModelMark
{
    const { model, asked, effort, dropped } = parsed;
    const valid = typeof model === "string" && optionalText(asked) && optionalText(effort) && (dropped === undefined || dropped === true);
    return valid
        ? {
            code,
            model,
            ...(asked === undefined ? {} : { asked: asked as string }),
            ...(effort === undefined ? {} : { effort: effort as string }),
            ...(dropped === true ? { dropped } : {}),
        }
        : {};
}

function optionalText(value: unknown): boolean
{
    return value === undefined || typeof value === "string";
}
