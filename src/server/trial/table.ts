// The copy's table as a trial plays at it (D-638): through its own page's API, as the page a player keeps open uses it: the master's chat opened in the app
// chosen, the words said, the master's questions answered, the turn followed until it ends; and the copy's log, for the scene the master closes.
import { setTimeout as sleep } from "node:timers/promises";
import { hostName } from "../../core/hosts.ts";
import { readLog } from "../../core/log.ts";
import { type RefusalBody, refusalWords } from "../../core/refusal.ts";
import { FileStore, withFiles } from "../../core/store.ts";
import type { Choose, MasterTurn, TrialSide, TrialTable, TurnSoFar } from "../../trial/index.ts";

/** What following the table takes: how often it looks, how long a master's turn and the models' list may take, whether the trial is to stop, the party. */
export interface TableWays
{
    every: number;
    masterWait: number;
    modelsWait: number;
    stopped(): boolean;
    characters(): string;
}

/** The copy's table for a trial, with its master's chat opened and closed. */
export interface TrialAtTable extends TrialTable
{
    /** Listens as a page, then opens the master's chat in the app and model chosen: why not, where it cannot. */
    open(): Promise<RefusalBody | undefined>;
    /** Closes the chat, its app let go to end by itself, and stops listening. */
    close(): Promise<void>;
}

// The page's view of the chat, as much as the trial reads of it.
interface Shown
{
    hosts?: { id: string; found?: boolean; models?: unknown[]; }[];
    chat?: { state: "idle" | "turn" | "ended"; host?: string; why?: string; code?: string; values?: Record<string, string>; tool?: string; action?: string; };
    messages?: { id: number; from: string; text: string; work?: true; }[];
}

interface Asked
{
    id: string;
    question?: string;
    title?: string;
    labels?: string[];
}

// How long a master's turn stopped by the trial may take to end, before the trial says it did not.
const stopWait = 60_000;

/** The table of the copy at `url`, its campaign at `copy`, for the master chosen. */
export function trialTable(url: string, copy: string, master: TrialSide, ways: TableWays): TrialAtTable
{
    const origin = new URL(url).origin;
    const listening = new AbortController();

    const call = async <T>(path: string, body?: unknown): Promise<{ status: number; body: T | undefined; }> => {
        const sent = body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) };
        const response = await fetch(`${origin}${path}`, sent);
        const text = await response.text();

        try {
            return { status: response.status, body: JSON.parse(text) as T };
        } catch {
            return { status: response.status, body: undefined };
        }
    };

    const shown = async (): Promise<Shown> => (await call<Shown>("/api/master")).body ?? {};
    const refused = (status: number, body: Partial<RefusalBody> | undefined): RefusalBody => ({ ...body, error: body?.error ?? `the table answered ${status}` });

    return {
        open: async () => {
            // A page that listens: without one the table asks the master's questions of no one, and ends.
            void fetch(`${origin}/events`, { signal: listening.signal }).then(async (response) => {
                for await (const _chunk of response.body ?? []) {
                    // Only kept open.
                }
            }).catch(() => undefined);
            // The app's models first, which an effort is checked against.
            const until = Date.now() + ways.modelsWait;

            while (master.effort !== undefined && Date.now() < until && ((await shown()).hosts?.find((host) => host.id === master.host)?.models ?? []).length === 0) {
                await sleep(ways.every);
            }

            const choice = { host: master.host, model: master.model, ...(master.effort === undefined ? {} : { effort: master.effort }), fresh: true };
            const opened = await call<Partial<RefusalBody>>("/api/master", { open: choice });
            return opened.status === 200 ? undefined : refused(opened.status, opened.body);
        },

        turn: async (text, quiet, choose) => {
            const before = Math.max(0, ...((await shown()).messages ?? []).map((message) => message.id));
            const said = await call<Partial<RefusalBody>>("/api/master", quiet ? { say: text, quiet: true } : { say: text });

            if (said.status !== 202) {
                return { failed: refused(said.status, said.body) };
            }

            return await followed(before, choose);
        },

        closed: () => withFiles(new FileStore(), () => readLog(copy)).some((entry) => entry.type === "scene-closed"),
        characters: () => ways.characters(),

        close: async () => {
            await call("/api/master", { close: true }).catch(() => undefined);
            listening.abort();
        },
    };

    // The master's turn followed until it ends: its questions answered, its tools noted; stopped where the trial is, or where it lasts too long.
    async function followed(before: number, choose: Choose): Promise<MasterTurn>
    {
        const tools: string[] = [];
        const asked: { question: string; chose: string; }[] = [];
        const answered = new Set<string>();
        const began = Date.now();
        let stopping: number | undefined;
        let late = false;

        for (;;) {
            await sleep(ways.every);
            const now = await shown();
            const chat = now.chat;

            if (chat === undefined || chat.state === "ended") {
                return { failed: endedWhy(chat, master) };
            }

            if (chat.tool !== undefined) {
                const tool = chat.action === undefined ? chat.tool : `${chat.tool} ${chat.action}`;

                if (tools.at(-1) !== tool) {
                    tools.push(tool);
                }
            }

            if (chat.state !== "turn") {
                return late
                    ? { failed: refusalWords(`the master's turn took more than ${ways.masterWait / 60_000} minutes, and was stopped`, "trial-turn-late", { minutes: String(ways.masterWait / 60_000) }) }
                    : { ...readSince(now, before, asked), tools };
            }

            if (stopping !== undefined && Date.now() - stopping > stopWait) {
                return { failed: refusalWords("the master's turn did not stop when the trial asked it to", "trial-turn-unstopped") };
            }

            if (stopping === undefined && (ways.stopped() || Date.now() - began > ways.masterWait)) {
                late = !ways.stopped();
                stopping = Date.now();
                await call("/api/master", { stop: true });
                continue;
            }

            const question = (await call<{ asked?: Asked | null; }>("/api/asked")).body?.asked;

            if (question !== undefined && question !== null && (question.labels ?? []).length > 0 && !answered.has(question.id)) {
                const labels = question.labels ?? [];
                const words = question.question ?? question.title ?? "";
                // The chat again, now that the question shows: the words that lead to it came just before.
                const index = await choose(words, labels, readSince(await shown(), before, asked));
                answered.add(question.id);
                await call("/api/answer", { asked: question.id, choice: index });
                asked.push({ question: words, chose: labels[index] ?? "" });
            }
        }
    }
}

// Why the master's chat ended, as its driver told it: the app by its name among the values, which the page's words say.
function endedWhy(chat: Shown["chat"], master: TrialSide): RefusalBody
{
    return chat?.why === undefined
        ? refusalWords("the master's chat ended", "trial-chat-ended")
        : { error: chat.why, ...(chat.code === undefined ? {} : { code: chat.code, values: { host: hostName(master.host), ...chat.values } }) };
}

// What the page shows after the message `before`: the master's words, and the table's lines and rolls.
function readSince(shown: Shown, before: number, asked: TurnSoFar["asked"]): TurnSoFar
{
    const fresh = (shown.messages ?? []).filter((message) => message.id > before);
    // The lines of the master's work are none of the story.
    const said = fresh.filter((message) => message.from === "master" && message.work !== true).map((message) => message.text).join("\n\n");
    const lines = fresh.filter((message) => message.from === "table" || message.from === "roll").map((message) => message.text);
    return { said, lines, asked };
}
