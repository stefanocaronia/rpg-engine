import { parseArgs } from "node:util";
import { z } from "zod";
import { campaignKind, chosenPictureMaker, findCampaign } from "../campaign/index.ts";
import { commands } from "../commands/index.ts";
import { libraryRunner } from "../commands/shared/books/library-reader.ts";
import { loadCampaignCode, packageCommands } from "../commands/shared/packages/code/index.ts";
import { systemConfirm } from "../confirm/index.ts";
import { type Context, defaultContext, packagesFolder } from "../core/context.ts";
import { downloadBytes } from "../core/download.ts";
import { withExamples } from "../core/examples.ts";
import { baseType, type Command, commandLineFieldProblem, isBoolean, isList } from "../core/registry.ts";
import { FileStore, withFiles } from "../core/store.ts";
import { firstSentence } from "../core/text.ts";
import { getVersion } from "../core/version.ts";
import { systemPageReader } from "../documents/index.ts";
import { hostPictures, hostReader } from "../helpers/index.ts";
import { npmPackages } from "../packages/index.ts";
import { trialRunner } from "../server/trial/index.ts";
import { loadSystemCode } from "../systems/index.ts";

export interface CommandLineResult
{
    output: string;
    exitCode: number;
}

type AnyCommand = Command<any, any>;

// The one command that exists only on the command line: cli.ts starts the server when it comes alone.
const mcpDescription = "Start the MCP server for an AI host. Through it the host uses these commands as tools; the host starts it, with no options.";

/** The core's commands that call the hooks of the campaign's packages after their writes (D-514). */
const hookCommands = new Set(["ask", "change", "effect", "roll", "scene"]);

/** The `rpg` command line: finds the command, validates its input, runs it and renders the result. */
export async function runCommandLine(
    argv: string[],
    context: Context = {
        ...defaultContext(),
        // Who makes the pictures, as the campaign of the folder chose (D-572); else Claude's drawing.
        pictures: hostPictures(() => undefined, () => chosenPictureMaker(process.cwd())),
        // An import run apart by the MCP server uses the helper of the chat that started it.
        reader: hostReader(() => process.env.RPG_HOST || undefined),
        packages: npmPackages(packagesFolder()),
        confirm: systemConfirm(process.platform, process.env),
        ocr: systemPageReader(process.platform, process.env),
        readLibrary: libraryRunner(),
        download: downloadBytes,
        trials: trialRunner(),
        terminal: true,
    },
): Promise<CommandLineResult>
{
    // The systems' code, loaded once, before any command may call its hooks (D-448).
    context.systemCode ??= await loadSystemCode(context.systemFolders);
    const [commandName, ...args] = argv;

    // And the campaign's extensions', for the commands that call their hooks at once (D-514); never for package, which may take them away.
    if (hookCommands.has(commandName ?? "")) {
        await withFiles(context.files ?? new FileStore(context.systemFolders), () => loadCampaignCode(context));
    }

    if (commandName === undefined || commandName === "--help" || commandName === "-h") {
        return success(generalHelp(await campaignCommands(context), writingHere(context)));
    }

    if (commandName === "--version" || commandName === "-v") {
        return success(getVersion());
    }

    if (commandName === "mcp") {
        return success(`rpg mcp\n\n${mcpDescription}`);
    }

    const own = commands.some((candidate) => candidate.name === commandName) ? [] : await campaignCommands(context);
    const command = [...commands, ...own].find((candidate) => candidate.name === commandName);

    if (!command) {
        return failure(`Unknown command "${commandName}".\n\n${generalHelp(own, writingHere(context))}`);
    }

    if (command.needsPlayer) {
        return failure(`${command.name} works only in an AI app that shows the player a form; here, ask the player in words.`);
    }

    if (args.includes("--help") || args.includes("-h")) {
        return success(commandHelp(command));
    }

    try {
        return success(await runCommand(command, args, context));
    } catch (error) {
        return failure(error instanceof Error ? error.message : String(error));
    }
}

async function runCommand(command: AnyCommand, args: string[], context: Context): Promise<string>
{
    const { input, asJson } = readArguments(command, args);
    const parsed = command.input.safeParse(input);

    if (!parsed.success) {
        throw new Error(`Invalid input for "${command.name}":\n${z.prettifyError(parsed.error)}\nUsage: ${usage(command)}`);
    }

    const result = await command.run(parsed.data, context);
    return asJson ? JSON.stringify(result, null, 2) : command.format(result);
}

