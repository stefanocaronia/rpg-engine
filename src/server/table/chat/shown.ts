// What the page shows of the chat: the hosts it offers, the last choice, the chat open and its messages.
import { hostsOffered, masterHosts } from "../../../master/index.ts";
import { programOf } from "./open.ts";
import { chatIn, type ChatState, isOpen } from "./state.ts";
import type { ChatShown, OpenChat } from "./types.ts";

// How long whether a host is on this computer stays known.
const foundFor = 5000;

/** What the page shows of the chat, as `TableChat.shown` says. */
export function shown(state: ChatState): ChatShown
{
    const { options, now, models, access } = state;

    if (state.found === undefined || now() - state.found.at >= foundFor) {
        state.found = { at: now(), hosts: new Map(masterHosts().map((host) => [host, programOf(state, host) !== undefined])) };
    }

    const known = state.found.hosts;
    // The models of the host whose chat is open are those known: its program is never started beside the chat's.
    const offered = hostsOffered((id) => known.get(id) === true, state.driverOf, (id) => (chatIn(state, id) ? models.known(id) : models.models(id)));
    // Read once the hosts are offered, as asking their models may tell the table something changed.
    const { last, chat, waiting, fightTurn } = state;
    return {
        hosts: access === undefined ? offered : offered.map((host) => ({ ...host, ...access.access(host.id) })),
        ...(last === undefined
            ? {}
            : { last: { host: last.host, model: last.model, ...(last.effort === undefined ? {} : { effort: last.effort }), ...(last.window === undefined ? {} : { window: last.window }), resumable: last.session !== undefined } }),
        ...(chat === undefined ? {} : { chat: { ...chatShown(chat, state.cutShort), ...(isOpen(state) && waiting?.answer !== undefined ? { answers: true as const } : {}) } }),
        messages: state.messages.map((message) => ({ ...message })),
        // A turn passed that the master goes on to tell, not begun in the chat yet: the page shows the view as it passed, not what comes of the next.
        ...(chat?.state === "turn" && fightTurn.next && fightTurn.sight !== undefined ? { passed: fightTurn.sight } : {}),
        elsewhere: options.elsewhere(),
        ...(options.logFile === undefined ? {} : { log: options.logFile }),
    };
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
