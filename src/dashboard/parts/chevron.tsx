// The chevron of what opens and closes, its tip saying which way: down while it is closed, turned up once it is open.
import { t } from "../text.ts";

export function Chevron({ open }: { open: boolean; })
{
    return (
        <span class="chevron-tip tip-left" aria-hidden="true" data-tip={open ? t("Close") : t("Open")}>
            <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 9.5l6 6 6-6" />
            </svg>
        </span>
    );
}