function readArguments(command: AnyCommand, args: string[]): { input: Record<string, unknown>; asJson: boolean; }
{
    const positionals = command.positionals ?? [];
    const options: Record<string, { type: "string" | "boolean"; multiple?: boolean; }> = { json: { type: "boolean" } };

    for (const [name, field] of inputFields(command)) {
        // A field the command line reads as something else would be lost, as an extension's might be.
        const problem = commandLineFieldProblem(command.name, name, positionals.includes(name));

        if (problem !== undefined) {
            throw new Error(problem);
        }

        if (!positionals.includes(name)) {
            options[name] = { type: isBoolean(field) ? "boolean" : "string", multiple: isList(field) };
        }
    }

    // A flag is turned off as --no-hidden, where a setting would turn it on, as the MCP server takes hidden: false.
    const parsed = parseArgs({ args, options, allowPositionals: true, allowNegative: true, strict: true, tokens: true });
    // The last positional, when it is a list, takes the arguments left before the first option, as in rpg move Ettore Lena --to Ossario.
    const last = positionals.at(-1);
    const takesRest = last !== undefined && isList(command.input.shape[last] as z.ZodType);
    const firstOption = parsed.tokens.findIndex((token) => token.kind === "option");
    const valuesOf = (tokens: typeof parsed.tokens): string[] => tokens.flatMap((token) => (token.kind === "positional" ? [token.value] : []));
    const given = takesRest && firstOption !== -1 ? valuesOf(parsed.tokens.slice(0, firstOption)) : parsed.positionals;
    const extra = takesRest ? valuesOf(parsed.tokens.slice(firstOption === -1 ? parsed.tokens.length : firstOption)) : parsed.positionals.slice(positionals.length);

    if (extra.length > 0) {
        const positionalAt = parsed.tokens.flatMap((token, index) => (token.kind === "positional" ? [index] : []));
        const firstExtra = takesRest ? (positionalAt.find((index) => index > firstOption) ?? -1) : (positionalAt[positionals.length] ?? -1);
        throw new Error(`Unexpected argument: ${extra.join(" ")}.${extraHint(command, parsed.tokens, options, firstExtra, given)}`);
    }

    checkRepeatedOptions(parsed.tokens, options);

    const input: Record<string, unknown> = {};

    for (const [name, value] of Object.entries(parsed.values)) {
        if (name !== "json") {
            input[name] = value;
        }
    }

    positionals.forEach((name, index) => {
        if (given[index] !== undefined) {
            input[name] = takesRest && name === last ? given.slice(index) : given[index];
        }
    });
    return { input, asJson: parsed.values.json === true };
}

/** A word of the command line as parseArgs reads it: an option, with the value it took, or a positional. */
type Token = { kind: string; name?: string; value?: string; };

/**
 * How to give the words the command line read as one too many, from the first of them: after a list option, that option once for each; after another option,
 * its value in quotes; else the list positional before the options, or a text positional in quotes.
 */
function extraHint(command: AnyCommand, tokens: Token[], options: Record<string, { multiple?: boolean; }>, firstExtra: number, given: string[]): string
{
    const positionals = command.positionals ?? [];
    const last = positionals.at(-1);
    const takesRest = last !== undefined && isList(command.input.shape[last] as z.ZodType);
    const stop = tokens.findIndex((token, index) => index >= firstExtra && token.kind !== "positional");
    const words = tokens.slice(firstExtra, stop === -1 ? tokens.length : stop).flatMap((token) => (token.value === undefined ? [] : [token.value]));
    const before = tokens[firstExtra - 1];
    const option = before?.kind === "option" && before.name !== undefined && before.value !== undefined ? { name: before.name, values: [before.value, ...words] } : undefined;
    const quote = (value: string): string => (/\s/.test(value) ? `"${value}"` : value);

    if (option !== undefined && options[option.name]?.multiple === true) {
        return ` Repeat --${option.name} for each of its values, such as ${option.values.map((value) => `--${option.name} ${quote(value)}`).join(" ")}.`;
    }

    const quoted = option === undefined ? undefined : `--${option.name} "${option.values.join(" ")}"`;

    if (takesRest) {
        return ` Give the ${last} before the options${quoted === undefined ? "" : `, or put a value with spaces in quotes, such as ${quoted}`}.`;
    }

    // A text given in several words: quote it. A word from a list, such as open, is not a text.
    const freeText = last !== undefined && baseType(command.input.shape[last] as z.ZodType) === "string";
    const text = freeText ? `"${[...given.slice(positionals.length - 1, positionals.length), ...words].join(" ")}"` : undefined;
    const example = quoted ?? text;
    return example === undefined ? "" : ` Put a value with spaces in quotes, such as ${example}.`;
}

