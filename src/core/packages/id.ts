// A name as an id: what names a package of data alone's folder among the installed ones, a theme or an avatar, and a variant of a theme in an attribute
// of the page.
import { createHash } from "node:crypto";

/** A name as lowercase letters, digits and hyphens: Old Parchment is old-parchment; a name without such letters, `kind` and a print of it, as theme-1a2b3c4d. */
export function nameId(name: string, kind: string): string
{
    const id = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 64).replace(/^-+|-+$/g, "");
    return id === "" ? `${kind}-${createHash("sha256").update(name).digest("hex").slice(0, 8)}` : id;
}

/** Whether a text is such an id: lowercase letters and digits, joined by hyphens; a folder being unpacked starts with a dot, and is none. */
export function isNameId(text: string): boolean
{
    return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(text);
}
