// Git and GitHub in the Settings (D-598): why the page could not connect GitHub, or why connecting it stopped. What GitHub or git said itself is quoted as it came.
import { t } from "../../text.ts";
import type { Phrases } from "./phrases.ts";

export const gitRefusals: Phrases = {
    "github-none": () => t("This page cannot reach GitHub: close the campaign and open it again from RPG Engine, then try again."),
    "git-missing": () => t("Git is not on this computer: install it, then try again."),
    "git-larger": () => t("The campaign's folder is inside a larger repository of yours: RPG Engine leaves it to you."),
    "git-own-remote": (values) => t("The campaign already goes online to {remote}: RPG Engine leaves that to you.", values),
    "git-no-keychain": () => t("Git on this computer has no safe place to keep your sign-in: install Git Credential Manager, then try again."),
    "git-not-kept": () => t("Git on this computer did not keep your sign-in: install Git Credential Manager, then connect GitHub again."),
    "github-unreachable": () => t("GitHub did not answer: check the internet connection, then try again."),
    "github-denied": () => t("You did not let RPG Engine in on GitHub: nothing was connected."),
    "github-expired": () => t("The code expired before you entered it: connect GitHub again for a new one."),
    "github-said": (values) => t("GitHub answered “{why}”: try again later.", values),
    "github-names": (values) => t("Your GitHub account already has repositories named {name} up to {name}-20: rename the campaign's folder, then try again.", values),
    "git-failed": (values) => t("Git stopped half way: {why}", values),
    "git-no-pull": () => t("There is nothing to get the changes from: the campaign needs a copy online, and automatic commits on."),
    "git-conflict": () => t("This computer and the copy online changed the same parts of the campaign: nothing is lost, but it goes online no more until you put them together by hand with git, in the campaign's folder."),
};