/** An option that takes one value must not be given twice: the first value would be lost without a word. */
function checkRepeatedOptions(tokens: { kind: string; name?: string; }[], options: Record<string, { multiple?: boolean; }>): void
{
    const given: string[] = [];

    for (const token of tokens) {
        if (token.kind !== "option" || token.name === undefined || options[token.name]?.multiple === true) {
            continue;
        }

        if (given.includes(token.name)) {
            throw new Error(`Give --${token.name} only once.`);
        }

        given.push(token.name);
    }
}

function inputFields(command: AnyCommand): [string, z.ZodType][]
{
    return Object.entries(command.input.shape as Record<string, z.ZodType>);
}

/** The commands of the extensions of the campaign in the folder, if there is one (D-63): none where they do not load, which status says. */
async function campaignCommands(context: Context): Promise<AnyCommand[]>
{
    try {
        return await withFiles(context.files ?? new FileStore(context.systemFolders), async () => {
            const root = findCampaign(context.folder);
            return root === undefined ? [] : (await packageCommands(root, context)).commands;
        });
    } catch {
        return [];
    }
}

/** Whether the campaign in the folder is for writing an adventure (D-627); not when there is none, or it does not read. */
function writingHere(context: Context): boolean
{
    try {
        return withFiles(context.files ?? new FileStore(context.systemFolders), () => {
            const root = findCampaign(context.folder);
            return root !== undefined && campaignKind(root) === "writing";
        });
    } catch {
        return false;
    }
}

/** The commands in two groups, each with the first sentence of its description, and those of the campaign's extensions; in a campaign for writing, none that plays, elsewhere none of the writing's alone. */
function generalHelp(own: AnyCommand[], writing: boolean): string
{
    const width = Math.max(...[...commands, ...own].map((command) => command.name.length));
    const line = (name: string, description: string): string => `  ${name.padEnd(width)} ${firstSentence(withExamples(description))}`;
    const listed = (command: AnyCommand): boolean => !command.needsPlayer && !(writing && command.playOnly === true) && !(!writing && command.writingOnly === true);
    const groupLines = (group: string): string[] => commands.filter((command) => command.group === group && listed(command)).map((command) => line(command.name, command.description));
    return [
        `rpg-engine ${getVersion()}`,
        "",
        "Campaign:",
        ...groupLines("campaign"),
        line("mcp", mcpDescription),
        "",
        "Game:",
        ...groupLines("game"),
        "",
        ...(own.length === 0 ? [] : ["The campaign's extensions:", ...own.map((command) => line(command.name, command.description)), ""]),
        "Run `rpg <command> --help` for its options.",
    ].join("\n");
}

function commandHelp(command: AnyCommand): string
{
    const positionals = command.positionals ?? [];
    const optionLines = inputFields(command).map(([name, field]) => {
        const flag = positionals.includes(name) ? `<${name}>${isList(field) ? "..." : ""}` : `--${name}${isBoolean(field) ? "" : " <value>"}${isList(field) ? "..." : ""}`;
        return `  ${flag.padEnd(20)} ${withExamples(field.description ?? "")}`;
    });
    return [usage(command), "", withExamples(command.description), "", ...optionLines, `  ${"--json".padEnd(20)} print the result as JSON`].join("\n");
}

function usage(command: AnyCommand): string
{
    return ["rpg", command.name, ...(command.positionals ?? []).map((name) => `<${name}>${isList(command.input.shape[name] as z.ZodType) ? "..." : ""}`), "[options]"].join(" ");
}

function success(output: string): CommandLineResult
{
    return { output, exitCode: 0 };
}

function failure(output: string): CommandLineResult
{
    return { output, exitCode: 1 };
}
