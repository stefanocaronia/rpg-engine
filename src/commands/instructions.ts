import { z } from "zod";
import { campaignKind, findCampaign, readSettings } from "../campaign/index.ts";
import type { Context } from "../core/context.ts";
import { defineCommand } from "../core/registry.ts";
import { buttonsInstructions, buttonsWritingInstructions, coreSection, dashboardInstructions, masterInstructions } from "../instructions/index.ts";
import type { GameSystem } from "../systems/index.ts";
import { campaignMode, modePart } from "./shared/campaign/mode.ts";
import { valueParts } from "./shared/campaign/offers.ts";
import { lengthPart, mentorPart, partText, partyPart, situationPart, stylePart } from "./shared/campaign/parts.ts";
import { campaignSystem, campaignWorld } from "./shared/campaign/world.ts";
import { voicesPart } from "./shared/characters/voices.ts";
import { readOpenScene } from "./shared/scene/scene.ts";

// The parts instructions gives alone, when the master asks for them (D-532): how the player uses the dashboard.
const onRequestParts = ["dashboard"] as const;

export const instructions = defineCommand({
    name: "instructions",
    writingDescription: "Your instructions as the co-author of the adventure this folder holds, in full: how to write it with its author and use these tools. "
        + "Call it before your first reply in every chat, and again after the conversation has been summarized; then call status. Read-only.",
    description: "Your instructions as game master, in full: how to run this campaign and use these tools. They end with the part of the mode the campaign is in. "
        + "Call it before your first reply in every chat, and again after the conversation has been summarized; then call status. "
        + "With part dashboard, only how the player uses their dashboard, when they ask. Read-only.",
    group: "game",
    openWhileStopped: true,
    readOnly: true,
    alwaysLoad: true,
    input: z.object({
        part: z.enum(onRequestParts).optional().describe("only this part, when its situation asks for it: dashboard, how the player uses their dashboard, when they ask"),
    }),

    run(input, context)
    {
        if (input.part !== undefined) {
            return { text: requestedPart(context) };
        }

        // A chat that starts, or follows a summary, gets every part of the instructions again when its situation opens (D-97).
        context.told?.clear();
        const root = findCampaign(context.folder);

        // The co-author's, in a campaign for writing an adventure (D-627).
        if (root !== undefined && campaignKind(root) === "writing") {
            return { text: writingInstructions(root, context) };
        }

        // Where the host shows the player forms, or the dashboard shows its buttons, they take the place of the stop in words (D-148, D-279).
        const buttons = context.player !== undefined || context.page !== undefined;
        const parts = [
            masterInstructions(),
            modeText(context.folder, context),
            voicesText(context.folder, context),
            partyText(context.folder, context),
            mentorText(context.folder, context),
            styleText(context.folder, context),
            lengthText(context.folder, context),
            sceneText(context.folder, context),
            buttons ? buttonsInstructions(physicalDice(context.folder)) : "",
            // The dashboard, where the MCP server serves one, so that the master can tell the player how to use it (D-404).
            context.dashboard === undefined ? "" : dashboardInstructions(context.dashboard, context.chat?.atTable === true),
            // The opening of an evening, said to the player while the master read the game, reached them (playtest 15).
            "Now read where the game stands, writing nothing.",
        ];
        return { text: parts.filter((part) => part !== "").join("\n\n") };
    },

    format(result)
    {
        return result.text;
    },
});

/**
 * The co-author's instructions (D-627): the writing part, the buttons' line where the author sees them (D-632), then the rules of the world's pages from the master's, then how an adventure is built, each with the
 * game system's layer; without the system's where it does not read.
 */
function writingInstructions(root: string, context: Context): string
{
    let system: GameSystem | undefined;

    try {
        system = campaignSystem(root, context);
    } catch {
        system = undefined;
    }

    const pages = "The world's pages";
    // Where the host shows forms or the page its buttons, as in a game (D-632).
    const buttons = context.player !== undefined || context.page !== undefined ? [buttonsWritingInstructions()] : [];
    return [partText("writing", system) ?? "", ...buttons, `## ${pages}\n\n${coreSection(pages)}`, `## The adventure's rules\n\n${partText("adventure", system) ?? ""}`].join("\n\n");
}

