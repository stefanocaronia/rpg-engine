// GitHub in the Git card of the Settings (D-598): Connect GitHub, which makes a private repository for the campaign once the player enters a code on GitHub,
// shown with its QR code for a phone; Install Git where git is missing; a sign-in again where GitHub no longer takes this computer's; and Get the changes,
// which brings in what another computer sent online (T-355).
import { useEffect, useState } from "preact/hooks";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { OutLink } from "../parts/out-link.tsx";
import { refusalText, type Refused } from "../parts/refusals.ts";
import { t, tParts } from "../text.ts";
import { Command } from "./command.tsx";

/** Git as the server says it: whether it is on this computer, the campaign's repository and where it pushes, what Connect GitHub does, and how it stands. */
export interface GitShown
{
    git: boolean;
    repository: boolean;
    remote?: string;
    connect?: "new" | "again";
    github?: { state: "working"; } | { state: "waiting"; code: string; link: string; } | { state: "done"; repository: string; } | ({ state: "failed"; } & Refused);
    pulls?: true;
}

/** The card's rows for GitHub, read again at each `version` and every two seconds while GitHub is at work; `onDone` once the campaign is on GitHub. */
export function GitHubSetting({ version, onDone }: { version: number; onDone(): void; })
{
    const [shown, setShown] = useState<GitShown>();
    const [problem, setProblem] = useState<string>();
    const [sending, setSending] = useState(false);
    // Get the changes at work, or ended well, which the card says until the next click.
    const [pulling, setPulling] = useState<"working" | "done">();
    const state = shown?.github?.state;

    const read = (): void => {
        void readGit().then((read) => read !== undefined && setShown(read));
    };

    useEffect(read, [version]);

    useEffect(() => {
        const timer = state === "waiting" || state === "working" ? setInterval(read, 2000) : undefined;
        return () => clearInterval(timer);
    }, [state]);

    useEffect(() => {
        if (state === "done") {
            onDone();
        }
    }, [state]);

    const send = (body: GitChange): void => {
        const pull = "pull" in body;
        setSending(true);
        setProblem(undefined);
        setPulling(pull ? "working" : undefined);
        void changeGit(body).then((changed) => {
            setSending(false);

            if ("shown" in changed) {
                setShown(changed.shown);
                setPulling(pull ? "done" : undefined);
            } else {
                // What git did wrong the setting's note says already, just below: never twice.
                setProblem(pull && (changed.code === "git-conflict" || changed.code === "git-failed") ? undefined : changed.problem);
                setPulling(undefined);
            }

            // The setting's note says how git stands after, well or not.
            if (pull) {
                onDone();
            }
        });
    };

    if (shown === undefined) {
        return null;
    }

    const github = shown.github;
    return (
        <div class="setting github-setting">
            <div class="setting-what">
                <span class="setting-name">GitHub</span>
                <span class="setting-about">{aboutText(shown)}</span>
            </div>
            {!shown.git && <InstallGit onLook={read} />}
            {github?.state === "waiting" && <GitHubCode code={github.code} link={github.link} onCancel={() => send({ cancel: true })} />}
            {github?.state === "working" && <p class="setting-said" role="status">{writing() ? t("Connecting the adventure to GitHub…") : t("Connecting the campaign to GitHub…")}</p>}
            {github?.state === "done" && (
                <p class="setting-said" role="status">
                    {writing() ? t("The adventure is on GitHub, in a private repository:") : t("The campaign is on GitHub, in a private repository:")} <RepositoryLink address={github.repository} />
                </p>
            )}
            {(shown.connect !== undefined || shown.pulls === true) && state !== "waiting" && state !== "working" && (
                <p>
                    {shown.connect !== undefined && (
                        <button type="button" class="button" disabled={sending} onClick={() => send({ connect: true })}>
                            <Icon name="github" />
                            {shown.connect === "new" ? t("Connect GitHub") : t("Sign in to GitHub again")}
                        </button>
                    )}
                    {/* What was sent online from another computer, brought in: a commit before, a push after where the campaign pushes (T-355). */}
                    {shown.pulls === true && (
                        <button type="button" class="button" disabled={sending} onClick={() => send({ pull: true })}>
                            <Icon name="download" />
                            {t("Get the changes")}
                        </button>
                    )}
                </p>
            )}
            <div class="setting-after">
                {problem === undefined && pulling !== undefined
                    ? (
                        <p class="setting-said" role="status">
                            {pulling === "working" ? t("Getting the changes…") : `✓ ${writing() ? t("The adventure has the changes of its copy online.") : t("The campaign has the changes of its copy online.")}`}
                        </p>
                    )
                    : <p class="setting-said problem" role="status">{problem ?? (github?.state === "failed" ? t("GitHub was not connected: {why}", { why: refusalText(github, "") }) : undefined)}</p>}
            </div>
        </div>
    );
}

