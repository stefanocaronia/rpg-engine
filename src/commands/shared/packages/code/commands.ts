import { z } from "zod";
import { campaignFileName, campaignKind, findCampaign, requireCampaign } from "../../../../campaign/index.ts";
import type { Context } from "../../../../core/context.ts";
import type { PackageCommand } from "../../../../core/packages/api.ts";
import type { Problem } from "../../../../core/problem.ts";
import { type Command, commandLineFieldProblem, defineCommand } from "../../../../core/registry.ts";
import type { CodePackage } from "../../../../extensions/index.ts";
import { type GameSystem, loadSystemCode, systemHasCode } from "../../../../systems/index.ts";
import { campaignSystem } from "../../campaign/world.ts";
import { gated } from "../stops.ts";
import { type AskedInCommand, gameOf } from "./game.ts";
import { codeKey, leaveOut, packageCode } from "./load.ts";
import { campaignPackages, firstLine } from "./package.ts";
import { packageStateProblems } from "./state.ts";

/**
 * The commands of the campaign's packages whose code may run (D-63, D-428, D-441), as commands of rpg-engine: each runs with the game of D-436 and gives the
 * master its text; by name, the package and version that give it, so that a server knows when another takes its place.
 */
export async function packageCommands(root: string, context: Context): Promise<{ commands: Command[]; sources: Record<string, string>; problems: Problem[]; }>
{
    const taken = await engineCommandNames();
    const commands: Command[] = [];
    const sources: Record<string, string> = {};
    const problems: Problem[] = [];

    for (const code of campaignPackages(root, context)) {
        try {
            const own: Command[] = [];
            const given = await packageCode(code, context);

            for (const command of given?.commands ?? []) {
                own.push(asCommand(code, command, [...taken, ...commands.map((other) => other.name), ...own.map((other) => other.name)]));
            }

            commands.push(...own);
            own.forEach((command) => (sources[command.name] = codeKey(code)));
            leaveOut(code, undefined);
        } catch (error) {
            problems.push(codeProblem(code, error));
            leaveOut(code, firstLine(error));
        }
    }

    // A campaign for writing has no commands of its extensions, which play the game; their code's problems still show (D-627).
    return campaignKind(root) === "writing" ? { commands: [], sources: {}, problems } : { commands, sources, problems };
}

/** The names of a package's commands, its code loaded and checked as the campaign would use it; it throws what keeps it from being used. */
export async function packageCommandNames(code: CodePackage, context: Context): Promise<string[]>
{
    const taken = await engineCommandNames();
    const names: string[] = [];

    for (const command of (await packageCode(code, context))?.commands ?? []) {
        names.push(asCommand(code, command, [...taken, ...names]).name);
    }

    return names;
}

/** What keeps the code of the campaign's packages from being used, for validate and status: it loads them. */
export async function packageCodeProblems(root: string, context: Context): Promise<Problem[]>
{
    return [...(await packageCommands(root, context)).problems, ...packageStateProblems(root, context)];
}

/**
 * Loads the code of the campaign's packages, as an entry that calls their hooks starts (D-514), and again after package installs one: their hooks are called at
 * once, never waiting for an import. What keeps one from being used is kept for its hooks, and left to validate.
 */
export async function loadCampaignCode(context: Context): Promise<void>
{
    try {
        const root = findCampaign(context.folder);

        if (root !== undefined) {
            await packageCommands(root, context);
        }
    } catch {
        // A campaign that does not read loads nothing: the command says why.
    }
}

/**
 * The code of the campaign's game system when this process has not loaded it, as one installed in the chat that plays it (D-513 (1)): new to the process, it
 * is imported now, with the commands of the campaign's packages; a system loaded already, refused or broken, stays as it was.
 */
export async function loadNewSystemCode(context: Context): Promise<void>
{
    let system: GameSystem | undefined;

    // A campaign or a system that does not read loads nothing: the commands say why.
    try {
        const root = findCampaign(context.folder);
        system = root === undefined ? undefined : campaignSystem(root, context);
    } catch {
        return;
    }

    if (system === undefined || context.systemCode === undefined || context.systemCode[system.name] !== undefined || !systemHasCode(system.folder)) {
        return;
    }

    const loaded = (await loadSystemCode(context.systemFolders))[system.name];

    if (loaded !== undefined) {
        context.systemCode[system.name] = loaded;
        await loadCampaignCode(context);
    }
}

