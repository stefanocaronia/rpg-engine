// What the book owes to others, said once: whose it is, its licence, the credits of the material it is made with. Where there is nothing to say it says nothing,
// never that rights are reserved.
import type { AdventurePrint } from "../data.ts";
import { isolated, t } from "../text.ts";

/** The lines of the credits, `streets` where it prints a real city's; none for an adventure with nothing owed and no author. */
export function creditLines({ data, credits }: Pick<AdventurePrint, "data" | "credits">, streets: boolean): string[]
{
    const owed = [
        ...(credits.system === undefined ? [] : [...credits.system.split("\n"), t("Changes were made: this material was adapted into game pages, and may be changed further by the author.")]),
        ...credits.brought.flatMap((credit) => credit.split("\n")),
        ...(streets ? [t("Street data from OpenStreetMap, via Protomaps, under the ODbL 1.0, {address}.", { address: "https://opendatacommons.org/licenses/odbl/1-0/" })] : []),
    ].filter((line) => line.trim() !== "");
    return [
        [data.author, data.license, data.version].filter((part) => part !== undefined).map(isolated).join(" · "),
        data.license === undefined && credits.sourced ? t("Personal use only: parts come from the author's own documents.") : "",
        data.license !== undefined && owed.length > 0 ? t("The material credited below keeps its own licence.") : "",
        ...owed,
    ].filter((line) => line !== "");
}
