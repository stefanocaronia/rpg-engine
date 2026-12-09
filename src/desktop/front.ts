// A window of the engine's already open, brought to the front on Windows: the launcher's, when its icon is clicked again. PowerShell finds it by its title
// among the windows of the class every Chromium gives its own, restores it if it is down on the taskbar, and brings it forward.
import { win32 } from "node:path";
import { type BrowserSystem, realSystem } from "./browser.ts";

/** Brings to the front the window with exactly this title, of a Chromium, on Windows: whether one came forward; none where there is no such window. */
export async function bringToFront(title: string, systemRoot: string, system: BrowserSystem = realSystem): Promise<boolean>
{
    const powerShell = win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const ran = await system.run(powerShell, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"], { RPG_FRONT_TITLE: title }, fronting);
    return ran.ended && ran.printed.trim().split(/\r?\n/).at(-1)?.trim() === "front";
}

// Windows lets only the program in front bring another forward: where SetForegroundWindow alone is refused, this thread joins the input of the window in
// front for a moment, which lets it. Nothing fails: what goes wrong says "none", and the window opens as it did.
const frontWindow = `
using System;
using System.Runtime.InteropServices;
using System.Text;

namespace RpgEngine
{
    public static class FrontWindow
    {
        delegate bool EachWindow(IntPtr window, IntPtr data);

        [DllImport("user32.dll")] static extern bool EnumWindows(EachWindow each, IntPtr data);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
        [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr window);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int show);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr window);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr process);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("user32.dll")] static extern bool AttachThreadInput(uint thread, uint other, bool attach);

        const int restore = 9;

        public static string Bring(string title)
        {
            IntPtr found = IntPtr.Zero;
            EnumWindows((window, data) =>
            {
                if (found == IntPtr.Zero && Titled(window, title)) found = window;
                return true;
            }, IntPtr.Zero);

            if (found == IntPtr.Zero) return "none";
            if (IsIconic(found)) ShowWindow(found, restore);
            if (SetForegroundWindow(found) && GetForegroundWindow() == found) return "front";

            uint own = GetCurrentThreadId(), front = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero);
            AttachThreadInput(own, front, true);

            try
            {
                BringWindowToTop(found);
                SetForegroundWindow(found);
            }
            finally
            {
                AttachThreadInput(own, front, false);
            }

            return GetForegroundWindow() == found ? "front" : "none";
        }

        static bool Titled(IntPtr window, string title)
        {
            if (!IsWindowVisible(window) || GetWindowTextLength(window) != title.Length) return false;

            StringBuilder name = new StringBuilder(256);
            GetClassName(window, name, name.Capacity);

            if (name.ToString() != "Chrome_WidgetWin_1") return false;

            StringBuilder text = new StringBuilder(title.Length + 1);
            GetWindowText(window, text, text.Capacity);
            return text.ToString() == title;
        }
    }
}
`;

// The title comes in the environment, never in the script, which comes on the standard input, one block, plain ASCII, as the placing script does.
const fronting = `& {
[Console]::OutputEncoding = [Text.Encoding]::UTF8
trap { 'none'; exit 0 }
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${frontWindow}
'@
[RpgEngine.FrontWindow]::Bring([string]$env:RPG_FRONT_TITLE)
}

`;
