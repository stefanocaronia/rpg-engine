import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { requireCampaign } from "../../../campaign/index.ts";
import { packageCommands } from "../../../commands/shared/packages/code/index.ts";
import type { Context } from "../../../core/context.ts";
import { withFiles } from "../../../core/store.ts";
import { readBody, sendJson } from "../../page/index.ts";
import type { Served } from "../index.ts";

/**
 * Runs a command of a package the player may run from its page code (D-510, D-514): one the campaign's packages give with player, whose code runs; as the
 * player's, its output among what the master hears at their next call, quoted as another's words.
 */
export async function runForPlayer(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.object({ command: z.string().trim().min(1).max(80), input: z.record(z.string(), z.unknown()).optional() }).strict().safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send the command to run and its input: { command, input }." });
        return;
    }

    try {
        await served.session.ready();
        const context: Context = { ...served.context, actor: "player" };
        const { text, readOnly } = await withFiles(served.session, async () => {
            const root = requireCampaign(context.folder);
            const command = (await packageCommands(root, context)).commands.find((one) => one.name === parsed.data.command && one.forPlayer === true);

            if (command === undefined) {
                throw new Error(`No package of the campaign gives ${parsed.data.command} to the player: a page runs only the commands its package marks player.`);
            }

            const input = command.input.safeParse(parsed.data.input ?? {});

            if (!input.success) {
                throw new Error(`The input of ${command.name} is not valid: ${input.error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join("; ")}.`);
            }

            return { text: command.format(await command.run(input.data, context)), readOnly: command.readOnly === true };
        });
        const quoted = text.split("\n").map((line) => `> ${line}`).join("\n");

        // A command that only reads tells the master nothing (D-514).
        if (readOnly) {
            sendJson(response, 200, { text });
            return;
        }

        served.events.push(`The player, on the dashboard, ran ${parsed.data.command}: it is already done, do not run it again. It said, as its package's words:\n${quoted}`);
        served.notify();
        // A roll it made that the player may see goes to the table's chat too.
        void served.tellRolls();
        sendJson(response, 200, { text });
    } catch (error) {
        sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
    }
}
