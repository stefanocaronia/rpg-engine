// Opening and closing the chat: the host's program started or refused, the campaign's last chat taken up, and the last choice kept for the next.
import { join } from "node:path";
import { chosenMemory, codexFenceTrust, inboxFolderName } from "../../../campaign/index.ts";
import { type HostId, hosts } from "../../../core/hosts.ts";
import { type RefusalBody, refusalWords } from "../../../core/refusal.ts";
import { heldBack, hostHelper, programStamp } from "../../../helpers/index.ts";
import { effortFailure, hostProgram, type MasterChat, type MasterDriver, masterHosts, withoutTrace } from "../../../master/index.ts";
import type { HostWish } from "../../dashboard/index.ts";
import { newFlowName, readFlow } from "../../flow/index.ts";
import { type LastChat, writeLastChat } from "../last-chat.ts";
import { beginAfterBack, goneBack } from "./back.ts";
import { modelUnnamed, refusalOf } from "./model.ts";
import { mostMessages } from "./record.ts";
import type { ChatState } from "./state.ts";
import { heard, replyDone } from "./turn.ts";
import type { ChatChoice, OpenChat, Program } from "./types.ts";
import { closeVoices } from "./voices/chats.ts";

// The kinds of tools the master may use at the table: the game's commands and the web, never a file read, written or run by the host's own tools (D-589).
const allowed = ["rpg", "web", "fetch", "image"] as const;
// What the page reads where the table was given no programs to ask, as a table a test started.
const noAccess = refusalWords("This table cannot sign in to the AI apps or install them: start it again with rpg table in the campaign's folder, then try again.", "no-access-table");
// What keeps a chat from opening that names nothing.
const chatOpen = refusalWords("A chat with the master is open already: close it first.", "chat-open");
const chatByHand = refusalWords("A chat opened by hand plays this campaign: close it, then open the chat here.", "chat-by-hand");

/**
 * Opens a chat with a host, as `TableChat.open` says. Once the game went back to a save, `back`, never confirmed since, the chat is a new one, taken up
 * from nothing, and begins from that save (T-512). `before`, the chat whose place it takes: the session goes on in it (T-586).
 */
export function openChat(state: ChatState, choice: ChatChoice, back = goneBack(state), before?: OpenChat): RefusalBody | undefined
{
    const ready = startable(state, choice);

    if ("error" in ready) {
        return ready;
    }

    const host = choice.host;
    const again = choice.fresh !== true && back === undefined && state.last?.host === host;
    const session = again ? state.last?.session : undefined;
    // A session taken up shows its context as the host last said it, until it says it again.
    const used = session === undefined ? undefined : state.last?.used;
    // The model's window, as its host said it before, where the model is the same: the master's memory never asks more than it holds (D-646).
    const window = state.last?.host === host && state.last.model === choice.model ? state.last.window : undefined;
    const compactAt = Math.min(chosenMemory(state.options.root), window ?? Infinity);
    const token = state.newToken();
    state.tokens.add(token);
    const master = start(state, choice, ready.driver, ready.program, token, session, compactAt);

    if ("error" in master) {
        return master;
    }

    takeFlow(state, again);
    state.last = {
        root: state.options.root,
        host,
        model: choice.model,
        ...(choice.effort === undefined ? {} : { effort: choice.effort }),
        ...(session === undefined ? {} : { session }),
        ...(state.flow === undefined ? {} : { flow: state.flow }),
        ...(used === undefined ? {} : { used }),
        ...(window === undefined ? {} : { window }),
    };
    writeLastChat(state.options.home, state.options.root, state.last);
    const opened: OpenChat = {
        host,
        model: choice.model,
        ...(choice.effort === undefined ? {} : { effort: choice.effort }),
        token,
        master,
        state: "idle",
        resumed: session !== undefined,
        ...(used === undefined ? {} : { used }),
        compactAt,
        ...(window === undefined ? {} : { window }),
        sessionTold: false,
        said: false,
        since: before?.since ?? state.now(),
        ...(before === undefined ? {} : { goesOn: true }),
    };
    state.chat = opened;
    master.onEvent((event) => heard(state, opened, event));

    if (back !== undefined) {
        beginAfterBack(state, back);
    }

    state.options.changed();
    state.options.switched?.();
    return undefined;
}

