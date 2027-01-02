// Who a character is, for a host that reads it from a file of the chat's own folder (D-681): never the campaign's, and gone with the chat.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Writes a file of a character's chat in its folder; its path. */
export function writeRoleFile(folder: string, name: string, text: string): string
{
    const path = join(folder, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    return path;
}
