// The master in OpenCode: its program started with no terminal as `opencode acp`, spoken to by the Agent Client Protocol, in the campaign's folder.
import { acpModels, openAcp } from "../acp/index.ts";
import type { Failure, MasterChat, MasterDriver, MasterOptions } from "../chat.ts";
import { lackingServerFile } from "../program.ts";
import { inFolder, listingEnvironment, masterEnvironment, openCodeEnvironment, openCodeProgram, roleEnvironment } from "./program.ts";
import { openCodeAcp, webTools } from "./tools.ts";

/** OpenCode as the table drives it: the model a new chat proposes is the first OpenCode lists, the one it would play itself. */
export const openCode: MasterDriver = {
    open: openOpenCode,
    missing: (folder) => lacking(folder)?.why,
    lacking,
    program: openCodeProgram,
    environment: openCodeEnvironment,
    models: (options) => acpModels({ ...options, environment: listingEnvironment(inFolder(options.environment, options.folder), options.folder) }, openCodeAcp),
    model: "",
    efforts: ["minimal", "low", "medium", "high", "xhigh", "max"],
    effortsOnceChosen: true,
    web: webTools,
};

/** Opens the master's chat in the campaign's folder; or a character's own, whose role OpenCode reads from its folder, never from its first words. */
function openOpenCode(options: MasterOptions): MasterChat
{
    const environment = inFolder(options.environment, options.folder);

    if (options.role === undefined) {
        return openAcp({ ...options, environment: masterEnvironment(environment, options.allowed, options.folder) }, openCodeAcp);
    }

    const { role, ...rest } = options;
    return openAcp({ ...rest, allowed: [], environment: roleEnvironment(environment, options.folder, role) }, openCodeAcp, true);
}

/** What a campaign lacks for OpenCode: the file that names the game's server. */
function lacking(folder: string): Failure | undefined
{
    return lackingServerFile(folder, "opencode.json", openCodeAcp.name);
}
