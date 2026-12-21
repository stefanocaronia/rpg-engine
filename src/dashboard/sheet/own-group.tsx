// A group of the sheet that the game system's page code draws (its module's groups): inside the group's own card, given its values, their free rolls, the
// master's check one answers and how each is made; the page's own group while the module comes, where it gives none, or when it breaks.
import type { ComponentType } from "preact";
import { useContext } from "preact/hooks";
import { readExplanations } from "../api.ts";
import type { PackageCode, SheetGroup, SheetRoll, SheetValue } from "../data.ts";
import { codeOfModule, type GroupProps, ModulesContext, type PageModule, pagePropsOf, sheetRollOf, usePageModule } from "../packages/page-code.tsx";
import { readableIds, rollLabel, shownText } from "../parts/labels.ts";
import { systemWord } from "../text.ts";

/** The system's drawing of a group, by its name in the sheet, with its module; undefined while the module comes, when it broke or draws no such group. */
export function useOwnGroup(name: string): { owner: PackageCode; module: PageModule; } | undefined
{
    const system = useContext(ModulesContext).find((module) => module.kind === "system");
    const owner = system === undefined ? undefined : codeOfModule(system);
    const loaded = usePageModule(owner);

    if (owner === undefined || loaded === undefined || loaded instanceof Error || ownDrawing(loaded, name) === undefined) {
        return undefined;
    }

    return { owner, module: loaded };
}

/** The system's component of a group, by its name as the sheet has it, its case aside. */
export function ownDrawing(module: PageModule, name: string): ComponentType<GroupProps> | undefined
{
    return Object.entries(module.groups ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
}

/**
 * A value of a sheet by its field, wherever the sheet shows it, as its group has it; for a field shown beside another, as dex-now by dex, its field and its
 * text there. Names compared without case; undefined for a field the sheet does not show.
 */
export function sheetValue(sheet: SheetGroup[], field: string): SheetValue | undefined
{
    const wanted = field.trim().toLowerCase();
    const values = sheet.flatMap((group) => group.values);
    const holder = values.find((one) => one.besideField?.toLowerCase() === wanted);
    return values.find((one) => one.field.toLowerCase() === wanted) ?? (holder?.besideField === undefined || holder.beside === undefined ? undefined : { field: holder.besideField, text: holder.beside, marks: 0 });
}

/** The inside of a group's card as the system draws it, given what the page's own group would show, and the whole sheet to read any other value from. */
export function OwnGroup({ owner, module, group, sheet, who, gender, fields, onRoll, answers, act }: {
    owner: PackageCode;
    module: PageModule;
    group: SheetGroup;
    sheet: SheetGroup[];
    who: string;
    gender?: GroupProps["gender"] | undefined;
    fields: ReadonlySet<string>;
    onRoll(roll: SheetRoll, label: string): void;
    answers(field: string): ReturnType<GroupProps["asked"]>;
    act: GroupProps["act"];
})
{
    const Drawing = ownDrawing(module, group.name);

    if (Drawing === undefined) {
        return null;
    }

    const roll = (field: string, item?: string): boolean => {
        if (item !== undefined) {
            return rollThing(group, field, item, onRoll);
        }

        const found = sheetRollOf([group], field);

        if (found !== undefined) {
            onRoll(found.roll, found.label);
        }

        return found !== undefined;
    };

    const explain = async (): Promise<Record<string, string[]>> => {
        const all = await readExplanations(who, group.name, (group.items ?? []).map((item) => item.item));
        return Object.fromEntries([...all].map(([field, parts]) => [field, parts.map((part) => shownText(readableIds(part, fields)))]));
    };

    return (
        <Drawing
            {...pagePropsOf(owner)}
            name={group.name}
            title={systemWord("groups", group.name) ?? systemWord("words", group.name) ?? group.name}
            who={who}
            {...(gender === undefined ? {} : { gender })}
            values={group.values}
            {...(group.items === undefined ? {} : { items: group.items })}
            value={(field) => sheetValue(sheet, field)}
            roll={roll}
            asked={answers}
            act={act}
            explain={explain}
        />
    );
}

/** Throws a number of a thing the group lists, by the thing's name and the field, as its cell in the page's table does; whether it rolls. */
function rollThing(group: SheetGroup, field: string, name: string, onRoll: (roll: SheetRoll, label: string) => void): boolean
{
    const item = group.items?.find((one) => one.item.toLowerCase() === name.trim().toLowerCase());
    const value = item?.values.find((one) => one.field.toLowerCase() === field.trim().toLowerCase());

    if (item === undefined || value?.roll === undefined) {
        return false;
    }

    onRoll(value.roll, `${item.item} · ${rollLabel(value.field)}`);
    return true;
}
