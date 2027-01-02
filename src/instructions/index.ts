// The game master's instructions, read from this package wherever it is installed (D-97). Depends only on the core's lists of hosts and kinds.
import { readFileSync } from "node:fs";
import type { CampaignKind } from "../core/campaign-kinds.ts";
import type { HostId } from "../core/hosts.ts";

/** A part of the instructions as a layer gives it: its text, and whether it takes the place of the layers below instead of adding to them (D-121). */
export interface PartLayer
{
    text: string;
    replace: boolean;
}

/**
 * The few lines that send a host to `instructions` and `status`: the MCP server's instructions, and the start of the campaign's AGENTS.md; the co-author's in
 * a campaign for writing (D-627).
 */
export function startInstructions(kind: CampaignKind = "game"): string
{
    return readInstructions(kind === "writing" ? "start-writing.md" : "start.md");
}

/**
 * What a campaign's host files carry of the instructions, by what the campaign is for (D-627): the start lines, the character agent's, which a host that has
 * agents gives the one that voices a character (D-490), and what a host keeps of the chat as it summarizes it, where it reads that from its file (D-618).
 */
export function hostInstructions(kind: CampaignKind = "game"): { start: string; character: string; compact: string; }
{
    return { start: startInstructions(kind), character: readInstructions("character.md"), compact: readInstructions(kind === "writing" ? "compact-writing.md" : "compact.md") };
}

// The host's own lines on calling the agent, after voices.md. Claude Code's names its tool: among the table's rpg tools alone, the master called it as one of theirs (T-518).
const hostVoices: Partial<Record<HostId, string>> = {
    claudeCode: "voices-claude-code.md",
    openCode: "voices-opencode.md",
    codex: "voices-codex.md",
    antigravity: "voices-antigravity.md",
};

/** When and how the master calls the character agent, in play, where the host has it (D-490), with the host's own way of calling it (D-580). */
export function voicesInstructions(way: string, host: HostId): string
{
    const own = hostVoices[host];
    // Always for the main characters, or for everyone, as the player chose, on top of the key moments (D-490).
    const more = way === "important" || way === "always" ? `\n\n${readInstructions(`voices-${way}.md`)}` : "";
    return `${readInstructions("voices.md")}${own === undefined ? "" : `\n\n${readInstructions(own)}`}${more}`;
}

/** When and how the master has a character speak for themselves, at the table, where each has a chat of their own (D-681). */
export function voicesSessionInstructions(way: string): string
{
    const more = way === "important" || way === "always" ? `\n\n${readInstructions(`voices-session-${way}.md`)}` : "";
    return `${readInstructions("voices-session.md")}${more}`;
}

/** What a character who speaks for themselves reads before who they are (D-681). */
export function characterSessionInstructions(): string
{
    return readInstructions("character-session.md");
}

/** The line that sends the master to the buttons, where the player sees them (D-148, D-279); for choices alone when the player rolls their own dice (ASK-8). */
export function buttonsInstructions(physicalDice: boolean): string
{
    return readInstructions(physicalDice ? "buttons-physical-dice.md" : "buttons.md");
}

/** The co-author's line of the buttons, where the author sees them (D-632): choices among proposals alone, never a roll. */
export function buttonsWritingInstructions(): string
{
    return readInstructions("buttons-writing.md");
}

/** The dashboard's page, whose chat the game is played in (D-658), and how the player uses it, for the master to help them (D-404). */
export function dashboardInstructions(): string
{
    return readInstructions("dashboard.md");
}

/** The game master's full instructions, as the `instructions` command gives them. */
export function masterInstructions(): string
{
    return readInstructions("core.md");
}

/** A section of the master's instructions by its title, up to the next one or the end, as the importer's brief takes the pages' rules; it throws when there is none. */
export function coreSection(title: string): string
{
    const lines = masterInstructions().split("\n");
    const start = lines.findIndex((line) => line.trim() === `## ${title}`);

    if (start === -1) {
        throw new Error(`core.md has no section "${title}": the instructions changed, so the code that reads it must change with them.`);
    }

    const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
    return lines.slice(start + 1, end === -1 ? undefined : end).join("\n").trim();
}

/** The core's text of a part of the instructions that a situation opens, such as combat (D-121); undefined when the core has none. */
export function corePart(name: string): string | undefined
{
    if (!/^[a-z][a-z0-9-]*$/.test(name)) {
        return undefined;
    }

    try {
        return readInstructions(`${name}.md`);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            return undefined;
        }

        throw error;
    }
}

/** A part through its layers, from the core up: each adds its text to those below, or takes their place when it says so (D-121); undefined when none has it. */
export function layeredPart(layers: (PartLayer | undefined)[]): string | undefined
{
    let text: string | undefined;

    for (const layer of layers) {
        if (layer !== undefined) {
            // A blank line between layers, so that a system's text never reads as the last item of the core's list.
            text = layer.replace || text === undefined ? layer.text : `${text}\n\n${layer.text}`;
        }
    }

    return text;
}

function readInstructions(name: string): string
{
    // From src/instructions/ and from dist/instructions/ alike, the package's instructions/ folder is two levels up.
    return readFileSync(new URL(`../../instructions/${name}`, import.meta.url), "utf8").replace(/\r\n/g, "\n").trim();
}
