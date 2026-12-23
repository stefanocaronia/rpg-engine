// What the master asks the player (D-279): the question, and a button for each check or answer; the click goes to the engine, which rolls the check and gives
// the master its result. Or the player's own words, in place of a button (ASK-10). A banner over the page, which never changes section by itself (D-276). By
// hand, as the player may choose for this browser, a check has no button: it is rolled from its row of the sheet or with the tray's dice (D-330). Its
// buttons, note and switch are those of play/answers.tsx, which the question in the chat draws too.
import { useEffect, useState } from "preact/hooks";
import type { Asked, Member, ShownGrid } from "../data.ts";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { AskedTargetLine } from "../parts/target.tsx";
import { MapSheet } from "../place/sheet.tsx";
import { sideOf, Token } from "../sheet/party.tsx";
import { SmallRobot } from "../shell/master.tsx";
import { t } from "../text.ts";
import { asksRoll, shownAnswers } from "./answering.ts";
import { AnswerButtons, HandNote, HandSwitch, PointsLine, useAnswering, useByHand } from "./answers.tsx";
import { useFolding } from "./asked-fold.ts";
import { turnWords } from "./turns.tsx";

// How many characters the player's own words may have, as the server takes them.
const mostWords = 500;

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
    const answering = useAnswering(asked, answered, onAnswered);
    const [byHand, setByHand] = useByHand();
    const [picking, setPicking] = useState(false);
    const [words, setWords] = useState("");
    const roll = asksRoll(asked);
    // Answered here, or from the sheet or the tray, the banner folds away.
    const gone = answering.gone;
    const { banner, folded, motion, roomy, fold } = useFolding(asked.id, gone, picking);

    // A question asked again takes the place of the one before: its field starts empty, its buttons unclicked.
    useEffect(() => {
        setWords("");
        setPicking(false);
    }, [asked.id]);

    const own = (event: Event): void => {
        event.preventDefault();

        if (words.trim() !== "") {
            void answering.reply(words.trim());
        }
    };

    const classes = ["asked", roll ? "asked-roll" : "", gone ? "leaving" : "", folded ? "folded" : "", motion].filter((name) => name !== "").join(" ");
    const toggle = (
        <button
            type="button"
            class="icon-button asked-fold"
            aria-expanded={!folded}
            aria-label={folded ? t("Open the question") : t("Fold the question")}
            data-tip={folded ? undefined : t("Fold the question")}
            onClick={() => fold(!folded)}
        >
            {!folded && <Icon name="minus" />}
        </button>
    );

    if (folded) {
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
