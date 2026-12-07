// What trial report gives the co-author (D-638), who may have no tool to read a file: what the engine did in the copy once its master took it, read from its log, and
// the dialogue, in answers under a cap cut between two turns, as some apps cut a long output; the files' paths last, for the apps that read files.
import { existsSync, readFileSync } from "node:fs";
import type { LogEntry } from "../core/log.ts";
import { Refusal } from "../core/refusal.ts";
import { transcriptFile, type Trial, trialLogFile } from "./state.ts";
import { reportText } from "./words.ts";

/** The most characters of one answer of trial report. */
export const reportCap = 24_000;

// The most lines of what the engine did, each cut at its width, and the most characters they take, so that the first answer holds some dialogue too.
const mostLines = 150;
const lineWidth = 200;
const summaryCap = 12_000;

/** A turn of the dialogue: its number and its blocks, the player's and the master's, as transcript.md has them. */
interface DialogueTurn
{
    number: number;
    text: string;
}

/**
 * What trial report says of a trial that ended: how it ended, then how to report it, what the engine did once its master took the copy and the dialogue, cut between two turns
 * where one answer would pass the cap; from `turn` on, the dialogue alone. A turn longer than the cap comes whole all the same.
 */
export function trialReport(trial: Trial, ending: string, turn?: number): string
{
    const turns = dialogueTurns(trial.folder);
    const files = filesText(trial);

    if (turn !== undefined) {
        return dialoguePage(fromTurn(trial, turns, turn), reportCap, true, files);
    }

    const head = [ending, "", reportText, "", "What the engine did in the copy once its master took it, the party made included, hidden lines too:", ...engineLines(trial.folder), ""].join("\n");

    if (turns.length === 0) {
        return [head, "The trial has no dialogue: it ended before the master's first narration.", "", files].join("\n");
    }

    const intro = "The dialogue, the master's and the player's by turn, with the questions, the table's lines and the tools the master used:";
    return [head, intro, "", dialoguePage(turns, reportCap - head.length - intro.length - 3, false, files)].join("\n");
}

// The turns from the one asked on; refused where the trial has no dialogue, or none from there.
function fromTurn(trial: Trial, turns: DialogueTurn[], turn: number): DialogueTurn[]
{
    if (turns.length === 0) {
        throw new Refusal(`Trial ${trial.state.number} has no dialogue: it ended before the master's first narration, as trial report says.`, "trial-no-dialogue");
    }

    const from = turns.filter((one) => one.number >= turn);

    if (from.length === 0) {
        const last = turns.at(-1)?.number ?? 0;
        throw new Refusal(`The dialogue of trial ${trial.state.number} goes from turn ${turns[0]?.number ?? 0} to ${last}: give turn one of those.`, "trial-no-turn", {
            turn: String(turn),
            last: String(last),
        });
    }

    return from;
}

// The turns that fit in the room left, then the line that says where the dialogue goes on, or the files once it is all given; at least one turn when forced.
function dialoguePage(turns: DialogueTurn[], room: number, forced: boolean, files: string): string
{
    const tail = Math.max(files.length, goesOn(Number.MAX_SAFE_INTEGER).length) + 2;
    const taken: DialogueTurn[] = [];
    let used = 0;

    for (const one of turns) {
        const size = one.text.length + 2;
        const whole = taken.length === turns.length - 1 && used + size + files.length + 2 <= room;

        if (used + size + tail > room && !whole && !(forced && taken.length === 0)) {
            break;
        }

        taken.push(one);
        used += size;
    }

    const next = turns[taken.length];
    return [...taken.map((one) => one.text), next === undefined ? files : goesOn(next.number)].join("\n\n");
}

function goesOn(turn: number): string
{
    return `The dialogue goes on: trial report, turn ${turn}.`;
}

// Where the trial's files are, for an app that reads files: only those there.
function filesText(trial: Trial): string
{
    const dialogue = transcriptFile(trial.folder);
    const log = trialLogFile(trial.folder);
    const kept = [
        ...(existsSync(dialogue) ? [`the dialogue in ${dialogue}`] : []),
        ...(existsSync(log) ? [`the log of the campaign it was played in, a JSON line for each thing the engine did, in ${log}`] : []),
    ];
    const copy = `The campaign itself stays in ${trial.state.copy} until the next trial.`;
    return kept.length === 0 ? copy : `For an app that reads files: ${kept.join("; ")}. ${copy}`;
}

