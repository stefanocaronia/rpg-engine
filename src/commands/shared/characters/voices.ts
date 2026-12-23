// Who voices the characters (D-490): the character agent, where the chat has it, or the master.
import { campaignKind, readSettings } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { hostOfClient } from "../../../core/hosts.ts";
import { comparableText, sameName } from "../../../core/text.ts";
import { voicesInstructions } from "../../../instructions/index.ts";
import { isPlayerCharacter, type Page, secretNames, type World } from "../../../pages/index.ts";
import { firstInChat } from "../campaign/parts.ts";
import { knownLinks } from "./knowledge.ts";

/** Whether the character agent voices the characters (D-490, D-580): in a host that has agents, in a chat that has it, unless the master voices every character. */
export function agentVoices(root: string, context: Context): boolean
{
    const host = hostOfClient(context.host?.());
    return host !== undefined && context.characterAgents?.[host] === true && readSettings(root).voices !== "master";
}

/** The part Voices, when and how to call the character agent, for a campaign in play, with the host's own way of calling it; none where the agent does not voice the characters. */
export function voicesPart(root: string, context: Context): string
{
    const host = hostOfClient(context.host?.());
    return host !== undefined && agentVoices(root, context) ? voicesInstructions(readSettings(root).voices ?? "auto", host) : "";
}

/**
 * The secrets of the characters' own pages that the agent voicing them does not know yet, since only reveal gives them (VIEW-10): said where the master reads the page and
 * where they enter a scene, or a foe answers without knowing what they want (T-584); each once in a chat, as some are the master's and never the character's.
 * None for a player character, whose player knows what they know.
 */
export function ownSecretsNote(root: string, context: Context, world: World, pages: Page[]): string[]
{
    if (campaignKind(root) !== "game" || !agentVoices(root, context)) {
        return [];
    }

    const unknown = pages.filter((page) => page.type === "character" && !isPlayerCharacter(page)).flatMap((page) => {
        const names = unknownOwnSecrets(world, page).filter((name) => firstInChat(context, `own-secret ${comparableText(`${page.name}#${name}`)}`));
        return names.length === 0 ? [] : [`${page.name} (${names.join(", ")})`];
    });
    return unknown.length === 0 ? [] : [`Secrets of their own page that the agent voicing them does not know: ${unknown.join("; ")}. Before you call it, reveal to them those that they know of themselves.`];
}

function unknownOwnSecrets(world: World, page: Page): string[]
{
    const known = new Set(knownLinks(world, page).filter((link) => sameName([page.name], link.name) !== undefined).map((link) => comparableText(link.secret ?? "")));
    return secretNames(page.body).filter((name) => name !== "" && !known.has(comparableText(name)));
}
