// The page's own preferences (D-341, D-605): the dice's sound, their look and rolling by hand, the tokens' symbols and conditions, light or dark, the game's
// style and the rest Settings offers. The computer that serves the page keeps them for every device of the player's, the phone too, and this browser a copy,
// from which the page draws at once; where the chat stands and how wide stay this screen's own. A change, from Settings or from where the switch is, or
// from another device, reaches every part of the page that shows it at once.
import { useEffect, useState } from "preact/hooks";
import { sendPref } from "../api.ts";
import type { SharedPrefs } from "../data.ts";

/** A preference of the page, on or off, by where the browser keeps it. */
export interface Pref
{
    key: string;
    /** Its value when the browser keeps none. */
    on: boolean;
    /** Whether each campaign keeps its own choice, by the campaign's id. */
    perCampaign?: true;
}

/** A preference of the page that is one of some names, by where the browser keeps it. */
export interface Choice
{
    key: string;
    /** Its value when the browser keeps none, or one the page no longer offers. */
    initial: string;
    values: readonly string[];
    /** Whether each campaign keeps its own choice, by the campaign's id. */
    perCampaign?: true;
}

/** Whether the dice make a sound (D-284). */
export const soundPref: Pref = { key: "rpg-engine.dice-sound", on: true };

/** Whether the player rolls by hand, the checks with no button (D-330 (2)). */
export const byHandPref: Pref = { key: "rpg-engine.rolls-by-hand", on: false, perCampaign: true };

/** Whether the tokens show the pip of their side, or their class (D-414). */
export const tokenSymbolsPref: Pref = { key: "rpg-engine.token-symbols", on: true };

/** When the tokens show the pip of their state, the conditions on them and who is down (D-419): always, only under the mouse, or never. */
export const conditionsPref: Choice = { key: "rpg-engine.token-conditions", initial: "always", values: ["always", "hover", "never"] };

/** Where the chat with the master stands (D-582): in its own section ("tab"), or beside the page at the window's left or right; none until the player chooses. */
export const chatSidePref: Choice = { key: "rpg-engine.chat-side", initial: "", values: ["tab", "left", "right"] };

/** How the chat shows the turns of the others in a fight that the master tells in one answer (T-402): all at once, one after the other, or at each Next. */
export const fightTurnsPref: Choice = { key: "rpg-engine.fight-turns", initial: "paced", values: ["all", "paced", "button"] };

/** Whether the chat beside the page is as tall as the window, the page's top beside it, or starts under the page's top. */
export const chatTallPref: Pref = { key: "rpg-engine.chat-tall", on: false };

/** Where the browser keeps how wide the chat beside the page is, in pixels. */
export const chatWidthKey = "rpg-engine.chat-width";

// The event that tells the page a preference changed.
const changed = "rpg-engine:pref";

/** A preference's value, and what changes it, on every part of the page that uses it. */
export function usePref(pref: Pref): [boolean, (on: boolean) => void]
{
    const [value, setValue] = useState(() => readPref(pref));

    useEffect(() => {
        const follow = (): void => setValue(readPref(pref));
        window.addEventListener(changed, follow);
        return () => window.removeEventListener(changed, follow);
    }, [pref.key]);

    return [value, (on) => writePref(pref, on)];
}

/** A choice's value, and what changes it, on every part of the page that uses it. */
export function useChoice(choice: Choice): [string, (value: string) => void]
{
    const [value, setValue] = useState(() => readChoice(choice));

    useEffect(() => {
        const follow = (): void => setValue(readChoice(choice));
        window.addEventListener(changed, follow);
        return () => window.removeEventListener(changed, follow);
    }, [choice.key]);

    return [value, (picked) => writeChoice(choice, picked)];
}

/** A choice's value now, for what reads it once, as the dice when they are thrown. */
export function readChoice(choice: Choice): string
{
    const value = readKept(resolvedKey(choice));
    return value !== undefined && choice.values.includes(value) ? value : choice.initial;
}

/** Keeps a choice's value, for what changes it outside a component, as the theme for one campaign. */
export function writeChoice(choice: Choice, value: string): void
{
    writeKept(resolvedKey(choice), value);
}

/** The id of the campaign whose per-campaign preferences are read and kept now, when the server named one. */
export function prefCampaign(): string | undefined
{
    return campaignId;
}

/**
 * A text the page keeps by its key, as the quest the player follows, and what changes it, on every part of the page that uses it: undefined while the player
 * never chose, empty once they chose none.
 */
