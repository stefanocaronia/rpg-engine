// The model and effort the master plays with: another asked between two turns, and what the host says it took, left or refused.
import { type HostId, hosts } from "../../../core/hosts.ts";
import { type RefusalBody, refusalWords } from "../../../core/refusal.ts";
import { effortFailure, type Failure, isHostName, type MasterEvent } from "../../../master/index.ts";
import type { ModelMark } from "../../dashboard/index.ts";
import { writeLastChat } from "../last-chat.ts";
import { tableLine } from "./record.ts";
import { type ChatState, noChat } from "./state.ts";
import type { OpenChat } from "./types.ts";

// What the page reads of another model asked while the master answers, or before they are ready.
const answering = refusalWords("The master is answering: change the model once they have finished.", "model-while-answering");
const gettingReady = refusalWords("The master is getting ready: change the model in a moment.", "master-getting-ready");

/** Another model for the open chat, checked as at its opening, between two turns: the campaign's last choice follows, and the chat says so. */
export function changeModel(state: ChatState, model: string, effort?: string): RefusalBody | undefined
{
    const current = state.chat;

    if (current === undefined || current.state === "ended") {
        return noChat;
    }

    if (current.state === "turn") {
        return answering;
    }

    const name = hosts[current.host].name;
    const driver = state.driverOf(current.host);

    if (current.master.setModel === undefined || driver === undefined) {
        return refusalWords(`${name} cannot change its model in an open chat: disconnect it, then open the chat with another model.`, "no-model-change", { host: name });
    }

    const unnamed = modelUnnamed(name, model);

    if (unnamed !== undefined) {
        return unnamed;
    }

    const known = state.models.known(current.host);
    const refused = effortFailure(current.host, driver, known, model, effort);

    if (refused !== undefined) {
        return refusalOf(refused);
    }

    // An effort not given stays, where the model takes it or its efforts are not known yet; one it does not take is left, and the line says so. A change
    // asked and not taken yet is the one the next starts from.
    const was = current.pending ?? { model: current.model, effort: current.effort };
    const before = was.effort;
    const stays = effort === undefined && before !== undefined && effortFailure(current.host, driver, known, model, before) === undefined;
    const asked = effort ?? (stays ? before : undefined);
    const dropped = effort === undefined && before !== undefined && !stays ? before : undefined;

    if (model === was.model && asked === was.effort) {
        return undefined;
    }

    if (!current.master.setModel(model, asked)) {
        return gettingReady;
    }

    current.changed = true;

    // The chat shows the model it runs, with its name and efforts, until the host takes this one, and the line is written then: one it does not take
    // has only its own line.
    current.pending = { model, ...(asked === undefined ? {} : { effort: asked }), line: modelLine(shownModel(state, current.host, model), asked, dropped) };
    state.options.changed();
    return undefined;
}

/**
 * The efforts the model in play takes, as the host says them once it is chosen: an effort it does not take was left out, and the choice forgets it.
 * After another model asked between turns, the chat says so.
 */
export function tookEfforts(state: ChatState, opened: OpenChat, efforts: string[]): void
{
    const pending = opened.pending;

    // Said of a change not taken yet, as the host says them before it confirms it: shown once it is; the change leaves the effort, and its line says so.
    if (pending !== undefined) {
        pending.efforts = efforts;

        if (pending.effort !== undefined && !efforts.includes(pending.effort)) {
            pending.line = modelLine(shownModel(state, opened.host, pending.model), undefined, pending.effort);
            delete pending.effort;
        }

        return;
    }

    opened.efforts = efforts;
    const left = opened.effort;

    if (left !== undefined && !efforts.includes(left)) {
        chooseEffort(state, opened, undefined);

        if (opened.changed === true) {
            tableLine(state, modelLine(shownModel(state, opened.host, opened.model), undefined, left));
        }
    }
}

/** The host took the change asked: the chat and the campaign's last choice follow it now, and the chat says so. */
export function changeTaken(state: ChatState, opened: OpenChat): void
{
    const pending = opened.pending;

    if (pending === undefined) {
        return;
    }

    delete opened.pending;
    takeShown(opened, pending.model, pending);
    opened.model = pending.model;
    chooseEffort(state, opened, pending.effort);

    // Taken in the last turn before a new chat, it is the new chat's: the old chat's file says it only if that chat stays.
    if (opened.renewing === true) {
        opened.renewLine = pending.line;
    } else {
        tableLine(state, pending.line);
    }
}

