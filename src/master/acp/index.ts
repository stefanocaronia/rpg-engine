// The master in a host that speaks the Agent Client Protocol: its program started with no terminal, spoken to by JSON-RPC, one object a line each way.
// Nothing here names a host: each driver says its program's arguments and how its tools are read.
import type { MasterChat, MasterOptions } from "../chat.ts";
import { isObject, notification, Requests } from "../lines.ts";
import { heldChat, startHost, write } from "../state.ts";
import type { AcpHost } from "./host.ts";
import { readMessage } from "./read.ts";
import { begin, changeModel, writePrompt } from "./setup.ts";
import { newTurn, type State } from "./state.ts";

export { type AcpHost, kindOfCall, pathsOfCall, patternOutside } from "./host.ts";
export { acpModels } from "./models.ts";

/**
 * Opens a chat with the master in the host, or takes one up again by its session; the player's words wait until the model is confirmed. One the host is to
 * keep no copy of, as a character's own (D-681), is deleted from the host's as it closes, where the host can.
 */
export function openAcp(options: MasterOptions, host: AcpHost, unkept = options.role !== undefined): MasterChat
{
    const shared = startHost(options, host.name, host.args);
    const state: State = {
        ...shared,
        host,
        requests: new Requests((line) => shared.process.write(line)),
        ...(options.session === undefined ? {} : { resumed: options.session }),
        ...(options.role === undefined ? {} : { role: options.role }),
        capabilities: {},
        config: undefined,
        model: { asked: options.model, ...(options.effort === undefined ? {} : { effort: options.effort }) },
        children: new Set(),
        protocol: {
            newTurn,
            words: (turn, text) => writePrompt(state, turn, text),
            stop: () => write(state, notification("session/cancel", { sessionId: state.session })),
            read: (message) => readMessage(state, message),
            change: (model, effort) => changeModel(state, model, effort),
        },
    };
    const chat = heldChat(state, () => begin(state));
    return unkept ? { ...chat, close: (gently) => (forget(state), chat.close(gently)) } : chat;
}

/** Asks the host to delete its copy of the chat, once, where it says it can. */
function forget(state: State): void
{
    const can = isObject(state.capabilities.sessionCapabilities) ? state.capabilities.sessionCapabilities : {};

    if (!state.closed && !state.ended && state.session !== undefined && isObject(can.delete)) {
        state.requests.ask("session/delete", { sessionId: state.session }, () => undefined);
    }
}
