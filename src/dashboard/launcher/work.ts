// What the launcher's page does with the campaigns of this computer: reads them, opens one and leaves for its page, makes one, adds and forgets one; one thing at
// a time, with what went wrong.
import { useEffect, useRef, useState } from "preact/hooks";
import type { HostWish } from "../api.ts";
import type { Suggested } from "../packages/suggested.tsx";
import { markedAddress } from "../shell/window.ts";
import { t } from "../text.ts";
import {
    addCampaign,
    type AdventureShown,
    type AdventuresOffered,
    type CampaignWish,
    changeHost,
    createCampaign,
    type ExtensionsOffered,
    forgetCampaign,
    type LauncherNow,
    type ListedCampaign,
    openCampaign,
    pickFolder,
    readAdventure,
    readExtensions,
    readLauncher,
    readOffered,
    readSuggested,
    showFolder,
    stopMaking,
} from "./api.ts";
import { type CampaignKind, folderName, listedAt } from "./campaigns.ts";

/**
 * What the page shows beside the list: itself; a new campaign, its first question, the choice of an adventure someone wrote, then the form; or the form of a new
 * adventure to write.
 */
export type View = "list" | "ask" | "choose" | CampaignKind;

/** What the page is doing: a campaign being opened, by its folder, one being made or added, or an adventure being read, by its link; with the words that say so. */
export interface Doing
{
    what: "opening" | "creating" | "adding" | "reading";
    root?: string;
    link?: string;
    words: string;
}

// How long a window that asked to close itself waits before it takes it that the browser keeps it open.
const closeWait = 300;

