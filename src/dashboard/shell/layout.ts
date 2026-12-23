// How the page is laid out now (D-654): a phone's or the frame out of it, the side bar, the column of the table and where the chat stands, from the window's
// width and from what the player keeps.
import type { Address } from "../address.ts";
import type { SetupView as Setup } from "../api.ts";
import { type ChatDock, useChatDock } from "../chat/panel.tsx";
import { useMedia } from "../parts/card.tsx";
import { columnLimits, columnShown, useColumnWidth, useSideEnd, useSideOpen } from "./frame.ts";
import { tableSection, useColumnHidden } from "./table.tsx";

/** What the layout depends on besides the window and the player's preferences. */
export interface LaidOut
{
    section: Address["section"];
    setup: Setup | undefined;
    /** Packages stop the game (D-613). */
    stopped: boolean;
    /** The campaign is for writing: nothing for the table, as turns, quests followed and rolls (D-625). */
    author: boolean;
    /** A table keeps the chat with the master (D-582). */
    chat: boolean;
}

export interface Layout
{
    phone: boolean;
    /** Out of a phone the frame, but in the setup, which has no sections: the side bar, the section's pane and the column, each scrolling by itself. */
    framed: boolean;
    /** The campaign is in its setup: the page is its first configuration, as a portal's (D-370). */
    inSetup: boolean;
    side: { open: boolean; setOpen(open: boolean): void; end: boolean; };
    /** The column where it fits beside the section, until the player hides it by its handle; where it does not, its cards go back into the page. */
    column: { width: number; limits: { least: number; most: number; }; setWidth(width: number): void; hidden: boolean; setHidden(hidden: boolean): void; } | undefined;
    /** Where the table is: in the column, a section of its own on a phone, else not shown whole. */
    table: "column" | "section" | undefined;
    dock: ChatDock;
    /** The chat's panel stands beside the page, at this side; its room, in pixels. */
    dockSide: "left" | "right" | undefined;
    dockRoom: number;
    /** The chat's section is the pane whole, as its panel beside the page. */
    chatPane: boolean;
    /** The chat stands with the setup's questions: beside them on a wide screen, under them on a narrow one. */
    setupChat: "beside" | "under" | undefined;
    /** Whether the chat is in sight, in its tab, or nowhere to go to. */
    chatAt: "shown" | "tab" | "away";
}

// From this width the chat stands beside the setup's questions, as in the style sheet; under it, after them.
const chatBesideSetup = "(min-width: 1100px)";

export function useLayout({ section, setup, stopped, author, chat }: LaidOut): Layout
{
    const phone = useMedia(tableSection);
    const chatBeside = useMedia(chatBesideSetup);
    const [open, setOpen] = useSideOpen();
    const [end] = useSideEnd();
    const [hidden, setHidden] = useColumnHidden();
    const [wanted, setWidth] = useColumnWidth();
    const inSetup = setup?.mode === "setup";
    const dock = useChatDock(chat && setup !== undefined && !inSetup);
    const dockSide = dock.docked && dock.side !== "tab" ? dock.side : undefined;
    const dockRoom = dockSide === undefined ? 0 : dock.width ?? 0;
    const framed = !phone && (!inSetup || stopped);
    const limits = framed ? columnLimits(dock.windowWidth, dockRoom, open) : undefined;
    const width = framed ? columnShown(dock.windowWidth, dockRoom, open, wanted) : undefined;
    const inSection = chat && section === "chat";
    const setupChat = inSetup && chat ? (chatBeside ? "beside" : "under") : undefined;
    const chatShown = dockSide !== undefined || (inSetup ? setupChat === "beside" : inSection);
    return {
        phone,
        framed,
        inSetup,
        side: { open, setOpen, end },
        column: limits === undefined || width === undefined ? undefined : { width, limits, setWidth, hidden, setHidden },
        table: width !== undefined && !hidden && !author ? "column" : section === "table" && phone ? "section" : undefined,
        dock,
        dockSide,
        dockRoom,
        chatPane: framed && inSection && dockSide === undefined && !stopped,
        setupChat,
        chatAt: chatShown ? "shown" : chat && !inSetup ? "tab" : "away",
    };
}
