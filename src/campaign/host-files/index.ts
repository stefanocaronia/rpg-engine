// What an AI host reads in a campaign besides .mcp.json: AGENTS.md, opening with the start lines (D-97); CLAUDE.md, which imports it; Claude Code's settings,
// with its auto memory off, so that the master keeps nothing outside the campaign (D-242), the rpg server approved with its tools allowed (D-412) and no tasks in
// the background, so that the character agent answers within the master's turn (D-490), and the doorbell of the player's sentences (D-495); Codex's, with
// the rpg server and its memories off (D-362), and its hook that fences the character agent, trusted in Codex's own settings for an adventure being written
// (T-256) and by the table for a campaign to play (T-532); the character agent, the agent the master calls to voice a character, in each host that has
// agents (D-490, D-580); Antigravity's and OpenCode's, each with the rpg server and the doorbell (D-578). Gemini CLI is no longer set up (D-493): a campaign's .gemini/ stays as it is.
export { codexChatFenced, codexChatStarts } from "./codex/chats.ts";
export { codexFence, codexHookHash } from "./codex/fence.ts";
export { type CodexPlaces, codexPlaces } from "./codex/places.ts";
export { codexFenceTrust } from "./codex/trust.ts";
export { rpgServer, writeHostFile } from "./file.ts";
export { hasCharacterAgent, hostFileChanges, hostFileNames, type HostInstructions, refreshHostFiles, refreshUserHostFiles } from "./refresh.ts";
