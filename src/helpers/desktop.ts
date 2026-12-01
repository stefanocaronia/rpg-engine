// The programs inside the desktop apps of Claude and OpenCode, which a player who installed only the app has (T-303): each runs outside its app, tried so on
// Windows only, where the apps keep them in the player's own folders; elsewhere not looked for yet.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { AppName } from "../core/context.ts";

/** The program inside a desktop app, by its full path, from the folders the `environment` names; undefined where the app is not there, or off Windows. */
export function desktopProgram(name: AppName, environment: NodeJS.ProcessEnv, platform: string = process.platform): string | undefined
{
    if (platform !== "win32") {
        return undefined;
    }

    if (name === "claude") {
        const roaming = variable(environment, "APPDATA");
        return roaming === undefined ? undefined : claudeInApp(join(roaming, "Claude", "claude-code"));
    }

    if (name === "opencode") {
        const local = variable(environment, "LOCALAPPDATA");
        const file = local === undefined ? undefined : join(local, "Programs", "ai.opencode.desktop", "resources", "opencode-cli.exe");
        return file !== undefined && isFile(file) ? file : undefined;
    }

    return undefined;
}

/** Claude Code as the Claude app keeps it, `<version>/<build>/claude.exe`: the newest version's, as the app updates it and may leave an older one. */
function claudeInApp(folder: string): string | undefined
{
    const versions = folders(folder).filter((one) => /^\d+(\.\d+)*$/.test(one)).sort(newestFirst);

    for (const version of versions) {
        const file = folders(join(folder, version)).map((build) => join(folder, version, build, "claude.exe")).find(isFile);

        if (file !== undefined) {
            return file;
        }
    }

    return undefined;
}

/** The names of the folders in a folder; none where it is not there. */
function folders(folder: string): string[]
{
    try {
        return readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    } catch {
        return [];
    }
}

/** Two versions as numbers, the newer first. */
function newestFirst(first: string, second: string): number
{
    const one = first.split(".").map(Number);
    const other = second.split(".").map(Number);

    for (let index = 0; index < Math.max(one.length, other.length); index++) {
        const difference = (other[index] ?? 0) - (one[index] ?? 0);

        if (difference !== 0) {
            return difference;
        }
    }

    return 0;
}

/** A variable of the environment whatever the case of its name, as Windows keeps them; undefined where it is empty. */
function variable(environment: NodeJS.ProcessEnv, wanted: string): string | undefined
{
    const value = Object.entries(environment).find(([key]) => key.toUpperCase() === wanted)?.[1];
    return value === undefined || value === "" ? undefined : value;
}

/** Whether a path is a file. */
function isFile(path: string): boolean
{
    try {
        return statSync(path).isFile();
    } catch {
        return false;
    }
}
