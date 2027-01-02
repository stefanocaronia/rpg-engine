// The chats of the characters who speak for themselves (D-681): each opened in the master's app, model and effort, in an empty folder of the engine's data,
// with who the character is and no tool. They hold nothing the campaign does not: one closed is opened again from it when its character next speaks.
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import type { HostId } from "../../../../core/hosts.ts";
import { type MasterChat, type MasterEvent, withoutTrace } from "../../../../master/index.ts";
import { programOf } from "../open.ts";
import type { ChatState } from "../state.ts";

/** The characters' chats open, by their pages' names; the last answer the story asked, which the next waits for; what each was last asked, a diary too; and who is speaking now. */
export interface VoiceChats
{
    open: Map<string, VoiceChat>;
    last: Promise<unknown>;
    asked: Map<string, Promise<unknown>>;
    /** How many were opened, for a folder each. */
    count: number;
    /** How many write something for themselves now, as their diary, which no turn of the master's waits for. */
    writing: number;
    speaking?: { name: string; shown?: string; chat: VoiceChat; };
    /** The passages another did not hear, by who would, that the master was asked of already. */
    unsure: Set<string>;
}

/** A character's chat: what it runs in, what its character was told they know, the messages they heard, and the turn that runs. */
export interface VoiceChat
{
    name: string;
    host: HostId;
    model: string;
    effort?: string;
    chat: MasterChat;
    folder: string;
    knows?: string;
    heard: Set<string>;
    usedAt: number;
    cancelIdle?: () => void;
    turn?: (event: MasterEvent) => void;
}

// How many characters keep a chat at once, each a program of the app's; and how long one stays with nothing to say.
const mostChats = 4;
const idleFor = 15 * 60_000;
// How long the app may be silent in a character's turn before it counts as lost.
const silentFor = 120_000;
// How long a character may write for themselves, whatever the app says meanwhile: the table waits for them to end.
const writesFor = 5 * 60_000;
// The folder of the engine's data where the chats run, a folder each, and how old one left by a table cut short may be.
const foldersName = "characters";
const leftFor = 24 * 60 * 60_000;

/** The character's chat, open already in the app, model and effort of the master's, or opened now; or why it cannot be. */
export function chatOf(state: ChatState, name: string, role: string): { chat: VoiceChat; fresh: boolean; } | { failed: string; }
{
    const master = state.chat;

    if (master === undefined || master.state === "ended") {
        return { failed: "no chat with the master is open" };
    }

    const open = state.voices.open.get(name);

    if (open !== undefined && open.host === master.host && open.model === master.model && open.effort === master.effort) {
        return { chat: open, fresh: false };
    }

    closeVoice(state, name);
    makeRoom(state);

    try {
        return { chat: opened(state, name, role, master), fresh: true };
    } catch (error) {
        return { failed: error instanceof Error ? error.message : String(error) };
    }
}

/**
 * Writes to a character and waits for their answer, each piece of which `heard` gets with all before it; what they answered, whether stopped in the middle;
 * or why they did not answer. What they write for themselves, with no `heard`, has an end. A chat that fails is closed, and opens anew the next time.
 */
export function spoken(state: ChatState, voice: VoiceChat, words: string, heard?: (text: string) => void, signal?: AbortSignal): Promise<{ text: string; stopped?: true; } | { failed: string; }>
{
    return new Promise((done) => {
        let text = "";
        let block: number | undefined;
        let cancelSilence: (() => void) | undefined;
        const later = state.options.later ?? laterByTimer;

        const end = (answer: { text: string; stopped?: true; } | { failed: string; }): void => {
            cancelSilence?.();
            cancelWhole?.();
            signal?.removeEventListener("abort", stop);
            delete voice.turn;
            voice.usedAt = state.now();

            if ("failed" in answer) {
                closeVoice(state, voice.name);
            } else {
                restIdle(state, voice, later);
            }

            done(answer);
        };

        const stop = (): void => voice.chat.interrupt();

        const waitSilence = (): void => {
            cancelSilence?.();
            cancelSilence = later(silentFor, () => end({ failed: `their chat said nothing for ${String(silentFor / 1000)} seconds` }));
        };

        voice.turn = (event) => {
            waitSilence();

            if (event.type === "text") {
                text += block === undefined || event.block === block ? event.text : `\n\n${event.text}`;
                block = event.block;
                heard?.(text);
            } else if (event.type === "turnEnd") {
                end(event.reason === "done" ? { text } : event.reason === "interrupted" ? { text, stopped: true } : { failed: event.why ?? "their turn failed" });
            } else if (event.type === "ended") {
                end({ failed: event.why });
            }
        };

        voice.cancelIdle?.();
        waitSilence();
        const cancelWhole = heard === undefined ? later(writesFor, () => end({ failed: `they were still writing after ${String(writesFor / 60_000)} minutes` })) : undefined;
        signal?.addEventListener("abort", stop, { once: true });

        if (signal?.aborted === true || !voice.chat.send(words)) {
            end(signal?.aborted === true ? { text: "", stopped: true } : { failed: "their chat takes no words now" });
        }
    });
}

