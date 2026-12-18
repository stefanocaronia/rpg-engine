// What a refusal of the table adds of the web: a master refused another tool still reads the web, behind the screen (D-589), with its host's own tools.
import type { ToolKind } from "./chat.ts";

/**
 * The line a refusal ends with, naming the host's tools that read the web (`MasterDriver.web`); none where the host names none, or where `allowed`, the
 * kinds the chat may use, has no reading of the web.
 */
export function webLine(web: string | undefined, allowed?: readonly ToolKind[]): string
{
    const open = allowed === undefined || allowed.includes("web") || allowed.includes("fetch");
    return web === undefined || !open ? "" : ` The web stays open to read: ${web}.`;
}
