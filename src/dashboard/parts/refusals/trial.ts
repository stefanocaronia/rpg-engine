// Why an adventure's trial broke off (D-638), besides what kept its master's chat from opening or ended it: its simulated player, its copy's table, a
// master's turn that never ends. Whole sentences, which stand alone under the trial's line.
import { t } from "../../text.ts";
import type { Phrases } from "./phrases.ts";

export const trialReasons: Phrases = {
    "trial-player-missing": (values) => t("{host}, which was to play the party, is not on this computer, or is not signed in.", values),
    "trial-player-silent": (values) => t("{host}, which plays the party with {model}, gave no answer.", values),
    "trial-table-runs": (values) => t("The trial's campaign is already open, at {url}: close it, then ask for another trial.", values),
    "trial-chat-ended": () => t("The chat with the trial's master ended."),
    "trial-turn-late": (values) => t("The master's turn took more than {minutes} minutes, so it was stopped.", values),
    "trial-turn-unstopped": () => t("The master's turn did not stop when the trial asked it to."),
};
