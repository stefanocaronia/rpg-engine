// A thing of the sheet as its card (D-573, D-581): what it is, its data and its page's text, then its verbs. A verb without anyone to act on asks to confirm on
// its own button and goes to the master at once; one with someone asks on whom, as chips and on the place's map, and its button then says the whole action.
// Someone's card is this one too (T-503): their token, what the character knows of them, and their page in Lore; words to them go in the chat.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import { pictureAddress, readView } from "../api.ts";
import type { ActVerb, SheetValue, ShownPlace, ShownScene } from "../data.ts";
import { PackageCards } from "../packages/widgets.tsx";
import { Icon } from "../parts/icons.tsx";
import { fieldLabel, phraseLabel, shownText } from "../parts/labels.ts";
import { Markdown } from "../parts/markdown.tsx";
import { KindIcon } from "../parts/widgets.tsx";
import { PlaceMap } from "../place/view.tsx";
import { sideOf, Token } from "../sheet/party.tsx";
import { t } from "../text.ts";
import { actPeople, actSentence, type ActStart, type ActTarget, actTitle, type SomeoneStart, spokenBy, targetMode, verbLabel, withoutFullStop } from "./acts.ts";
import { ActHead } from "./head.tsx";
import type { ActReply } from "./sheet.tsx";

// A click this soon after a verb asks to confirm is the rest of a double click, never the confirmation (milliseconds).
const doubleClick = 400;

/**
 * The card of a thing of the sheet: what it is, then its verbs, each a sentence to the master (D-493 (1)); how it goes as `reply` says. With `someone`, the
 * card of someone at the place (T-503), with their page in Lore in place of verbs.
 */
