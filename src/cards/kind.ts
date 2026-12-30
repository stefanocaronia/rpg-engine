// The kinds of deck (CRD-1): decks/<id>/deck.yaml, the cards as data, with words/<code>.yaml for their names in another language.
import { join } from "node:path";
import { z } from "zod";
import { codeAndBase } from "../core/language.ts";
import { isNameId } from "../core/packages/id.ts";
import { files } from "../core/store.ts";
import { sameName } from "../core/text.ts";
import { readYamlValues } from "../core/yaml-file.ts";

const decksFolderName = "decks";
const deckFileName = "deck.yaml";

const text = z.string().trim().min(1);
const picture = text.regex(/^(?!.*\.\.)[^\\:/][^\\:]*\.(png|jpg|webp|svg)$/i, "is no picture of the deck's folder, such as images/ace.svg: a .png, .jpg, .webp or .svg");

const faceSchema = z.strictObject({
    name: text,
    suit: text.optional(),
    value: z.number().optional(),
    count: z.number().int().min(1).default(1),
    image: picture.optional(),
    look: text.optional(),
    meaning: text.optional(),
    reversed: text.optional(),
});

const deckSchema = z.strictObject({
    title: text,
    about: text.optional(),
    back: picture.optional(),
    reversible: z.boolean().default(false),
    sealed: z.boolean().default(false),
    cards: z.array(faceSchema).min(1),
});

const wordsSchema = z.strictObject({ title: text.optional(), about: text.optional(), cards: z.record(text, text).default({}) });

/** A card as its deck declares it: how many copies there are, what is seen on it, what it means, upside down too; title is its name in the campaign's language. */
export type CardFace = z.infer<typeof faceSchema> & { title: string; };

/** A kind of deck, such as a tarot, from its folder; reversible where its cards may come upside down, sealed where the player knows none before it comes out. */
export type DeckKind = Omit<z.infer<typeof deckSchema>, "cards"> & { id: string; folder: string; cards: CardFace[]; };

/** The ids of the kinds of deck in the decks folders of these folders, each once. */
export function deckKindIds(folders: string[]): string[]
{
    const found = folders.flatMap((folder) => files().entries(join(folder, decksFolderName)).filter((entry) => entry.isFolder && isNameId(entry.name)).map((entry) => entry.name));
    return [...new Set(found)].sort();
}

/** The kind of deck with this id in the nearest of these folders that has it, named in this language; undefined in none. It throws when it does not read. */
export function findDeckKind(folders: string[], id: string, language: string): DeckKind | undefined
{
    const folder = isNameId(id) ? folders.map((parent) => join(parent, decksFolderName, id)).find((path) => files().exists(join(path, deckFileName))) : undefined;

    if (folder === undefined) {
        return undefined;
    }

    const deck = checked(deckSchema, join(folder, deckFileName));
    const names = deck.cards.map((card) => card.name);
    const twice = names.find((name, index) => sameName(names.slice(0, index), name) !== undefined);

    if (twice !== undefined) {
        throw new Error(`${join(folder, deckFileName)} names ${twice} twice: write it once, with count for its copies.`);
    }

    const { cards: titles, ...words } = wordsOf(folder, language);
    const cards = deck.cards.map((card) => ({ ...card, title: titles[card.name] ?? card.name }));
    const shared = cards.find((card) => cards.some((other) => other !== card && sameName([other.name, other.title], card.title) !== undefined));

    if (shared !== undefined) {
        throw new Error(`${join(folder, "words")} names ${shared.name} ${shared.title}, as another card is called: give each a name of its own.`);
    }

    return { ...deck, ...words, id, folder, cards };
}

/** What is wrong in the kinds of deck of a folder: one that does not read, in any of its languages, a card translated or a picture linked that it lacks. */
export function deckKindProblems(folder: string): string[]
{
    const found = files().entries(join(folder, decksFolderName)).filter((entry) => entry.isFolder);
    return found.flatMap(({ name }) => (isNameId(name) ? kindProblems(folder, name) : [`${decksFolderName}/${name} is no name for a kind of deck: write it in small letters, digits and hyphens.`]));
}

function kindProblems(folder: string, id: string): string[]
{
    const path = `${decksFolderName}/${id}`;

    try {
        const kind = findDeckKind([folder], id, "en");

        if (kind === undefined) {
            return [`${path} has no ${deckFileName}.`];
        }

        const lost = [kind.back, ...kind.cards.map((card) => card.image)].filter((image) => image !== undefined && !files().exists(join(kind.folder, image)));
        const codes = files().entries(join(kind.folder, "words")).map((entry) => entry.name.replace(/\.yaml$/, ""));
        const unknown = codes.flatMap((code) => {
            findDeckKind([folder], id, code);
            return Object.keys(wordsOf(kind.folder, code).cards).filter((name) => !kind.cards.some((card) => card.name === name)).map((name) => `${path} names ${name} in ${code}, a card it lacks.`);
        });
        return [...lost.map((image) => `${path} links ${image}, which is not in its folder.`), ...unknown];
    } catch (error) {
        return [error instanceof Error ? error.message : String(error)];
    }
}

function wordsOf(folder: string, language: string): z.infer<typeof wordsSchema>
{
    const file = codeAndBase(language).map((code) => join(folder, "words", `${code}.yaml`)).find((path) => files().exists(path));
    return file === undefined ? { cards: {} } : checked(wordsSchema, file);
}

function checked<Schema extends z.ZodType>(schema: Schema, path: string): z.infer<Schema>
{
    const parsed = schema.safeParse(readYamlValues(path, "a deck of cards' keys and values, such as title and cards"));

    if (!parsed.success) {
        throw new Error(`${path} cannot be read: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}. Fix the file.`);
    }

    return parsed.data;
}
