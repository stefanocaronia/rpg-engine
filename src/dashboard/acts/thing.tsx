// A thing of the sheet as its card (D-573, D-581): what it is, its data and its page's text, then its verbs. A verb without anyone to act on asks to confirm on
// its own button and goes to the master at once; one with someone asks on whom, as chips and on the place's map, and its button then says the whole action.
// Someone's card is this one too (T-503): their token, what the character knows of them, and their page in Lore; words to them go in the chat.
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import { pictureAddress } from "../api.ts";
import type { ActVerb, ShownPlace, ShownScene } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { KindIcon } from "../parts/widgets.tsx";
import { sideOf, Token } from "../sheet/party.tsx";
import { t } from "../text.ts";
import { ThingAbout, useThingPage } from "./about.tsx";
import { actSentence, type ActStart, type ActTarget, actTitle, type SomeoneStart, spokenBy, targetMode, verbLabel, withoutFullStop } from "./acts.ts";
import { ActHead } from "./head.tsx";
import type { ActReply } from "./sheet.tsx";
import { OnWhom } from "./whom.tsx";

// A click this soon after a verb asks to confirm is the rest of a double click, never the confirmation (milliseconds).
const doubleClick = 400;

/** What the card is opened for: a thing with its verbs. */
type ThingStart = Extract<ActStart, { verbs: ActVerb[]; }>;

/**
 * The card of a thing of the sheet: what it is, then its verbs, each a sentence to the master (D-493 (1)); how it goes as `reply` says. With `someone`, the
 * card of someone at the place (T-503), with their page in Lore in place of verbs.
 */
