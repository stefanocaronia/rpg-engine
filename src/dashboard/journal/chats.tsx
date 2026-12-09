// The campaign's past chats in the Journal (D-652), the Sessions tab: listed by month, each month a fold open at first, the newest first, each by when it began, where it was played and the first words of its
// story; the one open read beside them as the chat showed it, with the chat's own bubbles, prose, dice and words out of the game, and nothing to write in.
// A list and its reader, as the World's: on a phone one at a time, the way back at the reader's top.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import { type PastChat, type PastMessage, readPastChat, readPastChats } from "../api.ts";
import { type ChatGame, ChatLog } from "../chat/log.tsx";
import { CardHead, useMedia } from "../parts/card.tsx";
import { Icon, iconPath } from "../parts/icons.tsx";
import { realTimeLabel } from "../parts/labels.ts";
import { capitalized, pageLocale, t } from "../text.ts";
import { Browse, useOpened } from "../world/lore.tsx";

// From this width the chat stands beside the list, as the World's reader does.
const wide = "(min-width: 900px)";

/** The campaign's past chats, read again as the game changes (`version`); none while they are read, or where they are not `wanted`. */
export function usePastChats(version: number, wanted: boolean): PastChat[] | undefined
{
    const [chats, setChats] = useState<PastChat[]>();
    const reads = useRef(0);

    useEffect(() => {
        const reading = ++reads.current;

        if (wanted) {
            // A list that cannot be read now is as none: the tab comes once it can.
            void readPastChats().then((read) => reading === reads.current && setChats(read), () => reading === reads.current && setChats([]));
        }
    }, [version, wanted]);

    return wanted ? chats : undefined;
}

/** The past chats and the one open: the one the address asks for, as #/journal/sessions/<key>; on a wide screen, else, the newest. */
export function PastChats({ chats, open, version, game }: { chats: PastChat[]; open?: string | undefined; version: number; game: ChatGame; })
{
    const besides = useMedia(wide);
    const asked = chats.find((chat) => chat.key === open);
    const chat = asked ?? (besides ? chats[0] : undefined);

    return (
        <Browse open={chat?.key} explicit={asked !== undefined} back={sectionAddress("journal", "sessions")} backLabel={t("All the sessions")}>
            <nav class="browse-list" aria-label={t("Sessions")}>
                {months(chats).map((month) => (
                    <details key={month.key} class="browse-group past-chats-month" open>
                        <summary>
                            <span class="eyebrow">
                                <Icon name="calendar" />
                                {month.name}
                                <span class="browse-count num">{month.chats.length}</span>
                            </span>
                            <span class="chevron-tip" aria-hidden="true">
                                <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true">
                                    <path d="M6 9.5l6 6 6-6" />
                                </svg>
                            </span>
                        </summary>
                        <ul class="browse-rows">
                            {month.chats.map((one, index) => (
                                <li key={one.key}>
                                    <a
                                        class="browse-row list-row"
                                        href={sectionAddress("journal", "sessions", one.key)}
                                        aria-current={one.key === chat?.key ? "true" : undefined}
                                        aria-labelledby={`past-chat-when-${month.key}-${index} past-chat-where-${month.key}-${index}`}
                                        aria-describedby={one.opening === undefined ? undefined : `past-chat-opening-${month.key}-${index}`}
                                        data-name={one.key}
                                    >
                                        <Icon name="chat" />
                                        <span class="browse-words">
                                            <span class="browse-name" id={`past-chat-when-${month.key}-${index}`}>{realTimeLabel(one.at)?.short ?? one.at}</span>
                                            <span class="browse-meta" id={`past-chat-where-${month.key}-${index}`}>{whereWords(one)}</span>
                                            {one.opening !== undefined && <span class="past-chat-opening" id={`past-chat-opening-${month.key}-${index}`} dir="auto">{one.opening}</span>}
                                        </span>
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </details>
                ))}
            </nav>
            {chat !== undefined && <PastChatReader key={chat.key} chat={chat} version={version} game={game} focus={asked !== undefined} />}
        </Browse>
    );
}

/** A past chat as it showed in the game, on the chat's own ground, under when it began and where it was played. */
function PastChatReader({ chat, version, game, focus }: { chat: PastChat; version: number; game: ChatGame; focus: boolean; })
{
    const title = useRef<HTMLHeadingElement>(null);
    const read = usePastChat(chat.key, version);
    // What a load undid: drawn apart and greyed, as it did not happen (D-652).
    const undone = useMemo(() => new Set(read.messages?.flatMap((message) => (message.undone === true ? [message.id] : []))), [read.messages]);
    useOpened(title, focus);
    return (
        <article class="browse-reader past-chat retone" aria-labelledby="reader-title">
            <CardHead
                icon={iconPath("chat")}
                title={<h3 id="reader-title" tabIndex={-1} ref={title}>{`${whereWords(chat)} · ${realTimeLabel(chat.at)?.full ?? chat.at}`}</h3>}
            />
            {read.messages !== undefined && <ChatLog messages={read.messages} game={game} app={chat.app} undone={undone} />}
            {read.messages === undefined && <p class="browse-none past-chat-none" role={read.problem ? "alert" : undefined}>{read.problem ? t("This session could not be read now: try again in a moment.") : t("Reading…")}</p>}
        </article>
    );
}

/** The messages of a past chat, read again as the game changes, for the chat going on; a reading that failed says so. */
function usePastChat(key: string, version: number): { messages?: PastMessage[]; problem: boolean; }
{
    const [state, setState] = useState<{ messages?: PastMessage[]; problem: boolean; }>({ problem: false });
    const reads = useRef(0);

    useEffect(() => {
        const reading = ++reads.current;
        void readPastChat(key).then(
            (messages) => reading === reads.current && setState({ messages, problem: false }),
            () => reading === reads.current && setState((before) => (before.messages === undefined ? { problem: true } : before)),
        );
    }, [key, version]);

    return state;
}

/** Where a chat was played: its app, at the dashboard's chat where the table opened it. */
function whereWords(chat: PastChat): string
{
    if (chat.table === true) {
        return chat.app === undefined ? t("In the dashboard") : t("{app}, in the dashboard", { app: chat.app });
    }

    return chat.app ?? "";
}

/** The chats by the month they began in, as the list's order has them. */
function months(chats: PastChat[]): { key: string; name: string; chats: PastChat[]; }[]
{
    const named = new Intl.DateTimeFormat(pageLocale(), { month: "long", year: "numeric" });
    return chats.reduce<{ key: string; name: string; chats: PastChat[]; }[]>((grouped, chat) => {
        const date = new Date(chat.at);
        const key = `${date.getFullYear()}-${date.getMonth() + 1}`;
        const last = grouped.at(-1);

        if (last?.key === key) {
            last.chats.push(chat);
        } else {
            grouped.push({ key, name: capitalized(named.format(date)), chats: [chat] });
        }

        return grouped;
    }, []);
}
