// The door to the phone itself (T-317, D-597): a second server of the dashboard on the home network, at one address and the first free port of those given,
// with its own gate. A device comes in once by the code of the QR code, new and for a few minutes, used once, and from then on by the key its cookie carries,
// kept for a year from its last visit; anything else finds only the invitation to pair from the computer.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createSocket } from "node:dgram";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { type RefusalBody, refusalWords } from "../../../core/refusal.ts";
import { send } from "../../page/index.ts";
import { newDevice, pairedBy, type PhoneKeeper } from "./kept.ts";

/** What the door says to a browser it does not let in, in the campaign's language, so the page's translations hold them. */
export const doorPhrases = {
    elsewhere: "This door answers only at the address of its QR code.",
    unpaired: "This phone is not paired: scan the QR code in the game's Settings on the computer.",
};

/** The door on the home network while it is open: where it listens, and the code its QR code gives now. */
export interface PhoneDoor
{
    server: Server;
    port: number;
    /** The computer's address on the home network the door listens at, which the QR code gives. */
    address: string;
    /** The code that pairs a device, until it is used or its time is up: none once used, and a new one as the page asks for the QR code again. */
    pairing?: { code: string; until: number; };
    /** The port the campaign keeps was taken: this time the door is at another. */
    moved?: boolean;
}

/** What answers a request let in, with the dashboard's own routes and page. */
export type Admit = (request: IncomingMessage, response: ServerResponse) => Promise<void>;

/** What the door needs: what answers a device let in, its phrases in the campaign's language, what it remembers, and the time now. */
export interface DoorKeeping
{
    admit: Admit;
    say(phrase: string): string;
    keeper: PhoneKeeper;
    now(): Date;
}

/** The name of the cookie of a paired device: one for the whole computer, as a browser keeps a cookie by its host alone, never by its port. */
export const deviceCookie = "rpg-engine-device";

// How long a code of the QR code pairs, and how long a paired device's cookie lasts from its last visit; how often a visit is written as the device's last.
const pairingFor = 10 * 60_000;
const cookieFor = 365 * 24 * 60 * 60;
const seenEvery = 60 * 60_000;

/** Opens the door at one of the home addresses, the one the computer reaches the network by, at the first of the ports that is free; or why it could not. */
export async function openDoor(addresses: string[], ports: number[], keeping: DoorKeeping): Promise<PhoneDoor | { refused: RefusalBody; }>
{
    if (addresses.length === 0) {
        return { refused: refusalWords("This computer has no address on a home network: connect it to the same Wi-Fi as the phone, then try again.", "offline") };
    }

    const routed = await routeAddress();
    const address = routed !== undefined && addresses.includes(routed) ? routed : addresses[0];
    let why = "no port";

    for (const port of ports) {
        const server = createServer();
        const listened = await listen(server, address, port);

        if (typeof listened === "number") {
            const door: PhoneDoor = { server, port: listened, address };
            server.on("request", (request: IncomingMessage, response: ServerResponse) => {
                answerAtDoor(request, response, door, keeping).catch((error: unknown) => {
                    send(response, 500, "text/plain; charset=utf-8", error instanceof Error ? error.message : String(error));
                });
            });
            // As the dashboard's own server, the door never keeps the process alive.
            server.unref();
            server.on("connection", (socket) => socket.unref());
            return door;
        }

        why = listened;

        // A port taken, or one the system keeps, leaves the next; anything else is the address's, and no port does better.
        if (!["EADDRINUSE", "EACCES"].includes(listened)) {
            break;
        }
    }

    return { refused: refusalWords(`The door to the phone could not open at ${address} (${why}): check the computer's network, then try again.`, "listen", { address, why }) };
}

/** Closes the door, as the dashboard stops or the player turns it off. */
export async function closeDoor(door: PhoneDoor): Promise<void>
{
    const closed = new Promise<void>((done) => door.server.close(() => done()));
    // The device's page keeps a connection open for the news: closed too, or the door would wait for it.
    door.server.closeAllConnections();
    await closed;
}

/** The address that pairs a device: the door's, with its code now, a new one where the last was used or its time is up. */
export function pairingLink(door: PhoneDoor, now: Date): string
{
    if (door.pairing === undefined || door.pairing.until <= now.getTime()) {
        door.pairing = { code: randomBytes(24).toString("base64url"), until: now.getTime() + pairingFor };
    }

    return `${doorAddress(door)}/pair?code=${door.pairing.code}`;
}

/** The door's own address, which a paired device keeps among its bookmarks. */
export function doorAddress(door: PhoneDoor): string
{
    return `http://${door.address}:${door.port}`;
}

/**
 * The door's gate: the pairing address with its code pairs the device and sends it to the door's plain address, which it keeps; anything else needs the key
 * of a device paired, at the door's own address, and, as on the computer, comes from the page itself: another site may open the page, never read the API.
 */