/** What GitHub is to this campaign now, in a line: where it goes online a link to the repository's page, where it has one; an adventure being written's in its words. */
function aboutText(shown: GitShown)
{
    const author = writing();

    if (shown.connect === "new") {
        return author
            ? t("keeps a copy of the adventure online, in a private repository RPG Engine makes in your GitHub account")
            : t("keeps a copy of the campaign online, in a private repository RPG Engine makes in your GitHub account");
    }

    if (shown.connect === "again") {
        return author
            ? t("GitHub no longer accepts this computer's sign-in: sign in again to send the adventure online")
            : t("GitHub no longer accepts this computer's sign-in: sign in again to send the campaign online");
    }

    if (shown.remote === undefined) {
        return author ? t("keeps a copy of the adventure online") : t("keeps a copy of the campaign online");
    }

    const remote = { remote: <RepositoryLink address={shown.remote} /> };
    return author ? tParts("the adventure goes online to {remote}", remote) : tParts("the campaign goes online to {remote}", remote);
}

/**
 * A repository's address as a link to its page on the web, written without its scheme and its .git, GitHub's mark before one on GitHub; a remote with no page,
 * as a folder, stays words.
 */
function RepositoryLink({ address }: { address: string; })
{
    const page = repositoryPage(address);

    if (page === undefined) {
        return <bdi dir="ltr">{address}</bdi>;
    }

    return (
        <OutLink href={page.href} address>
            {/* GitHub's mark on one line with the site's name, never at the end of a line without it; the rest of the address breaks after a slash. */}
            <span class="out-site">
                {page.host === "github.com" && <Icon name="github" />}
                {page.host}
            </span>
            {page.pathname.split("/").slice(1).map((part, index) => [`/`, <wbr key={index} />, part])}
        </OutLink>
    );
}

/** The web page of a repository by its remote, over https or ssh (git@host:owner/name.git), without .git; undefined for a remote with none. */
function repositoryPage(address: string): URL | undefined
{
    const scp = /^[\w.-]+@([\w.-]+):(?!\/)(.+)$/.exec(address);
    const written = scp === null ? address : `https://${scp[1]}/${scp[2]}`;

    try {
        const url = new URL(written.replace(/\.git\/?$/, ""));

        if (!["http:", "https:", "ssh:", "git:"].includes(url.protocol) || url.pathname.length < 2) {
            return undefined;
        }

        // Over ssh the port is ssh's, not the site's.
        const host = url.protocol.startsWith("http") ? url.host : url.hostname;
        return new URL(`https://${host}${url.pathname.replace(/\/$/, "")}`);
    } catch {
        return undefined;
    }
}

/** Git missing: the link to install it, and a quiet button that looks again. */
function InstallGit({ onLook }: { onLook(): void; })
{
    return (
        <div class="setting-note fix">
            <Icon name="info" />
            <div class="setting-note-text">
                <p>{t("RPG Engine needs Git on this computer to keep the campaign on GitHub.")}</p>
                <p>
                    <OutLink class="button" href="https://git-scm.com/downloads">{t("Install Git")}</OutLink>
                    <button type="button" class="button quiet" onClick={onLook}>
                        <Icon name="update" />
                        {t("Check again")}
                    </button>
                </p>
            </div>
        </div>
    );
}

/** The code to enter on GitHub beside the steps, its link as a QR code for a phone, and the cancel. */
function GitHubCode({ code, link, onCancel }: { code: string; link: string; onCancel(): void; })
{
    return (
        <div class="phone-pair">
            <img class="phone-code" src={`/api/git/code?v=${encodeURIComponent(code)}`} alt={t("The code to scan with a phone to open GitHub")} width={176} height={176} />
            <div class="phone-steps">
                <ol>
                    <li>
                        {t("Open GitHub, on this computer or with the phone:")} <OutLink href={link} address>{link}</OutLink>
                    </li>
                    <li>{t("Sign in, and enter this code:")}</li>
                </ol>
                <Command text={code} name={t("Copy the code")} />
                <p class="setting-said" role="status">{t("Waiting for you on GitHub…")}</p>
                <p>
                    <button type="button" class="button quiet" onClick={onCancel}>{t("Cancel")}</button>
                </p>
            </div>
        </div>
    );
}

/** Git as the server says it now; undefined where it does not tell. */
async function readGit(): Promise<GitShown | undefined>
{
    try {
        const response = await fetch("/api/git");
        return response.ok ? await response.json() as GitShown : undefined;
    } catch {
        return undefined;
    }
}

// What the card asks of git: connect GitHub, stop waiting for the code, or get the changes of the copy online.
type GitChange = { connect: true; } | { cancel: true; } | { pull: true; };

/** Connects GitHub, stops waiting for the code, or gets the changes: git as it stands after, or what went wrong in the page's words. */
async function changeGit(body: GitChange): Promise<{ shown: GitShown; } | { problem: string; code?: string; }>
{
    try {
        const response = await fetch("/api/git", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const answer = await response.json().catch(() => ({})) as GitShown & Refused;
        return response.ok ? { shown: answer } : { problem: refusalText(answer, t("It did not reach the game: try again.")), ...(answer.code === undefined ? {} : { code: answer.code }) };
    } catch {
        return { problem: t("It did not reach the game: try again.") };
    }
}
