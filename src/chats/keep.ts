import { join } from "node:path";
import type { ChatFolders } from "../core/context.ts";
import { files } from "../core/store.ts";
import { antigravityChats } from "./antigravity.ts";
import { type Chat, chatText, readChatText, type UndoneStretch } from "./chat.ts";
import { claudeCodeChats } from "./claude-code.ts";
import { codexChats } from "./codex.ts";
import { openCodeChats } from "./opencode.ts";

/**
 * Copies into `target` each chat of the campaign in `root` that the hosts keep in `folders`, as text, when it is new, changed since it was copied, or copied
 * before the last of the loads that undid a stretch of it; a chat that does not read now is tried again the next time. Each is a file named by the day it
 * began, its host and its id. A chat that last changed before `since`, when the campaign was created, is of another campaign once in the same folder, and
 * stays out: by its last change and not its last message, as the chat that created the campaign may say nothing after it. How many it wrote.
 */
export function keepChats(root: string, target: string, folders: ChatFolders, platform: string, undone: UndoneStretch[], since?: string): number
{
    const written = keptNames(target);
    const lastLoad = Math.max(0, ...undone.map((stretch) => Date.parse(stretch.to)));
    const created = since === undefined ? 0 : Date.parse(since);
    let count = 0;

    const sources = [
        ...claudeCodeChats(folders.claudeCode, root),
        ...codexChats(folders.codex, root, platform),
        ...antigravityChats(folders.antigravity, root, platform),
        ...openCodeChats(folders.openCode, root, platform),
    ];

    for (const source of sources) {
        try {
            if (source.modified() < created) {
                continue;
            }

            const suffix = ` ${source.host} ${shortId(source.id)}.md`;
            const before = written.find((name) => name.endsWith(suffix));

            if (before !== undefined && (files().modified(join(target, before)) ?? 0) >= Math.max(source.modified(), lastLoad)) {
                continue;
            }

            const chat = source.read();
            const first = chat?.messages[0];

            if (chat === undefined || first === undefined) {
                continue;
            }

            files().write(join(target, `${first.at.slice(0, 10)}${suffix}`), chatText(chat, undone));
            count++;
        } catch {
            // Tried again the next time.
        }
    }

    return count;
}

/** The chats the campaign keeps as text in `target`, read back; a file rpg did not write is left out. Their host's own copy may be gone by now. */
export function keptChats(target: string): Chat[]
{
    return keptNames(target).flatMap((name) => {
        const chat = readChatText(files().text(join(target, name)) ?? "");
        return chat === undefined ? [] : [chat];
    });
}

function keptNames(target: string): string[]
{
    return files().entries(target).filter((entry) => !entry.isFolder && entry.name.endsWith(".md")).map((entry) => entry.name);
}

/** The end of a chat's id, which differs between chats started in the same minute, as the beginning of Codex's does not. */
function shortId(id: string): string
{
    return id.replaceAll("-", "").slice(-8);
}
