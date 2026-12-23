import { z } from "zod";
import { requireCampaign } from "../campaign/index.ts";
import { defineCommand } from "../core/registry.ts";
import { stateCheckProblems } from "./shared/campaign/checks.ts";
import { campaignProblems, unwrittenNamesLine } from "./shared/campaign/problems.ts";
import { campaignWorld } from "./shared/campaign/world.ts";
import { packageCodeProblems } from "./shared/packages/code/index.ts";

export const validate = defineCommand({
    name: "validate",
    description: "Check the whole campaign and say how to fix each problem. "
        + "It checks unreadable files, standard fields, links to missing pages, sections or secrets, missing pictures, things in two places, repeated names, the settings and the log. "
        + "Use it when status reports problems, or after pages were changed by hand. Read-only, no parameters.",
    group: "game",
    openWhileStopped: true,
    readOnly: true,
    input: z.object({}),

    async run(input, context)
    {
        const root = requireCampaign(context.folder);
        const world = campaignWorld(root, context);
        const unwritten = unwrittenNamesLine(root, world);
        // And what keeps an extension's code from being used, which only loading it tells (D-441).
        const problems = [...campaignProblems(root, world, context), ...await packageCodeProblems(root, context), ...stateCheckProblems(root, context)];
        return { problems, ...(unwritten === "" ? {} : { unwritten }) };
    },

    format(result)
    {
        const tail = result.unwritten === undefined ? "" : `\n${result.unwritten}`;

        if (result.problems.length === 0) {
            return `No problems.${tail}`;
        }

        const lines = result.problems.map((problem) => `- ${problem.path === undefined ? "" : `${problem.path}: `}${problem.message}${problem.fix === undefined ? "" : ` Fix: ${problem.fix}.`}`);
        return `${result.problems.length} ${result.problems.length === 1 ? "problem" : "problems"}:\n${lines.join("\n")}${tail}`;
    },
});
