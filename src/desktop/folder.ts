// A campaign's folder opened outside the engine, for the player who wants to see or edit its files: in the system's file manager, or in VS Code where it
// is installed. Obsidian is left out: it opens only the folders already among its vaults.
import { posix, win32 } from "node:path";
import { type BrowserSystem, realSystem } from "./browser.ts";

/** What a folder opens in: the system's file manager, or VS Code. */
export type FolderApp = "files" | "code";

/** Opens a folder in the file manager or in VS Code: whether the program started; VS Code where it is not installed starts nothing. */
export async function openFolder(folder: string, app: FolderApp, platform: string, env: NodeJS.ProcessEnv = process.env, system: BrowserSystem = realSystem): Promise<boolean>
{
    const code = app === "code" ? vsCodeProgram(platform, env, system.exists) : undefined;

    if (app === "code" && code === undefined) {
        return false;
    }

    if (platform === "win32") {
        return await inFront(folder, code, env, system);
    }

    if (code === undefined) {
        return await system.start(platform === "darwin" ? "open" : "xdg-open", [folder]);
    }

    return platform === "darwin" ? await system.start("open", ["-a", code, folder]) : await system.start(code, [folder]);
}

/** VS Code on this computer: its program on Windows and Linux, its app on macOS; undefined where it is not installed. */
export function vsCodeProgram(platform: string, env: NodeJS.ProcessEnv, exists: (path: string) => boolean): string | undefined
{
    return vsCodePlaces(platform, env).find((place) => exists(place));
}

/** Where VS Code installs itself, then where the PATH's `code` says it is. */
function vsCodePlaces(platform: string, env: NodeJS.ProcessEnv): string[]
{
    const variable = (wanted: string): string => Object.entries(env).find(([key]) => key.toUpperCase() === wanted)?.[1] ?? "";
    const path = variable("PATH");

    if (platform === "win32") {
        const installed = [variable("LOCALAPPDATA") === "" ? "" : win32.join(variable("LOCALAPPDATA"), "Programs"), variable("PROGRAMFILES"), variable("PROGRAMFILES(X86)")]
            .filter((folder) => folder !== "")
            .map((folder) => win32.join(folder, "Microsoft VS Code", "Code.exe"));
        // The PATH holds VS Code's bin folder, with code.cmd, beside the program itself.
        const onPath = path.split(";").filter((folder) => folder !== "" && win32.basename(folder).toLowerCase() === "bin").map((folder) => win32.join(folder, "..", "Code.exe"));
        return [...installed, ...onPath];
    }

    if (platform === "darwin") {
        const home = variable("HOME");
        return ["/Applications/Visual Studio Code.app", ...(home === "" ? [] : [posix.join(home, "Applications", "Visual Studio Code.app")])];
    }

    return ["/usr/bin/code", "/snap/bin/code", ...path.split(":").filter((folder) => folder !== "").map((folder) => posix.join(folder, "code"))];
}

/**
 * On Windows, the folder in Explorer, or in VS Code where `code` is its program, in front: a program the launcher starts in the background gets its window
 * behind the browser's, so PowerShell starts it, waits for its window on the folder and brings that forward; Explorer's window already on the folder comes
 * forward in place of a new one. Where PowerShell started nothing, the program is started as it is.
 */