/** How the player uses their dashboard (D-404, D-532): the core's with the system's, which instructions gives only when the player asks. */
function requestedPart(context: Context): string
{
    if (context.dashboard === undefined) {
        throw new Error("No dashboard is served in this chat: answer in words what the player asked.");
    }

    const root = findCampaign(context.folder);
    return partText("dashboard-guide", root === undefined ? undefined : campaignSystem(root, context)) ?? "";
}

/**
 * The part of the open scene's type, such as combat, for a chat that starts in the middle of a scene, where scene open will not give it (MOD-5, D-266); then it
 * counts as told; with turns in a scene of another type, the fight's too (D-593). None without a scene, or with one that does not read.
 */
function sceneText(folder: string, context: Context): string
{
    const root = findCampaign(folder);
    const scene = root === undefined ? undefined : readOpenScene(root).scene;

    if (root === undefined || scene === undefined) {
        return "";
    }

    try {
        const system = campaignSystem(root, context);
        const fight = scene.order !== undefined && scene.type !== "combat" ? situationPart("combat", context, system) : "";
        return [situationPart(scene.type, context, system), fight].filter((part) => part !== "").join("\n\n");
    } catch {
        return "";
    }
}

/** How to run the table for more than one living player character (D-480), where the campaign has them. */
function partyText(folder: string, context: Context): string
{
    const root = findCampaign(folder);

    try {
        return root === undefined ? "" : partyPart(context, campaignSystem(root, context), campaignWorld(root, context));
    } catch {
        return "";
    }
}

/** When and how to call the character agent (D-490): in play, in an AI app with subagents, when the chat has it as an agent of the campaign; none elsewhere. */
function voicesText(folder: string, context: Context): string
{
    const root = findCampaign(folder);

    try {
        return root === undefined || campaignMode(root, campaignWorld(root, context)) !== "play" ? "" : voicesPart(root, context);
    } catch {
        return "";
    }
}

/** The mentor's part, for the way the player wants the game taught (D-347); none when off, outside a campaign, or in one that does not read. */
function mentorText(folder: string, context: Context): string
{
    const root = findCampaign(folder);

    try {
        return root === undefined ? "" : mentorPart(root, context, readSettings(root).mentor);
    } catch {
        return "";
    }
}

/** How the master writes, as the player chose it (D-395), in session zero and in play; none in the setup, outside a campaign, or in one that does not read. */
function styleText(folder: string, context: Context): string
{
    const root = findCampaign(folder);

    try {
        return root === undefined || campaignMode(root, campaignWorld(root, context)) === "setup" ? "" : stylePart(root, context);
    } catch {
        return "";
    }
}

/** How long the campaign plays (D-558), past the setup; none when open, unchosen, or outside a campaign. */
function lengthText(folder: string, context: Context): string
{
    const root = findCampaign(folder);

    try {
        return root === undefined || campaignMode(root, campaignWorld(root, context)) === "setup" ? "" : lengthPart(root, context);
    } catch {
        return "";
    }
}

/** Whether the player rolls their own dice (ASK-8): then the buttons are for choices alone. */
function physicalDice(folder: string): boolean
{
    const root = findCampaign(folder);

    try {
        return root !== undefined && readSettings(root).dice === "physical";
    } catch {
        return false;
    }
}

/** The part of the mode the campaign is in, with its layers (MOD-5); none outside a campaign, or in one that does not read, where status says why. */
function modeText(folder: string, context: Context): string
{
    const root = findCampaign(folder);

    if (root === undefined) {
        return "";
    }

    try {
        const mode = campaignMode(root, campaignWorld(root, context));
        // In play, the parts of the values the campaign plays of its system's settings follow (DAT-18).
        return [modePart(mode, campaignSystem(root, context)) ?? "", mode === "play" ? valueParts(root, context) : ""].filter((part) => part !== "").join("\n\n");
    } catch {
        return "";
    }
}