/** Closes the chat; what the master wrote of their message so far is kept. Closed by the player, the next table does not take it up by itself. */
export function closeChat(state: ChatState, byPlayer: boolean): void
{
    const closing = state.chat;
    // The last chat waiting for its host's models is not taken up.
    state.takingUp = undefined;

    if (closing === undefined) {
        return;
    }

    replyDone(state, closing);
    closeVoices(state);
    // Whoever closes it, its host's program ends by itself, as one that may be saving the player's login: the page is free at once, the program let go.
    closing.master.close(true);
    state.chat = undefined;

    if (byPlayer) {
        remember(state, { closed: true });
    }

    state.options.left?.(closing.token);
    state.options.changed();
    state.options.switched?.();
}

/**
 * The campaign's last chat, taken up by itself as the table's first page comes, once: where its host's session is known and the player did not close it.
 * Its host's models are asked first where none are known, and the chat opens once they came, as none is asked beside the chat's own program; it does
 * not open where the player opened or closed a chat meanwhile, a chat opened by hand sits at the table, or the table let its chat go.
 */
export function takeUpLast(state: ChatState): void
{
    if (state.pageCame) {
        return;
    }

    state.pageCame = true;
    const taking = state.last;

    if (taking?.session === undefined || taking.closed === true || state.chat !== undefined || state.options.elsewhere()) {
        return;
    }

    const takeUp = (): void => {
        if (state.last !== taking || state.takingUp !== taking || state.chat !== undefined || state.options.elsewhere()) {
            return;
        }

        state.takingUp = undefined;
        const refused = openChat(state, { host: taking.host, model: taking.model, ...(taking.effort === undefined ? {} : { effort: taking.effort }) });

        if (refused !== undefined) {
            state.options.log?.(`The table did not take up the campaign's last chat: ${refused.error}`);
        }
    };

    state.takingUp = taking;

    if (state.models.known(taking.host).length > 0) {
        takeUp();
        return;
    }

    const program = programOf(state, taking.host);
    void state.models.ready(taking.host, program === undefined ? undefined : programStamp(program)).then(takeUp);
}

/** What the page asks of an AI app: a host already on this computer is never installed again. */
export function hostWish(state: ChatState, wish: HostWish): RefusalBody | undefined
{
    const access = state.access;

    if (access === undefined) {
        return noAccess;
    }

    if ("signIn" in wish) {
        return wish.signIn.cancel === true ? access.tryCancelSignIn(wish.signIn.host) : access.trySignIn(wish.signIn.host);
    }

    if ("install" in wish) {
        const host = wish.install.host;
        const name = hosts[host].name;
        return programOf(state, host) === undefined ? access.tryInstall(host) : refusalWords(`${name} is on this computer already: choose it, and open the chat.`, "app-here", { host: name });
    }

    if ("update" in wish) {
        return access.tryUpdate(wish.update.host);
    }

    state.found = undefined;
    access.lookAgain();
    return undefined;
}

/** The campaign's last choice, changed and written where there is one. */
export function remember(state: ChatState, changes: Partial<LastChat>): void
{
    if (state.last !== undefined) {
        state.last = { ...state.last, ...changes };
        writeLastChat(state.options.home, state.options.root, state.last);
    }
}

/** A chat taken up that ended before the host said its session: that session is not taken up again, and the next chat starts new. */
export function forgetLostSession(state: ChatState, opened: OpenChat): void
{
    if (opened.resumed && !opened.sessionTold && state.last !== undefined) {
        state.last = { ...state.last };
        delete state.last.session;
        writeLastChat(state.options.home, state.options.root, state.last);
    }
}

/** A host's program on this computer, where there is one. */
export function programOf(state: ChatState, host: HostId): Program | undefined
{
    return hostProgram(host, state.options, state.driverOf);
}

