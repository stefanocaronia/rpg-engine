import type { Context } from "../../../../core/context.ts";
import type { NewPage } from "../../../../core/packages/api.ts";
import { pagesWithNameOrAlias } from "../../../../pages/index.ts";
import { write } from "../../../write/write.ts";
import { playedOnly } from "../../campaign/play-only.ts";
import { campaignWorld } from "../../campaign/world.ts";

/** Creates a page for a package's code, as write does with a type (API 33): never over one of the campaign that has the name; its name as written. */
export function createPackagePage(root: string, context: Context, page: NewPage, why: string): string
{
    if (pagesWithNameOrAlias(campaignWorld(root, context), page.name).length > 0) {
        throw new Error(`There is already a page named ${page.name}: give the new one another name. Nothing changed.`);
    }

    const { name, type, fields, text, in: holder } = page;
    const result = playedOnly(write).run(write.input.parse({ page: name, type, set: fields, text, in: holder, why }), context);

    if (result instanceof Promise) {
        throw new Error("game.create writes a page at once: a place of the real world is written with the write command.");
    }

    return result.page;
}
