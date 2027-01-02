// What the package command gives back
import type { AvatarForm } from "../../avatars/index.ts";
import type { Extension } from "../../extensions/index.ts";
import type { PackageOrigin } from "../../packages/index.ts";
import type { ThemePreview } from "../../themes/index.ts";
import type { AdventureExported, AdventureInstalled, AdventureRemoved } from "../shared/books/adventures.ts";
import type { InstalledLanguage, InstalledSystem } from "./here.ts";
import type { SetupAnswered, SuggestedAnswers } from "./setup.ts";

/** A kind of square that went with a package, and the places of the campaign whose maps still draw it (GRD-7). */
export interface NeutralKind
{
    kind: string;
    places: string[];
}

export type PackageResult =
    | {
        kind: "list";
        installed: Installed[];
        missing: string[];
        adventures: ({ title: string; version: string; since?: string; removable: boolean; } & PackageOrigin)[];
        systems: InstalledSystem[];
        languages: InstalledLanguage[];
        themes: ListedTheme[];
        avatars: ListedAvatar[];
    }
    | { kind: "available"; packages: Available[]; failed?: string; }
    | { kind: "installed"; extension: Extension; verified: boolean; commands: string[]; codeLeftOut: boolean; already: boolean; part?: string; tools: string; begins?: string[]; suggested?: SuggestedAnswers; }
    | { kind: "removed"; name: string; neutral: NeutralKind[]; }
    | { kind: "uninstalled"; name: string; wasUsed: boolean; extension: boolean; neutral?: NeutralKind[]; }
    | { kind: "system-installed"; system: InstalledSystem; plays?: string; loaded?: { runs: true; } | { why: string; }; theme?: SystemTheme; avatar?: SystemTheme; }
    | { kind: "language-installed"; language: InstalledLanguage; replaced?: string; missing: number; }
    | {
        kind: "theme-installed";
        theme: { id: string; name: string; version?: string; };
        replaced?: { name: string; version?: string; };
        /** The author's folder a linked theme is read from, with what keeps it from being offered, and whether package new just made it. */
        linked?: string;
        problems?: string[];
        /** What keeps a variant of its colours from being offered, while the theme is. */
        variantProblems?: string[];
        made?: true;
    }
    | {
        kind: "avatar-installed";
        avatar: { id: string; name: string; version?: string; };
        replaced?: { name: string; version?: string; };
        /** The author's folder a linked avatar is read from, with what keeps it from being offered, and the form package new just made it in. */
        linked?: string;
        problems?: string[];
        made?: AvatarForm;
    }
    /** A game system or an extension package new made, by its title, npm name and the name its commands start with, in its folder. */
    | { kind: "package-made"; made: "system" | "extension"; title: string; package: string; name: string; folder: string; }
    | ({ kind: "adventure-installed"; setup?: SetupAnswered; } & AdventureInstalled)
    | ({ kind: "adventure-removed"; } & AdventureRemoved)
    | ({ kind: "exported"; } & AdventureExported);

/** The default theme or avatar of a game system just installed (D-639, D-662): installed with it, by its name, or its repository and why it could not be. */
export type SystemTheme = { installed: string; } | { link: string; why: string; };

/**
 * A package on this computer, as list gives it to the master and to the dashboard, with whose it is and whether it brings code, the page's included; broken
 * when it does not read (D-442); with where its problems are reported.
 */
export type Installed =
    | ({ name: string; package: string; version: string; title: string; about: string; code: boolean; used: boolean; issues?: string; } & PackageOrigin)
    | { name: string; package: string; broken: string; issues?: string; };

/** A package on npm for this rpg-engine, with the version installed here, if any, and whether it is newer (D-442). */
export interface Available
{
    name: string;
    package: string;
    version: string;
    description?: string;
    author?: string;
    verified: boolean;
    installed?: string;
    update: boolean;
    /** Its latest version, which needs a newer rpg-engine (D-515 (2)). */
    newer?: { version: string; engine?: string; };
}

/** A theme of the dashboard on this computer, for every campaign: its id, its name, the folder a linked one is read from, and why it is not offered while it fails a check. */
export interface ListedTheme extends PackageOrigin
{
    id: string;
    name: string;
    version?: string;
    /** The addresses the dashboard serves its preview at, by mode, when it gives one (D-640). */
    preview?: ThemePreview;
    linked?: string;
    problems?: string[];
    /** What keeps a variant of its colours from being offered, while the theme is. */
    variantProblems?: string[];
}

/** An avatar of the game master on this computer, for every campaign: its id, its name, its form, the folder a linked one is read from, and why it is not offered. */
export interface ListedAvatar extends PackageOrigin
{
    id: string;
    name: string;
    version?: string;
    description?: string;
    /** A living drawing or a picture for each mood; none while it fails a check. */
    form?: AvatarForm;
    linked?: string;
    problems?: string[];
}
