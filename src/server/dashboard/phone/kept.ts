// What the door to the phone remembers on this computer (D-597), in the player's data folder and never in a campaign: whether the player keeps it open, the
// port each campaign's door took the first time, and the devices paired, each by a digest of the key its cookie carries, so that the file alone lets no one in.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import { readDataFile, writeDataFile } from "../../../core/data-file.ts";
import { realPath } from "../../../core/files.ts";

/** A device paired once by the QR code: a phone, a tablet or another computer, by the name its browser gives, and when it was paired and last seen. */
export interface PairedDevice
{
    id: string;
    name: string;
    paired: string;
    seen: string;
    /** The digest of the key its cookie carries. */
    key: string;
}

/** What the door remembers. */
export interface PhoneKept
{
    /** The player turned the door on: every table opens it by itself, until they turn it off. */
    open: boolean;
    /** The port each campaign's door took the first time, by the campaign's folder. */
    ports: Record<string, number>;
    devices: PairedDevice[];
}

/** Where what the door remembers is read and written. */
export interface PhoneKeeper
{
    read(): PhoneKept;
    write(kept: PhoneKept): void;
}

/** What the door remembers in the player's data folder; with none, as in a test, in this process alone. */
export function phoneKeeper(home: string | undefined): PhoneKeeper
{
    if (home === undefined) {
        let kept = noneKept();
        return { read: () => structuredClone(kept), write: (next) => (kept = structuredClone(next)) };
    }

    const file = join(home, "phone.json");
    return { read: () => keptFrom(readDataFile(file)), write: (kept) => writeDataFile(file, kept) };
}

/** A campaign's folder as the door's ports are kept by it: the same however the path is written, as the tables' places. */
export function campaignKey(root: string): string
{
    return realPath(root).replaceAll("\\", "/").toLowerCase();
}

/** A new device, paired now: what is kept of it, and the key its cookie carries, which is kept only as a digest. */
export function newDevice(userAgent: string | undefined, now: Date): { device: PairedDevice; key: string; }
{
    const key = randomBytes(32).toString("base64url");
    const at = now.toISOString();
    return { key, device: { id: randomUUID(), name: deviceName(userAgent ?? ""), paired: at, seen: at, key: keyDigest(key) } };
}

/** The paired device whose key a cookie carries; undefined for none. */
export function pairedBy(kept: PhoneKept, key: string): PairedDevice | undefined
{
    const digest = keyDigest(key);
    return kept.devices.find((device) => device.key === digest);
}

/** A device as its browser names it, in the words of the systems themselves: «iPhone · Safari», «Android · Chrome»; empty where it says nothing known. */
export function deviceName(userAgent: string): string
{
    const system = systems.find(([, pattern]) => pattern.test(userAgent))?.[0];
    const browser = browsers.find(([, pattern]) => pattern.test(userAgent))?.[0];
    return [system, browser].filter((part) => part !== undefined).join(" · ");
}

// The systems and the browsers by what their browsers say, in the order they are told apart: Android says Linux too, and Edge and Samsung's say Chrome.
const systems: [string, RegExp][] = [["iPhone", /iPhone/], ["iPad", /iPad/], ["Android", /Android/], ["Windows", /Windows/], ["Mac", /Macintosh|Mac OS X/], ["Linux", /Linux|CrOS/]];
const browsers: [string, RegExp][] = [["Edge", /Edg(?:A|iOS)?\//], ["Firefox", /Firefox\/|FxiOS\//], ["Samsung Internet", /SamsungBrowser\//], ["Chrome", /Chrome\/|CriOS\//], ["Safari", /Safari\//]];

function keyDigest(key: string): string
{
    return createHash("sha256").update(key).digest("hex");
}

function noneKept(): PhoneKept
{
    return { open: false, ports: {}, devices: [] };
}

/** What a file says, as far as it reads: a part that does not is left out, never the whole. */
function keptFrom(read: unknown): PhoneKept
{
    const file = typeof read === "object" && read !== null ? read as Partial<Record<keyof PhoneKept, unknown>> : {};
    const ports = typeof file.ports === "object" && file.ports !== null ? Object.entries(file.ports) : [];
    const devices = Array.isArray(file.devices) ? file.devices as unknown[] : [];
    return {
        open: file.open === true,
        ports: Object.fromEntries(ports.filter(([, port]) => Number.isInteger(port) && (port as number) > 0 && (port as number) < 65536)) as Record<string, number>,
        devices: devices.filter((device): device is PairedDevice => {
            const fields = typeof device === "object" && device !== null ? device as Record<string, unknown> : {};
            return ["id", "name", "paired", "seen", "key"].every((field) => typeof fields[field] === "string");
        }),
    };
}
