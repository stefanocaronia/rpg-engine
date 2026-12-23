import type { RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { campaignKind, findCampaign } from "../../campaign/index.ts";
import { commands } from "../../commands/index.ts";
import { campaignExamples } from "../../commands/shared/examples.ts";
import type { CampaignKind } from "../../core/campaign-kinds.ts";
import type { Context } from "../../core/context.ts";
import { type Examples, neutralExamples, withExamples } from "../../core/examples.ts";
import { FileStore, withFiles } from "../../core/store.ts";
import { shownInput, shownSchema } from "./input.ts";
import type { AnyCommand } from "./types.ts";

/** What a host reads of each of the core's tools in the campaign of this context's folder: its description, then its parameters', with the examples of its system (D-518). */
export function toolDescriptions(context: Context): Record<string, string>
{
    const examples = examplesFor(context, new FileStore(context.systemFolders));
    const kind = kindFor(context, new FileStore(context.systemFolders));
    return Object.fromEntries(
        shownCommands(kind).map((command) => {
            const fields = Object.values(shownInput(command, examples).properties ?? {}).map((field) => field.description ?? "");
            return [command.name, [withExamples(describedFor(command, kind), examples), ...fields].join("\n")];
        }),
    );
}

/**
 * The host is shown each tool's parameters as they are, strict; the SDK lets any object through, so that runTool checks it and says how to call the tool:
 * a master who calls one without loading its schema reads its parameters in the answer, not zod's words before our handler.
 */
export function toolConfig(command: AnyCommand, examples: Examples, kind: CampaignKind = "game")
{
    const annotations = command.readOnly ? { readOnlyHint: true } : undefined;
    const meta = command.alwaysLoad ? { "anthropic/alwaysLoad": true } : undefined;
    return { description: withExamples(describedFor(command, kind), examples), inputSchema: shownSchema(command, examples), annotations, _meta: meta };
}

/** The core's commands a server lists for a campaign of this kind: in one for writing, none of those that play (D-627); in one to play, none of the writing's alone. */
export function shownCommands(kind: CampaignKind): AnyCommand[]
{
    return kind === "writing" ? commands.filter((command) => command.playOnly !== true) : commands.filter((command) => command.writingOnly !== true);
}

/** What the campaign of the server's folder is for, read through a store; a game where there is none, or where it does not read. */
export function kindFor(context: Context, store: FileStore): CampaignKind
{
    try {
        return withFiles(store, () => {
            const root = findCampaign(context.folder);
            return root === undefined ? "game" : campaignKind(root);
        });
    } catch {
        return "game";
    }
}

/**
 * Takes the tools that play away once the campaign of the folder has become one for writing, as one init made in this chat, and gives the others their
 * co-author's descriptions: the host hears that the list changed. Never the other way: a campaign's kind never changes (D-627).
 */
export function followWriting(tools: Map<AnyCommand, RegisteredTool>, asking: RegisteredTool[], kind: { shown: CampaignKind; }, now: CampaignKind, examples: Examples): void
{
    if (kind.shown === "writing" || now !== "writing") {
        return;
    }

    kind.shown = now;

    for (const [command, tool] of tools) {
        if (command.playOnly === true) {
            tool.remove();
            tools.delete(command);
            asking.splice(0, asking.length, ...asking.filter((one) => one !== tool));
        } else if (command.writingDescription !== undefined) {
            tool.update({ description: withExamples(command.writingDescription, examples) });
        }
    }
}

/** The examples for the campaign of the server's folder, read through a store; neutral where it has none, or where it does not read. */
export function examplesFor(context: Context, store: FileStore): Examples
{
    try {
        return withFiles(store, () => campaignExamples(findCampaign(context.folder), context));
    } catch {
        return neutralExamples;
    }
}

/** Gives the core's tools the examples of a system other than the one shown, as after config system: the host hears that the list changed. */
export function refreshExamples(tools: Map<AnyCommand, RegisteredTool>, examples: { shown: Examples; }, now: Examples, kind: CampaignKind): void
{
    if (JSON.stringify(now) === JSON.stringify(examples.shown)) {
        return;
    }

    examples.shown = now;

    for (const [command, tool] of tools) {
        tool.inputSchema = shownSchema(command, now);
        tool.update({ description: withExamples(describedFor(command, kind), now) });
    }
}

/** What a host reads of a command: in a campaign for writing, its description for the co-author where it has one (D-627). */
function describedFor(command: AnyCommand, kind: CampaignKind): string
{
    return kind === "writing" ? command.writingDescription ?? command.description : command.description;
}
