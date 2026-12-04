import { type PageType, pageTypeNames, pageTypes } from "../core/page-types.ts";

export { type PageType, pageTypeNames, pageTypes };

/** The campaign folder that holds the world's pages. */
export const worldFolderName = "world";

/** The type whose pages live in `folder`, if any. */
export function typeOfFolder(folder: string): PageType | undefined
{
    return pageTypeNames.find((type) => pageTypes[type] === folder);
}
