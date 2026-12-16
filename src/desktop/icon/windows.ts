// The icon on Windows: a shortcut on the desktop and in the Start menu, made by PowerShell, the only tool every Windows has for it, through the shell's own
// IShellLinkW, which keeps every letter of a path, where WScript.Shell keeps only those of the system's code page. It runs Node through
// `conhost --headless`, the one way found that opens no console window.
import { execFile } from "node:child_process";
import { win32 } from "node:path";
import type { IconCommand, IconPlaces } from "./index.ts";

// Compiling the shortcut's few lines of C# takes PowerShell a few seconds; a minute is more than any computer needs.
const powerShellWait = 60_000;

/** The id the taskbar knows RPG Engine by: its shortcuts and its windows share it, so a window pinned keeps the engine's icon and opens it again. */
export const windowsAppId = "RpgEngine.RpgEngine";

/** What a shortcut of RPG Engine's runs on Windows: Node through a console that shows nothing, with its arguments as one command line. */
export function shortcutCommand(command: IconCommand, systemRoot: string): { target: string; arguments: string; }
{
    return { target: win32.join(systemRoot, "System32", "conhost.exe"), arguments: ["--headless", command.node, ...command.args].map(quoted).join(" ") };
}

/**
 * Makes the shortcuts, on the desktop and in the Start menu as Windows names them for this user, or in `places`: their paths. A shortcut of the engine's
 * pinned to the taskbar is made again in its place, so it opens this `rpg` too; Windows lets no program pin one, and other programs' pins stay as they are.
 */
export function windowsIcons(command: IconCommand, image: string, places?: IconPlaces): Promise<string[]>
{
    const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
    const runs = shortcutCommand(command, systemRoot);
    const env = {
        ...process.env,
        RPG_ICON_DESKTOP: places?.desktop ?? "",
        RPG_ICON_MENU: places?.menu ?? "",
        RPG_ICON_PINNED: places?.pinned ?? "",
        RPG_ICON_TARGET: runs.target,
        RPG_ICON_ARGUMENTS: runs.arguments,
        RPG_ICON_FOLDER: command.folder,
        RPG_ICON_IMAGE: image,
        RPG_ICON_APP_ID: windowsAppId,
    };
    const powerShell = win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const script = Buffer.from(shortcuts, "utf16le").toString("base64");

    return new Promise((done, failed) => {
        const options = { env, windowsHide: true, timeout: powerShellWait };
        execFile(powerShell, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", script], options, (error, stdout, stderr) => {
            if (error === null) {
                done(stdout.split(/\r?\n/).filter((line) => line.trim() !== ""));
            } else {
                const why = error.killed ? `PowerShell did not answer within ${powerShellWait / 1000} seconds` : stderr.trim() || error.message;
                failed(new Error(`Windows did not make RPG Engine's shortcuts: ${why}`));
            }
        });
    });
}

