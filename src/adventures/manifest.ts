import { parse, stringify } from "yaml";
import { z } from "zod";

/** The manifest of an adventure, by which a package is known as one (D-372). */
export const manifestFileName = "adventure.yaml";

// The most words the master and the dashboard read of an adventure's own lines, as an extension's (D-441 (3)).
const aboutWords = 40;
const titleWords = 12;

/** An extension an adventure suggests to who plays it, never asks for (ADV-11): its lowest version, why in a line, what to know of it first, and how it is set. */
export interface SuggestedExtension
{
    version: string;
    why: string;
    /** What the player knows before they take it, such as what it sends out of their computer. */
    note?: string;
    settings?: Record<string, string>;
}

/** What an adventure says of itself (D-483 (4)): what it is, what it needs, for whom, and where it starts. */
export interface AdventureManifest
{
    title: string;
    /** One line for the master and the dashboard: never a secret. */
    about: string;
    language: string;
    version: string;
    /** The lowest rpg-engine that reads it, as a theme gives it: an older one says so before anything else. */
    engine?: string;
    author?: string;
    /** The author's own, free: without one, all rights are reserved. */
    license?: string;
    /** The credits the author gives; the game system's own is the engine's to add. */
    attribution?: string;
    needs: { system?: string; extensions: Record<string, string>; };
    /** The extensions it is better with, by name, and plays without. */
    suggests?: Record<string, SuggestedExtension>;
    /** The levels it is written for, when the game system has levels. */
    levels?: { from: number; to: number; };
    /** Its strong themes, for the player's lines and veils. */
    content: string[];
    /** How long it lasts, in the author's words: 3 sessions. */
    length?: string;
    /** For how many characters it is written, in the author's words. */
    party?: string;
    /** The settings its author chose for whoever plays it, as config takes them: a campaign still in its setup takes those the player has not answered (ADV-9). */
    setup?: Record<string, string>;
    /** The place it starts in, and its opening page for the master. */
    start?: string;
    opening?: string;
    /** The kinds of square its maps add or redraw, by name, as campaign.yaml writes them: checked against the game system when it is installed (GRD-7). */
    squareKinds?: Record<string, unknown>;
}

const words = (most: number) => z.string().trim().min(1).refine((text) => text.split(/\s+/).length <= most, `at most ${most} words`);
const settingsByName = z.record(z.string().trim().min(1), z.union([z.string().trim().min(1), z.number()]).transform(String), { error: "settings by name, as config takes them, such as lethality: narrative" });
const versionPattern = /^\d+(\.\d+){0,2}$/;

const suggestsSchema = z.record(
    z.string().trim().min(1),
    z.object({
        version: z.union([z.string(), z.number()]).transform(String).refine((version) => versionPattern.test(version), "a lowest version, such as 0.1.0"),
        why: words(aboutWords),
        note: words(aboutWords).optional(),
        settings: settingsByName.optional(),
    }).strict(),
    { error: "extensions by name, each with its lowest version and why, such as weather: {version: 0.9.0, why: The storm is half the story.}" },
);

/** The manifest's own rules, which the data a campaign for writing keeps for it reuse (D-627). */
export const manifestSchema = z.object({
    title: words(titleWords),
    about: words(aboutWords),
    language: z.string().trim().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, "a language code, such as en, it or pt-BR"),
    version: z.union([z.string(), z.number()]).transform(String).refine((version) => versionPattern.test(version), "a version such as 1.0.0"),
    // In quotes, as a theme's: without them YAML reads 0.70 as the number 0.7.
    engine: z.string({ error: 'engine is written in quotes, as engine: "0.68"' }).trim().regex(versionPattern, 'the lowest rpg-engine it needs, such as "0.68"').optional(),
    author: z.string().trim().min(1).optional(),
    license: z.string().trim().min(1).optional(),
    attribution: z.string().trim().min(1).optional(),
    needs: z.object({
        system: z.string().trim().min(1).optional(),
        extensions: z.record(z.string().min(1), z.union([z.string(), z.number()]).transform(String).refine((version) => versionPattern.test(version), "a lowest version, such as 0.1.0"))
            .optional(),
    }).strict().optional(),
    suggests: suggestsSchema.optional(),
    levels: z.union([z.string(), z.number()]).transform(String).refine((levels) => /^\d+(\s*-\s*\d+)?$/.test(levels.trim()), "levels such as 1-3, or 5").optional(),
    content: z.array(z.string().trim().min(1)).optional(),
    length: z.string().trim().min(1).optional(),
    party: z.union([z.string(), z.number()]).transform(String).optional(),
    setup: settingsByName.optional(),
    start: z.string().trim().min(1).optional(),
    opening: z.string().trim().min(1).optional(),
    "square-kinds": z.record(z.string(), z.unknown(), { error: "kinds of square by name, as campaign.yaml writes them, such as gallows: {like: pillar}" }).optional(),
}).strict();