export function ThingSheet({ start, someone, self, place, scene, companions, reply, onSend, onClose }: {
    start: ThingStart;
    someone?: SomeoneStart;
    self?: string | undefined;
    place?: ShownPlace | undefined;
    scene?: ShownScene | undefined;
    companions: string[];
    reply: ActReply;
    onSend(text: string): Promise<string | undefined>;
    onClose(): void;
})
{
    const dialog = useRef<HTMLDialogElement>(null);
    const verbsBar = useRef<HTMLDivElement>(null);
    const closer = useRef<HTMLButtonElement>(null);
    // The verb whose on whom is being chosen, in the card's second step; the verb without anyone that asks to confirm, and since when.
    const [verb, setVerb] = useState<ActVerb>();
    const [confirming, setConfirming] = useState<ActVerb>();
    const confirmedAt = useRef(0);
    const [problem, setProblem] = useState<string>();
    const [sending, setSending] = useState(false);
    const sendingNow = useRef(false);
    // One known only by sight has no page the character knows: never asked for, so that their name stays unsaid (T-503).
    const unknown = someone?.stranger === true;
    // With a map at the place, on whom is chosen on it too, by a click.
    const map = verb === undefined ? undefined : place?.map;
    // With more than one player character the sentence starts with who acts (D-480 (8)).
    const sentence = (one: ActVerb, on: ActTarget = "none"): string => spokenBy(actSentence(one, start.item, on), self);
    const facts = verb === undefined ? start.facts ?? [] : [];

    // A modal dialog lies over everything on the page and closes with Escape by itself.
    useEffect(() => {
        dialog.current?.showModal();
        (verbsBar.current?.querySelector<HTMLElement>("a.act-go, button[data-verb]") ?? closer.current)?.focus();
    }, []);

    const page = useThingPage(start.page ?? start.item, someone !== undefined, unknown);
    const close = (): void => dialog.current?.close();
    const focusVerb = (one: ActVerb | undefined): void => void requestAnimationFrame(() => verbsBar.current?.querySelector<HTMLButtonElement>(`button[data-verb="${one ?? ""}"]`)?.focus());

    // Sends the words and closes the card; what went wrong is said where they were sent from.
    const tell = async (words: string): Promise<string | undefined> => {
        sendingNow.current = true;
        setSending(true);
        const failed = await onSend(words);
        sendingNow.current = false;
        setSending(false);

        if (failed === undefined) {
            close();
        }

        return failed;
    };

    // A verb with someone to act on leads to on whom; one without asks to confirm on its button, and a second click, not part of a double one, sends it.
    const press = async (one: ActVerb): Promise<void> => {
        // While the master waits for an answer, the verbs wait (D-581): words in the chat answer it.
        if (reply === "answer" || sending) {
            return;
        }

        if (targetMode(one) !== "none") {
            setVerb(one);
            setConfirming(undefined);
            setProblem(undefined);
        } else if (confirming !== one) {
            setConfirming(one);
            confirmedAt.current = performance.now();
            setProblem(undefined);
        } else if (performance.now() - confirmedAt.current >= doubleClick) {
            const failed = await tell(sentence(one));

            // Failed, the verb is as before the first click, the problem under the verbs.
            if (failed !== undefined) {
                setConfirming(undefined);
                setProblem(failed);
                focusVerb(one);
            }
        }
    };

    // Leaving the button leaves the confirmation, except while it goes to the master.
    const leave = (one: ActVerb): void => {
        if (!sendingNow.current) {
            setConfirming((now) => (now === one ? undefined : now));
        }
    };

    // The first Escape leaves the confirmation; the next closes the card.
    const cancel = (event: Event): void => {
        if (confirming !== undefined) {
            event.preventDefault();
            setConfirming(undefined);
        }
    };

    // Back to the thing, the focus on the verb that was chosen.
    const back = (): void => {
        setVerb(undefined);
        focusVerb(verb);
    };

    return (
        <dialog
            ref={dialog}
            class={map !== undefined ? "map-sheet act-sheet wide" : "map-sheet act-sheet"}
            aria-labelledby="act-sheet-title"
            aria-describedby={facts.length > 0 ? "act-facts" : undefined}
            onCancel={cancel}
            onClose={onClose}
        >
            <ActHead
                title={verb === undefined ? start.item : actTitle(verb, start.item)}
                picture={someone === undefined ? <ThingPicture image={start.image} icon={"icon" in start ? start.icon : undefined} /> : <SomeonePicture someone={someone} />}
                facts={facts}
                closer={closer}
                {...(verb === undefined ? {} : { onBack: back })}
                onClose={close}
            />
            {verb === undefined
                ? (
                    <>
                        <ThingAbout page={page} about={start.page ?? start.item} unknown={unknown} />
                        <ThingVerbs
                            start={start}
                            isSomeone={someone !== undefined}
                            opens={page?.own === true && start.document !== true}
                            waiting={reply === "answer"}
                            confirming={confirming}
                            sending={sending}
                            problem={problem}
                            bar={verbsBar}
                            sentence={sentence}
                            onPress={(one) => void press(one)}
                            onLeave={leave}
                            onClose={close}
                        />
                    </>
                )
                : (
                    <OnWhom
                        place={place}
                        map={map}
                        scene={scene}
                        companions={companions}
                        self={self}
                        sending={sending}
                        sentence={(on) => sentence(verb, on)}
                        onTell={(on) => tell(sentence(verb, on))}
                        onClose={close}
                    />
                )}
        </dialog>
    );
}