export function useKeptText(key: string): [string | undefined, (value: string) => void]
{
    const read = (): string | undefined => readKept(key);

    const [value, setValue] = useState(read);

    useEffect(() => {
        setValue(read());
        const follow = (): void => setValue(read());
        window.addEventListener(changed, follow);
        return () => window.removeEventListener(changed, follow);
    }, [key]);

    return [value, (text) => writeKept(key, text)];
}

/** Tells every part of the page that a preference changed, as the theme does. */
export function announcePref(): void
{
    if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(changed));
    }
}

/** Draws again what shows a preference kept elsewhere, as the theme, when one changes. */
export function usePrefChange(): void
{
    const [, setChanges] = useState(0);

    useEffect(() => {
        const follow = (): void => setChanges((changes) => changes + 1);
        window.addEventListener(changed, follow);
        return () => window.removeEventListener(changed, follow);
    }, []);
}

/** What the page keeps by a key, whatever its value: undefined while it keeps none. */
export function readKept(key: string): string | undefined
{
    const known = kept.get(key);

    if (known !== undefined) {
        return known;
    }

    try {
        return localStorage.getItem(key) ?? undefined;
    } catch {
        return undefined;
    }
}

/** Keeps a value by its key, in this browser, and on the computer for every device when it is one of those preferences; every part of the page hears of it. */
export function writeKept(key: string, value: string): void
{
    keepHere(key, value);

    if (isShared(key)) {
        share(key, value);
    }

    announcePref();
}

declare global
{
    /** The preferences as the page's head read them, before its first drawing (/prefs.js). */
    interface Window
    {
        rpgEnginePrefs?: SharedPrefs;
    }
}

/**
 * Takes the preferences the computer keeps for every device: its value over this browser's, but for one this page is sending now. Those this browser kept
 * that it lacks go to it, once as the page opens, so that a choice made on this device before reaches the others. Whether any changed here.
 */
export function takeSharedPrefs(given: SharedPrefs): boolean
{
    const switched = given.campaign !== campaignId;
    campaignId = given.campaign;
    sharedKeys = given.shared;
    const changed = Object.entries(given.prefs).filter(([key, value]) => isShared(key) && !sending.has(key) && readKept(key) !== value);
    changed.forEach(([key, value]) => keepHere(key, value));

    if (!offered) {
        offered = true;
        keptHere().filter(([key]) => given.prefs[key] === undefined).forEach(([key, value]) => share(key, value));
    }

    if (changed.length > 0 || switched) {
        announcePref();
    }

    return changed.length > 0 || switched;
}

// What the page keeps of each preference while it is open, for a browser that keeps nothing.
const kept = new Map<string, string>();
// The keys of the preferences the computer keeps for every device, as it last said; the campaign whose per-campaign preferences are active; the preferences
// this page is sending it, by key, how many: what it gives meanwhile is older than the player's choice; and whether this page offered it those this browser
// kept before, once.
let sharedKeys: string[] = [];
let campaignId: string | undefined;
const sending = new Map<string, number>();
let offered = false;

function resolvedKey(item: { key: string; perCampaign?: true; }): string
{
    return item.perCampaign === true && campaignId !== undefined ? `${item.key}.${campaignId}` : item.key;
}

function readPref(pref: Pref): boolean
{
    const value = readKept(resolvedKey(pref));
    return value === undefined ? pref.on : value === "on";
}

function writePref(pref: Pref, on: boolean): void
{
    writeKept(resolvedKey(pref), on ? "on" : "off");
}

/** Keeps a value in this browser, and while the page is open. */
function keepHere(key: string, value: string): void
{
    kept.set(key, value);

    try {
        localStorage.setItem(key, value);
    } catch {
        // The page keeps it until it is closed.
    }
}

/** Sends a preference to the computer, which keeps it for every device and tells the pages open. */
function share(key: string, value: string): void
{
    sending.set(key, (sending.get(key) ?? 0) + 1);
    void sendPref(key, value).finally(() => {
        const left = (sending.get(key) ?? 1) - 1;

        if (left > 0) {
            sending.set(key, left);
        } else {
            sending.delete(key);
        }
    });
}

/** The preferences for every device this browser keeps, by key; none where it keeps nothing. */
function keptHere(): [string, string][]
{
    try {
        const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
        return keys.filter((key): key is string => key !== null && isShared(key)).flatMap((key) => {
            const value = localStorage.getItem(key);
            return value === null ? [] : [[key, value] as [string, string]];
        });
    } catch {
        return [];
    }
}

/** Whether a key is one of a preference the computer keeps for every device. */
function isShared(key: string): boolean
{
    return sharedKeys.some((shared) => (shared.endsWith(".") ? key.startsWith(shared) && key.length > shared.length : key === shared));
}
