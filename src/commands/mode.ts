import { z } from "zod";
import { changeState, requireCampaign } from "../campaign/index.ts";
import type { Context } from "../core/context.ts";
import { appendLogEntry } from "../core/log.ts";
import { defineCommand } from "../core/registry.ts";
import { adventureToBuild } from "./shared/books/adventure-play.ts";
import { blockingMode, campaignMode, missingText, type Mode, modePart, modes } from "./shared/campaign/mode.ts";
import { valueParts } from "./shared/campaign/offers.ts";
import { adventurePart, lengthPart, situationPart } from "./shared/campaign/parts.ts";
import { campaignSaves, makeSave, type ResetPoint, savesWhy, saveText } from "./shared/campaign/saves.ts";
import { campaignSystem, campaignWorld } from "./shared/campaign/world.ts";
import { voicesPart } from "./shared/characters/voices.ts";
import { newDatedLogEntry, readPresent, realTimeNote } from "./shared/time/time.ts";

export const mode = defineCommand({
    name: "mode",
    description: "Move the campaign to another mode: setup (the settings, out of the game), session zero (the player character and the companions, made in play) or play. "
        + "It refuses while that mode's checklist is incomplete, saying what is missing; otherwise it gives the new mode's instructions. "
        + "Back to session zero to make a new player character. "
        + 'Example: to "session zero".',
    group: "game",
    playOnly: true,
    positionals: ["to"],
    input: z.object({
        to: z.enum(modes).describe(`the mode to enter: ${modes.join(", ")}`),
    }),

    run(input, context): { to: Mode; changed: boolean; dateless: boolean; clock?: string; part: string; start?: StartSave; }
    {
        const root = requireCampaign(context.folder);
        const world = campaignWorld(root, context);
        const from = campaignMode(root, world);

        if (from === input.to) {
            return { to: input.to, changed: false, dateless: false, part: "" };
        }

        // Into the setup always; into session zero and play, even back from play, only with the checklists before them complete (MOD-2).
        const blocked = blockingMode(input.to, root, context, world);

        if (blocked !== undefined) {
            throw new Error(`The campaign cannot enter ${input.to} yet: ${missingText(blocked)}. Then call mode again. Nothing changed.`);
        }

        changeState(root, { mode: input.to });
        appendLogEntry(root, newDatedLogEntry(root, context, "mode-changed", "public", { from, to: input.to }));
        const start = startSave(root, context, input.to);
        const system = campaignSystem(root, context);
        // Into play, how a session opens, and how to build an adventure when none is open or planned (D-530 (8)).
        const session = input.to === "play" ? situationPart("session", context, system) : "";
        const adventure = input.to === "play" && adventureToBuild(root, world) ? adventurePart("No quest is open or planned: before the first scene, build an adventure.", context, system) : "";
        return {
            to: input.to,
            changed: true,
            dateless: readPresent(root).date === undefined,
            // In a game that runs in real time its first date is the player's own (TIM-9).
            clock: input.to === "play" ? realTimeNote(root, context) : undefined,
            // Play's part with Voices, as instructions gives it, for a campaign that reaches play in the chat that made it (playtest 01).
            part: [
                modePart(input.to, system) ?? "",
                input.to === "play" ? valueParts(root, context) : "",
                input.to === "play" ? voicesPart(root, context) : "",
                session,
                adventure,
                // How long the campaign plays, for the adventure built now (D-558).
                input.to === "play" ? lengthPart(root, context, true) : "",
            ]
                .filter((part) => part !== "")
                .join("\n\n"),
            ...(start === undefined ? {} : { start }),
        };
    },

    format(result)
    {
        if (!result.changed) {
            return `The campaign is already in ${result.to}.`;
        }

        // The game starts with its first scene, and its date when it has none (D-103).
        const start = result.to !== "play"
            ? ""
            : ` ${result.clock === undefined ? "" : `${result.clock} `}Open the first scene${
                result.dateless && result.clock === undefined ? ", and set the game date with advance to, at its hour, such as day 1, 18:00" : ""
            }. Until it opens, the player reads only a line out of character, in the campaign's language.`;
        const saved = result.start === undefined ? "" : ` ${startText(result.start)}`;
        return [`The campaign is now in ${result.to}.${saved}${start}`, result.part].filter((block) => block !== "").join("\n\n");
    },
});

/** The save of a start, made or not, and which. */
type StartSave = { point: ResetPoint; saved?: string; unsaved?: string; };

/**
 * The saves the campaign starts over from (SAV-3, D-361): the first time it enters session zero with no save, the one before it; the first time it enters play,
 * with none made since, the start of play. A save that cannot be written never stops the mode, which is already changed: it says why.
 */
function startSave(root: string, context: Context, to: Mode): StartSave | undefined
{
    const saves = campaignSaves(root);
    const why = savesWhy(root);
    const point: ResetPoint | undefined = to === "session zero" && saves.length === 0
        ? "session zero"
        : to === "play" && saves.every((save) => why.get(save.number) === "session zero")
        ? "start"
        : undefined;

    if (point === undefined) {
        return undefined;
    }

    try {
        return { point, saved: saveText(makeSave(root, context, point, point)) };
    } catch (error) {
        return { point, unsaved: error instanceof Error ? error.message : String(error) };
    }
}

function startText(start: StartSave): string
{
    const which = start.point === "start" ? "Its start" : "Its state before session zero";
    const back = start.point === "start"
        ? "the save reset goes back to, if the player wants to start over"
        : "the save reset to session zero goes back to, if the player wants to start over with a new character";

    if (start.saved === undefined) {
        return `${which} could not be saved (${start.unsaved ?? ""}): make .saves a folder that can be written, then save make with saves free, if the player wants a point to start over from.`;
    }

    return `${which} is saved, ${start.saved}: ${back}.`;
}
