import { z } from "zod";
import { requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { defineCommand } from "../../core/registry.ts";
import { comparableText, sameName } from "../../core/text.ts";
import { isPlayerCharacter, livingPlayers, type Page, pageNamed, type World } from "../../pages/index.ts";
import { refuseWhileUntold, toldAtTable } from "../ask/story.ts";
import { refuseWhileUnseen } from "../shared/asking/buttons.ts";
import { firstInChat } from "../shared/campaign/parts.ts";
import { campaignWorld } from "../shared/campaign/world.ts";
import { keepsDiary } from "../shared/characters/thoughts.ts";
import { characterVoice, unknownOwnSecrets } from "../shared/characters/voices.ts";
import { textList, textsOf } from "../shared/inputs.ts";
import { readOpenScene } from "../shared/scene/scene.ts";
import { askedOf } from "./asked.ts";
import { diaryOf } from "./diary.ts";

type VoiceResult =
    | { kind: "spoke"; name: string; passage: string; keeps?: string; shown: boolean; unknown: string[]; }
    | { kind: "aside"; name: string; told: boolean; }
    | { kind: "silent"; name: string; why: string; told?: boolean; diary?: true; }
    | { kind: "diary"; name: string; text: string; };

export const voice = defineCommand({
    name: "voice",
    description: "Have a character who matters speak for themselves: in a chat of their own, which knows only what they know and heard, they answer with what they say and do, "
        + "and the player reads it on the page as it comes. Use it at the moments Voices names, then for every answer of theirs until the talk ends. "
        + "They hear by themselves, word for word, what was said and told since they last spoke: never sum it up. "
        + "You get their passage, already shown: never repeat or explain it, tell only what is around it; and Keeps, what they did not say, for you alone. "
        + "One character a call, one call at a time: the next hears the one before. If they cannot answer, the result says so. "
        + 'Example: character Mira, told "Corrado lays the letter on the table, open.", moment "He waits for your yes or no, and his hand shakes.", unheard ["I hope she does not notice the seal"].',
    group: "game",
    playOnly: true,
    needsVoices: true,
    slow: true,
    positionals: ["character"],
    input: z.object({
        character: z.string().describe("the character's page, such as Mira; a player's character only while their player is away"),
        unheard: textList.describe(
            "required, [] when they caught everything: the exact words, the player's or the story's, since they last spoke that their own eyes and ears could not catch, such as a thought, "
                + "a low voice to another, what a pocket holds, what only the player's character noticed, what happened elsewhere; of a long passage, its first and last words with … between. What you leave out of this list, they know",
        ),
        told: z.string().optional().describe(
            "story the player has not read yet that leads to this moment: it shows before they speak, and they hear it too. Never their own words or gestures, nor how it ends. A roll it tells keeps its mark. "
                + "What you write outside a call never reaches the player before they speak",
        ),
        moment: z.string().optional().describe(
            "what they see, hear or feel now that the story does not say, to them as you, in the campaign's language: how a roll landed, as they feel it, never its number; what is asked of them; "
                + "who came into the scene after the player's last words, what of them reached them. The player does not read it. Never what to notice, what to answer or how much, another's secret or a plan of yours",
        ),
        diary: z.boolean().optional().describe("true to have them write their diary instead of answering: the engine keeps it, and nothing shows in the chat"),
    }),

    async run(input, context): Promise<VoiceResult>
    {
        const root = requireCampaign(context.folder);
        const world = campaignWorld(root, context);
        const page = speaker(world, input.character.trim());
        const voices = context.voices;

        if (voices === undefined || characterVoice(root, context) !== "table") {
            return { kind: "silent", name: page.name, why: "characters speak for themselves only in the dashboard's own chat, and where the player's settings let them" };
        }

        if (input.diary === true) {
            return writeDiary(root, context, world, page);
        }

        refuseWhileUnseen(context);
        const told = toldAtTable(root, context, input.told);
        refuseWhileUntold(context, told);
        const asked = askedOf(root, context, world, page);

        if (asked.there.length === 0 && blank(input.moment) && told === undefined) {
            throw new Error(
                `Not asked. ${page.name} is not in the open scene, so nothing that was said reached them: if they are there, scene add, with ${page.name}, first; `
                    + "if it reaches them another way, as a letter or from afar, say in moment what does.",
            );
        }

        const unknown = unknownOwnSecrets(world, page).filter((name) => firstInChat(context, `own-secret ${comparableText(`${page.name}#${name}`)}`));
        const answer = await voices.answer({ ...asked, ...(told === undefined ? {} : { told }), moment: momentOf(root, page, asked, input.moment), unheard: textsOf(input.unheard) }, context.signal);

        if ("notSaid" in answer) {
            throw new Error(
                `Not asked. Nothing said holds these words of unheard: ${answer.notSaid.map((one) => `"${one}"`).join(", ")}. Quote them as they were written, or a long passage by its first and last words with … between.`,
            );
        }

        if ("unsure" in answer) {
            throw new Error(
                `Not asked yet. ${answer.unsure.map((one) => `${one.by} did not catch "${one.passage}"`).join("; ")}: did ${page.name}? Call again, with it in unheard if they did not, or as you did if they did.`,
            );
        }

        if ("earnest" in answer) {
            throw new Error(
                `Not asked yet. This seems said out of the story, in earnest, and ${page.name} would hear it: ${answer.earnest.map((one) => `"${one}"`).join(", ")}. `
                    + "Call again with each of these in unheard; or as you did, if it is of the story.",
            );
        }

        if ("before" in answer) {
            throw new Error(
                `Not asked yet. ${page.name} came in after the player's last words, and heard none of them: "${answer.before}". Call again, with what of them reached ${page.name}, word for word, in moment; or as you did, if nothing did.`,
            );
        }

        if ("failed" in answer) {
            return { kind: "silent", name: page.name, why: answer.failed, told: told !== undefined };
        }

        return "aside" in answer ? { kind: "aside", name: page.name, told: told !== undefined } : { kind: "spoke", name: page.name, ...answer, unknown };
    },

    format(result)
    {
        if (result.kind === "silent" && result.diary === true) {
            return `${result.name} cannot write now: write it yourself, with thoughts.`;
        }

        if (result.kind === "silent") {
            return `${result.name} cannot answer now (${result.why}): voice them yourself, without a word about it${result.told === true ? ", going on from told, which the player has read: never tell it again" : ""}.`;
        }

        if (result.kind === "aside") {
            return `${result.name} did not answer${
                result.told ? ", and the player has read told" : ", and nothing was shown"
            }: the player's words seem meant for you, in earnest. Answer them as yourself, all of it in *[OOC: …]*. If they belong to the story, call voice again, with those words in moment.`;
        }

        if (result.kind === "diary") {
            return `${result.name} wrote their diary: ${result.text}`;
        }

        const spoke = result.passage === ""
            ? `${result.name} says nothing and does nothing that shows: tell their silence, if it weighs.`
            : result.shown
            ? `${result.name} spoke, and the player has read it:\n\n${result.passage}`
            : `${result.name} spoke, and the player has not read it: tell it in your answer, word for word.\n\n${result.passage}`;
        const then = result.passage === "" || !result.shown
            ? ""
            : "Never repeat, sum up or explain it. Tell only what changed around it, or nothing: their last word waits for the player. Record what they decided or learned. Their next answer is a voice too.";
        const secrets = result.unknown.length === 0 ? "" : `They do not know these secrets of their own page: ${result.unknown.join(", ")}. Reveal to them those that are theirs to know, before their next answer.`;
        return [spoke, result.keeps === undefined ? "" : `Keeps, for you alone: ${result.keeps}`, then, secrets].filter((part) => part !== "").join("\n\n");
    },
});

/** The character who speaks: one of the campaign, living, whose player is not there to speak for them. */
function speaker(world: World, name: string): Page
{
    const page = pageNamed(world, name);

    if (page?.type !== "character" || page.system !== undefined) {
        throw new Error(`${page === undefined ? `There is no page ${name}` : `${page.name} is not a character of the campaign`}: give a character's name, or look for it with find. Nothing was asked.`);
    }

    if (isPlayerCharacter(page) && livingPlayers(world).length < 2) {
        throw new Error(`${page.name} is the player's character: what they say and do is the player's. Nothing was asked.`);
    }

    if (page.fields.status === "dead") {
        throw new Error(`${page.name} is dead. Nothing was asked.`);
    }

    return page;
}

async function writeDiary(root: string, context: Context, world: World, page: Page): Promise<VoiceResult>
{
    if (!keepsDiary(page)) {
        throw new Error(`${page.name} keeps no diary: only the campaign's characters do, never the player's. Nothing was asked.`);
    }

    const text = await diaryOf(root, context, world, page, context.signal);
    return text === undefined ? { kind: "silent", name: page.name, why: "they wrote nothing", diary: true } : { kind: "diary", name: page.name, text };
}

/** What the character is told of the moment; and that whoever reads the story does not know their name yet, where they do not. */
function momentOf(root: string, page: Page, asked: { shown?: string; }, moment: string | undefined): string
{
    const seen = Object.entries(readOpenScene(root).scene?.seen ?? {}).find(([name]) => sameName([name], page.name) !== undefined)?.[1];
    const unnamed = `Whoever reads the story does not know your name yet: write of yourself as they see you${seen === undefined ? "" : `, ${seen}`}, until your name is said.`;
    return [blank(moment) ? "" : moment!.trim(), asked.shown === undefined ? `(${unnamed})` : ""].filter((part) => part !== "").join("\n\n");
}

function blank(text: string | undefined): boolean
{
    return text === undefined || text.trim() === "";
}
