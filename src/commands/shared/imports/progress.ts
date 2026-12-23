import { doneImports, importAge, openImport, openingImport, runElsewhere } from "../../../importer/index.ts";
import { installedAdventures } from "../books/adventures.ts";
import { isImportRunning } from "./run.ts";

/** An import under way as the dashboard tells it (D-491 (11)): what it is doing, and how far; while its document is opened, its pages read by the OCR. */
export interface ShownImport
{
    title: string;
    step: "opening" | "pictures" | "reading" | "chat" | "choosing" | "writing" | "waiting" | "stopped";
    done?: number;
    of?: number;
}

/** The import under way as the dashboard tells it, if one is: from the document being opened to the world being written. */
export function importShown(root: string): ShownImport | undefined
{
    const opening = openingImport(root);

    if (opening !== undefined) {
        return opening.ocr === undefined ? { title: opening.title, step: "opening" } : { title: opening.title, step: "pictures", done: opening.ocr.done, of: opening.ocr.of };
    }

    const open = openImport(root);

    if (open === undefined) {
        return undefined;
    }

    const { state } = open;
    const running = isImportRunning(open.folder) || runElsewhere(open.folder) !== undefined;

    if (state.failed !== undefined && !running) {
        return { title: state.title, step: "stopped" };
    }

    if (state.phase === "choosing") {
        return { title: state.title, step: "choosing" };
    }

    // Nothing runs it, as after the computer started again, and it has not moved for a while: it waits for the master to call import (a runner about to start
    // is given that while).
    if (!running && state.inChat !== true && (importAge(open.folder) ?? 0) > pausedAfter) {
        return { title: state.title, step: "waiting" };
    }

    return state.phase === "writing"
        ? { title: state.title, step: "writing", done: state.done, of: state.steps?.length ?? 1 }
        : { title: state.title, step: state.inChat === true ? "chat" : "reading", done: state.done, of: state.pieces };
}

/** The line status gives while an import is under way, waits for the player, or is ready and not installed yet. */
export function importLine(root: string): string
{
    const open = openImport(root);

    if (open === undefined) {
        const installed = new Set(installedAdventures(root).map((adventure) => adventure.title));
        const ready = doneImports(root).map((done) => done.state.title).filter((title) => !installed.has(title));
        return ready.length === 0 ? "" : `Imported and not installed: ${ready.join(", ")}; import says where, package install adds one.`;
    }

    const { state } = open;

    if (state.inChat === true) {
        return `Import of ${state.title} in the chat: ${state.done} of ${state.pieces} pieces read; call import for the next.`;
    }

    const running = isImportRunning(open.folder) || runElsewhere(open.folder) !== undefined;

    if (state.failed !== undefined && !running) {
        return `Import of ${state.title} stopped: call import to try again.`;
    }

    if (state.phase === "choosing") {
        return `Import of ${state.title}: its starting points are ready, call import to see them.`;
    }

    // After the MCP server started again, nothing runs it until import is called.
    const told = `Import of ${state.title}: ${state.phase}, ${state.done} of ${state.phase === "reading" ? state.pieces : (state.steps?.length ?? 1)} done`;
    return running ? `${told}.` : `${told}; call import to go on.`;
}

// How long an import that nothing runs may stay still before the dashboard says it waits: a runner just started takes a moment to claim it.
const pausedAfter = 60_000;
