// What the master asks the player (D-279): the question, and a button for each check or answer; the click goes to the engine, which rolls the check and gives
// the master its result. Or the player's own words, in place of a button (ASK-10). A banner over the page, which never changes section by itself (D-276). By
// hand, as the player may choose for this browser, a check has no button: it is rolled from its row of the sheet or with the tray's dice (D-330). Its
// buttons, note and switch are those of play/answers.tsx, which the question in the chat draws too.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Asked, Member, ShownGrid } from "../data.ts";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { AskedTargetLine } from "../parts/target.tsx";
import { MapSheet } from "../place/sheet.tsx";
import { sideOf, Token } from "../sheet/party.tsx";
import { sectionScroller } from "../shell/frame.ts";
import { SmallRobot } from "../shell/master.tsx";
import { t } from "../text.ts";
import { asksRoll, shownAnswers } from "./answering.ts";
import { AnswerButtons, HandNote, HandSwitch, PointsLine, useAnswering, useByHand } from "./answers.tsx";
import { turnWords } from "./turns.tsx";

// How far below the top the banner stays, as in the style sheet; how many characters the player's own words may have, as the server takes them.
const bannerTop = 16;
const mostWords = 500;
// How much of the question a folded bar keeps in sight beside its answers, in pixels, on a wide screen.
const questionRoom = 240;
// The question is whole at the very top of the page. It folds once the player has scrolled down, from the highest point since it was whole, its own height
// and this share of the window more: the page they read has gone past it, not a nudge.
const topOfPage = 8;
const furtherShare = 0.4;
// How long after the wheel, a key, the scroll bar or a finger's fling a scroll is still the player's; any other is the page's own, and counts for nothing.
const wheelTime = 800;
const flingTime = 2500;
// How long the question takes to fold or open, the style sheet's --short, its height eased out as it opens and in as it folds.
const foldTime = 250;
const easeOut = "cubic-bezier(0.05, 0.7, 0.1, 1)";
const easeIn = "cubic-bezier(0.3, 0, 0.8, 0.15)";
const scrollKeys = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "]);

/**
 * The master's question. `yourTurn` when it is asked on the turn of whom it asks; `who`, with more than one player character, the one it asks, whose portrait
 * takes the robot's place, the robot small on its edge, and whose name it says (D-480 (7)); `turnName`, then, whose turn it is, for a question that names no one.
 * `ownWords` false where the chat takes the player's own words in the banner's place.
 */
