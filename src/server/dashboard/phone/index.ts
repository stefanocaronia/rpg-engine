// Playing from a phone, a tablet or another computer on the home network (T-317, D-597): the dashboard opens a second door of its own there, which lets in
// only the devices paired by its QR code. Its link stays the same: the door has a port of its own for each campaign, taken the first time and kept, and once
// the player turns it on every table opens it by itself, until they turn it off; the devices paired stay so until the player forgets them. What it
// remembers is in the player's data folder, never in a campaign. The computer's page stays on 127.0.0.1 alone.
import type { IncomingMessage, ServerResponse } from "node:http";
import { networkInterfaces } from "node:os";
import qrcode from "qrcode-generator";
import { z } from "zod";
import { findCampaign, readTextSetting } from "../../../campaign/index.ts";
import { pagePhrase } from "../../../commands/shared/books/words.ts";
import type { RefusalBody } from "../../../core/refusal.ts";
import { withFiles } from "../../../core/store.ts";
import { readBody, send, sendJson } from "../../page/index.ts";
import type { Served } from "../index.ts";
import { phonePorts } from "../ports.ts";
import { type Admit, closeDoor, doorAddress, openDoor, pairingLink, type PhoneDoor } from "./door.ts";
import { campaignKey } from "./kept.ts";

export { type Admit, closeDoor, deviceCookie, doorPhrases, type PhoneDoor } from "./door.ts";
export { deviceName, type PhoneKeeper, phoneKeeper } from "./kept.ts";

/** What the page shows of the door: whether it is open and, to the computer alone, the links and the devices paired. */
export interface PhoneNow
{
    /** The page asking is a paired device's: the door is not its to change. */
    phone: boolean;
    open: boolean;
    /** The computer has no address on a home network: no device can reach it. */
    offline?: boolean;
    /** The address that pairs a device, with a code for a few minutes, used once, which the QR code gives. */
    link?: string;
    /** The door's own address, which a paired device keeps among its bookmarks. */
    address?: string;
    /** The port the campaign's door keeps was taken: this time the door is at another, which a bookmark does not open. */
    moved?: boolean;
    /** The devices paired, by the name their browser gives, and when each was paired and last seen. */
    devices?: { name: string; paired: string; seen: string; }[];
}

/** The door's state as the page asking it may see it. */
export function phoneNow(request: IncomingMessage, served: Served): PhoneNow
{
    if (fromPhone(request, served)) {
        return { phone: true, open: true };
    }

    const door = served.phone;
    const devices = served.phoneKeeper.read().devices.map(({ name, paired, seen }) => ({ name, paired, seen }));

    if (door === undefined) {
        return { phone: false, open: false, ...(served.homeAddresses().length === 0 ? { offline: true } : {}), devices };
    }

    return { phone: false, open: true, link: pairingLink(door, served.context.now()), address: doorAddress(door), ...(door.moved === true ? { moved: true } : {}), devices };
}

/**
 * Opens or closes the door, or forgets the devices paired, as the computer's page asks: never a device's, which cannot open what lets it in, nor see its
 * code. What the player chose is kept for every table to come.
 */
export async function changePhone(request: IncomingMessage, response: ServerResponse, served: Served, admit: Admit): Promise<void>
{
    if (fromPhone(request, served)) {
        sendJson(response, 403, { error: "Only the computer's own page opens or closes the door to the phone." });
        return;
    }

    const parsed = z.union([z.object({ open: z.boolean() }).strict(), z.object({ forget: z.literal(true) }).strict()]).safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send whether the door to the phone is open, { open: true } or { open: false }, or { forget: true } to forget the devices paired." });
        return;
    }

    const keeper = served.phoneKeeper;

    if ("forget" in parsed.data) {
        keeper.write({ ...keeper.read(), devices: [] });
        // The pages open on a device forgotten end now: the next thing they ask is refused.
        served.phonePages.forEach((page) => page.end());
    } else if (parsed.data.open) {
        const opened = served.phone ?? await openPhone(served, admit);

        if ("refused" in opened) {
            sendJson(response, 409, opened.refused);
            return;
        }

        keeper.write({ ...keeper.read(), open: true });
    } else {
        keeper.write({ ...keeper.read(), open: false });
        await shutPhone(served);
    }

    sendJson(response, 200, phoneNow(request, served));
}

