import { type HostId, hostIds } from "../../core/hosts.ts";
import { files } from "../../core/store.ts";
import { unfencedChatOpen } from "../codex.ts";
import { refuseCampaignLinks } from "../find-campaign.ts";
import { antigravityAppFile, antigravityHooksFile, antigravityInstalled, antigravityServerFile } from "./antigravity.ts";
import { characterAgentFile, characterAgentPath } from "./character-agents.ts";
import { claudeFile, claudeServerFile, claudeSettingsFile } from "./claude.ts";
import { codexConfigFile } from "./codex/config.ts";
import { codexHooksFile } from "./codex/fence.ts";
import type { CodexPlaces } from "./codex/places.ts";
import { codexRoleFile } from "./codex/role.ts";
import { codexFenceTrusted, writeCodexTrust } from "./codex/trust.ts";
import { type HostFile, writeHostFile } from "./file.ts";
import { agentsFile } from "./instructions.ts";
import { openCodeConfigFile, openCodePluginFile } from "./opencode.ts";

/** The files of the AI hosts at the top of a campaign, which are not the game's: a save leaves them as they are (SAV-2), Gemini CLI's of an older campaign too. */
export const hostFileNames = ["AGENTS.md", "CLAUDE.md", "CLAUDE.local.md", "GEMINI.md", "opencode.json"];

/** The engine's texts a campaign's host files carry: the start lines, and the character agent's instructions (D-490). */
export interface HostInstructions
{
    start: string;
    character: string;
    /** What Claude Code keeps of the chat as it summarizes it. */
    compact: string;
}

/**
 * The host files of a campaign that are missing or out of date, with the engine's texts given; a broken settings file of a host stops it with how to fix it.
 * Codex's character agent only with Codex's places given, where Codex trusts the campaign's fence.
 */
export function hostFileChanges(root: string, instructions: HostInstructions, platform: string, codex?: CodexPlaces): HostFile[]
{
    return hostFiles(root, instructions, platform, codex).map((file) => file()).filter((file) => file !== undefined);
}

/**
 * Brings the host files of a campaign up to date, as the MCP server starts: a file that cannot be read or written stays as it is, and none is written while a
 * folder they go in is a link, which the first command refuses with how to fix it. Codex's character agent only with Codex's places given, where Codex
 * trusts the campaign's fence and no chat runs without it, and taken away where not.
 */
export function refreshHostFiles(root: string, instructions: HostInstructions, platform: string, codex?: CodexPlaces): void
{
    try {
        refuseCampaignLinks(root);
    } catch {
        return;
    }

    for (const change of hostFiles(root, instructions, platform, codex)) {
        try {
            const file = change();

            if (file !== undefined) {
                writeHostFile(file);
            }
        } catch {
            // The game goes on with the file as it is.
        }
    }

    withdrawnRole(root, codex);
}

/**
 * Whether the campaign has the character agent in each host that has agents (D-490, D-580): looked at as the MCP server starts, before it writes its host
 * files, it says whether the chat found the agent, as the hosts read their agents only when a chat starts. Codex's counts only with its fence trusted in
 * Codex's home as the chat started (T-256): without it, as in the first chat after an update, the agent would have every tool of the chat.
 */
export function hasCharacterAgent(root: string, platform: string, codexHome?: string): Record<HostId, boolean>
{
    const found = (host: HostId): boolean => files().fresh(characterAgentPath(root, host)) !== undefined && (host !== "codex" || codexFenceTrusted(root, platform, codexHome));
    return Object.fromEntries(hostIds.map((host) => [host, found(host)])) as Record<HostId, boolean>;
}

/**
 * Brings up to date the engine's files outside any campaign, in the player's home: Antigravity's own servers, which its app reads for every folder (D-578),
 * when Antigravity is installed; and, given a campaign and Codex's home, Codex's trust in the campaign's hook for an adventure being written (T-256), then, given the character agent's
 * instructions, Codex's character agent where Codex trusts it: never while a chat of Codex runs, which may have started with the fence skipped and would find the
 * agent. What could not be written, with how to fix it; undefined when all is in order.
 */
export function refreshUserHostFiles(userHome: string, platform: string, campaign?: { root: string; codex?: CodexPlaces; character?: string; }): string | undefined
{
    const changes = [
        () => (antigravityInstalled(userHome, platform) ? antigravityAppFile(userHome, platform) : undefined),
        () => {
            if (campaign?.codex !== undefined) {
                writeCodexTrust(campaign.root, campaign.codex, platform);
            }

            return undefined;
        },
        () => {
            if (campaign?.codex === undefined || campaign.character === undefined) {
                return undefined;
            }

            // Never through a folder of the campaign that is a link, which would write it somewhere else.
            refuseCampaignLinks(campaign.root);
            return codexRoleFile(campaign.root, platform, campaign.codex, campaign.character);
        },
    ];
    const problems = changes.flatMap((change) => {
        try {
            const file = change();

            if (file !== undefined) {
                writeHostFile(file);
            }

            return [];
        } catch (error) {
            return [error instanceof Error ? error.message : String(error)];
        }
    });

    if (campaign?.character !== undefined) {
        withdrawnRole(campaign.root, campaign.codex);
    }

    return problems.length === 0 ? undefined : problems.join("\n");
}

// Codex's role taken away again where a chat without the fence began while it was written, as another process's chat may (T-256).
function withdrawnRole(root: string, codex: CodexPlaces | undefined): void
{
    try {
        if (codex !== undefined && unfencedChatOpen(codex.home, root)) {
            files().remove(characterAgentPath(root, "codex"));
        }
    } catch {
        // The chat's own server took it away as it began.
    }
}

function hostFiles(root: string, instructions: HostInstructions, platform: string, codex: CodexPlaces | undefined): (() => HostFile | undefined)[]
{
    return [
        () => agentsFile(root, instructions.start),
        () => claudeServerFile(root, platform),
        () => claudeFile(root, instructions.compact),
        () => claudeSettingsFile(root),
        ...hostIds.map((host) => () => (host === "codex" ? codexRoleFile(root, platform, codex, instructions.character) : characterAgentFile(root, host, instructions.character))),
        () => codexConfigFile(root, platform),
        () => codexHooksFile(root, platform),
        () => antigravityServerFile(root, platform),
        () => antigravityHooksFile(root),
        () => openCodeConfigFile(root, platform),
        () => openCodePluginFile(root),
    ];
}
