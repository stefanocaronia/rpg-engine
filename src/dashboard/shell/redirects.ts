// Where the page leads by itself: an address the page shows no section for leads home, and the setup's end leads to the chat the player was in.
import { useEffect, useRef } from "preact/hooks";
import { homeSection, type Section, sectionAddress, sectionShown } from "../address.ts";
import type { Game } from "../game/game.ts";
import type { Layout } from "./layout.ts";

/** What the page is doing as it may lead elsewhere: whether a table keeps a chat, unknown until read once, and whether it is open. */
interface ChatThere
{
    table: boolean | undefined;
    open: boolean;
}

/**
 * Leads the page elsewhere when it must. What it gives says whether the page led to the chat's section as the setup ended: the player's words take the focus
 * there, which went with the setup.
 */
export function useRedirects({ shown, address: { section } }: Game, { phone, dockSide, inSetup, setupChat }: Layout, chat: ChatThere, setupRead: boolean): { current: boolean; }
{
    const ledToChat = useRef(false);
    const leftSetup = useRef(false);
    const goHome = (): void => goTo(homeSection());

    // A section of play in a campaign for writing leads to the adventure's document, its first, as an address the page does not know (D-625); the document's
    // address in a campaign to play leads to the party (D-630). Only once the page knows which the campaign is.
    useEffect(() => {
        if (shown.readAt !== undefined && !sectionShown(section)) {
            goHome();
        }
    }, [shown.writing, shown.readAt !== undefined, section]);

    // The chat's address where no table keeps a chat leads to the party, as an address the page does not know.
    useEffect(() => {
        if (chat.table === false && section === "chat") {
            goHome();
        }
    }, [chat.table, section]);

    // Beside the page the chat has no section: its address gives its panel the focus, and leads to the party.
    useEffect(() => {
        if (dockSide !== undefined && section === "chat") {
            goHome();
            window.setTimeout(() => document.querySelector<HTMLElement>(".chat-panel #chat-words, .chat-panel .chat-start .button.gold")?.focus(), 80);
        }
    }, [dockSide, section]);

    // The setup ends while the player talks with the master beside it: the page that comes shows the chat they were in, in its section.
    useEffect(() => {
        if (setupChat !== undefined) {
            leftSetup.current = chat.open;
        } else if (setupRead && leftSetup.current) {
            leftSetup.current = false;
            ledToChat.current = true;
            goTo("chat");
        }
    }, [setupChat !== undefined, chat.open, inSetup, setupRead]);

    useEffect(() => {
        if (section !== "chat") {
            ledToChat.current = false;
        }
    }, [section]);

    // The table's section is a phone's: a window that grows past it has the table beside the page, or under it, and the address leads to the party.
    useEffect(() => {
        if (section === "table" && !phone) {
            goHome();
        }
    }, [section, phone]);

    return ledToChat;
}

function goTo(section: Section): void
{
    window.location.replace(sectionAddress(section));
}
