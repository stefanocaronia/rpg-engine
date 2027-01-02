// The campaign's past chats for the Journal (D-652): the table's, as its files keep them, and the AI apps', as the campaign copies them as text. A chat the
// table opened in an app is in both: the app's copy goes where the table's file holds every word the master said in it, and lends that file its app's name.
import type { ServerResponse } from "node:http";
import { join } from "node:path";
import { requireCampaign, sessionsFolderName } from "../../campaign/index.ts";
import { type ChatMessage, undoneAt, type UndoneStretch } from "../../chats/index.ts";
import { campaignChats, undoneStretches } from "../../commands/shared/campaign/chats.ts";
import { hostIds, hosts } from "../../core/hosts.ts";
import { files, withFiles } from "../../core/store.ts";
import { flowFolderName, flowSessions, flowTimes, forPage, readFlow, unseenWords } from "../flow/index.ts";
import { sendJson } from "../page/index.ts";
import type { Served } from "./index.ts";
import type { PageMessage } from "./master.ts";

/**
 * A past chat as the Journal lists it: its key, when it began, ISO 8601, the app it was played in where known, whether the table opened it, and the first
 * words of the story the master told in it.
 */
export interface PastChat
{
    key: string;
    at: string;
    app?: string;
    table?: true;
    opening?: string;
}

/** A message of a past chat as the chat showed it, marked where a load undid it: it did not happen, as the master's chats says too. */
export type PastMessage = PageMessage & { undone?: true; };

/** `/api/past-chats`: the campaign's past chats, the newest first; with `chat`, the messages of the one with that key. */
export async function pastChatsNow(response: ServerResponse, served: Served, key: string | null): Promise<void>
{
    try {
        await served.session.ready();
        const answer = withFiles(served.session, () => {
            const root = requireCampaign(served.context.folder);
            const messages = key === null ? undefined : pastChat(root, key);
            return key === null
                ? { status: 200, body: { chats: pastChats(root) } }
                : messages === undefined
                ? { status: 404, body: { error: `The campaign keeps no chat ${key}: ask /api/past-chats for those it keeps.` } }
                : { status: 200, body: { messages } };
        });
        sendJson(response, answer.status, answer.body);
    } catch (error) {
        sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
    }
}

/** The campaign's past chats with any words of the player's or the master's, the newest first. */
export function pastChats(root: string): PastChat[]
{
    return keptChats(root).map(({ key, at, app, table, messages }) => {
        const opening = openingWords(messages);
        return { key, at, ...(app === undefined ? {} : { app }), ...(table ? { table: true as const } : {}), ...(opening === "" ? {} : { opening }) };
    });
}

/** The messages of the past chat with `key`, as the chat showed them; undefined where the campaign keeps no such chat. */
export function pastChat(root: string, key: string): PastMessage[] | undefined
{
    return keptChats(root).find((chat) => chat.key === key)?.messages;
}

// About how many characters of the story a chat's line in the list shows.
const openingLength = 140;

interface KeptChat
{
    key: string;
    at: string;
    app?: string;
    table: boolean;
    messages: PastMessage[];
    sessions: string[];
}

// How far apart the table's chat and its app's copy may begin, for a copy made before the table wrote the app's session in its file.
const sameStart = 2 * 60_000;

/**
 * The table's chats and the apps' copies, a chat the table held in an app once, as the table's, which keeps its questions and lines: the copy stays in the
 * campaign, should the table's file be lost. A copy is the table's chat by the app's session the table wrote; before it did, by beginning with the same
 * words within two minutes of it, or by all the master said.
 */
function keptChats(root: string): KeptChat[]
{
    const undone = undoneStretches(root);
    const table = tableChats(root, undone);
    const said = new Map(table.flatMap((chat) => chat.messages.flatMap((message) => (message.from === "master" ? [[plain(message.text), chat] as const] : []))));
    const sessions = new Map(table.flatMap((chat) => chat.sessions.map((session) => [session, chat] as const)));
    const apps = campaignChats(root).flatMap((kept): KeptChat[] => {
        const masters = kept.messages.filter((message) => message.who === "master").map((message) => plain(message.text));
        const first = kept.messages[0];
        const app = appName(kept.host);
        const held = sessions.get(kept.id)
            ?? table.find((chat) => sameOpening(chat, kept.messages))
            ?? (masters.length > 0 && masters.every((text) => said.has(text)) ? said.get(masters[0] ?? "") : undefined);

        if (held !== undefined) {
            held.app ??= app;
            return [];
        }

        return first === undefined
            ? []
            : [{ key: `${kept.host}:${kept.id}`, at: first.at, app, table: false, messages: appMessages(kept.messages, undone), sessions: [] }];
    });
    return [...table, ...apps].filter((chat) => chat.messages.some((message) => message.from === "player" || message.from === "master")).toSorted((one, other) => Date.parse(other.at) - Date.parse(one.at));
}

