// Who voices the characters: each in a chat of their own at the table (D-681); the character agent, where a chat without it has one (D-490); or the master.
import { campaignKind, readSettings, readTextSetting } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { hostOfClient } from "../../../core/hosts.ts";
import { comparableText, sameName } from "../../../core/text.ts";
import { voicesInstructions, voicesSessionInstructions } from "../../../instructions/index.ts";
import { isPlayerCharacter, type Page, secretNames, type World } from "../../../pages/index.ts";
import { firstInChat } from "../campaign/parts.ts";
import { knownLinks } from "./knowledge.ts";

/** Who voices a character who matters: the character at the table, the agent, or the master, as where the player chose the master for every character. */
export function characterVoice(root: string, context: Context): "table" | "agent" | "master"
{
    if (masterVoicesAll(root)) {
        return "master";
    }

    // At the table no agent is ever started: where no character can answer, as in the master's last turn before a new chat, the master voices them.
    if (context.voices !== undefined) {
        return context.voices.ready() ? "table" : "master";
    }

    return agentVoices(root, context) ? "agent" : "master";
}

/** Whether the character agent voices the characters (D-490, D-580): in a host that has agents, in a chat that has it, unless the master voices every character. */
export function agentVoices(root: string, context: Context): boolean
{
    const host = hostOfClient(context.host?.());
    return host !== undefined && context.characterAgents?.[host] === true && !masterVoicesAll(root);
}

/** Whether the player left every voice to the master, read even when another setting breaks campaign.yaml: a page is shown all the same. */
function masterVoicesAll(root: string): boolean
{
    return comparableText(readTextSetting(root, "voices") ?? "") === "master";
}

/** The part Voices, when and how a character speaks for themselves, for a campaign in play, in the way this chat has; none where the master voices them all. */
export function voicesPart(root: string, context: Context): string
{
    const voice = characterVoice(root, context);

    if (voice === "table") {
        return voicesSessionInstructions(readSettings(root).voices ?? "auto");
    }

    const host = hostOfClient(context.host?.());
    return host !== undefined && voice === "agent" ? voicesInstructions(readSettings(root).voices ?? "auto", host) : "";
}

/**
 * The secrets of the characters' own pages that they do not know yet where they speak for themselves, since only reveal gives them (VIEW-10): said where the master reads the page and
 * where they enter a scene, or a foe answers without knowing what they want (T-584); each once in a chat, as some are the master's and never the character's.
 * None for a player character, whose player knows what they know.
 */
export function ownSecretsNote(root: string, context: Context, world: World, pages: Page[]): string[]
{
    const voice = characterVoice(root, context);

    if (campaignKind(root) !== "game" || voice === "master") {
        return [];
    }

    const unknown = pages.filter((page) => page.type === "character" && !isPlayerCharacter(page)).flatMap((page) => {
        const names = unknownOwnSecrets(world, page).filter((name) => firstInChat(context, `own-secret ${comparableText(`${page.name}#${name}`)}`));
        return names.length === 0 ? [] : [`${page.name} (${names.join(", ")})`];
    });

    if (unknown.length === 0) {
        return [];
    }

    return voice === "table"
        ? [`Secrets of their own page that they do not know when they speak for themselves: ${unknown.join("; ")}. Before you call voice, reveal to them those that they know of themselves.`]
        : [`Secrets of their own page that the agent voicing them does not know: ${unknown.join("; ")}. Before you call it, reveal to them those that they know of themselves.`];
}

/** The secrets of a character's own page that they were not given, which only reveal gives them (VIEW-10). */
export function unknownOwnSecrets(world: World, page: Page): string[]
{
    const known = new Set(knownLinks(world, page).filter((link) => sameName([page.name], link.name) !== undefined).map((link) => comparableText(link.secret ?? "")));
    return secretNames(page.body).filter((name) => name !== "" && !known.has(comparableText(name)));
}
