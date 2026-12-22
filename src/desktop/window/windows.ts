// An application window placed on Windows from outside, by the process that opens it: a page cannot place its own window everywhere, as Brave shows it a
// made-up screen, and a browser running already takes no size or place for a new window from its command line. PowerShell, which every Windows has, starts
// the browser, waits for its new window, known for ours by its title, and gives it its size, scaled by that window's DPI, centred in the work area of the
// monitor it is on. One script at a time on the computer: two windows asked together are each placed by their own.
import { win32 } from "node:path";
import { type WindowsIdentity, windowsIdentity } from "../icon/index.ts";
import { type WindowKind, type WindowPlace, windowSizes } from "./sizes.ts";

/** A program to run, hidden, with what it needs in the environment and never in its script, and its script on its standard input. */
export interface PlaceCommand
{
    file: string;
    args: string[];
    env: Record<string, string>;
    input: string;
}

/** How the browser's new window is known for ours: a title among `exact`, or ending with one of `endings`, or holding `address`, as while its page loads. */
export interface WindowTitles
{
    exact: string[];
    endings: string[];
    address: string;
}

/**
 * A window kept out of the screens until its page is drawn, then shown at its place in one move, the splash there meanwhile (desktop/splash) closed as it
 * takes its place: the title its page has once it is drawn, and the splash's.
 */
export interface HeldWindow
{
    drawn: string;
    splash: string;
}

// How long the script waits for its turn, then for the browser's new window, in ms; and for a held window's page to be drawn, past which it is shown as it is.
const windowWait = 8000;
const drawnWait = 5000;

/**
 * PowerShell starting `browser` with `args`, then placing its new window, the one with a title of ours, as a window of `kind` goes, and giving it the engine's
 * identity on the taskbar, so that pinning it keeps the engine's icon and opens the engine again.
 */
export function placeCommand(browser: string, args: string[], kind: WindowKind, systemRoot: string, titles: WindowTitles, identity: WindowsIdentity = windowsIdentity(systemRoot), held?: HeldWindow): PlaceCommand
{
    const size = windowSizes[kind];
    return {
        file: win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
        args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"],
        env: {
            RPG_WINDOW_BROWSER: browser,
            RPG_WINDOW_ARGUMENTS: args.join("\n"),
            RPG_WINDOW_WIDTH: String(size.width),
            RPG_WINDOW_HEIGHT: String(size.height),
            RPG_WINDOW_SHARE: String(size.share),
            RPG_WINDOW_WAIT: String(windowWait),
            RPG_WINDOW_TITLES: titles.exact.join("\n"),
            RPG_WINDOW_ENDINGS: titles.endings.join("\n"),
            RPG_WINDOW_ADDRESS: titles.address,
            RPG_WINDOW_APP_ID: identity.id,
            RPG_WINDOW_RELAUNCH: identity.relaunch,
            RPG_WINDOW_ICON: identity.icon,
            RPG_WINDOW_DRAWN: held?.drawn ?? "",
            RPG_WINDOW_DRAWN_WAIT: String(drawnWait),
            RPG_WINDOW_SPLASH: held?.splash ?? "",
        },
        input: placing,
    };
}

/**
 * What the script's line says: where it placed the window, as the screen shows its frame; "found" where it saw the window and could not place it; "opened"
 * where it started the browser and saw no window of ours in time; nothing else.
 */
export function readPlaced(printed: string): WindowPlace | "found" | "opened" | undefined
{
    const line = printed.trim().split(/\r?\n/).at(-1)?.trim() ?? "";
    const placed = /^placed (\d+)x(\d+) at (-?\d+),(-?\d+)$/.exec(line);

    if (placed !== null) {
        return { width: Number(placed[1]), height: Number(placed[2]), left: Number(placed[3]), top: Number(placed[4]) };
    }

    return line === "opened" || line === "found" ? line : undefined;
}