// The shell's link written with every letter of its paths, then read back: a shortcut that does not keep what it was given is taken away, and said.
const shellLink = `
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;

namespace RpgEngine
{
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
    class ShellLink { }

    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
    interface IShellLinkW
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int size, IntPtr data, uint flags);
        void GetIDList(out IntPtr list);
        void SetIDList(IntPtr list);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder name, int size);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder folder, int size);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string folder);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder arguments, int size);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string arguments);
        void GetHotkey(out short key);
        void SetHotkey(short key);
        void GetShowCmd(out int show);
        void SetShowCmd(int show);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int size, out int index);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
        void Resolve(IntPtr window, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }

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

    public static class Shortcut
    {
        // The path as written in the link, its variables not filled in.
        const uint rawPath = 4;

        [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant value);

        public static void Make(string file, string target, string arguments, string folder, string icon, string appId)
        {
            IShellLinkW link = (IShellLinkW)new ShellLink();
            link.SetPath(target);
            link.SetArguments(arguments);
            link.SetWorkingDirectory(folder);
            link.SetIconLocation(icon, 0);
            link.SetDescription("RPG Engine");
            SetAppId((IPropertyStore)link, appId);
            ((IPersistFile)link).Save(file, true);

            IShellLinkW read = (IShellLinkW)new ShellLink();
            ((IPersistFile)read).Load(file, 0);
            StringBuilder text = new StringBuilder(32768);
            read.GetPath(text, text.Capacity, IntPtr.Zero, rawPath);
            string readTarget = text.ToString();
            text.Clear();
            read.GetArguments(text, text.Capacity);
            string readArguments = text.ToString();
            text.Clear();
            read.GetWorkingDirectory(text, text.Capacity);
            string readFolder = text.ToString();

            if (!String.Equals(readTarget, target, StringComparison.OrdinalIgnoreCase) || readArguments != arguments || !String.Equals(readFolder, folder, StringComparison.OrdinalIgnoreCase))
            {
                File.Delete(file);
                throw new Exception("the shortcut " + file + " did not keep what it was given (it would run " + readTarget + " " + readArguments + " in " + readFolder + "), so it was taken away");
            }
        }

        // A shortcut of the engine's: one with its id, or one with no id under the name the engine gives its shortcuts. One that cannot be read is not.
        public static bool Ours(string file, string appId)
        {
            string id;

            try
            {
                IShellLinkW link = (IShellLinkW)new ShellLink();
                ((IPersistFile)link).Load(file, 0);
                id = AppId((IPropertyStore)link);
            }
            catch
            {
                return false;
            }

            return String.IsNullOrEmpty(id) ? String.Equals(Path.GetFileName(file), "RPG Engine.lnk", StringComparison.OrdinalIgnoreCase) : id == appId;
        }

        // System.AppUserModel.ID, the taskbar's id, as the engine's windows carry it.
        static PropertyKey AppIdKey()
        {
            PropertyKey key = new PropertyKey();
            key.Format = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");
            key.Id = 5;
            return key;
        }

        // The id a shortcut carries, when it is text; none otherwise.
        static string AppId(IPropertyStore store)
        {
            PropertyKey key = AppIdKey();
            PropVariant value;
            store.GetValue(ref key, out value);

            try
            {
                return value.Type == 31 ? Marshal.PtrToStringUni(value.Pointer) : null;
            }
            finally
            {
                PropVariantClear(ref value);
            }
        }

        static void SetAppId(IPropertyStore store, string appId)
        {
            PropertyKey key = AppIdKey();
            PropVariant value = new PropVariant();
            value.Type = 31;
            value.Pointer = Marshal.StringToCoTaskMemUni(appId);

            try
            {
                store.SetValue(ref key, ref value);
                store.Commit();
            }
            finally
            {
                PropVariantClear(ref value);
            }
        }
    }
}
`;

// The values come in the environment, never in the script: a path may hold any character PowerShell reads. Its output in UTF-8, and an error as its
// message alone, not in the system's language and code page around it. The taskbar keeps its pins under User Pinned, in TaskBar and ImplicitAppShortcuts.
const shortcuts = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
trap { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${shellLink}
'@
$folders = if ($env:RPG_ICON_DESKTOP) { $env:RPG_ICON_DESKTOP, $env:RPG_ICON_MENU } else { [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs') }
foreach ($folder in $folders) {
    $file = [IO.Path]::Combine($folder, 'RPG Engine.lnk')
    [RpgEngine.Shortcut]::Make($file, $env:RPG_ICON_TARGET, $env:RPG_ICON_ARGUMENTS, $env:RPG_ICON_FOLDER, $env:RPG_ICON_IMAGE, $env:RPG_ICON_APP_ID)
    $file
}
$pinned = if ($env:RPG_ICON_DESKTOP) { $env:RPG_ICON_PINNED } else { [IO.Path]::Combine([Environment]::GetFolderPath('ApplicationData'), 'Microsoft\\Internet Explorer\\Quick Launch\\User Pinned') }
if ($pinned -and (Test-Path -LiteralPath $pinned)) {
    foreach ($pin in Get-ChildItem -LiteralPath $pinned -Filter '*.lnk' -Recurse -File -ErrorAction SilentlyContinue) {
        # A pin that cannot be made again never costs the icons just made.
        if ([RpgEngine.Shortcut]::Ours($pin.FullName, $env:RPG_ICON_APP_ID)) {
            try { [RpgEngine.Shortcut]::Make($pin.FullName, $env:RPG_ICON_TARGET, $env:RPG_ICON_ARGUMENTS, $env:RPG_ICON_FOLDER, $env:RPG_ICON_IMAGE, $env:RPG_ICON_APP_ID) } catch { }
        }
    }
}
`;

// An argument as Windows reads it from a command line: in quotes when it has a space; a Windows path never holds a quote.
function quoted(argument: string): string
{
    return /\s/.test(argument) ? `"${argument}"` : argument;
}