/** `asked` is the campaign the page's address asked to open at once, by its folder. */
export function useLauncherWork(asked: string | undefined)
{
    const [launcher, setLauncher] = useState<LauncherNow>();
    // The launcher does not answer: said in place of the list.
    const [away, setAway] = useState<string>();
    const [view, setView] = useState<View>("list");
    // The view the player came from, for the focus to go back where it was.
    const [from, setFrom] = useState<View>("list");
    const [doing, setDoing] = useState<Doing>();
    // What went wrong: with a campaign of the list, by its folder; else with what the page was asked beside it. With the file of the table's log, where
    // a table did not start.
    const [problem, setProblem] = useState<{ root?: string; text: string; log?: string; }>();
    // What a screen reader is told, once, as something starts.
    const [told, setTold] = useState("");
    const reads = useRef(0);
    const askedOnce = useRef(asked);
    // The catalog's adventures, once asked; the one read, which is told before it is played; and which reading is the last.
    const [offered, setOffered] = useState<AdventuresOffered>();
    // The extensions npm offers, once asked.
    const [extensions, setExtensions] = useState<ExtensionsOffered>();
    const [adventure, setAdventure] = useState<AdventureShown>();
    // What that adventure suggests, once told.
    const [suggested, setSuggested] = useState<Suggested[]>();
    // The player stopped the campaign being made: being undone, then that nothing is left of it.
    const [stopping, setStopping] = useState(false);
    const [stopped, setStopped] = useState(false);
    const isStopped = useRef(false);
    const readings = useRef(0);

    const read = (): void => {
        const reading = ++reads.current;
        void readLauncher().then((now) => {
            if (reading === reads.current) {
                setLauncher(now);
                setAway(undefined);
            }
        }, (error: unknown) => reading === reads.current && setAway(error instanceof Error ? error.message : String(error)));
    };

    useEffect(() => {
        const events = new EventSource("/events");
        events.addEventListener("changed", read);
        // Another window of the launcher is opening in this one's place: one at a time. A browser's tab the page did not open stays, as the browser keeps it.
        events.addEventListener("close", () => window.close());
        events.onopen = read;
        read();

        // The player came back with the browser's Back from a campaign's page: nothing is being opened any more, and the list may have changed.
        const back = (event: PageTransitionEvent): void => {
            if (event.persisted) {
                setDoing(undefined);
                read();
            }
        };

        window.addEventListener("pageshow", back);

        return () => {
            events.close();
            window.removeEventListener("pageshow", back);
        };
    }, []);

    const start = (next: Doing): void => {
        setStopped(false);
        setProblem(undefined);
        setDoing(next);
        setTold(next.words);
    };

    /**
     * Leaves for a campaign's page: this window closes where the launcher opened that page in a window of its own, and stays, the list read again, where the
     * browser keeps it open; else it goes there, sized as a campaign's unless the window was the campaign's already, as when it is opened again.
     */
    const leave = (opened: { url: string; window?: boolean; }, sized: boolean): void => {
        if (opened.window !== true) {
            // The page leaves: the row waits until it has.
            window.location.assign(sized ? markedAddress(opened.url) : opened.url);
            return;
        }

        window.close();
        window.setTimeout(() => {
            setDoing(undefined);
            show("list");
            read();
        }, closeWait);
    };

    /** Opens a campaign, then leaves for its page. */
    const open = async (root: string, name: string, sized = true): Promise<void> => {
        // Words for a screen reader alone: on the page the row's die turns.
        start({ what: "opening", root, words: t("Opening {name}: it can take a few seconds…", { name }) });
        const opened = await openCampaign(root);

        if ("url" in opened) {
            leave(opened, sized);
        } else {
            setDoing(undefined);
            setProblem({ root, text: opened.error, ...(opened.log === undefined ? {} : { log: opened.log }) });
        }
    };

    // The campaign the address asked for, once, and only one of the list: a page that lost its table sends its window here to have it opened again. Any
    // other folder is left to the player, who sees the list.
    useEffect(() => {
        const root = askedOnce.current;

        if (root !== undefined && launcher !== undefined) {
            askedOnce.current = undefined;
            const campaign = listedAt(launcher.campaigns, root);

            if (campaign !== undefined) {
                void open(campaign.root, campaign.name, false);
            }
        }
    }, [launcher !== undefined]);

    /** A folder the player chooses in the system's window, titled with `words`; none when they chose none, or it could not be asked, which is said. */
    const pick = async (words: string): Promise<string | undefined> => {
        const picked = await pickFolder(words, launcher?.folder);

        if ("error" in picked) {
            setProblem({ text: picked.error });
        }

        return "folder" in picked ? picked.folder : undefined;
    };

    /** A folder that holds a campaign: chosen, listed, then opened. */
    const openFolder = async (): Promise<void> => {
        start({ what: "adding", words: "" });
        const folder = await pick(t("Add an existing campaign…"));
        const added = folder === undefined ? undefined : await addCampaign(folder);

        if (folder === undefined || added === undefined) {
            setDoing(undefined);
        } else if ("error" in added) {
            setDoing(undefined);
            setProblem({ text: added.error });
        } else {
            setLauncher((before) => (before === undefined ? before : { ...before, campaigns: added.campaigns }));
            const listed = added.campaigns.find((campaign) => campaign.root === folder);
            await open(listed?.root ?? folder, listed?.name ?? folderName(folder));
        }
    };

    /** Makes a campaign, then leaves for its page; one that downloads what it needs says it takes longer. */
    const create = async (wish: CampaignWish): Promise<void> => {
        const downloads = launcher?.systems.find((system) => system.name === wish.system)?.install === true || (wish.extensions ?? []).length + (wish.adventure === undefined ? 0 : adventure?.extensions.length ?? 0) > 0;
        const { name } = wish;
        start({ what: "creating", words: downloads ? t("Creating {name} and downloading what it needs: it can take a minute…", { name }) : t("Creating {name}: it can take a few seconds…", { name }) });
        isStopped.current = false;
        const made = await createCampaign(wish);
        setStopping(false);

        if ("url" in made) {
            leave(made, true);
            return;
        }

        setDoing(undefined);

        // As the player asked: nothing went wrong.
        if (isStopped.current && made.root === undefined) {
            setStopped(true);
            return;
        }

        setProblem({ ...(made.root === undefined ? {} : { root: made.root }), text: made.error, ...(made.log === undefined ? {} : { log: made.log }) });

        // Made, but its page did not open: it is in the list now, where what went wrong is said under it.
        if (made.root !== undefined) {
            read();
            show("list", false);
        }
    };

    /** The catalog's adventures, asked once, or anew. */
    const look = async (fresh: boolean): Promise<void> => {
        if (offered === undefined || fresh) {
            setOffered(undefined);
            setOffered(await readOffered(fresh));
        }
    };

    /** The extensions a new campaign may start with, asked as its form opens, once; again where npm did not answer. */
    const lookExtensions = async (): Promise<void> => {
        if (extensions === undefined || extensions.away === true) {
            setExtensions(undefined);
            setExtensions(await readExtensions());
        }
    };

    /** What an adventure suggests, told once it is read, or again. */
    const lookSuggested = (shown: AdventureShown): void => {
        const reading = readings.current;
        setSuggested(shown.suggests.length === 0 ? [] : undefined);

        if (shown.suggests.length > 0) {
            void readSuggested(shown).then((told) => reading === readings.current && setSuggested(told));
        }
    };

    /** Stops the campaign being made: what asked for it says so, once nothing of it is left. */
    const stop = (): void => {
        isStopped.current = true;
        setStopping(true);
        setTold(t("Stopping…"));
        void stopMaking();
    };

    /** An adventure read, by its link or from a file, then told; one left meanwhile is forgotten. */
    const give = async (given: string | File): Promise<void> => {
        const reading = ++readings.current;
        start({ what: "reading", ...(typeof given === "string" ? { link: given } : {}), words: t("Reading the adventure…") });
        const shown = await readAdventure(given);

        if (reading !== readings.current) {
            return;
        }

        setDoing(undefined);

        if ("error" in shown) {
            setProblem({ text: shown.error });
        } else {
            setAdventure(shown);
            lookSuggested(shown);
            setFrom("choose");
            setView("game");
        }
    };

    /** Goes to a view, what was going on in the one before forgotten, and what went wrong too unless it is `settled`, said there. */
    const show = (next: View, settled = true): void => {
        readings.current++;
        setDoing(undefined);
        setStopped(false);
        setAdventure(undefined);
        setFrom(view);
        setView(next);

        if (settled) {
            setProblem(undefined);
        }
    };

    /** Takes a campaign off the list; whether it went. */
    const forget = async (campaign: ListedCampaign): Promise<boolean> => {
        const left = await forgetCampaign(campaign.root);

        if ("error" in left) {
            setProblem({ root: campaign.root, text: left.error });
            return false;
        }

        setProblem(undefined);
        setLauncher((before) => (before === undefined ? before : { ...before, campaigns: left.campaigns }));
        return true;
    };

    /** Opens a campaign's folder outside the game: what went wrong said under it. */
    const openOutside = async (campaign: ListedCampaign, app: "files" | "code"): Promise<void> => {
        const shown = await showFolder(campaign.root, app);
        setProblem("error" in shown ? { root: campaign.root, text: shown.error } : undefined);
    };

    /** What the player asks of an AI app: the apps as the launcher says them after, else read again; what went wrong said beside. */
    const wish = async (asked: HostWish): Promise<void> => {
        const answer = await changeHost(asked);

        if ("error" in answer) {
            setProblem({ text: answer.error });
        } else if (answer.hosts === undefined) {
            read();
        } else {
            const hosts = answer.hosts;
            setLauncher((before) => (before === undefined ? before : { ...before, hosts }));
        }
    };

    return { launcher, away, view, from, show, doing, problem, told, open, openFolder, create, offered, look, extensions, lookExtensions, adventure, suggested, lookSuggested, stopping, stopped, stop, give, forget, openOutside, wish, pick };
}