/** Stops the character who is speaking, as the player stops the master's turn. */
export function stopVoice(state: ChatState): void
{
    state.voices.speaking?.chat.chat.interrupt();
}

/** Closes the chats of these characters, or of all. */
export function closeVoices(state: ChatState, names = [...state.voices.open.keys()]): void
{
    names.forEach((name) => closeVoice(state, name));
}

function closeVoice(state: ChatState, name: string): void
{
    const voice = state.voices.open.get(name);

    if (voice === undefined) {
        return;
    }

    state.voices.open.delete(name);
    voice.cancelIdle?.();
    voice.chat.close(true);
    // Who waits for their answer hears that it will not come.
    voice.turn?.({ type: "ended", why: "their chat was closed" });
    removeFolder(voice.folder);
}

function opened(state: ChatState, name: string, role: string, master: NonNullable<ChatState["chat"]>): VoiceChat
{
    const { options } = state;
    const driver = state.driverOf(master.host);
    const program = programOf(state, master.host);

    if (driver === undefined || program === undefined) {
        throw new Error("the master's app is no longer on this computer");
    }

    const folder = newFolder(state);
    const chat = state.openMaster(master.host, {
        folder,
        program,
        model: master.model,
        ...(master.effort === undefined ? {} : { effort: master.effort }),
        allowed: [],
        role,
        // No server of the game's starts by itself in a character's chat, as Antigravity starts the player's own.
        environment: { ...withoutTrace(driver.environment(options.environment)), RPG_HELPER: "1" },
        failed: (error) => options.log?.(`The table's chat failed while hearing a character: ${error instanceof Error ? error.message : String(error)}`),
        ...(options.log === undefined ? {} : { log: options.log }),
        ...(state.trace === undefined ? {} : { trace: state.trace.replace(/(\.\w+)?$/, `-voices$1`) }),
    });

    if (chat === undefined) {
        throw new Error("the master's app cannot hold a character's chat");
    }

    const voice: VoiceChat = { name, host: master.host, model: master.model, ...(master.effort === undefined ? {} : { effort: master.effort }), chat, folder, heard: new Set(), usedAt: state.now() };
    chat.onEvent((event) => {
        if (voice.turn !== undefined) {
            voice.turn(event);
        } else if (event.type === "ended") {
            closeVoice(state, name);
        }
    });
    state.voices.open.set(name, voice);
    return voice;
}

/** Room for one more chat: the one that spoke longest ago closes where there are as many as may be. */
function makeRoom(state: ChatState): void
{
    const silent = [...state.voices.open.values()].filter((voice) => voice.turn === undefined).sort((one, other) => one.usedAt - other.usedAt);

    for (const voice of silent.slice(0, Math.max(0, state.voices.open.size - mostChats + 1))) {
        closeVoice(state, voice.name);
    }
}

/** A chat with nothing to say for a while closes by itself. */
function restIdle(state: ChatState, voice: VoiceChat, later: (ms: number, run: () => void) => () => void): void
{
    voice.cancelIdle = later(idleFor, () => closeVoice(state, voice.name));
}

/** An empty folder for a character's chat; those a table that is no more left behind go, or, were its number another program's now, once old. */
function newFolder(state: ChatState): string
{
    const all = join(state.options.home, foldersName);
    mkdirSync(all, { recursive: true });

    for (const left of readdirSync(all)) {
        const path = join(all, left);

        try {
            if (!isAlive(Number.parseInt(left, 10)) || Date.now() - statSync(path).mtimeMs > leftFor) {
                removeFolder(path);
            }
        } catch {
            // Gone meanwhile, as another table's.
        }
    }

    const folder = join(all, `${String(process.pid)}-${String(++state.voices.count)}`);
    mkdirSync(folder, { recursive: true });
    return folder;
}

/** Whether a program of this number runs; one this user may not ask about does. */
function isAlive(program: number): boolean
{
    try {
        process.kill(program, 0);
        return true;
    } catch (error) {
        return (error as NodeJS.ErrnoException).code !== "ESRCH";
    }
}

/** Takes a chat's folder away: its files at once, as they say who the character is; where its program still runs in it, the folder a little later, or with the next chats. */
function removeFolder(folder: string): void
{
    try {
        // Windows removes nothing of a folder a program runs in, where it is asked for the whole of it: its files one by one, it does.
        for (const name of existsSync(folder) ? readdirSync(folder) : []) {
            rmSync(join(folder, name), { recursive: true, force: true });
        }

        rmSync(folder, { recursive: true, force: true, maxRetries: 2, retryDelay: 50 });
    } catch {
        setTimeout(() => {
            try {
                rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
            } catch {
                // Still held: the next chats opened take it away, once old.
            }
        }, 15_000).unref();
    }
}

function laterByTimer(ms: number, run: () => void): () => void
{
    const timer = setTimeout(run, ms);
    timer.unref();
    return () => clearTimeout(timer);
}