/** The host did not take the model or effort asked: the chat goes on as the host says, as it was where that is the model before, and the page reads why. */
export function changeRefused(state: ChatState, opened: OpenChat, refusal: Extract<MasterEvent, { type: "changeRefused"; }>): void
{
    const name = hosts[opened.host].name;
    const pending = opened.pending;
    delete opened.pending;
    state.options.log?.(`${name} did not take ${refusal.asked}: ${refusal.why}`);
    takeShown(opened, refusal.model, pending?.model === refusal.model ? pending : undefined);
    opened.model = refusal.model;
    chooseEffort(state, opened, refusal.effort);
    const kept = shownModel(state, opened.host, refusal.model);

    if (refusal.asked === refusal.model) {
        // The model was taken, not the effort asked with it: the one before stays, as `effort` says where there is one.
        tableLine(state, {
            text: `${name} did not take that effort: the master plays with ${kept}, its effort as before.`,
            mark: { code: "model", model: kept, ...(refusal.effort === undefined ? {} : { effort: refusal.effort }), dropped: true },
        });
    } else {
        const asked = shownModel(state, opened.host, refusal.asked);
        tableLine(state, { text: `${name} did not take ${asked}: the master goes on with ${kept}.`, mark: { code: "model-kept", model: kept, asked } });
    }
}

/** A driver's failure as a refusal the page gets: its words, with their code and values. */
export function refusalOf(failed: Failure): RefusalBody
{
    return refusalWords(failed.why, failed.code, failed.values);
}

/** Why a model's name cannot be asked of a host: none given, or one no host's program may take. */
export function modelUnnamed(host: string, model: string): RefusalBody | undefined
{
    if (model.trim() === "") {
        return refusalWords(`Choose the model ${host} plays the master with.`, "model-needed", { host });
    }

    return isHostName(model) ? undefined : refusalWords(`That is no name of a model: ${model}.`, "model-no-name", { model, host });
}

// What the chat shows of the model it runs from now: another model's name and efforts as the host said them meanwhile, none where it did not; the same
// model keeps its own, but where the host said them again.
function takeShown(opened: OpenChat, model: string, said: { runs?: string; efforts?: string[]; } | undefined): void
{
    const same = model === opened.model;
    Object.assign(opened, { runs: said?.runs ?? (same ? opened.runs : undefined), efforts: said?.efforts ?? (same ? opened.efforts : undefined) });
}

// The effort of the open chat, and of the campaign's last choice with its model: none, the host's own.
function chooseEffort(state: ChatState, opened: OpenChat, effort: string | undefined): void
{
    if (effort === undefined) {
        delete opened.effort;
    } else {
        opened.effort = effort;
    }

    if (state.last !== undefined) {
        // Another model's window is not known yet: its host says it again (D-646).
        const window = state.last.model === opened.model ? state.last.window : undefined;
        state.last = { ...state.last, model: opened.model };

        if (window === undefined) {
            delete state.last.window;
        }

        if (effort === undefined) {
            delete state.last.effort;
        } else {
            state.last.effort = effort;
        }

        writeLastChat(state.options.home, state.options.root, state.last);
    }
}

// A model's name as the page shows it, else its id.
function shownModel(state: ChatState, host: HostId, model: string): string
{
    return state.models.known(host).find((one) => one.id === model)?.name ?? model;
}

/** The table's line for another model: with its effort, or with the effort before left where that model takes none such. */
function modelLine(model: string, effort: string | undefined, dropped: string | undefined): { text: string; mark: ModelMark; }
{
    if (dropped !== undefined) {
        return { text: `From now on the master plays with ${model}, which takes no effort ${dropped}: the app chooses its own.`, mark: { code: "model", model, dropped: true } };
    }

    return { text: `From now on the master plays with ${model}${effort === undefined ? "" : `, effort ${effort}`}.`, mark: { code: "model", model, ...(effort === undefined ? {} : { effort }) } };
}