// The window looked for: of the browser's own program, top-level, visible, of the class every Chromium gives its windows, not there before the browser was
// started, and with a title of ours; any other is never touched. The script holds a mutex of the whole computer from before it notes the windows there until
// it placed the new one, so that a window asked at the same time is not taken for this one; where its turn does not come in time, it starts the browser and
// places nothing. Its process speaks in physical pixels, per monitor, so that the sizes are scaled by each window's own DPI. Windows 11 draws an invisible
// border around a window: the size given is the frame the player sees, the border added around it. Once the browser was started, nothing fails: what goes
// wrong after says "opened", so that nobody starts it a second time.
const appWindow = `
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace RpgEngine
{
    public static class AppWindow
    {
        [StructLayout(LayoutKind.Sequential)]
        public struct Rect { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        struct MonitorInfo { public int Size; public Rect Monitor; public Rect Work; public uint Flags; }

        [StructLayout(LayoutKind.Sequential)]
        struct Point { public int X, Y; }

        delegate bool EachWindow(IntPtr window, IntPtr data);

        [StructLayout(LayoutKind.Sequential, Pack = 4)]
        struct PropertyKey { public Guid Format; public uint Id; }

        [StructLayout(LayoutKind.Explicit, Size = 24)]
        struct PropVariant { [FieldOffset(0)] public ushort Type; [FieldOffset(8)] public IntPtr Pointer; }

        [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
        interface IPropertyStore
        {
            void GetCount(out uint count);
            void GetAt(uint index, out PropertyKey key);
            void GetValue(ref PropertyKey key, out PropVariant value);
            void SetValue(ref PropertyKey key, ref PropVariant value);
            void Commit();
        }

        [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr window, ref Guid iid, out IPropertyStore store);
        [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant value);

        // System.AppUserModel's keys: the id, the command, the picture and the name a pinned window keeps.
        static readonly Guid appModel = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");
        const uint relaunchCommand = 2, relaunchIcon = 3, relaunchName = 4, appModelId = 5;
        const int maxPath = 260;

        [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] static extern bool EnumWindows(EachWindow each, IntPtr data);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
        [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr window);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
        [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr window);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
        [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
        [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point point, uint flags);
        [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor, int kind, out uint dpiX, out uint dpiY);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
        [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr window);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int show);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr window);
        [DllImport("user32.dll")] static extern bool AttachThreadInput(uint thread, uint other, bool attach);
        [DllImport("user32.dll", EntryPoint = "GetWindowThreadProcessId")] static extern uint ThreadOf(IntPtr window, IntPtr process);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int left, int top, int width, int height, uint flags);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out Rect rect, int size);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint id);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref int size);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

        static readonly IntPtr perMonitorAware = new IntPtr(-4);
        const uint nearestMonitor = 2;
        const int restore = 9;
        const int frameBounds = 9;
        const uint queryLimited = 0x1000;
        const uint keepSize = 0x1, noZOrder = 0x4, noActivate = 0x10, showWindow = 0x40;
        // Left of every screen, in device-independent pixels: far enough for any row of them, near enough for Windows to count it at any scale.
        const int outside = -10000;
        const uint closeWindow = 0x10;

        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string type, string title);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr first, IntPtr second);

        public static string Open(string browser, string arguments, int width, int height, double share, int wait, string titles, string endings, string address, string appId, string relaunch, string icon, string drawn, int drawnWait, string splash)
        {
            BeAware();
            Mutex turn = Turn();
            bool held = false;
            bool isHeld = drawn.Length > 0;
            IntPtr screen = PointerScreen();
            string started = arguments + "\\n" + Asked(screen, width, height, share, isHeld);

            try
            {
                held = Hold(turn, wait);

                if (!held)
                {
                    // Nobody will place it: on the screen at once, drawn or not.
                    Start(browser, arguments + "\\n" + Asked(screen, width, height, share, false));
                    return "opened";
                }

                HashSet<IntPtr> before = new HashSet<IntPtr>(BrowserWindows(browser));
                Start(browser, started);

                IntPtr window = IntPtr.Zero;

                try
                {
                    window = NewWindow(browser, before, wait, Lines(titles), Lines(endings), address);
                    if (window == IntPtr.Zero) return "opened";
                    Mark(window, appId, relaunch, icon);
                    if (isHeld) WaitDrawn(window, drawn, drawnWait);
                    string placed = Place(window, isHeld ? screen : IntPtr.Zero, width, height, share, splash);
                    Front(window);
                    return placed;
                }
                catch (Exception)
                {
                    // A window seen is there, placed or not: the launcher closes for it only then.
                    return window == IntPtr.Zero ? "opened" : "found";
                }
            }
            finally
            {
                if (held) turn.ReleaseMutex();
                if (turn != null) turn.Dispose();
            }
        }

        static void Start(string browser, string arguments)
        {
            Process.Start(new ProcessStartInfo(browser, CommandLine(arguments)) { UseShellExecute = true });
        }

        // The mutex of the whole computer, else of this session where another user's keeps it from this one; none where neither can be had.
        static Mutex Turn()
        {
            foreach (string name in new string[] { @"Global\\RpgEngineWindow", @"Local\\RpgEngineWindow" })
            {
                try
                {
                    return new Mutex(false, name);
                }
                catch (Exception)
                {
                }
            }

            return null;
        }

        // Whether this script's turn came within the wait: one left by a script that ended without giving it back is this one's.
        static bool Hold(Mutex turn, int wait)
        {
            if (turn == null) return false;

            try
            {
                return turn.WaitOne(wait);
            }
            catch (AbandonedMutexException)
            {
                return true;
            }
        }

        static string[] Lines(string text)
        {
            return text.Split(new char[] { '\\n' }, StringSplitOptions.RemoveEmptyEntries);
        }

        // Whether a window's title is one of ours: one of the page's titles, one that ends with one, or one that holds the page's address, never followed by
        // another digit of a port.
        static bool Ours(IntPtr window, string[] titles, string[] endings, string address)
        {
            StringBuilder text = new StringBuilder(GetWindowTextLength(window) + 1);
            GetWindowText(window, text, text.Capacity);
            string title = text.ToString();

            foreach (string one in titles)
            {
                if (title == one) return true;
            }

            foreach (string one in endings)
            {
                if (title.EndsWith(one, StringComparison.Ordinal)) return true;
            }

            for (int at = address.Length == 0 ? -1 : title.IndexOf(address, StringComparison.OrdinalIgnoreCase); at >= 0; at = title.IndexOf(address, at + 1, StringComparison.OrdinalIgnoreCase))
            {
                int after = at + address.Length;
                if (after == title.Length || !Char.IsDigit(title[after])) return true;
            }

            return false;
        }

        // The visible frame of a window, in physical pixels.
        static Rect Frame(IntPtr window)
        {
            Rect frame;

            if (DwmGetWindowAttribute(window, frameBounds, out frame, Marshal.SizeOf(typeof(Rect))) != 0)
            {
                GetWindowRect(window, out frame);
            }

            return frame;
        }

        static void BeAware()
        {
            try
            {
                if (SetThreadDpiAwarenessContext(perMonitorAware) != IntPtr.Zero) return;
            }
            catch (EntryPointNotFoundException)
            {
            }

            SetProcessDPIAware();
        }

        // A title may come only once the page loads: a new window is looked at again until one has a title of ours.
        static IntPtr NewWindow(string browser, HashSet<IntPtr> before, int wait, string[] titles, string[] endings, string address)
        {
            DateTime until = DateTime.UtcNow.AddMilliseconds(wait);

            while (DateTime.UtcNow < until)
            {
                Thread.Sleep(100);

                foreach (IntPtr window in BrowserWindows(browser))
                {
                    if (!before.Contains(window) && Ours(window, titles, endings, address)) return window;
                }
            }

            return IntPtr.Zero;
        }

        // The page of a held window drawn, as its title says; or the wait over, or the window closed.
        static void WaitDrawn(IntPtr window, string drawn, int wait)
        {
            DateTime until = DateTime.UtcNow.AddMilliseconds(wait);
            StringBuilder title = new StringBuilder(512);

            while (DateTime.UtcNow < until && IsWindowVisible(window))
            {
                GetWindowText(window, title, title.Capacity);
                if (title.ToString() == drawn) return;
                Thread.Sleep(15);
            }
        }

        // The screen the pointer is on, where the player clicked.
        static IntPtr PointerScreen()
        {
            Point pointer;
            GetCursorPos(out pointer);
            return MonitorFromPoint(pointer, nearestMonitor);
        }

        static double ScaleOf(IntPtr screen)
        {
            uint dpiX, dpiY;
            return GetDpiForMonitor(screen, 0, out dpiX, out dpiY) == 0 ? Math.Max(dpiX, 96u) / 96.0 : 1.0;
        }

        // Where the window goes and how large it is, asked of the browser as it starts, on the screen the pointer is on, where the player clicked: the frame
        // centred there, Windows 11's invisible border added around it but at its top, in device-independent pixels. Nothing where the screen does not read.
        // A held window starts out of the screens, as large as it will be.
        static string Asked(IntPtr screen, int width, int height, double share, bool held)
        {
            try
            {
                double scale = ScaleOf(screen);
                Rect frame = FrameOn(screen, width, height, share, scale);
                int border = (int)Math.Round(7 * scale);
                Func<int, int> dip = (pixels) => (int)Math.Round(pixels / scale);
                return "--window-position=" + (held ? outside : dip(frame.Left - border)) + "," + dip(frame.Top) + "\\n--window-size=" + dip(frame.Right - frame.Left + 2 * border) + "," + dip(frame.Bottom - frame.Top + border);
            }
            catch (Exception)
            {
                return "";
            }
        }

        // The frame of a window of this size and share, centred in the free room of a screen, in physical pixels.
        static Rect FrameOn(IntPtr screen, int width, int height, double share, double scale)
        {
            MonitorInfo monitor = new MonitorInfo();
            monitor.Size = Marshal.SizeOf(typeof(MonitorInfo));
            GetMonitorInfo(screen, ref monitor);
            Rect work = monitor.Work;
            int roomWidth = work.Right - work.Left, roomHeight = work.Bottom - work.Top;
            int frameWidth = Math.Min(Math.Min((int)Math.Round(width * scale), (int)Math.Round(roomWidth * share)), roomWidth);
            int frameHeight = Math.Min(Math.Min((int)Math.Round(height * scale), (int)Math.Round(roomHeight * share)), roomHeight);
            Rect frame = new Rect();
            frame.Left = work.Left + (roomWidth - frameWidth) / 2;
            frame.Top = work.Top + (roomHeight - frameHeight) / 2;
            frame.Right = frame.Left + frameWidth;
            frame.Bottom = frame.Top + frameHeight;
            return frame;
        }

        // On the screen it is on, or on the one given; a splash there meanwhile closes as the window takes its place.
        static string Place(IntPtr window, IntPtr screen, int width, int height, double share, string splash)
        {
            if (IsZoomed(window) || IsIconic(window)) ShowWindow(window, restore);

            double scale = screen == IntPtr.Zero ? Math.Max(GetDpiForWindow(window), 96u) / 96.0 : ScaleOf(screen);
            Rect wanted = FrameOn(screen == IntPtr.Zero ? MonitorFromWindow(window, nearestMonitor) : screen, width, height, share, scale);
            int left = wanted.Left, top = wanted.Top, frameWidth = wanted.Right - wanted.Left, frameHeight = wanted.Bottom - wanted.Top;

            // A held window has its size already, asked as it started: moved alone, at once, as Windows gives it its border only once it is on a screen.
            if (screen != IntPtr.Zero)
            {
                SetWindowPos(window, IntPtr.Zero, left - (int)Math.Round(7 * scale), top, 0, 0, keepSize | noZOrder | noActivate | showWindow);
                Front(window);
                IntPtr shown = splash.Length == 0 ? IntPtr.Zero : FindWindow(null, splash);
                if (shown != IntPtr.Zero) PostMessage(shown, closeWindow, IntPtr.Zero, IntPtr.Zero);
            }

            // Twice: a browser may give the window the place it remembers just after showing it.
            for (int time = 0; time < 2; time++)
            {
                Rect outer, frame = Frame(window);
                GetWindowRect(window, out outer);
                int borderLeft = frame.Left - outer.Left, borderTop = frame.Top - outer.Top;
                int borderRight = outer.Right - frame.Right, borderBottom = outer.Bottom - frame.Bottom;
                int side = (int)Math.Round(7 * scale);

                // Windows may tell no border of a window that came from out of the screens until it is sized again: where it is as asked, with the border it
                // was given, it stays, as sized without one it would shrink for a moment.
                if (screen != IntPtr.Zero && borderLeft == 0 && Near(outer.Left, left - side) && Near(outer.Right, left + frameWidth + side) && Near(outer.Bottom, top + frameHeight + side))
                {
                    return "placed " + frameWidth + "x" + frameHeight + " at " + left + "," + top;
                }

                SetWindowPos(window, IntPtr.Zero, left - borderLeft, top - borderTop, frameWidth + borderLeft + borderRight, frameHeight + borderTop + borderBottom, noZOrder | noActivate | showWindow);

                Thread.Sleep(250);
            }

            Rect placed = Frame(window);
            return "placed " + (placed.Right - placed.Left) + "x" + (placed.Bottom - placed.Top) + " at " + placed.Left + "," + placed.Top;
        }

        static bool Near(int one, int other)
        {
            return Math.Abs(one - other) <= 2;
        }

        // The window the player asked for comes to the front, as it was opened by a process in the background, which Windows lets bring a window forward
        // only once its thread joins the input of the window in front: else it opens behind, its button blinking on the taskbar.
        static void Front(IntPtr window)
        {
            if (SetForegroundWindow(window) && GetForegroundWindow() == window) return;

            uint own = GetCurrentThreadId(), front = ThreadOf(GetForegroundWindow(), IntPtr.Zero);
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
        }

        // The engine's identity on the taskbar, in place of the browser's: its id, as its shortcuts have, and the command and picture a pinned window keeps.
        // The relaunch values go first, as the taskbar reads them when the id changes. Windows takes them only shorter than a path's limit: past it the id
        // alone, and a window pinned takes the command and picture of the Start menu's shortcut, which has the same id. A window that refuses them all stays the
        // browser's, and is placed all the same.
        static void Mark(IntPtr window, string appId, string relaunch, string icon)
        {
            if (appId.Length == 0) return;

            try
            {
                Guid iid = typeof(IPropertyStore).GUID;
                IPropertyStore store;

                if (SHGetPropertyStoreForWindow(window, ref iid, out store) != 0) return;

                try
                {
                    if (relaunch.Length < maxPath && icon.Length + 2 < maxPath)
                    {
                        SetText(store, relaunchCommand, relaunch);
                        SetText(store, relaunchName, "RPG Engine");
                        SetText(store, relaunchIcon, icon + ",0");
                    }

                    SetText(store, appModelId, appId);
                }
                finally
                {
                    Marshal.ReleaseComObject(store);
                }
            }
            catch (Exception)
            {
            }
        }

        static void SetText(IPropertyStore store, uint id, string text)
        {
            PropertyKey key = new PropertyKey();
            key.Format = appModel;
            key.Id = id;
            PropVariant value = new PropVariant();
            value.Type = 31;
            value.Pointer = Marshal.StringToCoTaskMemUni(text);

            try
            {
                store.SetValue(ref key, ref value);
            }
            finally
            {
                PropVariantClear(ref value);
            }
        }

        static List<IntPtr> BrowserWindows(string browser)
        {
            List<IntPtr> found = new List<IntPtr>();
            Dictionary<uint, string> programs = new Dictionary<uint, string>();
            EnumWindows((window, data) =>
            {
                if (IsBrowserWindow(window, browser, programs)) found.Add(window);
                return true;
            }, IntPtr.Zero);
            return found;
        }

        static bool IsBrowserWindow(IntPtr window, string browser, Dictionary<uint, string> programs)
        {
            if (!IsWindowVisible(window) || GetWindowTextLength(window) == 0) return false;

            StringBuilder name = new StringBuilder(256);
            GetClassName(window, name, name.Capacity);

            if (name.ToString() != "Chrome_WidgetWin_1") return false;

            uint id;
            GetWindowThreadProcessId(window, out id);
            string program;

            if (!programs.TryGetValue(id, out program))
            {
                program = ProgramOf(id);
                programs[id] = program;
            }

            return String.Equals(program, browser, StringComparison.OrdinalIgnoreCase);
        }

        static string ProgramOf(uint id)
        {
            IntPtr process = OpenProcess(queryLimited, false, id);

            if (process == IntPtr.Zero) return "";

            try
            {
                StringBuilder path = new StringBuilder(32768);
                int size = path.Capacity;
                return QueryFullProcessImageName(process, 0, path, ref size) ? path.ToString(0, size) : "";
            }
            finally
            {
                CloseHandle(process);
            }
        }

        // The arguments one a line, each in quotes when it has a space, as Windows reads a command line; an address or a path never holds a quote.
        static string CommandLine(string arguments)
        {
            List<string> quoted = new List<string>();

            foreach (string argument in arguments.Split('\\n'))
            {
                if (argument.Length > 0) quoted.Add(argument.IndexOf(' ') >= 0 || argument.IndexOf('\\t') >= 0 ? "\\"" + argument + "\\"" : argument);
            }

            return String.Join(" ", quoted.ToArray());
        }
    }
}
`;

