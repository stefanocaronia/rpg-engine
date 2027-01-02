import { basename, resolve } from "node:path";
import { z } from "zod";
import { campaignKind, codexPlaces, createCampaign, difficulties, findCampaign, lethalities, refreshUserHostFiles, rememberChoice, updateHostFiles } from "../campaign/index.ts";
import { type CampaignKind, campaignKinds } from "../core/campaign-kinds.ts";
import { type Context } from "../core/context.ts";
import { appendLogEntry, newLogEntry } from "../core/log.ts";
import { defineCommand } from "../core/registry.ts";
import { hostInstructions } from "../instructions/index.ts";
import { createWorld } from "../pages/index.ts";
import { campaignNote } from "./shared/campaign/mode.ts";
import { installedSystemName } from "./shared/campaign/world.ts";

export const init = defineCommand({
    name: "init",
    description: "Create a new campaign. "
        + "It writes the settings, the log, the world's folders, and the .mcp.json, AGENTS.md and CLAUDE.md through which an AI host finds these tools. "
        + "Given the folder of a campaign that exists, it only brings those files up to date. "
        + "Use it once, when the player starts a new campaign, with master true when you, the AI, create it: the answer then says what is still to agree with the player, to set with config. "
        + "With kind writing it starts an adventure to write with its author, for others to play: nothing is played in it, and what the folder is for never changes. "
        + 'Example: name "The Salt Isles", language en.',
    group: "campaign",
    positionals: ["folder"],
    input: z.object({
        folder: z.string().optional().describe("folder of the new campaign; the current folder if left out"),
        name: z.string().trim().min(1, "give the campaign a name, or leave name out for the folder's").optional().describe("name of the campaign; the folder's name if left out"),
        language: z.string().optional().describe("language of the game, as a code such as it or en"),
        system: z.string().optional().describe("game system: one of those installed"),
        difficulty: z.enum(difficulties).optional().describe(`how hard the world plays: ${difficulties.join(", ")}`),
        lethality: z.enum(lethalities).optional().describe(`what a fall means: ${lethalities.join(", ")}`),
        master: z.boolean().optional().describe("true when you, the AI, create the campaign: the answer adds what is still to agree with the player"),
        kind: z.enum(campaignKinds).optional().describe("what the campaign is for: game (left out too), to play it; writing, to write an adventure with its author for others to play"),
    }),

    run(input, context)
    {
        const folder = resolve(context.folder, input.folder ?? ".");

        // A campaign that exists keeps its settings: only the files through which the hosts find it are brought up to date, with the texts of its kind.
        if (findCampaign(folder) === folder) {
            const kind = campaignKind(folder);
            updateHostFiles(folder, context.platform, hostInstructions(kind));
            const otherKind = input.kind !== undefined && input.kind !== kind ? input.kind : undefined;
            return { root: folder, name: "", note: "", already: true, app: refreshUserFiles(context, folder), kind, otherKind, master: false };
        }

        const kind = input.kind ?? "game";

        if (kind === "writing" && (input.difficulty !== undefined || input.lethality !== undefined)) {
            throw new Error("Difficulty and lethality are a game's, and nothing is played while an adventure is written: leave them out of init with kind writing. Nothing was created.");
        }

        // Only an installed system (D-167), as it is installed.
        const system = input.system === undefined ? undefined : installedSystemName(input.system, context, "init");
        // A game is the campaign's kind unwritten: only one for writing says it (D-627).
        const settings = { name: input.name ?? basename(folder), ...(kind === "writing" ? { kind } : {}), language: input.language, system, difficulty: input.difficulty, lethality: input.lethality };
        const root = createCampaign(folder, settings, context.platform, hostInstructions(kind));
        createWorld(root);
        appendLogEntry(root, newLogEntry(context, "campaign-created", "public", settings));
        const app = refreshUserFiles(context, root);
        // What the next campaign's setup suggests (T-134).
        rememberChoice(context.home, root, "difficulty", settings.difficulty);
        rememberChoice(context.home, root, "lethality", settings.lethality);
        return { root, name: settings.name, note: input.master === true ? campaignNote(root, context) : "", already: false, app, kind, otherKind: undefined, master: input.master === true };
    },

    // The player reads it, who made the campaign in a terminal: what to do next. What the master still agrees with them only when the master made it (T-185).
    format(result)
    {
        // Antigravity's own settings, outside the campaign, said apart when they could not be written.
        const app = result.app === undefined ? [] : [result.app];

        if (result.already) {
            // What could not be written is outside the folder: the line says only what is true.
            // A kind asked of a campaign that has another: it stays as it was made.
            const kept = result.otherKind === undefined ? [] : [keptKind[result.kind]];
            const files = `its files for Claude Code, Codex, Antigravity and OpenCode${app.length > 0 ? " in this folder" : ""} are up to date.`;
            return [`${result.root} is already ${kindWords[result.kind]}: ${files}`, ...kept, ...app].join("\n");
        }

        if (result.kind === "writing") {
            return [
                `Created "${result.name}" in ${result.root}: a folder for writing an adventure with an AI co-author.`,
                writingLines.start,
                ...app,
                // The AI that made it is told to send the author to a new chat even when the setup lacks nothing.
                ...(result.master ? ["", ...(result.note === "" ? [] : [`For the co-author: ${result.note}`]), writingLines.newChat] : []),
            ].join("\n");
        }

        return [
            `Created the campaign "${result.name}" in ${result.root}.`,
            playLine,
            ...app,
            ...(result.note === "" ? [] : ["", `For the master: ${result.note}`]),
        ].join("\n");
    },
});

// How a campaign to play is played: in its page's chat, never in a chat opened by hand (D-658).
const playLine = "To play, run rpg open, or click RPG Engine's icon: in its window choose Add an existing campaign… and this campaign's folder, then press Open the chat.";

// What init tells of a campaign for writing (D-627): how the author starts, and, to the AI that made it, that the author writes in a new chat.
const writingLines = {
    start: "To write it, open Claude Code, Codex, Antigravity or OpenCode in this folder and say hello: your co-author asks how you want to work together.",
    newChat: "This chat started as a game master's: tell the author to open a NEW chat in that folder to write the adventure.",
};

// Each kind of campaign as init names one that exists.
const kindWords: Record<CampaignKind, string> = { game: "a campaign", writing: "an adventure being written" };

// What init says of a campaign asked to become the other kind: it stays what it is.
const keptKind: Record<CampaignKind, string> = {
    game: "It is a campaign to play and stays one: what a folder is for never changes. To write an adventure, run init in a new folder, kind writing.",
    writing: "It is an adventure being written and stays one: what a folder is for never changes. To make a campaign to play, run init in a new folder.",
};

/**
 * The engine's files in the player's home, as Antigravity's app reads them (D-578) and Codex trusts the hook of an adventure being written (T-256), and what could not be written;
 * none where the context has no home, as in the tests.
 */
function refreshUserFiles(context: Context, root: string): string | undefined
{
    // Codex's character agent comes with its trust, where no chat of the campaign runs without the fence.
    const campaign = { root, codex: codexPlaces(context), character: hostInstructions().character };
    return context.userHome === undefined ? undefined : refreshUserHostFiles(context.userHome, context.platform, campaign);
}