/** The table's chats, each by its file, from when it was opened as the file's name says it. */
function tableChats(root: string, undone: UndoneStretch[]): KeptChat[]
{
    const folder = join(root, sessionsFolderName, flowFolderName);
    return files().entries(folder).filter((entry) => !entry.isFolder && entry.name.endsWith(".jsonl")).map((entry) => {
        const stamp = /^(\d{4}-\d{2}-\d{2}) (\d{2})-(\d{2})-(\d{2})/.exec(entry.name);
        const at = stamp === null ? new Date(files().modified(join(folder, entry.name)) ?? 0).toISOString() : `${stamp[1]}T${stamp[2]}:${stamp[3]}:${stamp[4]}.000Z`;
        const times = flowTimes(root, entry.name);
        const messages = readFlow(root, entry.name, Number.MAX_SAFE_INTEGER).messages.map((message) => marked(forPage(message), times.get(message.id), undone));
        return { key: `table:${entry.name.slice(0, -".jsonl".length)}`, at, table: true, messages, sessions: flowSessions(root, entry.name) };
    });
}

/**
 * The messages of a copy an app made, as the chat showed them: the words the page sent the master unseen, which the copy keeps as the player's, never; the
 * table's line in their place where the chat had one.
 */
function appMessages(kept: ChatMessage[], undone: UndoneStretch[]): PastMessage[]
{
    const shown = kept.flatMap((message): { at: string; message: PageMessage; }[] => {
        const unseen = message.who === "player" ? unseenWords(message.text) : false;
        return unseen === false
            ? [{ at: message.at, message: { id: 0, from: message.who, text: message.text } }]
            : unseen === null
            ? []
            : [{ at: message.at, message: { id: 0, from: "table", text: "Asked from the dashboard.", ...unseen } }];
    });
    return shown.map(({ at, message }, index) => marked({ ...message, id: index + 1 }, at, undone));
}

/** Whether a copy an app made begins as the table's chat: within two minutes of it, with the player's same first words. */
function sameOpening(chat: KeptChat, kept: ChatMessage[]): boolean
{
    const begun = kept[0]?.at;
    const tableFirst = chat.messages.find((message) => message.from === "player");
    const appFirst = kept.find((message) => message.who === "player");
    return begun !== undefined && tableFirst !== undefined && appFirst !== undefined && Math.abs(Date.parse(begun) - Date.parse(chat.at)) <= sameStart
        && plain(tableFirst.text) === plain(appFirst.text);
}

/** A message marked undone where it was said in a stretch a load undid. */
function marked(message: PageMessage, at: string | undefined, undone: UndoneStretch[]): PastMessage
{
    return at !== undefined && undoneAt(at, undone) !== undefined ? { ...message, undone: true } : message;
}

/** An app by the name its chats are copied with, as claude-code: its own name, Claude Code. */
function appName(host: string): string
{
    return hostIds.map((id) => hosts[id].name).find((name) => name.toLowerCase().replaceAll(" ", "-") === host) ?? host;
}

/** The first words of the story the master told, without what they said out of the game, its brackets, nor the marks of its emphasis. */
function openingWords(messages: PastMessage[]): string
{
    const story = messages.flatMap((message) => (message.from === "master" && message.undone !== true ? [plain(message.text.replace(/\*?\[[^\]]*\]\*?/g, " ").replace(/[*_#>`]/g, ""))] : []));
    const words = story.find((text) => text !== "") ?? "";
    const cut = words.lastIndexOf(" ", openingLength);
    return words.length <= openingLength ? words : `${words.slice(0, cut > openingLength / 2 ? cut : openingLength)}…`;
}

/** A text as two copies of it compare: its words, whatever the spaces between them. */
function plain(text: string): string
{
    return text.replace(/\s+/g, " ").trim();
}
