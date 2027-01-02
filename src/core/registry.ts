import type { z } from "zod";
import type { Context } from "./context.ts";
import { files, FileStore, withFiles } from "./store.ts";

/** A command is defined once: the command line, the MCP server and later the dashboard API are generated from it. */
export interface Command<Schema extends z.ZodObject = z.ZodObject, Result = unknown>
{
    name: string;
    /** Written for an AI: what the command does (the first sentence, shown in the list of commands), when to use it, an example. */
    description: string;
    /** Commands that set up the campaign, or that are used while playing. */
    group: "campaign" | "game";
    input: Schema;
    /** The command changes nothing: hosts may run it without asking. */
    readOnly?: boolean;
    /** Hosts load the tool at once instead of on demand: for the ones the AI calls at the start of every chat. */
    alwaysLoad?: boolean;
    /** Fields the command line takes as positional arguments, in order. */
    positionals?: string[];
    /** The command asks the player directly: it exists only where the surface can (Context.player), never on the command line. */
    needsPlayer?: boolean;
    /** A character speaks for themselves in it (D-681): a host lists it only where the characters have chats of their own, at the table. */
    needsVoices?: true;
    /** The player may run it too, from an extension's code in the dashboard's page (D-510): only an extension's command says so. */
    forPlayer?: boolean;
    /** The command may wait for the player's answer, as an extension's that asks (D-505): the MCP server reports so meanwhile, and it runs everywhere. */
    waitsForPlayer?: boolean;
    /** It runs while the campaign's packages stop the game (D-613): the commands that show or mend it. */
    openWhileStopped?: true;
    /** The command plays the game: a campaign for writing has none of them (D-627). */
    playOnly?: true;
    /** The command serves only the writing of an adventure, as its trials (D-638): a campaign to play does not list it. */
    writingOnly?: true;
    /** What a host reads of the command in a campaign for writing, where it differs (D-627). */
    writingDescription?: string;
    /** The command may take minutes, as an installation: the MCP server reports its progress meanwhile, so that a host does not give up on it. */
    slow?: boolean;
    /** All it writes goes to the disk together at its end, or nothing does when anything stops it: for a command that only writes and removes files of text, and never waits. */
    allOrNothing?: true;
    run(input: z.infer<Schema>, context: Context): Result | Promise<Result>;
    /** Plain-text rendering of the result. */
    format(result: Result): string;
    /** Its answer is the player's own, as a file they brought: the master's screen closes only the lines for the master before it, if any (T-243). */
    playersOwn?: true;
    /** Pictures for the AI to see beside the text, as the player's own it looks at: the MCP server sends them with it; the text names them. */
    pictures?(result: Result): CommandPicture[];
}

/** A picture a command gives the AI to see: its bytes and their media type, as image/png. */
export interface CommandPicture
{
    data: Uint8Array;
    type: string;
}

export function defineCommand<Schema extends z.ZodObject, Result>(command: Command<Schema, Result>): Command<Schema, Result>
{
    // Each call reads and writes through a store of its own, which reads each file once, or through the session's that the MCP server keeps (D-137).
    const run: typeof command.run = (input, context) => (command.allOrNothing === true ? files().allOrNothing(() => command.run(input, context)) : command.run(input, context));
    return { ...command, run: (input, context) => withFiles(context.files ?? new FileStore(context.systemFolders), () => run(input, context)) };
}

/**
 * What keeps a field of a command's input from being given on the command line: one named no-x, read as turning x off, or json, read as answering in JSON
 * (review of 25 and 28 October); undefined for any other. A positional is never an option, so json is its name freely.
 */
export function commandLineFieldProblem(command: string, name: string, positional: boolean): string | undefined
{
    if (name.startsWith("no-")) {
        return `${command} has a field named ${name}, and none may start with no-, which the command line reads as turning ${name.slice(3)} off: rename it.`;
    }

    return name === "json" && !positional ? `${command} has a field named json, which the command line reads as answering in JSON: rename it.` : undefined;
}

/** Whether a field of a command's input is a flag, true or false, as --hidden. */
export function isBoolean(field: z.ZodType): boolean
{
    return baseType(field) === "boolean";
}

/** A list option can be given more than once, as in --set a=1 --set b=2; a field that also takes an object, through MCP, is a list here. */
export function isList(field: z.ZodType): boolean
{
    const definition = baseDefinition(field);
    return definition.type === "array" || (definition.type === "union" && (definition.options ?? []).some(isList));
}

/** The type of a field of a command's input, past optional, default and nullable: string, boolean, array… */
export function baseType(field: z.ZodType): string
{
    return baseDefinition(field).type;
}

function baseDefinition(field: z.ZodType): { type: string; innerType?: z.ZodType; options?: z.ZodType[]; }
{
    let definition = field.def as { type: string; innerType?: z.ZodType; options?: z.ZodType[]; };

    while (definition.innerType && ["optional", "default", "nullable"].includes(definition.type)) {
        definition = definition.innerType.def as typeof definition;
    }

    return definition;
}