/** A text as the manifest takes it for a title or an about: its first sentence, at most so many words, for an export to read again. */
export function manifestLine(text: string, field: "title" | "about"): string
{
    const sentence = text.trim().split(/(?<=[.!?])\s/)[0];
    const most = field === "title" ? titleWords : aboutWords;
    const words = sentence.split(/\s+/);
    return words.length <= most ? sentence : `${words.slice(0, most - 1).join(" ")}…`;
}

/** The manifest as `label` writes it; it throws, saying what to fix, when it is not one. */
export function readManifest(text: string, label: string): AdventureManifest
{
    let read: unknown;

    try {
        read = parse(text);
    } catch (error) {
        throw new Error(`${label} is not YAML that reads: ${error instanceof Error ? error.message : String(error)}.`);
    }

    const checked = manifestSchema.safeParse(read);

    if (!checked.success) {
        const issue = checked.error.issues[0];
        throw new Error(`${label}: ${issue.path.length === 0 ? "" : `${issue.path.join(".")}, `}${issue.message}. Fix ${manifestFileName} and give it again.`);
    }

    const { needs, levels, content, start, opening, "square-kinds": squareKinds, ...rest } = checked.data;
    return {
        ...rest,
        needs: { ...(needs?.system === undefined ? {} : { system: needs.system }), extensions: needs?.extensions ?? {} },
        ...(levels === undefined ? {} : { levels: levelRange(levels) }),
        content: content ?? [],
        ...(start === undefined ? {} : { start: linkName(start) }),
        ...(opening === undefined ? {} : { opening: linkName(opening) }),
        ...(squareKinds === undefined || Object.keys(squareKinds).length === 0 ? {} : { squareKinds }),
    };
}

/** The extensions an adventure suggests, as the log of its install keeps them; undefined where they do not read. */
export function readSuggests(value: unknown): Record<string, SuggestedExtension> | undefined
{
    return suggestsSchema.safeParse(value).data;
}

/** The manifest as adventure.yaml writes it, in the same order every time. */
export function writeManifest(manifest: AdventureManifest): string
{
    const { needs, levels, content, ...rest } = manifest;
    const written = {
        title: rest.title,
        about: rest.about,
        language: rest.language,
        version: rest.version,
        ...(rest.engine === undefined ? {} : { engine: rest.engine }),
        ...(rest.author === undefined ? {} : { author: rest.author }),
        ...(rest.license === undefined ? {} : { license: rest.license }),
        ...(rest.attribution === undefined ? {} : { attribution: rest.attribution }),
        needs: { ...(needs.system === undefined ? {} : { system: needs.system }), ...(Object.keys(needs.extensions).length === 0 ? {} : { extensions: needs.extensions }) },
        ...(rest.suggests === undefined || Object.keys(rest.suggests).length === 0 ? {} : { suggests: rest.suggests }),
        ...(levels === undefined ? {} : { levels: levels.from === levels.to ? String(levels.from) : `${levels.from}-${levels.to}` }),
        ...(content.length === 0 ? {} : { content }),
        ...(rest.length === undefined ? {} : { length: rest.length }),
        ...(rest.party === undefined ? {} : { party: rest.party }),
        ...(rest.setup === undefined || Object.keys(rest.setup).length === 0 ? {} : { setup: rest.setup }),
        ...(rest.start === undefined ? {} : { start: `[[${rest.start}]]` }),
        ...(rest.opening === undefined ? {} : { opening: `[[${rest.opening}]]` }),
        ...(rest.squareKinds === undefined ? {} : { "square-kinds": rest.squareKinds }),
    };
    return stringify(written, { lineWidth: 0 });
}

/** Levels as the manifest takes them, 1-3 or 5, as a range. */
export function levelRange(levels: string): { from: number; to: number; }
{
    const [from, to] = levels.split("-").map((part) => Number(part.trim()));
    return { from: Math.min(from, to ?? from), to: Math.max(from, to ?? from) };
}

/** A page's name, written as a link or alone. */
function linkName(text: string): string
{
    return /^\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]$/.exec(text)?.[1].trim() ?? text;
}
