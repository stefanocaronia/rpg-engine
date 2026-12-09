// ElevenLabs below Who makes them, where the player chose it (D-645): Connect ElevenLabs, whose page the engine opens in the player's browser, and
// Reopen ElevenLabs while it waits, for a browser that lost the request at ElevenLabs' own login; how the sign-in stands on this computer; and Sign out.
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../parts/icons.tsx";
import { t } from "../text.ts";

/** The sign-in as the server says it: kept, never made, run out; whether it waits for the player on ElevenLabs, or why the last one failed. */
export interface ElevenLabsShown
{
    account: "in" | "out" | "expired";
    waiting?: true;
    failed?: { why: string; code?: string; };
}

/** The sign-in's rows, read again at each `version` and every second while the engine waits; `onChange` once it changed, for the pictures' note. */
export function ElevenLabsSetting({ version, onChange }: { version: number; onChange(): void; })
{
    const [shown, setShown] = useState<ElevenLabsShown>();
    const [problem, setProblem] = useState<string>();
    const [sending, setSending] = useState(false);
    const waiting = shown?.waiting !== undefined;
    const account = shown?.account;

    const read = (): void => {
        void readSignIn().then((read) => read !== undefined && setShown(read));
    };

    useEffect(read, [version]);

    useEffect(() => {
        const timer = waiting ? setInterval(read, 1000) : undefined;
        return () => clearInterval(timer);
    }, [waiting]);

    // The sign-in changed, not first read: the pictures' note says it anew.
    const before = useRef(account);

    useEffect(() => {
        if (before.current !== undefined && account !== before.current) {
            onChange();
        }

        before.current = account;
    }, [account]);

    const send = (body: SignInChange): void => {
        setSending(true);
        setProblem(undefined);
        void changeSignIn(body).then((changed) => {
            setSending(false);

            if ("shown" in changed) {
                setShown(changed.shown);
            } else {
                setProblem(changed.problem);
            }
        });
    };

    if (shown === undefined) {
        return null;
    }

    return (
        <div class="setting elevenlabs-setting">
            <div class="setting-what">
                <span class="setting-name">ElevenLabs</span>
                <span class="setting-about">{aboutText(shown.account)}</span>
            </div>
            <p>
                {waiting
                    ? (
                        <>
                            <button type="button" class="button" disabled={sending} onClick={() => send({ reopen: true })}>{t("Reopen ElevenLabs")}</button>
                            <button type="button" class="button quiet" onClick={() => send({ cancel: true })}>{t("Cancel")}</button>
                        </>
                    )
                    : shown.account === "in"
                    ? <button type="button" class="button quiet" disabled={sending} onClick={() => send({ signOut: true })}>{t("Sign out")}</button>
                    : (
                        <button type="button" class="button" disabled={sending} onClick={() => send({ signIn: true })}>
                            <Icon name="picture" />
                            {shown.failed === undefined ? t("Connect ElevenLabs") : t("Try again")}
                        </button>
                    )}
            </p>
            <div class="setting-after">
                {waiting && problem === undefined
                    ? (
                        <>
                            <p class="setting-said" role="status">{t("Waiting for you on ElevenLabs…")}</p>
                            <p class="setting-note">{t("If after signing in you don't see “Allow RPG Engine”, press Reopen ElevenLabs.")}</p>
                        </>
                    )
                    : <p class="setting-said problem" role="status">{problem ?? (shown.failed === undefined ? undefined : failedText(shown.failed))}</p>}
            </div>
        </div>
    );
}

/** Why the last sign-in failed, in the page's words where the engine gave its code. */
function failedText(failed: { why: string; code?: string; }): string
{
    if (failed.code === "document-unreachable") {
        return t("ElevenLabs cannot be signed in to right now: the page of RPG Engine it reads is out of reach. Check the connection and try again in a while.");
    }

    if (failed.code === "refused") {
        return t("ElevenLabs did not accept the connection: try again, and choose Authorize on its page.");
    }

    return failed.code === "timed-out"
        ? t("The sign-in did not come back from ElevenLabs in time. If you allowed RPG Engine there, try again.")
        : t("ElevenLabs was not signed in: {why}", { why: failed.why });
}

/** How the sign-in stands, in a line. */
function aboutText(account: ElevenLabsShown["account"]): string
{
    return account === "in"
        ? t("connected on this computer: RPG Engine makes the pictures with it, from your ElevenLabs plan")
        : account === "expired"
        ? t("the connection on this computer has run out: connect it again to have the pictures")
        : t("not connected on this computer: connect it to have the pictures");
}

/** The sign-in as the server says it now; undefined where it does not tell, as a server that signs in to nothing. */
async function readSignIn(): Promise<ElevenLabsShown | undefined>
{
    try {
        const response = await fetch("/api/elevenlabs");
        return response.ok ? await response.json() as ElevenLabsShown : undefined;
    } catch {
        return undefined;
    }
}

// What the rows ask: sign in, open ElevenLabs' page again, stop waiting, or sign out.
type SignInChange = { signIn: true; } | { reopen: true; } | { cancel: true; } | { signOut: true; };

/** Signs in, opens the page again, stops waiting, or signs out: the sign-in as it stands after, or what went wrong in the page's words. */
async function changeSignIn(body: SignInChange): Promise<{ shown: ElevenLabsShown; } | { problem: string; }>
{
    try {
        const response = await fetch("/api/elevenlabs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        return response.ok ? { shown: await response.json() as ElevenLabsShown } : { problem: t("It did not reach the game: try again.") };
    } catch {
        return { problem: t("It did not reach the game: try again.") };
    }
}
