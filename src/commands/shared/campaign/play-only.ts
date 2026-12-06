// The commands that play the game, refused in a campaign for writing an adventure, where nothing is played (D-627).
import type { z } from "zod";
import { campaignKind, findCampaign } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { Refusal } from "../../../core/refusal.ts";
import type { Command } from "../../../core/registry.ts";
import { FileStore, withFiles } from "../../../core/store.ts";

/** A command that plays the game, refused when the campaign in the folder is for writing; any other is the command itself. */
export function playedOnly<Schema extends z.ZodObject, Result>(command: Command<Schema, Result>): Command<Schema, Result>
{
    if (command.playOnly !== true) {
        return command;
    }

    return {
        ...command,
        run: (input, context) => {
            refuseWhileWriting(command.name, context);
            return command.run(input, context);
        },
    };
}

/** The sentence that refuses a command that plays, in a campaign for writing. */
function writingRefusal(command: string): string
{
    return `This campaign is for writing an adventure, and nothing is played here: ${command} belongs to play. `
        + "Propose to the author what should happen instead, as an event, a secret or a step of a quest, and write it once they choose.";
}

function refuseWhileWriting(command: string, context: Context): void
{
    let writing = false;

    try {
        const root = findCampaign(context.folder);
        writing = root !== undefined && withFiles(context.files ?? new FileStore(context.systemFolders), () => campaignKind(root)) === "writing";
    } catch {
        // A campaign that does not read is the command's to say.
        return;
    }

    if (writing) {
        throw new Refusal(writingRefusal(command), "campaign-for-writing", { command });
    }
}