export function ThingSheet({ start, someone, self, place, scene, companions, reply, onSend, onClose }: {
    start: Extract<ActStart, { verbs: ActVerb[]; }>;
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
    const list = useRef<HTMLFieldSetElement>(null);
    const verbsBar = useRef<HTMLDivElement>(null);
    const go = useRef<HTMLButtonElement>(null);
    const closer = useRef<HTMLButtonElement>(null);
    // The verb whose on whom is being chosen, in the card's second step; the verb without anyone that asks to confirm, and since when.
    const [verb, setVerb] = useState<ActVerb>();
    const [confirming, setConfirming] = useState<ActVerb>();
    const confirmedAt = useRef(0);
    const [target, setTarget] = useState<ActTarget | "square">();
    const [square, setSquare] = useState("");
    const [problem, setProblem] = useState<string>();
    const [sending, setSending] = useState(false);
    const sendingNow = useRef(false);
    // The text of the thing's page: undefined while it is read, empty for a page of data alone, null when the character knows no page of it.
    const [about, setAbout] = useState<string | null>();
    const described = typeof about === "string" && about !== "";
    // Whether the thing has a page of its own with words, which its card opens in the World's lore; a document is read among the documents.
    const [own, setOwn] = useState(false);
    const opens = own && start.document !== true;
    // One known only by sight has no page the character knows: never asked for, so that their name stays unsaid (T-503).
    const unknown = someone?.stranger === true;
    // What the page says of the thing as data, as damage and weight, or a spell's range (D-573, D-581).
    const [data, setData] = useState<SheetValue[]>([]);
    // The thing's page as the view gives it, for the packages' cards about it (API 23), as its page in Lore has them.
    const [thingView, setThingView] = useState<unknown>();
    const map = place?.map;
    // With a map at the place, on whom is chosen on it too, by a click.
    const mapShown = map !== undefined && place !== undefined && verb !== undefined;
    const people = actPeople(place, scene, companions, self);
    const chosen = chosenTarget(target, square);
    // While the master waits for an answer, the verbs wait (D-581): words in the chat answer it.
    const waiting = reply === "answer";
    // With more than one player character the sentence starts with who acts (D-480 (8)).
    const sentence = (one: ActVerb, on: ActTarget = "none"): string => spokenBy(actSentence(one, start.item, on), self);
    const facts = verb === undefined ? start.facts ?? [] : [];

    // A modal dialog lies over everything on the page and closes with Escape by itself; the thing's page is read once, when it opens.
    useEffect(() => {
        dialog.current?.showModal();
        (verbsBar.current?.querySelector<HTMLElement>("a.act-go, button[data-verb]") ?? closer.current)?.focus();

        if (unknown) {
            setAbout(null);
            return;
        }

        let live = true;
        readView(start.page ?? start.item).then(
            (page) => {
                if (live) {
                    // A section, as a class's feature, without its heading: the card's title names it (SYS-14).
                    // Someone known by their line alone, as a companion by their concept, is told by it.
                    const told = page.kind === "page" && someone !== undefined && page.text.trim() === "" ? page.headline ?? "" : undefined;
                    setAbout(told ?? (page.kind === "page" ? page.text.trim() : page.kind === "section" ? page.text.replace(/^#+ [^\n]*\n/, "").trim() : null));
                    // Someone's numbers are their sheet's, in the party or in Lore: their card says who they are.
                    setData(page.kind === "page" && someone === undefined ? page.sheet.flatMap((group) => group.values) : []);
                    setThingView(page.kind === "page" && someone === undefined ? page : undefined);
                    setOwn(page.kind === "page" && (someone !== undefined || page.text.trim() !== ""));
                }
            },
            () => live && setAbout(null),
        );

        return () => {
            live = false;
        };
    }, []);

    // On whom is the next choice: the focus on the first of the list.
    useEffect(() => {
        if (verb !== undefined) {
            list.current?.querySelector<HTMLInputElement>("input[type=radio]")?.focus();
        }
    }, [verb]);

    const verbButton = (one: ActVerb | undefined): HTMLButtonElement | null | undefined => verbsBar.current?.querySelector<HTMLButtonElement>(`button[data-verb="${one ?? ""}"]`);

    const tell = async (words: string): Promise<void> => {
        sendingNow.current = true;
        setSending(true);
        const failed = await onSend(words);
        sendingNow.current = false;
        setSending(false);

        if (failed === undefined) {
            dialog.current?.close();
            return;
        }

        // Failed, the verb is as before the first click, the problem under the verbs.
        const was = confirming;
        setConfirming(undefined);
        setProblem(failed);
        requestAnimationFrame(() => (verb === undefined ? verbButton(was)?.focus() : go.current?.focus()));
    };

    // A verb with someone to act on leads to on whom; one without asks to confirm on its button, and a second click, not part of a double one, sends it.
    const press = (one: ActVerb): void => {
        if (waiting || sending) {
            return;
        }

        if (targetMode(one) !== "none") {
            setVerb(one);
            setTarget(undefined);
            setSquare("");
            setConfirming(undefined);
            setProblem(undefined);
            return;
        }

        if (confirming !== one) {
            setConfirming(one);
            confirmedAt.current = performance.now();
            setProblem(undefined);
            return;
        }

        if (performance.now() - confirmedAt.current >= doubleClick) {
            void tell(sentence(one));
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
        const was = verb;
        setVerb(undefined);
        setProblem(undefined);
        requestAnimationFrame(() => verbButton(was)?.focus());
    };

    const choose = (one: ActTarget | "square"): void => {
        setTarget(one);
        setProblem(undefined);
    };

    const submit = (event: Event): void => {
        event.preventDefault();

        if (verb !== undefined && chosen !== undefined && !sending) {
            void tell(sentence(verb, chosen));
        }
    };

    // Enter on a choice of the list takes the player to the button that sends.
    const toButton = (event: KeyboardEvent): void => {
        if (event.key === "Enter") {
            event.preventDefault();
            go.current?.focus();
        }
    };

    const close = (): void => dialog.current?.close();
    const personChosen = typeof target === "object" && "person" in target ? target.person : undefined;
    const option = (key: string, one: ActTarget | "square", label: ComponentChildren, kind = "") => (
        <label key={key} class={["act-who-one", kind].filter((name) => name !== "").join(" ")}>
            <input type="radio" name="act-who" checked={sameTarget(target, one)} onChange={() => choose(one)} onKeyDown={toButton} />
            {label}
        </label>
    );
    const confirmLabel = (one: ActVerb): string => t("Confirm: {sentence}", { sentence: withoutFullStop(sentence(one)) });

    return (
        <dialog
            ref={dialog}
            class={mapShown ? "map-sheet act-sheet wide" : "map-sheet act-sheet"}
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
            {verb === undefined && (
                <>
                    {/* What the thing is scrolls as one, between its head and its verbs. */}
                    <div class="act-body">
                        {/* The packages' cards about the thing, under its head and before its data, as a weapon's silhouette (API 23). */}
                        {thingView !== undefined && <PackageCards page="item" who={start.page ?? start.item} view={thingView} />}
                        {/* A page of data alone, as a weapon's, says no more than its data; neither, that the master said no more: the sheet's things are the character's. */}
                        {data.length > 0 && (
                            <dl class="act-data">
                                {data.map((value) => (
                                    <div key={value.field}>
                                        <dt class="eyebrow">{fieldLabel(value.field)}</dt>
                                        <dd>{dataText(value)}</dd>
                                    </div>
                                ))}
                            </dl>
                        )}
                        {about !== undefined && (described || data.length === 0) && (
                            <div class="act-about">
                                {described
                                    ? <Markdown text={about} />
                                    : <p class="browse-none">{unknown ? t("You know no more of them than what you see.") : t("The master has said nothing more about it yet.")}</p>}
                            </div>
                        )}
                    </div>
                    {(start.verbs.length > 0 || start.document === true || opens || someone !== undefined) && (
                        <div class="act-verbs">
                            {waiting && start.verbs.length > 0 && (
                                <p id="act-wait" class="act-note">
                                    <Icon name="bell" />
                                    {t("The master is waiting for your answer: answer that first.")}
                                </p>
                            )}
                            <div ref={verbsBar} class="act-buttons" role="group" aria-label={t("What you do")}>
                                {/* Its whole page, apart from what is done with it: at the bar's start. */}
                                {opens && someone === undefined && (
                                    <a class="act-cancel act-open" href={sectionAddress("world", "lore", start.page ?? start.item)} onClick={close}>
                                        <Icon name="read" />
                                        {t("Open in {section}", { section: t("Lore") })}
                                    </a>
                                )}
                                {/* The card tells what the thing is: Close, quiet, before what can be done with it, never with the focus. */}
                                <button type="button" class="act-cancel" onClick={close}>{t("Close")}</button>
                                {/* A document is read again where the World keeps them, before anything is done with it. */}
                                {start.document === true && (
                                    <a class="map-sheet-go act-go" href={sectionAddress("world", "documents", start.page ?? start.item)} onClick={close}>
                                        {t("Read it")}
                                    </a>
                                )}
                                {/* Someone's card leads to their page, what is done with them being words in the chat (T-503); one known by sight, nowhere. */}
                                {opens && someone !== undefined && (
                                    <a class="map-sheet-go act-go" href={sectionAddress("world", "lore", start.item)} onClick={close}>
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
                                            onClick={() => press(one)}
                                            onBlur={() => leave(one)}
                                        >
                                            {confirming === one ? confirmLabel(one) : verbLabel(one)}
                                        </button>
                                    );
                                })}
                            </div>
                            {problem && <p class="act-problem" role="alert">{problem}</p>}
                            <p class="visually-hidden" role="status">{confirming === undefined ? "" : t("Press again to tell the master.")}</p>
                        </div>
                    )}
                </>
            )}
            {verb !== undefined && (
                <>
                    <div class="act-body">
                        <fieldset ref={list} class="act-who">
                            <legend class="eyebrow">{t("On whom")}</legend>
                            {people.map((person, index) =>
                                option(
                                    `person ${index}`,
                                    { person: person.name },
                                    <>
                                        <span class="act-who-name">
                                            {person.name}
                                            {person.count !== undefined && <span class="count">{` ×${person.count}`}</span>}
                                        </span>
                                        {person.square !== undefined && <span class="lm-key-square">{person.square}</span>}
                                    </>,
                                    [person.role, person.hostile === true ? "hostile" : ""].filter((name) => name !== "").join(" "),
                                )
                            )}
                            {option("self", "self", <span class="act-who-name">{t("Myself")}</span>, "plain")}
                            {option("none", "none", <span class="act-who-name">{t("No one in particular")}</span>, "plain")}
                            {mapShown && option("square", "square", <span class="act-who-name">{t("A square…")}</span>, "plain")}
                            {target === "square" && mapShown && (
                                <input
                                    type="text"
                                    class="act-square"
                                    value={square}
                                    maxLength={5}
                                    placeholder="E4"
                                    aria-label={t("The square, such as E4")}
                                    onInput={(event) => setSquare(event.currentTarget.value)}
                                    onKeyDown={toButton}
                                />
                            )}
                        </fieldset>
                        {mapShown && (
                            <PlaceMap
                                map={map}
                                place={place.name}
                                bare
                                self={self}
                                choosing={{ selected: personChosen, onChoose: (name) => choose(name === undefined ? "self" : { person: name }) }}
                                {...(target === "square" ? { picking: { selected: square.trim().toUpperCase(), onSelect: setSquare } } : {})}
                            />
                        )}
                    </div>
                    <form class="act-bar" onSubmit={submit}>
                        {problem && <p class="act-problem" role="alert">{problem}</p>}
                        <div class="act-buttons">
                            <button type="button" class="act-cancel" onClick={close}>{t("Cancel")}</button>
                            <button ref={go} type="submit" class="map-sheet-go act-go says" disabled={sending || chosen === undefined}>
                                {chosen === undefined ? t("Choose on whom") : withoutFullStop(sentence(verb, chosen))}
                                {chosen !== undefined && <Icon name="send" />}
                            </button>
                        </div>
                    </form>
                </>
            )}
        </dialog>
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

/** On whom the player chose: undefined while nothing is, or a square not yet written. */
function chosenTarget(target: ActTarget | "square" | undefined, square: string): ActTarget | undefined
{
    if (target !== "square") {
        return target;
    }

    return square.trim() === "" ? undefined : { square: square.trim().toUpperCase() };
}

/** Whether two choices of the list are the same. */
function sameTarget(target: ActTarget | "square" | undefined, other: ActTarget | "square"): boolean
{
    if (typeof target === "object" && typeof other === "object") {
        return "person" in target && "person" in other && target.person === other.person;
    }

    return target === other;
}

/** A value of a thing's data as its card reads it: yes or no for true and false, else its text with a capital. */
function dataText(value: SheetValue): string
{
    const text = value.text.trim().toLowerCase();
    return text === "true" ? t("Yes") : text === "false" ? t("No") : phraseLabel(shownText(value.text, value.kind));
}
