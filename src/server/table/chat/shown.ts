// What the page shows of the chat: the hosts it offers, the last choice, the chat open and its messages.
import type { HostId } from "../../../core/hosts.ts";
import { programStamp } from "../../../helpers/index.ts";
import { hostsOffered, masterHosts } from "../../../master/index.ts";
import { forPage } from "../../flow/index.ts";
import { programOf } from "./open.ts";
import { chatIn, type ChatState, isOpen } from "./state.ts";
import type { ChatShown, OpenChat, Words } from "./types.ts";
import { mayBeWork } from "./work.ts";

// How long whether a host is on this computer stays known.
const foundFor = 5000;

/** What the page shows of the chat, as `TableChat.shown` says. */
export function shown(state: ChatState): ChatShown
{
    const { options, now, models, access } = state;

    if (state.found === undefined || now() - state.found.at >= foundFor) {
        state.found = { at: now(), hosts: programsFound(state) };
    }

    const known = state.found.hosts;
    // The models of the host whose chat is open are those known: its program is never started beside the chat's. Updated meanwhile, it is asked once the chat closes.
    const offered = hostsOffered((id) => known.has(id), state.driverOf, (id) => (chatIn(state, id) ? models.known(id) : models.models(id, known.get(id))));
    // Read once the hosts are offered, as asking their models may tell the table something changed.
    const { last, chat, waiting } = state;
    const held = heldWords(chat);
    const passed = passedSight(state, held);
    return {
        hosts: access === undefined ? offered : offered.map((host) => ({ ...host, ...access.access(host.id) })),
        ...(last === undefined
            ? {}
            : { last: { host: last.host, model: last.model, ...(last.effort === undefined ? {} : { effort: last.effort }), ...(last.window === undefined ? {} : { window: last.window }), resumable: last.session !== undefined } }),
        ...(chat === undefined ? {} : { chat: { ...chatShown(chat, state.cutShort), ...(isOpen(state) && waiting?.answer !== undefined ? { answers: true as const } : {}), ...speaking(state) } }),
        messages: state.messages.flatMap((message) => (message !== held?.message ? [forPage(message)] : held.before === "" ? [] : [{ ...forPage(message), text: held.before }])),
        ...(passed === undefined ? {} : { passed }),
        elsewhere: options.elsewhere(),
        ...(options.logFile === undefined ? {} : { log: options.logFile }),
    };
}

/** The character who is speaking for themselves now, as the player knows them (D-681). */
function speaking({ voices }: ChatState): { speaks?: { name?: string; }; }
{
    return voices.speaking === undefined ? {} : { speaks: voices.speaking.shown === undefined ? {} : { name: voices.speaking.shown } };
}

/** The hosts whose program is on this computer now, each with its file's stamp; empty for one that starts by a name alone. */
function programsFound(state: ChatState): Map<HostId, string>
{
    return new Map(
        masterHosts().flatMap((host) => {
            const program = programOf(state, host);
            return program === undefined ? [] : [[host, programStamp(program) ?? ""] as const];
        }),
    );
}

/**
 * The master's message in course whose last words may still be their work, and its text before them: those words wait until they are more than a note has, or
 * end, or a call says what they are, as the page would show what comes of a roll before the story tells it (T-618).
 */
function heldWords(chat: OpenChat | undefined): { message: Words; before: string; } | undefined
{
    const message = chat?.reply;
    const from = chat?.storyAt ?? 0;
    return message === undefined || !mayBeWork(message.text.slice(from)) ? undefined : { message, before: message.text.slice(0, from).trimEnd() };
}

/** The player's view as a turn passed that the master goes on to tell, not begun in what the page reads yet: it shows that, not what comes of the next. */
function passedSight({ chat, fightTurn }: ChatState, held: ReturnType<typeof heldWords>): ChatShown["passed"]
{
    if (chat?.state !== "turn") {
        return undefined;
    }

    return fightTurn.next ? fightTurn.sight : held?.before === "" && held.message.fightTurn === true ? held.message.sight : undefined;
}

function chatShown(chat: OpenChat, cutShort: boolean): NonNullable<ChatShown["chat"]>
{
    return {
        host: chat.host,
        model: chat.model,
        ...(chat.effort === undefined ? {} : { effort: chat.effort }),
        ...(chat.runs === undefined ? {} : { runs: chat.runs }),
        ...(chat.efforts === undefined ? {} : { efforts: [...chat.efforts] }),
        ...(cutShort ? { cutShort: true as const } : {}),
        // Taken up from the host's own chat, with nothing said in it yet: the page offers to ask the master where the story stands.
        ...(!cutShort && chat.resumed && !chat.said ? { takenUp: true as const } : {}),
        state: chat.state,
        ...(chat.why === undefined ? {} : { why: chat.why }),
        ...(chat.code === undefined ? {} : { code: chat.code }),
        ...(chat.values === undefined ? {} : { values: { ...chat.values } }),
        ...(chat.tool === undefined ? {} : { tool: chat.tool }),
        ...(chat.toolKind === undefined ? {} : { toolKind: chat.toolKind }),
        ...(chat.toolAction === undefined ? {} : { action: chat.toolAction }),
        // In a turn, whether the master wrote in it yet: the page says they think until they do.
        ...(chat.state === "turn" ? { writes: chat.spoke === true } : {}),
        // Its model changes between two turns, where its host's driver lets it.
        ...(chat.state !== "ended" && chat.master.setModel !== undefined ? { changes: true as const } : {}),
        // How full the master's context is, toward the point at which the host summarizes it; and the last turn before a new chat.
        ...(chat.used === undefined ? {} : { memory: { used: chat.used, limit: Math.min(chat.compactAt, chat.window ?? Infinity) } }),
        ...(chat.renewing === true ? { renewing: true as const } : {}),
    };
}