// The values come in the environment, never in the script: an address or a path may hold any character PowerShell reads. One line out: what it did. The
// script comes on the standard input, as long as it needs to be, never on the command line, which Windows keeps short; PowerShell reads it there as typed,
// so it is one block, run once the empty line after it comes, and plain ASCII.
const placing = `& {
[Console]::OutputEncoding = [Text.Encoding]::UTF8
trap { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${appWindow}
'@
$share = [double]::Parse($env:RPG_WINDOW_SHARE, [Globalization.CultureInfo]::InvariantCulture)
[RpgEngine.AppWindow]::Open($env:RPG_WINDOW_BROWSER, $env:RPG_WINDOW_ARGUMENTS, [int]$env:RPG_WINDOW_WIDTH, [int]$env:RPG_WINDOW_HEIGHT, $share, [int]$env:RPG_WINDOW_WAIT, [string]$env:RPG_WINDOW_TITLES, [string]$env:RPG_WINDOW_ENDINGS, [string]$env:RPG_WINDOW_ADDRESS, [string]$env:RPG_WINDOW_APP_ID, [string]$env:RPG_WINDOW_RELAUNCH, [string]$env:RPG_WINDOW_ICON, [string]$env:RPG_WINDOW_DRAWN, [int]$env:RPG_WINDOW_DRAWN_WAIT, [string]$env:RPG_WINDOW_SPLASH)
}

`;