// The host's driver and program for a choice, or why the chat cannot open; a host the player is not signed in to is never started.
function startable(state: ChatState, choice: ChatChoice): { driver: MasterDriver; program: Program; } | RefusalBody
{
    const name = hosts[choice.host].name;
    const driver = state.driverOf(choice.host);

    if (state.chat !== undefined && state.chat.state !== "ended") {
        return chatOpen;
    }

    if (state.options.elsewhere()) {
        return chatByHand;
    }

    if (driver === undefined) {
        return notYet(name);
    }

    const program = programOf(state, choice.host);

    if (program === undefined) {
        return refusalWords(`${name} is not on this computer: install it, then try again.`, "app-missing", { host: name });
    }

    const access = state.access;
    const updating = access?.updating(choice.host);

    if (updating !== undefined) {
        return updating;
    }

    if (access?.known(choice.host).account === "out" && !keyHeldBack(state, choice.host, driver)) {
        // Signed in since, elsewhere: the next try knows it.
        access.lookAgain(choice.host);
        return refusalWords(`${name} is not signed in on this computer: sign in here, then open the chat.`, "signin", { host: name });
    }

    const unnamed = modelUnnamed(name, choice.model);

    if (unnamed !== undefined) {
        return unnamed;
    }

    const failed = effortFailure(choice.host, driver, state.models.known(choice.host), choice.model, choice.effort) ?? driver.lacking?.(state.options.root);

    if (failed !== undefined) {
        return refusalOf(failed);
    }

    // A driver that says what the campaign lacks in words alone, as one of a test.
    const missing = driver.lacking === undefined ? driver.missing(state.options.root) : undefined;
    return missing === undefined ? { driver, program } : { error: missing };
}

// The page cannot open a chat with a host that has no driver: which hosts it can.
function notYet(name: string): RefusalBody
{
    const able = masterHosts().map((host) => hosts[host].name).join(" or ");
    return refusalWords(`The page cannot open a chat with ${name} yet: choose ${able}.`, "host-not-yet", { host: name, hosts: able });
}

// Whether the chat's environment holds a key the host's status was asked without: its "out" then says nothing of the chat, which finds it by itself.
function keyHeldBack(state: ChatState, host: HostId, driver: MasterDriver): boolean
{
    const helper = hostHelper[host];
    return helper !== undefined && heldBack(helper, driver.environment(state.options.environment));
}

// The host's chat opened, or why not, as where its program does not start.
function start(state: ChatState, choice: ChatChoice, driver: MasterDriver, program: Program, token: string, session: string | undefined, compactAt: number): MasterChat | RefusalBody
{
    const name = hosts[choice.host].name;
    const options = state.options;

    try {
        const master = state.openMaster(choice.host, {
            folder: options.root,
            program,
            model: choice.model,
            ...(choice.effort === undefined ? {} : { effort: choice.effort }),
            ...(session === undefined ? {} : { session }),
            allowed: [...allowed],
            // The player's files, which they gave: a host that reads without asking may read them there by itself (D-589 (2)).
            readable: [join(options.root, inboxFolderName)],
            // The fence of Codex's character agent, trusted for the chat alone: nothing of it is written in the player's own settings of Codex (T-532).
            ...trustedHooks(options.root, options.platform),
            compactAt,
            environment: { ...withoutTrace(driver.environment(options.environment)), RPG_TABLE_MASTER: token },
            failed: (error) => options.log?.(`The table's chat failed while hearing the master: ${error instanceof Error ? error.message : String(error)}`),
            ...(options.log === undefined ? {} : { log: options.log }),
            ...(state.trace === undefined ? {} : { trace: state.trace }),
        });
        return master ?? notYet(name);
    } catch (error) {
        // What the host's driver or the system threw, as it said it.
        const why = error instanceof Error ? error.message : String(error);
        return refusalWords(`${name} could not start: ${why}.`, "host-not-started", { host: name, why });
    }
}

// The messages of the chat's file, the one the campaign's last chat writes where it is taken up, else a new one: read back where they are not here yet.
function takeFlow(state: ChatState, again: boolean): void
{
    const taken = again && state.last?.flow !== undefined ? state.last.flow : newFlowName(state.options.root, state.now());

    if (taken === state.flow) {
        return;
    }

    state.messages.length = 0;
    state.waiting = undefined;
    Object.assign(state.fightTurn, { from: undefined, untold: 0, next: false, sight: undefined });
    state.flow = taken;
    const read = again ? readFlow(state.options.root, taken, mostMessages) : undefined;
    state.messages.push(...(read?.messages ?? []));
    state.lastId = Math.max(state.lastId, ...state.messages.map((message) => message.id));
    state.mend = read?.torn === true;
    state.cutShort = read?.cutShort === true;
    state.corrected = read?.left ?? [];
}

// The hooks of the campaign its host trusts for this chat alone, read as it opens (T-532); none where they cannot be read, as the host then skips the fence.
function trustedHooks(root: string, platform: string): { trustedHooks?: Record<string, string>; }
{
    try {
        const trusted = codexFenceTrust(root, platform);
        return trusted === undefined ? {} : { trustedHooks: trusted };
    } catch {
        return {};
    }
}