/** The names of rpg-engine's own commands, which no package's command may take; read when needed, as the list of commands holds this module. */
async function engineCommandNames(): Promise<string[]>
{
    return (await import("../../../index.ts")).commands.map((command) => command.name);
}

/** A command of a package as a command of rpg-engine, refused when its name is not the package's or is taken, or its description is too long. */
function asCommand(code: CodePackage, command: PackageCommand, taken: string[]): Command
{
    checkCommandShape(command);
    const name = command.name.trim();
    const words = command.description.split(/\s+/).length;

    if (name !== code.name && !name.startsWith(`${code.name}-`)) {
        throw new Error(`its command ${name} must be named ${code.name}, or start with ${code.name}-`);
    }

    if (taken.includes(name)) {
        throw new Error(`its command ${name} has the name of another command`);
    }

    if (words > descriptionWords) {
        throw new Error(`its command ${name} has a description of ${words} words, and ${descriptionWords} at most are read`);
    }

    return gated(defineCommand({
        name,
        description: command.description,
        group: "game",
        input: command.input,
        readOnly: command.readOnly,
        positionals: command.positionals,
        waitsForPlayer: command.needsPlayer,
        forPlayer: command.player === true,
        async run(input, called)
        {
            const campaign = requireCampaign(called.folder);
            const asked: AskedInCommand = {};

            try {
                const text: unknown = await command.run(input, gameOf(campaign, called, code, { asked }));

                if (typeof text !== "string") {
                    throw new Error(`The extension ${code.package}'s command ${name} gave no text: a command gives the master its answer as text. Tell its author.`);
                }

                return { text: [text, ...(asked.notes ?? [])].join("\n") };
            } finally {
                // The card of its last question, as it is after the dice, read once the call ends, however it ends (D-507).
                if (asked.card !== undefined) {
                    called.page?.cardEnded?.(asked.card);
                }
            }
        },
        format: (result) => result.text,
    }));
}

/** A package's command as its code must give it, for an author who writes it by hand: refused with the shape it takes. */
function checkCommandShape(command: PackageCommand): void
{
    const given = command as Partial<Record<keyof PackageCommand, unknown>>;
    const name = typeof given.name === "string" ? given.name.trim() : "";

    if (name === "") {
        throw new Error("a command has no name: give each command a name, the package's or one starting with it");
    }

    if (typeof given.description !== "string" || given.description.trim() === "") {
        throw new Error(`its command ${name} has no description: give it one, written for an AI`);
    }

    if (!(given.input instanceof z.ZodObject)) {
        throw new Error(`its command ${name} gives its input in another shape: give it as z.object({...}), with the z the kit gives`);
    }

    if (typeof given.run !== "function") {
        throw new Error(`its command ${name} has no run: give it run(input, game), which gives its answer as text`);
    }

    // A field the command line would read as something else is refused at once, never lost when the command runs.
    const positionals = Array.isArray(given.positionals) ? given.positionals : [];
    const problem = Object.keys(given.input.shape).map((field) => commandLineFieldProblem(`its command ${name}`, field, positionals.includes(field))).find((found) => found !== undefined);

    if (problem !== undefined) {
        throw new Error(problem.replace(/: rename it\.$/, ": rename it"));
    }
}

/** The longest description a command of a package may give the master, in words (D-441): it is read in every chat. */
const descriptionWords = 150;

function codeProblem(code: CodePackage, error: unknown): Problem
{
    const why = error instanceof Error ? error.message : String(error);
    const kind = code.kind === "system" ? "game system" : "extension";
    // The engine brings no system with code (D-513 (1)): a system's comes back with its package, as an extension's.
    const fix = `install it again, or another version, with package install ${code.name}`;
    return { path: campaignFileName, message: `The code of the ${kind} ${code.package} cannot be used: ${why}. Its commands are left out.`, fix };
}