/** Opens the door as a table starts, where the player left it on: nothing where they did not, or where it cannot open now, as off the home network. */
export async function openKeptPhone(served: Served, admit: Admit): Promise<void>
{
    if (served.phone === undefined && served.phoneKeeper.read().open && served.homeAddresses().length > 0) {
        await openPhone(served, admit);
    }
}

/** The QR code of the address that pairs a device, as an SVG picture, to the computer's page alone. */
export function sendPhoneCode(request: IncomingMessage, response: ServerResponse, served: Served): void
{
    const door = served.phone;

    if (door === undefined || fromPhone(request, served)) {
        send(response, 404, "text/plain; charset=utf-8", "The door to the phone is closed.");
        return;
    }

    const code = qrcode(0, "M");
    code.addData(pairingLink(door, served.context.now()));
    code.make();
    send(response, 200, "image/svg+xml", code.createSvgTag({ cellSize: 4, margin: 2, scalable: true }));
}

/** Whether a request came through the door to the phone: the port it reached is the door's. */
export function fromPhone(request: IncomingMessage, served: Served): boolean
{
    return served.phone !== undefined && request.socket.localPort === served.phone.port;
}

/** The computer's IPv4 addresses on a private network (192.168/16, 10/8, 172.16/12), where a device on the same Wi-Fi reaches it. */
export function homeAddresses(): string[]
{
    return Object.values(networkInterfaces()).flatMap((faces) => faces ?? []).filter((face) => face.family === "IPv4" && !face.internal && isPrivate(face.address)).map((face) => face.address);
}

/** Closes the door, if open. */
export async function shutPhone(served: Served): Promise<void>
{
    const door = served.phone;
    served.phone = undefined;

    if (door !== undefined) {
        await closeDoor(door);
    }
}

/**
 * Opens the door at the campaign's own port: the one it kept, else the first free of its own, kept from then on; where the kept one is taken, the next free
 * for this time alone, said to the page.
 */
async function openPhone(served: Served, admit: Admit): Promise<PhoneDoor | { refused: RefusalBody; }>
{
    const root = withFiles(served.session, () => findCampaign(served.context.folder)) ?? served.context.folder;
    const key = campaignKey(root);
    const kept = served.phoneKeeper.read().ports[key];
    const keeping = { admit, say: (phrase: string) => inCampaignLanguage(served, phrase), keeper: served.phoneKeeper, now: () => served.context.now() };
    const ports = [...(kept === undefined ? [] : [kept]), ...(served.phonePorts ?? phonePorts(root)).filter((port) => port !== kept)];
    const opened = await openDoor(served.homeAddresses(), ports, keeping);

    if ("refused" in opened) {
        return opened;
    }

    if (kept === undefined) {
        const now = served.phoneKeeper.read();
        served.phoneKeeper.write({ ...now, ports: { ...now.ports, [key]: opened.port } });
    } else if (opened.port !== kept) {
        opened.moved = true;
    }

    served.phone = opened;
    return opened;
}

/**
 * A phrase of the door in the campaign's language, as the page behind it speaks: a language package's, the page's own, this computer's translation; English
 * before the campaign has a language, where none has the phrase, or where they do not read.
 */
function inCampaignLanguage(served: Served, phrase: string): string
{
    try {
        return withFiles(served.session, () => {
            const root = findCampaign(served.context.folder);
            return pagePhrase({ ...served.context, pageFolder: served.page }, root === undefined ? undefined : readTextSetting(root, "language"), phrase);
        });
    } catch {
        return phrase;
    }
}

function isPrivate(address: string): boolean
{
    const [first, second] = address.split(".").map(Number);
    return first === 10 || (first === 192 && second === 168) || (first === 172 && second >= 16 && second <= 31);
}
