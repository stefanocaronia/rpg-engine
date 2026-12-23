// The master's chat as the campaign's table drives it (D-658): `rpg table` serves the page, the AI player opens the chat there and writes in it as a person
// does, and the table's trace gives each turn's lines in Claude Code's own shape, for the counts: Claude Code's as they are, Antigravity's written again
// by acp-turn.mjs, Codex's by codex-turn.mjs. How to run it: README.md in this folder.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { costMeter } from "./chat-cost.mjs";

// How long the table may take to say its link, a turn to end, and the table to end once asked, in milliseconds.
const linkWait = 60_000;
const turnWait = 30 * 60_000;
const stopWait = 90_000;
// How long a sentence said on the page is given to start the master's turn by itself.
const pageTurnWait = 60_000;

/**
 * Starts the table of `campaign` with `environment`, its trace in the session's `turns/`, opens its page on `page` and there a chat with `host`, `model` and
 * `effort`: Claude Code, or with `reader`, the reader of its trace in Claude Code's shape and the name of its own lines, another host: Antigravity
 * (acp-turn.mjs, "acp") or Codex (codex-turn.mjs, "codex"), Codex with `codexHome`, where it keeps its settings and its login. Gives
 * `turn(prompt, streamFile)`, the player's words written on the page and the master's turn read back; `pageTurn(streamFile)`, the turn a sentence said on
 * the page started by itself; and `close()`, which asks the table to end. Each turn gives `{ text, cost, isolation, error }`.
 */
export async function tableChat({ cli, campaign, environment, folder, page, host = "claudeCode", reader, model, effort, codexHome })
{
    const trace = join(folder, "turns", "trace.jsonl");
    mkdirSync(join(folder, "turns"), { recursive: true });
    // The run's environment, without the MCP variables of a Claude Code session it may have been started from and without a key that pays by the call (D-493);
    // Codex, the master or not, in the player's own home, signed in, as at any table.
    const kept = Object.fromEntries(Object.entries(environment).filter(([name]) => !/^MCP_/i.test(name) && name.toUpperCase() !== "OPENAI_API_KEY"));
    const tableEnvironment = { ...kept, ...(codexHome === undefined ? {} : { CODEX_HOME: codexHome }), RPG_MASTER_TRACE: trace };
    const table = spawn(process.execPath, [cli, "table"], { cwd: campaign, env: tableEnvironment, stdio: ["ignore", "pipe", "pipe"] });
    const errors = [];
    table.stderr.on("data", (data) => errors.push(String(data)));
    const ended = new Promise((done) => table.once("exit", done));

    // Asks the table to end, never a kill: it lets the AI app it started end by itself.
    const stop = async () => {
        if (table.exitCode === null) {
            const asked = spawnSync(process.execPath, [cli, "table", "--stop"], { cwd: campaign, env: tableEnvironment, encoding: "utf8", timeout: stopWait });
            writeFileSync(join(folder, "table-stop.txt"), `${asked.status}\n${asked.stdout}${asked.stderr}`);
        }

        // The wait never keeps a run that is over alive.
        await Promise.race([ended, new Promise((done) => setTimeout(done, stopWait).unref())]);
        writeFileSync(join(folder, "table-log.txt"), errors.join(""));

        if (table.exitCode === null) {
            throw new Error(`The table of ${campaign} did not end within ${stopWait / 1000} s of rpg table --stop: end its process ${table.pid} yourself.`);
        }
    };

    let url;

    try {
        url = await linkOf(table);

        if (url === undefined) {
            throw new Error(`rpg table did not give its page's link within ${linkWait / 1000} s in ${campaign}: ${errors.join("").trim() || "it said nothing"}`);
        }

        writeFileSync(join(folder, "table.txt"), `${url}\n`);
        await page.open(`${url}/`);
        await page.openChat({ host, model, effort });
    } catch (error) {
        await stop().catch((stopped) => errors.push(stopped.message));
        throw error;
    }

    // The lines of the trace already given to a turn; the chat's opening goes with the first.
    const read = { lines: 0, init: undefined, cost: costMeter() };

    // The lines since the last turn, in the turn's file; the turn's text as the page shows it. Another host than Claude Code has its lines as they were
    // beside the turn's, as <label>.acp.jsonl or <label>.codex.jsonl.
    const settle = async (streamFile, label, state) => {
        const entries = traceSince(trace, read);

        if (reader !== undefined) {
            writeLines(streamFile.replace(/\.jsonl$/, `.${reader.name}.jsonl`), entries.map((entry) => entry.line));
            const turn = reader.read(entries);
            writeLines(streamFile, turn.events.map((event) => JSON.stringify(event)));
            const text = await page.read(label);
            return { text, cost: 0, isolation: turn.isolation, error: stateProblem(state) || turn.error };
        }

        const events = claudeLines(entries);
        writeLines(streamFile, events.map((event) => event.line));
        const parsed = events.map((event) => event.event);
        read.init = parsed.findLast((event) => event.type === "system" && event.subtype === "init") ?? read.init;
        const text = await page.read(label);
        return turnResult(parsed, text, state, read, model);
    };

    return {
        url,
        async turn(prompt, streamFile)
        {
            const label = labelOf(streamFile);
            const before = await page.chatNow();

            if (before.state === "turn") {
                await page.turnOver(turnWait);
            }

            await page.say(prompt);
            return settle(streamFile, label, await page.turnOver(turnWait));
        },
        /** The turn a sentence said on the page started by itself, as the table gives it to the master; undefined where none began. */
        async pageTurn(streamFile)
        {
            const begun = await page.turnBegun(pageTurnWait);
            return begun ? settle(streamFile, labelOf(streamFile), await page.turnOver(turnWait)) : undefined;
        },
        close: stop,
    };
}

