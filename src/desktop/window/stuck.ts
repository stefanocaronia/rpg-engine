// The browser of one of the engine's own profiles that took a window and showed none, as one left stuck after a crash: PowerShell ends it, so that the window
// can be asked again of a browser started anew. Only the processes of that browser whose command line holds that profile's folder: never the player's own.
import { win32 } from "node:path";
import type { PlaceCommand } from "./windows.ts";

/**
 * What the check found: "fresh" where no process of the profile ran before the window was asked; "alive" where one did and shows a window that answers, which
 * is left alone; "ended" where those there showed none that answers and were ended.
 */
export type StuckProfile = "fresh" | "alive" | "ended";

/** PowerShell looking at the processes of `browser` started with the profile at `profile`, those started before `since` (ms since 1970), and ending them all where those show no window that answers. */
export function stuckCommand(browser: string, profile: string, since: number, systemRoot: string): PlaceCommand
{
    return {
        file: win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
        args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"],
        env: { RPG_STUCK_BROWSER: browser, RPG_STUCK_PROFILE: profile, RPG_STUCK_SINCE: String(since) },
        input: checking,
    };
}

/** What the check's last line says; undefined for anything else, as where PowerShell failed. */
export function readStuck(printed: string): StuckProfile | undefined
{
    const line = printed.trim().split(/\r?\n/).at(-1)?.trim() ?? "";
    return line === "fresh" || line === "alive" || line === "ended" ? line : undefined;
}

// One block, as PowerShell reads its standard input. The profile's folder, quoted or not, ending there: brave-campaign is never brave-campaign-old. A
// process gone meanwhile is passed over. Those ended are waited for, as the profile stays locked until they are gone.
const checking = `& {
trap { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
$ErrorActionPreference = 'Stop'
$name = [IO.Path]::GetFileName($env:RPG_STUCK_BROWSER)
$pattern = '--user-data-dir="?' + [regex]::Escape($env:RPG_STUCK_PROFILE) + '"?(\\s|$)'
$since = [DateTimeOffset]::FromUnixTimeMilliseconds([long]$env:RPG_STUCK_SINCE).LocalDateTime
$ours = @(Get-CimInstance Win32_Process -Filter "Name='$name'" | Where-Object { $_.ExecutablePath -eq $env:RPG_STUCK_BROWSER -and $_.CommandLine -match $pattern })
$before = @($ours | Where-Object { $_.CreationDate -lt $since })
if ($before.Count -eq 0) { 'fresh'; return }
foreach ($one in $before) {
    $process = Get-Process -Id $one.ProcessId -ErrorAction SilentlyContinue
    if ($null -ne $process -and $process.MainWindowHandle -ne [IntPtr]::Zero -and $process.Responding) { 'alive'; return }
}
$ids = @($ours | ForEach-Object { $_.ProcessId })
foreach ($id in $ids) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
Wait-Process -Id $ids -Timeout 5 -ErrorAction SilentlyContinue
'ended'
}

`;