async function answerAtDoor(request: IncomingMessage, response: ServerResponse, door: PhoneDoor, keeping: DoorKeeping): Promise<void>
{
    const host = `${door.address}:${door.port}`;
    const url = URL.parse(request.url ?? "/", `http://${host}`);

    if (request.headers.host !== host || url === null) {
        invite(response, keeping.say(doorPhrases.elsewhere));
        return;
    }

    const kept = keeping.keeper.read();
    const device = cookiesOf(request, deviceCookie).map((key) => ({ key, device: pairedBy(kept, key) })).find((found) => found.device !== undefined);

    if (url.pathname === "/pair") {
        const code = url.searchParams.get("code") ?? "";
        const now = keeping.now();

        // A device paired already that scans the code again is sent on as it is, and the code stays for another.
        if (device === undefined && door.pairing !== undefined && door.pairing.until > now.getTime() && sameCode(code, door.pairing.code)) {
            door.pairing = undefined;
            const paired = newDevice(request.headers["user-agent"], now);
            keeping.keeper.write({ ...kept, devices: [...kept.devices, paired.device] });
            response.setHeader("Set-Cookie", deviceCookieOf(paired.key));
        } else if (device === undefined) {
            invite(response, keeping.say(doorPhrases.unpaired));
            return;
        }

        response.writeHead(303, { "Location": "/", "Cache-Control": "no-store" });
        response.end();
        return;
    }

    const origin = request.headers.origin;
    const site = request.headers["sec-fetch-site"];
    const visit = request.headers["sec-fetch-mode"] === "navigate" && request.headers["sec-fetch-dest"] === "document" && url.pathname === "/";
    const foreign = !visit && (site === "cross-site" || site === "same-site");

    if (device?.device === undefined || (origin !== undefined && origin !== `http://${host}`) || foreign) {
        invite(response, keeping.say(doorPhrases.unpaired));
        return;
    }

    // Each visit of the page renews the cookie for a year, and is the device's last seen, written once an hour at most.
    if (visit) {
        response.setHeader("Set-Cookie", deviceCookieOf(device.key));
        seen(keeping, device.device.id);
    }

    await keeping.admit(request, response);
}

/** Writes a visit as a device's last, where the last written is older than an hour. */
function seen(keeping: DoorKeeping, id: string): void
{
    const kept = keeping.keeper.read();
    const now = keeping.now();
    const device = kept.devices.find((one) => one.id === id);

    if (device !== undefined && now.getTime() - Date.parse(device.seen) >= seenEvery) {
        keeping.keeper.write({ ...kept, devices: kept.devices.map((one) => (one.id === id ? { ...one, seen: now.toISOString() } : one)) });
    }
}

/** The cookie of a paired device: for the browser alone, never a script, sent from the door's own pages and the links that lead to them, for a year. */
function deviceCookieOf(key: string): string
{
    return `${deviceCookie}=${key}; Max-Age=${cookieFor}; HttpOnly; SameSite=Lax; Path=/`;
}

/** What a browser not let in finds: the door's words alone, on a page a phone reads at its own size. */
function invite(response: ServerResponse, words: string): void
{
    const escaped = words.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const page = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>RPG Engine</title>`
        + `<style>body{margin:0;padding:2rem 1.5rem;font:1.125rem/1.5 system-ui,sans-serif;color:#1c2433;background:#f6efe0}@media (prefers-color-scheme:dark){body{color:#e7ebf3;background:#0e1524}}</style>`
        + `</head><body><p dir="auto">${escaped}</p></body></html>`;
    send(response, 403, "text/html; charset=utf-8", page, "default-src 'none'; style-src 'unsafe-inline'");
}

/** Every value of a cookie the request carries by that name, as another service at the same address may set one more. */
function cookiesOf(request: IncomingMessage, name: string): string[]
{
    return (request.headers.cookie ?? "").split(";").map((part) => part.trim().split("=")).filter(([given]) => given === name).map(([, value]) => value ?? "");
}

/** Whether a code is the door's, compared in a time that does not tell how much of it was right. */
function sameCode(given: string, code: string): boolean
{
    const givenBytes = Buffer.from(given);
    const codeBytes = Buffer.from(code);
    return givenBytes.length === codeBytes.length && timingSafeEqual(givenBytes, codeBytes);
}

/** Listens at an address and port: the port it got, or the system's code of why not. */
function listen(server: Server, address: string, port: number): Promise<number | string>
{
    return new Promise((done) => {
        server.once("error", (error: NodeJS.ErrnoException) => done(error.code ?? error.message));
        server.listen(port, address, () => {
            const bound = server.address();
            done(typeof bound === "object" && bound !== null ? bound.port : "no port");
        });
    });
}

/** The address this computer reaches the network by: a socket's own once it is pointed outside, which sends nothing; undefined where there is no route. */
async function routeAddress(): Promise<string | undefined>
{
    const socket = createSocket("udp4");

    try {
        return await new Promise<string | undefined>((done) => {
            socket.once("error", () => done(undefined));
            // 192.0.2.1 is a documentation address: a connected datagram socket only picks its route, and sends nothing there.
            socket.connect(9, "192.0.2.1", () => done(socket.address().address));
        });
    } finally {
        socket.close();
    }
}