// The dialogue by turn: the blocks of transcript.md headed ## Turn N, those of the same turn together; none where it has none.
function dialogueTurns(folder: string): DialogueTurn[]
{
    const file = transcriptFile(folder);
    const text = existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n").trim() : "";
    const turns: DialogueTurn[] = [];

    for (const block of text.split(/\n(?=## Turn \d+ · )/)) {
        const number = Number(/^## Turn (\d+) · /.exec(block)?.[1] ?? turns.at(-1)?.number ?? 0);
        const last = turns.at(-1);

        if (block.trim() === "") {
            continue;
        }

        if (last?.number === number) {
            last.text = `${last.text}\n\n${block.trim()}`;
        } else {
            turns.push({ number, text: block.trim() });
        }
    }

    return turns;
}

// What the engine did in the copy, a line each, once the master took it, the party made included: the copy's own setup before it is the trial's, not the adventure's.
// The lines the copy starts with, made by the trial as it made the copy: the campaign, its settings and the adventure installed.
const copySetup = new Set(["campaign-created", "config-changed", "adventure-installed"]);

function engineLines(folder: string): string[]
{
    const file = trialLogFile(folder);

    if (!existsSync(file)) {
        return ["- No log of the copy was kept."];
    }

    const entries = readFileSync(file, "utf8").split(/\r?\n/).flatMap(logEntryOf);
    const start = entries.findIndex((entry) => !copySetup.has(entry.type));

    if (start === -1) {
        return ["- The master did nothing in the copy."];
    }

    const lines = entries.slice(start).map(entryLine);
    const kept: string[] = [];
    let size = 0;

    for (const line of lines) {
        if (kept.length === mostLines || size + line.length + 1 > summaryCap) {
            break;
        }

        kept.push(line);
        size += line.length + 1;
    }

    return kept.length < lines.length ? [...kept, `- and ${lines.length - kept.length} more in the log.`] : kept;
}

// A line of the log, or none where it is broken.
function logEntryOf(line: string): LogEntry[]
{
    try {
        const entry = JSON.parse(line) as Partial<LogEntry> | null;
        return typeof entry?.type === "string" ? [{ ...entry, data: typeof entry.data === "object" && entry.data !== null ? entry.data : {} } as LogEntry] : [];
    } catch {
        return [];
    }
}

// A line of the log in words, any game's: the game's date, who acted, what, hidden or not, and its details; a roll with who rolled, why and what came.
function entryLine(entry: LogEntry): string
{
    const what = entry.visibility === "hidden" ? `${entry.type}, hidden` : entry.type;
    const head = [entry.date, entry.by, what].filter((part) => typeof part === "string" && part !== "").join(" · ");
    const details = entry.type === "roll" ? rollDetails(entry.data) : Object.entries(entry.data).flatMap(([key, value]) => detail(key, value));
    return cut(`- ${head}${details.length === 0 ? "" : `: ${details.join("; ")}`}`);
}

function rollDetails(data: Record<string, unknown>): string[]
{
    return [data.who, data.why ?? data.check, data.result].filter((part) => typeof part === "string" && part !== "").map((part) => plain(part as string));
}

// A field of a line's data: a plain value as key value, a list of plain values joined, an object by its fields and their plain values, a list of objects by
// how many; nothing for an empty one.
function detail(key: string, value: unknown): string[]
{
    if (value === null || value === undefined) {
        return [];
    }

    if (Array.isArray(value)) {
        return value.length === 0 ? [] : value.every(isPlain) ? [`${key} ${value.map((one) => plain(String(one))).join(", ")}`] : [`${key} (${value.length})`];
    }

    if (typeof value === "object") {
        const fields = Object.entries(value).map(([field, inner]) => [field, ...detail(field, inner).map((said) => said.slice(field.length + 1))].join(" ").trim());
        return fields.length === 0 ? [] : [`${key} ${fields.join(", ")}`];
    }

    return isPlain(value) ? [`${key} ${plain(String(value))}`] : [];
}

function isPlain(value: unknown): boolean
{
    return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

// A value on one line: a map or a text of many lines read as one.
function plain(text: string): string
{
    return text.replace(/\s+/g, " ").trim();
}

function cut(line: string): string
{
    const characters = [...line];
    return characters.length <= lineWidth ? line : `${characters.slice(0, lineWidth - 1).join("")}…`;
}
