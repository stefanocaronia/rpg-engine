// The player's own words in place of a button of the master's question (ASK-10), where no chat of the page takes them.
import { useEffect, useState } from "preact/hooks";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { t } from "../text.ts";
import type { Answering } from "./answers.tsx";

// How many characters the player's own words may have, as the server takes them.
const mostWords = 500;

/** The field of the player's own words for the question `id`, which starts empty for each. */
export function OwnWords({ id, answering }: { id: string; answering: Answering; })
{
    const [words, setWords] = useState("");

    useEffect(() => setWords(""), [id]);

    const send = (event: Event): void => {
        event.preventDefault();

        if (words.trim() !== "") {
            void answering.reply(words.trim());
        }
    };

    return (
        <form class="asked-own" onSubmit={send}>
            <input
                type="text"
                value={words}
                maxLength={mostWords}
                placeholder={writing() ? t("Or write your answer…") : t("Or write what you do…")}
                aria-label={writing() ? t("Or write your answer") : t("Or write what you do")}
                disabled={answering.gone}
                onInput={(event) => setWords(event.currentTarget.value)}
            />
            <button type="submit" class="icon-button" aria-label={t("Send")} data-tip={t("Send")} disabled={answering.gone || words.trim() === ""}>
                <Icon name="send" />
            </button>
        </form>
    );
}
