// The spacing a language's typography wants, which a translator often leaves plain: npm run translate sets it in what it is answered, and the tests check it in the files.

/** A translation with its language's own spacing: in French a space that does not break inside « » and before : ; ? !, where there is a space already. */
export function typeset(language: string, text: string): string
{
    return language === "fr" ? text.replace(/ (?=[:;?!»])|(?<=«) /g, "\u00a0") : text;
}

/** A text in markdown, as the guide, with the same spacing in its prose alone: its code, its links' targets, its addresses and its comments stay as they are. */
export function typesetMarkdown(language: string, text: string): string
{
    const untouched = /(```[\s\S]*?```|`[^`\n]*`|\]\([^)\n]*\)|<!--[\s\S]*?-->|https?:\/\/\S+)/;
    return text.split(untouched).map((piece, index) => (index % 2 === 1 ? piece : typeset(language, piece))).join("");
}
