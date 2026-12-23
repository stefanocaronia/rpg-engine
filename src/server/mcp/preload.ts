import { campaignKind, codexChatStarts, codexPlaces, findCampaign, hasCharacterAgent, refreshHostFiles, refreshUserHostFiles } from "../../campaign/index.ts";
import { commitSessionStart } from "../../commands/shared/campaign/git.ts";
import { campaignWorld } from "../../commands/shared/campaign/world.ts";
import type { Context } from "../../core/context.ts";
import { hostOfClient } from "../../core/hosts.ts";
import { SessionStore } from "../../core/session-store.ts";
import { withFiles } from "../../core/store.ts";
import { hostInstructions } from "../../instructions/index.ts";

/**
 * Reads the campaign of the server's folder, if there is one, before the first call needs it; a campaign that does not read waits for that call to say why.
 * Its start lines in AGENTS.md follow the engine, as after an update (D-97). Nothing is written once `chat` is no longer the context's, as after it left a
 * table: whether it was still the context's.
 */
export async function preload(context: Context, session: SessionStore, chat: Context["chat"]): Promise<boolean>
{
    try {
        await session.ready(true);

        if (context.chat !== chat) {
            return false;
        }

        withFiles(session, () => {
            const root = findCampaign(context.folder);

            if (root !== undefined) {
                session.track(root);
                const codex = codexPlaces(context);
                // A chat of Codex that starts without the fence trusted keeps Codex's character agent away while its process lives (T-256).
                const unfenced = chat?.unfenced === true || (codex !== undefined && !codexChatStarts(root, context.platform, codex, hostOfClient(context.host?.())));

                if (unfenced && chat !== undefined) {
                    chat.unfenced = true;
                }

                // An agent written now reaches only the chats after this one (D-490); one taken away now is missing in this one too.
                const before = hasCharacterAgent(root, context.platform, context.codexHome);
                refreshHostFiles(root, hostInstructions(campaignKind(root)), context.platform, codex);
                context.characterAgents = { ...before, codex: before.codex && !unfenced && hasCharacterAgent(root, context.platform, context.codexHome).codex };

                if (context.userHome !== undefined) {
                    const problem = refreshUserHostFiles(context.userHome, context.platform, { root, codex });

                    // The host keeps it in its log; rpg init in the campaign says it to the player.
                    if (problem !== undefined) {
                        console.error(`rpg mcp: ${problem}`);
                    }
                }

                campaignWorld(root, context);
                // What the last session left, committed as this one starts, where the campaign keeps itself in git (D-576).
                void commitSessionStart(root, context);
            }
        });
    } catch {
        // The call that needs the campaign reads it again, and says what is wrong.
    }

    return true;
}