/** The table's link, from the first line it writes on stdout; undefined when none comes in time. */
function linkOf(table)
{
    return new Promise((done) => {
        let text = "";
        const timer = setTimeout(() => done(undefined), linkWait);
        table.once("exit", () => done(undefined));
        table.stdout.on("data", (data) => {
            text += data;
            const link = /http:\/\/127\.0\.0\.1:\d+/.exec(text)?.[0];

            if (link !== undefined) {
                clearTimeout(timer);
                done(link);
            }
        });
    });
}

/** M3 for turns/M3.jsonl: the name of the turn's screenshots. */
function labelOf(streamFile)
{
    return streamFile.replace(/\\/g, "/").split("/").at(-1).replace(/\.jsonl$/, "");
}

/** The trace's entries since the last call, `{ t, dir, line }` as the table wrote them, its first line of warning left out. */
function traceSince(trace, read)
{
    const lines = existsSync(trace) ? readFileSync(trace, "utf8").split("\n").filter((line) => line.trim() !== "") : [];
    const fresh = lines.slice(read.lines);
    read.lines = lines.length;
    return fresh.map(parseJson).filter((entry) => typeof entry?.line === "string");
}

/**
 * The lines Claude Code wrote to the table, as it wrote them: the trace's "out" lines without its own wrapping, and without the partial messages, which a
 * run of `claude -p` without --include-partial-messages never had.
 */
function claudeLines(entries)
{
    return entries.filter((entry) => entry.dir === "out").map((entry) => ({ line: entry.line, event: parseJson(entry.line) })).filter((entry) => entry.event !== undefined && entry.event.type !== "stream_event");
}

function writeLines(file, lines)
{
    writeFileSync(file, lines.join("\n") + (lines.length > 0 ? "\n" : ""));
}

/** What a turn gives the run: the page's text, the session's cost so far, over all its chats, what broke the master's isolation and what went wrong, if anything. */
function turnResult(events, text, state, read, model)
{
    const results = events.filter((event) => event.type === "result");
    const result = results.at(-1);
    const error = stateProblem(state) || (!result ? "no result in the table's trace" : result.is_error ? String(result.result ?? result.subtype ?? "the turn failed") : "");
    return { text, cost: read.cost(results), isolation: isolationProblem(read.init, model), error };
}

/** What the chat's state says went wrong at a turn's end: the chat ended, or the turn did not; "" when it is idle. */
function stateProblem(state)
{
    return state.state === "ended" ? `the chat ended: ${state.why ?? "no reason given"}` : state.state !== "idle" ? `the turn did not end (${state.state})` : "";
}

/**
 * What breaks the master's isolation, from Claude Code's start as the table opened it: another MCP server than rpg, or rpg not connected; another model than
 * the one asked, whose alias, as `haiku`, the model Claude Code names holds; a permission mode other than the default, as the table answers every permission
 * itself (--permission-prompt-tool stdio).
 */
function isolationProblem(init, model)
{
    if (init === undefined) {
        return "no start of Claude Code in the table's trace";
    }

    const servers = (init.mcp_servers ?? []).map((server) => `${server.name} ${server.status}`);
    const problems = [];

    if (servers.join(", ") !== "rpg connected") {
        problems.push(`MCP servers: ${servers.join(", ") || "none"}`);
    }

    if (init.model !== model && !String(init.model).includes(model)) {
        problems.push(`model ${init.model}`);
    }

    if (init.permissionMode !== "default") {
        problems.push(`permission mode ${init.permissionMode}`);
    }

    return problems.join("; ");
}

function parseJson(text)
{
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}
