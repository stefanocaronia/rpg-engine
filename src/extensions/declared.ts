// What an extension says of itself before it is installed (D-682): the few lines of its extension.yaml a player reads first, and its words, from their texts alone.
// Loosely, as nothing of it is used yet: reading it whole, and refusing it, is for when it is installed.
import { parse } from "yaml";
import { z } from "zod";
import { codeAndBase } from "../core/language.ts";
import { extensionFileName } from "./extension.ts";
import { type ExtensionWords, parsedWords } from "./words.ts";

/** What an extension declares, with its words in the language asked, none where it is written in it or has none. */
export interface DeclaredExtension
{
    about: string;
    needs: { system?: string; };
    /** Its settings by name, each as it writes it (DAT-19). */
    settings: Record<string, Record<string, unknown>>;
    words?: ExtensionWords;
}

const schema = z.object({
    about: z.string().trim().min(1),
    language: z.string(),
    needs: z.object({ system: z.string().trim().min(1).optional() }).optional(),
    settings: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
});

/** Whether a file of a package, by its path, is one declaredIn reads for a language. */
export function declaredFiles(language: string): (path: string) => boolean
{
    const wanted = [extensionFileName, ...wordFiles(language)];
    return (path) => wanted.includes(path);
}

/** What an extension declares, from the texts of its files by their paths; undefined when its extension.yaml is not there or does not read. */
export function declaredIn(texts: Record<string, string>, language: string): DeclaredExtension | undefined
{
    const declared = schema.safeParse(yamlOf(texts[extensionFileName]));

    if (!declared.success) {
        return undefined;
    }

    const { about, needs, settings, language: own } = declared.data;
    const words = own.split("-")[0] === language.split("-")[0] ? undefined : wordsIn(texts, language);
    return { about, needs: needs ?? {}, settings: settings ?? {}, ...(words === undefined ? {} : { words }) };
}

/** Its words in a language, or its base language; none where it has none that read: its own language says it all the same. */
function wordsIn(texts: Record<string, string>, language: string): ExtensionWords | undefined
{
    const file = wordFiles(language).find((path) => Object.hasOwn(texts, path));

    try {
        return file === undefined ? undefined : parsedWords(yamlOf(texts[file]), file);
    } catch {
        return undefined;
    }
}

function wordFiles(language: string): string[]
{
    return codeAndBase(language).map((code) => `words/${code}.yaml`);
}

function yamlOf(text: string | undefined): unknown
{
    try {
        return text === undefined ? undefined : parse(text) as unknown;
    } catch {
        return undefined;
    }
}