async function inFront(folder: string, code: string | undefined, env: NodeJS.ProcessEnv, system: BrowserSystem): Promise<boolean>
{
    const shell = `${env.SystemRoot ?? "C:\\Windows"}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
    const asked = { RPG_FOLDER: folder, RPG_PROGRAM: code ?? "" };
    const ran = await system.run(shell, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Sta", "-Command", "-"], asked, frontScript);

    if (ran.printed.startsWith("opened")) {
        return true;
    }

    // Explorer reads its own line, where a comma splits a path: the folder goes quoted as written, which a Windows path, never holding a quote, allows.
    return code === undefined ? await system.start("explorer.exe", [`"${folder}"`], { verbatim: true }) : await system.start(code, [folder]);
}

// A window of another program comes forward only from the program in front: where SetForegroundWindow alone is refused, this thread joins the input of
// the window in front for a moment, as that one's own would. VS Code's window on a folder has the folder's name between dashes in its title.
const frontWindow = `
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace RpgEngine
{
    public static class FrontWindow
    {
        delegate bool EachWindow(IntPtr window, IntPtr parameter);

        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr window);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int show);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")] static extern bool EnumWindows(EachWindow each, IntPtr parameter);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int most);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr process);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
        [DllImport("user32.dll")] static extern bool AttachThreadInput(uint thread, uint other, bool attach);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();

        public static bool Bring(IntPtr window)
        {
            if (IsIconic(window)) ShowWindow(window, 9);

            if (SetForegroundWindow(window) && GetForegroundWindow() == window) return true;

            uint own = GetCurrentThreadId(), front = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero);
            AttachThreadInput(own, front, true);

            try
            {
                BringWindowToTop(window);
                SetForegroundWindow(window);
            }
            finally
            {
                AttachThreadInput(own, front, false);
            }

            return GetForegroundWindow() == window;
        }

        // A visible window of a program by its process's name, with a part of its title, before the last, that is the name given.
        public static IntPtr Titled(string program, string name)
        {
            IntPtr found = IntPtr.Zero;
            EnumWindows(delegate (IntPtr window, IntPtr parameter)
            {
                if (!IsWindowVisible(window)) return true;

                StringBuilder text = new StringBuilder(1024);
                GetWindowText(window, text, text.Capacity);
                string[] parts = text.ToString().Split(new string[] { " - " }, StringSplitOptions.None);

                int at = Array.FindIndex(parts, delegate (string part) { return String.Equals(part.Trim(), name, StringComparison.OrdinalIgnoreCase); });

                if (at < 0 || at == parts.Length - 1) return true;

                uint process;
                GetWindowThreadProcessId(window, out process);

                try
                {
                    if (!String.Equals(Process.GetProcessById((int)process).ProcessName, program, StringComparison.OrdinalIgnoreCase)) return true;
                }
                catch (ArgumentException)
                {
                    return true;
                }

                found = window;
                return false;
            }, IntPtr.Zero);
            return found;
        }
    }
}
`;

// Explorer's window on the folder, the one there already, else a new one; or VS Code started on it, then its window: each waited for ten seconds at most.
// "opened" once the program is started, then whether its window came forward. Plain ASCII, on the standard input, run once the empty line after it comes.
const frontScript = `& {
trap { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${frontWindow}
'@
$folder = [string]$env:RPG_FOLDER
$program = [string]$env:RPG_PROGRAM
if ($program -eq '') {
    $shell = New-Object -ComObject Shell.Application
    function Find-Shown { foreach ($window in @($shell.Windows())) { try { if ($window.Document.Folder.Self.Path -ieq $folder) { return [IntPtr]$window.HWND } } catch { } } return [IntPtr]::Zero }
    $shown = Find-Shown
    if ($shown -eq [IntPtr]::Zero) { $shell.Open($folder) }
} else {
    $name = Split-Path -Leaf $folder
    function Find-Shown { [RpgEngine.FrontWindow]::Titled([IO.Path]::GetFileNameWithoutExtension($program), $name) }
    [void][Diagnostics.Process]::Start($program, '"' + $folder + '"')
    $shown = [IntPtr]::Zero
}
[Console]::Out.Write('opened ')
for ($look = 0; $look -lt 100 -and $shown -eq [IntPtr]::Zero; $look++) { Start-Sleep -Milliseconds 100; $shown = Find-Shown }
if ($shown -eq [IntPtr]::Zero) { [Console]::Out.Write('False'); exit 0 }
[Console]::Out.Write([RpgEngine.FrontWindow]::Bring($shown))
exit 0
}

`;