export function AskedBanner({ asked, yourTurn, who, turnName, map, place, answered, ownWords = true, onAnswered }: {
    asked: Asked;
    yourTurn?: boolean;
    who?: Member | undefined;
    turnName?: string | undefined;
    map?: ShownGrid;
    place?: string;
    answered?: boolean;
    ownWords?: boolean;
    onAnswered(): void;
})
{
    // Folded to a bar that stays in sight, the checks still in it: by the player, even at the top of the page, until they open it or a new question comes;
    // or down the page. How it changed last, for its motion.
    const [folded, setFolded] = useState<false | "hand" | "scroll">(false);
    const [motion, setMotion] = useState<"" | "folding" | "opening">("");
    const foldedNow = useRef(folded);
    foldedNow.current = folded;
    const unfolding = useRef(false);
    // Opened by the player, it stays open until they fold it or a new question comes.
    const opened = useRef(false);
    // The highest point of the page the player has scrolled to since the question was whole, and where the page was at the last look.
    const travel = useRef({ from: sectionScroller().scrollTop, last: sectionScroller().scrollTop });
    // Its height before it folded or opened, which it grows or shrinks from; folded down the page, the room it kept open, its height and margin, so that the
    // page under it neither moves nor changes its length.
    const before = useRef<number | undefined>(undefined);
    const kept = useRef<{ height: number; margin: number; } | undefined>(undefined);
    const moving = useRef(false);
    const answering = useAnswering(asked, answered, onAnswered);
    const [byHand, setByHand] = useByHand();
    const [picking, setPicking] = useState(false);
    const [words, setWords] = useState("");
    const banner = useRef<HTMLElement>(null);
    const roll = asksRoll(asked);
    // Folded, every answer stays in the bar while they all fit in a line beside the question; else only the checks. Their width, measured while all shown.
    const [roomy, setRoomy] = useState(true);
    const needed = useRef(0);

    // A new question measures its own answers afresh.
    useEffect(() => {
        needed.current = 0;
        setRoomy(true);
    }, [asked.id]);

    useLayoutEffect(() => {
        const element = banner.current;

        if (folded === false || element === null) {
            return;
        }

        const measure = (): void => {
            const buttons = element.querySelector<HTMLElement>(".asked-buttons");

            if (roomy && buttons !== null) {
                needed.current = buttons.scrollWidth;
            }

            setRoomy(needed.current <= foldedRoom(element));
        };

        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, [folded, asked.id, roomy]);
    // Answered here, or from the sheet or the tray, the banner folds away.
    const gone = answering.gone;

    // While the banner is there, the rolls beside the sheet stay in sight under it, as tall as it is, even as it folds away (D-291); folding to its bar or
    // opening, once it has its new height, as the page restyles itself at each change.
    useEffect(() => {
        const element = banner.current;

        if (element === null) {
            return;
        }

        const root = document.documentElement;
        const observer = new ResizeObserver(() => !moving.current && publishSpace(element));
        observer.observe(element);

        return () => {
            observer.disconnect();
            root.style.removeProperty("--live-asked-space");
            freePage();
        };
    }, []);

    // A question asked again takes the place of the one before: its buttons start unclicked, and it folds again as the page scrolls.
    useEffect(() => {
        opened.current = false;
        travel.current = { from: sectionScroller().scrollTop, last: sectionScroller().scrollTop };
        setWords("");
        setPicking(false);
        setFolded(false);
        setMotion("");
    }, [asked.id]);

    // Opened or folded by the player, the focus stays on the button that undoes it, drawn anew.
    useEffect(() => {
        const element = banner.current;

        if (element === null || !unfolding.current) {
            return;
        }

        unfolding.current = false;
        element.querySelector<HTMLElement>(".asked-fold")?.focus();
    }, [folded]);

    // Folded or opened, the question eases from its old height to its new one, its content fading in, unless the player asks for less motion. Folded down
    // the page, its margin grows by what its height loses, so that the page keeps its length and its place.
    useLayoutEffect(() => {
        const element = banner.current;

        if (element === null) {
            return;
        }

        const from = before.current;
        before.current = undefined;
        const room = kept.current;

        if (room !== undefined) {
            holdPage();
        }

        // In the room it keeps, height and margin always make the same: also from a height caught halfway, when the player opens it as it folds.
        const to = element.getBoundingClientRect().height;
        const marginFrom = room === undefined || from === undefined ? Number.parseFloat(getComputedStyle(element).marginBottom) : room.margin + room.height - from;
        const marginTo = room === undefined ? marginFrom : folded === false ? room.margin : room.margin + room.height - to;

        // Its last state; the page free to hold on to what the player reads only when no other motion follows.
        const settle = (last = true): void => {
            if (last) {
                freePage();
            }

            moving.current = false;

            if (folded === false || room === undefined) {
                element.style.removeProperty("margin-bottom");
                kept.current = undefined;
            } else {
                element.style.marginBottom = `${marginTo}px`;
            }

            publishSpace(element);
        };

        if (from === undefined || matchMedia("(prefers-reduced-motion: reduce)").matches) {
            settle();
            return;
        }

        // Its margin at the end at once, under the animation, which holds the start until it plays.
        element.style.marginBottom = `${marginTo}px`;
        moving.current = true;
        const easing = folded === false ? easeOut : easeIn;
        const motion = element.animate(
            [{ height: `${from}px`, marginBottom: `${marginFrom}px`, overflow: "hidden" }, { height: `${to}px`, marginBottom: `${marginTo}px`, overflow: "hidden" }],
            { duration: foldTime, easing },
        );
        motion.onfinish = () => settle();

        return () => {
            motion.onfinish = null;
            motion.cancel();
            settle(false);
        };
    }, [folded]);

    // Scrolled down by the player far enough, past the page's header and stuck at the top, the question folds to its bar; back at the very top it is whole.
    // Never when the player folded or opened it, has the keyboard in it, or has answered. A scroll that is not the player's, as the page holding on to what
    // they read while something above it changes its height, moves where the count starts with it.
    useEffect(() => {
        const change = (element: HTMLElement, now: false | "scroll"): void => {
            const box = element.getBoundingClientRect();

            if (now === "scroll") {
                kept.current = { height: box.height, margin: Number.parseFloat(getComputedStyle(element).marginBottom) };
            }

            holdPage();
            before.current = box.height;
            setMotion(now === false ? "opening" : "folding");
            setFolded(now);
        };

        // Until when a scroll is the player's: the wheel, a key, a finger or the scroll bar.
        let theirsUntil = 0;
        let held = false;

        const theirs = (time: number) => (): void => {
            theirsUntil = Math.max(theirsUntil, performance.now() + time);
        };

        const wheel = theirs(wheelTime);
        const fling = theirs(flingTime);

        const key = (event: KeyboardEvent): void => {
            const typing = event.target instanceof HTMLElement && event.target.closest(event.key === " " ? "input, textarea, select, [contenteditable], button, summary, a" : "input, textarea, select, [contenteditable]") !== null;

            if (scrollKeys.has(event.key) && !typing) {
                wheel();
            }
        };

        // A finger on the page, or the pointer on the scroll bar, which the page itself is the target of.
        const press = (event: Event): void => {
            held = event.type === "touchstart" || event.target === document.documentElement;
        };

        const release = (): void => {
            if (held) {
                held = false;
                fling();
            }
        };

        // Read once a frame, however often the section scrolls; a list's or the chat's scroll in it never counts.
        let queued = false;

        const queue = (): void => {
            if (!queued) {
                queued = true;
                requestAnimationFrame(() => {
                    queued = false;
                    onScroll();
                });
            }
        };

        const onScroll = (): void => {
            const element = banner.current;
            const scroller = sectionScroller();
            const now = scroller.scrollTop;
            const count = travel.current;

            if (held || performance.now() < theirsUntil) {
                count.from = Math.min(count.from, now);
            } else {
                count.from += now - count.last;
            }

            count.last = now;

            if (element === null || gone || picking || moving.current || foldedNow.current === "hand" || element.querySelector(":focus-visible") !== null) {
                return;
            }

            if (now <= topOfPage) {
                count.from = now;

                if (foldedNow.current === "scroll") {
                    change(element, false);
                }

                return;
            }

            // On a phone the top has drawn itself together first, and is still; the question stuck under it. In the frame the top stays as it is (D-654).
            const header = document.querySelector<HTMLElement>(".top.compact");
            const framed = scroller !== document.scrollingElement;
            const still = framed || (header !== null && !header.getAnimations({ subtree: true }).some((running) => running instanceof CSSTransition));
            const stuck = element.getBoundingClientRect().top <= Number.parseFloat(getComputedStyle(element).top) + 1;
            const further = element.offsetHeight + window.innerHeight * furtherShare;

            if (foldedNow.current === false && !opened.current && still && stuck && now - count.from >= further) {
                change(element, "scroll");
            }
        };

        const scrolled = (event: Event): void => {
            const scroller = sectionScroller();

            if (event.target === scroller || (event.target === document && scroller === document.scrollingElement)) {
                queue();
            }
        };

        // The top done drawing itself together, the question may fold where the page already is.
        const settled = (event: TransitionEvent): void => {
            if (event.target instanceof Element && event.target.closest(".top") !== null) {
                queue();
            }
        };

        // The section's pane scrolls in the frame, the window on a phone: heard from both, as a pane's scroll never reaches the window.
        document.addEventListener("scroll", scrolled, { capture: true, passive: true });
        window.addEventListener("wheel", wheel, { passive: true });
        window.addEventListener("keydown", key);
        window.addEventListener("pointerdown", press);
        window.addEventListener("pointerup", release);
        window.addEventListener("touchstart", press, { passive: true });
        window.addEventListener("touchend", release);
        window.addEventListener("touchcancel", release);
        document.addEventListener("transitionend", settled);

        return () => {
            document.removeEventListener("scroll", scrolled, { capture: true });
            window.removeEventListener("wheel", wheel);
            window.removeEventListener("keydown", key);
            window.removeEventListener("pointerdown", press);
            window.removeEventListener("pointerup", release);
            window.removeEventListener("touchstart", press);
            window.removeEventListener("touchend", release);
            window.removeEventListener("touchcancel", release);
            document.removeEventListener("transitionend", settled);
        };
    }, [gone, picking]);

    // Folded or opened by the player, it stays so until they change it or a new question comes.
    const fold = (now: boolean): void => {
        unfolding.current = true;
        opened.current = !now;
        before.current = banner.current?.getBoundingClientRect().height;

        if (kept.current !== undefined) {
            holdPage();
        }

        setMotion(now ? "folding" : "opening");
        setFolded(now ? "hand" : false);
    };

    const own = (event: Event): void => {
        event.preventDefault();

        if (words.trim() !== "") {
            void answering.reply(words.trim());
        }
    };

    const classes = ["asked", roll ? "asked-roll" : "", gone ? "leaving" : "", folded === false ? "" : "folded", motion].filter((name) => name !== "").join(" ");
    const toggle = (
        <button
            type="button"
            class="icon-button asked-fold"
            aria-expanded={folded === false}
            aria-label={folded === false ? t("Fold the question") : t("Open the question")}
            data-tip={folded === false ? t("Fold the question") : undefined}
            onClick={() => fold(folded === false)}
        >
            {folded === false && <Icon name="minus" />}
        </button>
    );

    if (folded !== false) {
        // Folded, a bar the whole width: the question in a line, its answers when they fit or else the checks' buttons, and the button that opens it again.
        const shown = shownAnswers(asked, byHand, !roomy);
        return (
            <section ref={banner} class={classes} aria-label={writing() ? t("What the co-author asks") : t("What the master asks")}>
                {who === undefined ? <SmallRobot className="asked-robot" /> : <AskedWho member={who} />}
                <p class="asked-bar-question">
                    {who !== undefined && (
                        <>
                            <b class="asked-bar-name">{who.name}</b>
                            {" · "}
                        </>
                    )}
                    {asked.question}
                </p>
                {shown.length > 0 && (
                    <div class="asked-buttons">
                        <AnswerButtons asked={asked} answering={answering} byHand={byHand} onlyChecks={!roomy} />
                    </div>
                )}
                {toggle}
            </section>
        );
    }

    return (
        // Once clicked, the banner folds away while the engine rolls, so that the page does not jump when it goes.
        <section ref={banner} class={classes} aria-labelledby={`asked-${asked.id}`}>
            {toggle}
            {who === undefined ? <SmallRobot className="asked-robot" /> : <AskedWho member={who} />}
            <div class="asked-body">
                {/* On the player's turn in a fight, the banner says so: the turn's own notice gives way to it (D-315). With more player characters, whom it asks. */}
                {yourTurn ? <p class="eyebrow asked-turn">{turnWords(who?.name ?? turnName)}</p> : who !== undefined && <p class="eyebrow asked-turn">{t("For {name}", { name: who.name })}</p>}
                <h2 class="asked-title">{asked.title}</h2>
                <p id={`asked-${asked.id}`} class="asked-question" dir="auto" role="alert">
                    {who !== undefined && <span class="visually-hidden">{`${who.name}: `}</span>}
                    {asked.question}
                </p>
                {asked.target !== undefined && <AskedTargetLine target={asked.target} />}
                {byHand && <HandNote asked={asked} who={who} />}
                <PointsLine asked={asked} answering={answering} />
                <div class="asked-buttons">
                    {/* Where to go is chosen on the map, over the whole page (ASK-11). */}
                    {asked.square && map !== undefined && (
                        <button type="button" class={answering.sent === "square" ? "asked-check sent" : "asked-check"} disabled={gone} onClick={() => setPicking(true)}>
                            <Icon name="world" />
                            <span class="asked-check-name">{t("Choose on the map")}</span>
                        </button>
                    )}
                    <AnswerButtons asked={asked} answering={answering} byHand={byHand} />
                </div>
                {/* The player's words, where no chat takes them, and in the banner's corner the switch to roll by hand. */}
                {(ownWords || roll) && (
                    <div class="asked-foot">
                        {ownWords && (
                            <form class="asked-own" onSubmit={own}>
                                <input
                                    type="text"
                                    value={words}
                                    maxLength={mostWords}
                                    placeholder={writing() ? t("Or write your answer…") : t("Or write what you do…")}
                                    aria-label={writing() ? t("Or write your answer") : t("Or write what you do")}
                                    disabled={gone}
                                    onInput={(event) => setWords(event.currentTarget.value)}
                                />
                                <button type="submit" class="icon-button" aria-label={t("Send")} data-tip={t("Send")} disabled={gone || words.trim() === ""}>
                                    <Icon name="send" />
                                </button>
                            </form>
                        )}
                        {roll && <HandSwitch byHand={byHand} onChange={setByHand} />}
                    </div>
                )}
                {answering.problem && <p class="asked-problem" role="alert">{answering.problem}</p>}
            </div>
            {picking && map !== undefined && (
                <MapSheet
                    map={map}
                    place={place ?? ""}
                    question={asked.question}
                    onPick={(square) => {
                        setPicking(false);
                        void answering.reply({ square });
                    }}
                    onClose={() => setPicking(false)}
                />
            )}
        </section>
    );
}

/** The portrait of the player character the master asks, where the robot was, the robot small on its edge (D-480 (7)); its name is in the words beside it. */
function AskedWho({ member }: { member: Member; })
{
    return (
        <span class="asked-who">
            <Token member={member} side={sideOf(member.role)} />
            <SmallRobot className="asked-who-robot" />
        </span>
    );
}

/** The width the folded bar leaves its answers: beside the robot and some of the question on a wide screen; a line of their own on a phone. */
function foldedRoom(element: HTMLElement): number
{
    const style = getComputedStyle(element);
    const inner = element.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
    // The robot is a drawing, which has no offsetWidth: its box's width, as the portrait's.
    const robot = element.querySelector(".asked-robot, .asked-who");
    const gap = Number.parseFloat(style.columnGap) || 0;
    const beside = matchMedia("(max-width: 600px)").matches ? 0 : (robot?.getBoundingClientRect().width ?? 0) + questionRoom + 2 * gap;
    return inner - beside;
}

/** Tells what stays on top beside the page, the rolls, how much room the question takes. */
function publishSpace(element: HTMLElement): void
{
    document.documentElement.style.setProperty("--live-asked-space", `${element.offsetHeight + bannerTop}px`);
}

/**
 * Keeps the page where it is while the question changes its height and margin by the same amount: the browser would otherwise move the page for the moment
 * the question is measured at its new height, and stop at its top. Chrome reads it from the body as well as from the root.
 */
function holdPage(): void
{
    document.documentElement.style.overflowAnchor = "none";
    document.body.style.overflowAnchor = "none";
}

/** Lets the browser hold on to what the player reads again. */
function freePage(): void
{
    document.documentElement.style.removeProperty("overflow-anchor");
    document.body.style.removeProperty("overflow-anchor");
}
