// The splash on Windows: RPG Engine's robot with its turning die, alone on the screen, with nothing around it, from the click on the icon until the launcher's
// window is there. PowerShell, which every Windows has, draws it with WPF: it takes no focus and has no button on the taskbar, and it ends with the process
// that asked for it. The other systems have no such thing at hand: there the window shows its page of the wait.
import { spawn } from "node:child_process";
import { win32 } from "node:path";
import { type SplashDrawings, splashDrawings } from "./drawing.ts";

/** The splash being shown: what takes it away, and what tells that it never came or went by itself, as where Windows lets no script run. */
export interface Splash
{
    close(): void;
    lost: Promise<void>;
}

/** The loading screen's files the splash is drawn from: the robot's and the die's, as SVG. */
export interface SplashPictures
{
    robot: string;
    die: string;
}

/** A program to run, hidden, with its script on its standard input, never on the command line. */
export interface SplashCommand
{
    file: string;
    args: string[];
    env: Record<string, string>;
    input: string;
}

/** The title of the splash's window, by which the one that takes its place finds it. */
export const splashTitle = "RPG Engine splash";

// As large as the page's loading screen draws the robot, in device-independent pixels, in the middle of what the launcher's window
// shows under its title bar, opened there in its place.
const robotSize = 192;
const titleBar = 16;
// How long a frame of the die stays, as on the page's loading screen; when the robot blinks first, then how often, and for how long, all in ms.
const frameLength = 40;
const firstBlink = 700;
const blinkEvery = 2200;
const blinkLength = 140;
// The longest it stays, in ms, whatever becomes of the process that asked for it.
const longest = 30_000;

/** Shows the splash, for the process `owner`, this one: nothing where its pictures do not read. */
export function showSplash(pictures: SplashPictures, systemRoot = process.env.SystemRoot ?? "C:\\Windows", owner = process.pid): Splash | undefined
{
    const command = splashCommand(pictures, systemRoot, owner);

    if (command === undefined) {
        return undefined;
    }

    const running = spawn(command.file, command.args, { env: { ...process.env, ...command.env }, windowsHide: true, stdio: ["pipe", "ignore", "ignore"] });
    const lost = new Promise<void>((done) => running.once("error", () => done()).once("exit", () => done()));
    // One that ends before it read all of the script closes its input: nothing to say then.
    running.stdin.on("error", () => undefined);
    running.stdin.end(command.input);
    // It never holds the process that asked for it.
    running.unref();
    (running.stdin as unknown as { unref?: () => void; }).unref?.();
    return { close: () => void running.kill(), lost };
}

/** PowerShell drawing the splash until it is ended, until `owner` ends, or for half a minute; undefined where the pictures do not read. */
export function splashCommand(pictures: SplashPictures, systemRoot: string, owner: number): SplashCommand | undefined
{
    const drawings = splashDrawings(pictures.robot, pictures.die);
    return drawings === undefined ? undefined : {
        file: win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
        args: ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-Command", "-"],
        env: { RPG_SPLASH_OWNER: String(owner), RPG_SPLASH_LONGEST: String(longest) },
        input: script(drawings),
    };
}

// The script comes on the standard input, one block, plain ASCII, as the placing script does; the drawings are the engine's own files, in quotes that expand
// nothing. The window is placed on the screen the pointer is on, where the player clicked. A Windows that shows no animations keeps the die still.
const script = ({ robot, blinking, frames }: SplashDrawings): string =>
    `& {
$ErrorActionPreference = 'Stop'
trap { exit 1 }
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Windows.Forms
$read = { param($xaml) $drawing = New-Object Windows.Media.DrawingImage ([Windows.Markup.XamlReader]::Parse($xaml)); $drawing.Freeze(); $drawing }
$robot = New-Object Windows.Controls.Image
$robot.Width = $robot.Height = ${robotSize}
$open = & $read '${robot}'
$shut = & $read '${blinking}'
$robot.Source = $open
$frames = New-Object Collections.ArrayList
$die = New-Object Windows.Controls.Image
$die.Width = $die.Height = ${robotSize * 0.4}
[Windows.Controls.Canvas]::SetLeft($die, ${robotSize * 0.3})
[Windows.Controls.Canvas]::SetTop($die, ${robotSize * 0.54})
[void]$frames.Add((& $read '${frames[0] ?? ""}'))
$die.Source = $frames[0]
$canvas = New-Object Windows.Controls.Canvas
[void]$canvas.Children.Add($robot)
[void]$canvas.Children.Add($die)
$window = New-Object Windows.Window
$window.Title = '${splashTitle}'
$window.WindowStyle = 'None'
$window.ResizeMode = 'NoResize'
$window.AllowsTransparency = $true
$window.Background = $null
$window.ShowInTaskbar = $false
$window.ShowActivated = $false
$window.Topmost = $true
$window.IsHitTestVisible = $false
$window.Width = $window.Height = ${robotSize}
$window.WindowStartupLocation = 'Manual'
$window.Content = $canvas
$room = [Windows.Forms.Screen]::FromPoint([Windows.Forms.Cursor]::Position).WorkingArea
$scale = [Windows.Forms.Screen]::PrimaryScreen.Bounds.Width / [Windows.SystemParameters]::PrimaryScreenWidth
$window.Left = ($room.X + $room.Width / 2) / $scale - ${robotSize / 2}
$window.Top = ($room.Y + $room.Height / 2) / $scale - ${robotSize / 2} + ${titleBar}
$owner = [Diagnostics.Process]::GetProcessById([int]$env:RPG_SPLASH_OWNER)
$until = [DateTime]::UtcNow.AddMilliseconds([int]$env:RPG_SPLASH_LONGEST)
$rest = @(${frames.slice(1).map((frame) => `'${frame}'`).join(",\n")})
$moving = [Windows.SystemParameters]::ClientAreaAnimation
$clock = [Diagnostics.Stopwatch]::new()
$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(20)
$timer.Add_Tick({
if ($owner.HasExited -or [DateTime]::UtcNow -gt $until) { $timer.Stop(); $window.Close(); return }
if (-not $moving) { return }
if ($frames.Count -le $rest.Count) { [void]$frames.Add((& $read $rest[$frames.Count - 1])) }
$at = $clock.ElapsedMilliseconds
$frame = [int][Math]::Floor($at / ${frameLength}) % ($rest.Count + 1)
if ($frame -lt $frames.Count) { $die.Source = $frames[$frame] }
$robot.Source = if ($at -ge ${firstBlink} -and ($at - ${firstBlink}) % ${blinkEvery} -lt ${blinkLength}) { $shut } else { $open }
})
$window.Add_ContentRendered({ $clock.Start(); $timer.Start() })
[void]$window.ShowDialog()
}

`;
