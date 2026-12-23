// The window that asks before a package or a folder of the library goes away.
import type { ComponentChildren } from "preact";
import { writing } from "../kind.ts";
import { Confirm } from "../parts/confirm.tsx";
import { t } from "../text.ts";
import { uninstallText } from "./outcomes.tsx";

/** A change that asks first. */
export type Asking =
    | { kind: "adventure"; title: string; }
    | { kind: "uninstall"; what: "system" | "extension" | "language" | "theme" | "avatar"; name: string; target: string; at: string; }
    | { kind: "library"; path: string; name: string; };

export function AskFirst({ asking, onClose, onYes }: { asking: Asking; onClose(): void; onYes(): void; })
{
    const { title, text, yes } = wordsOf(asking);
    return (
        <Confirm title={title} onClose={onClose}>
            {text}
            <div class="confirm-buttons">
                <button type="button" class="button" autoFocus onClick={onClose}>{t("Cancel")}</button>
                <button type="button" class="button danger final" onClick={onYes}>{yes}</button>
            </div>
        </Confirm>
    );
}

function wordsOf(asking: Asking): { title: string; text: ComponentChildren; yes: string; }
{
    if (asking.kind === "adventure") {
        return {
            title: writing() ? t("Take {name} out of the adventure?", { name: asking.title }) : t("Take {name} out of the campaign?", { name: asking.title }),
            text: <p>{t("Its places, people and pages leave the world. To have it again, add it once more.")}</p>,
            yes: t("Take out"),
        };
    }

    if (asking.kind === "library") {
        return {
            title: t("Take {path} off this computer?", { path: asking.name }),
            text: (
                <p>
                    {writing()
                        ? t("No campaign or adventure searches it any more, and the text RPG Engine read of its books is deleted. The books stay where they are.")
                        : t("No campaign searches it any more, and the text RPG Engine read of its books is deleted. The books stay where they are.")}
                </p>
            ),
            yes: t("Take off"),
        };
    }

    return { title: t("Uninstall {name} from this computer?", { name: asking.name }), text: uninstallText(asking.what), yes: t("Uninstall") };
}