/** What is done with a thing, at its card's foot: `opens`, its page in the World's lore first; `waiting`, the verbs wait for the player's answer to the master. */
function ThingVerbs({ start, isSomeone, opens, waiting, confirming, sending, problem, bar, sentence, onPress, onLeave, onClose }: {
    start: ThingStart;
    isSomeone: boolean;
    opens: boolean;
    waiting: boolean;
    confirming: ActVerb | undefined;
    sending: boolean;
    problem: string | undefined;
    bar: RefObject<HTMLDivElement | null>;
    sentence(verb: ActVerb): string;
    onPress(verb: ActVerb): void;
    onLeave(verb: ActVerb): void;
    onClose(): void;
})
{
    if (start.verbs.length === 0 && start.document !== true && !opens && !isSomeone) {
        return null;
    }

    return (
        <div class="act-verbs">
            {waiting && start.verbs.length > 0 && (
                <p id="act-wait" class="act-note">
                    <Icon name="bell" />
                    {t("The master is waiting for your answer: answer that first.")}
                </p>
            )}
            <div ref={bar} class="act-buttons" role="group" aria-label={t("What you do")}>
                {/* Its whole page, apart from what is done with it: at the bar's start. */}
                {opens && !isSomeone && (
                    <a class="act-cancel act-open" href={sectionAddress("world", "lore", start.page ?? start.item)} onClick={onClose}>
                        <Icon name="read" />
                        {t("Open in {section}", { section: t("Lore") })}
                    </a>
                )}
                {/* The card tells what the thing is: Close, quiet, before what can be done with it, never with the focus. */}
                <button type="button" class="act-cancel" onClick={onClose}>{t("Close")}</button>
                {/* A document is read again where the World keeps them, before anything is done with it. */}
                {start.document === true && (
                    <a class="map-sheet-go act-go" href={sectionAddress("world", "documents", start.page ?? start.item)} onClick={onClose}>
                        {t("Read it")}
                    </a>
                )}
                {/* Someone's card leads to their page, what is done with them being words in the chat (T-503); one known by sight, nowhere. */}
                {opens && isSomeone && (
                    <a class="map-sheet-go act-go" href={sectionAddress("world", "lore", start.item)} onClick={onClose}>
                        <Icon name="read" />
                        {t("Open in {section}", { section: t("Lore") })}
                    </a>
                )}
                {start.verbs.map((one, index) => {
                    const primary = confirming === undefined ? index === 0 && start.document !== true : confirming === one;
                    return (
                        <button
                            key={one}
                            type="button"
                            data-verb={one}
                            class={confirming === one ? "map-sheet-go act-go says confirming" : primary ? "map-sheet-go act-go" : "act-cancel"}
                            disabled={sending && confirming === one}
                            aria-disabled={waiting ? "true" : undefined}
                            aria-describedby={waiting ? "act-wait" : undefined}
                            onClick={() => onPress(one)}
                            onBlur={() => onLeave(one)}
                        >
                            {confirming === one ? t("Confirm: {sentence}", { sentence: withoutFullStop(sentence(one)) }) : verbLabel(one)}
                        </button>
                    );
                })}
            </div>
            {problem && <p class="act-problem" role="alert">{problem}</p>}
            <p class="visually-hidden" role="status">{confirming === undefined ? "" : t("Press again to tell the master.")}</p>
        </div>
    );
}

/** A thing's picture before its name: the game's drawing, in the ink of the words as on the sheet (D-431), else a thing's. */
function ThingPicture({ image, icon }: { image: { file: string; version: number; } | undefined; icon: string | undefined; })
{
    // Without a picture, the icon of its kind, as the sheet's lists draw it; else the plain one of any thing.
    return image === undefined
        ? (
            <span class="act-picture" aria-hidden="true">
                {icon === undefined ? <Icon name="thing" /> : <KindIcon path={icon} />}
            </span>
        )
        : <span class="act-picture drawn" aria-hidden="true" style={{ "--picture-url": `url("${pictureAddress(image)}")` }} />;
}

/** Someone's token before their name, as the place draws it: their picture or initials, their side; one known only by sight, by their letter or a hood. */
function SomeonePicture({ someone }: { someone: SomeoneStart; })
{
    const number = someone.stranger === true ? /[A-Z]?\d+$/.exec(someone.someone)?.[0] : undefined;

    if (someone.stranger === true && someone.image === undefined) {
        return (
            <span class={["token stranger", number === undefined ? "" : "numbered", someone.hostile === true ? "hostile" : ""].filter((name) => name !== "").join(" ")} aria-hidden="true">
                {number ?? <Icon name="stranger" />}
            </span>
        );
    }

    const member = { name: someone.someone, role: someone.role, ...(someone.image === undefined ? {} : { image: someone.image }), ...(someone.icon === undefined ? {} : { icon: someone.icon }) };
    return <Token member={member} hostile={someone.hostile === true} side={sideOf(someone.role)} number={number} />;
}
