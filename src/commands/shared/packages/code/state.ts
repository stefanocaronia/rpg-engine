import { join } from "node:path";
import { parse } from "yaml";
import type { Context } from "../../../../core/context.ts";
import type { Problem } from "../../../../core/problem.ts";
import { files } from "../../../../core/store.ts";
import type { CodePackage } from "../../../../extensions/index.ts";
import { campaignPackages, firstLine, packageLabel } from "./package.ts";

export function statePath(root: string, code: CodePackage): string
{
    return join(root, extensionsFolderName, code.name, "state.yaml");
}

/** A package's state as its code reads it; it throws, naming the file and how to fix it, when the file does not read. */
export function readPackageState(root: string, code: CodePackage): unknown
{
    const read = parsedState(root, code);

    if (read.problem !== undefined) {
        throw new Error(`${read.problem.path} does not read: ${read.problem.message} Fix: ${read.problem.fix}.`);
    }

    return read.value;
}

/** The packages' state files that do not read, which only their code reads, for validate. */
export function packageStateProblems(root: string, context: Context): Problem[]
{
    return campaignPackages(root, context).flatMap((code) => parsedState(root, code).problem ?? []);
}

function parsedState(root: string, code: CodePackage): { value: unknown; problem?: undefined; } | { problem: Required<Problem>; }
{
    try {
        return { value: parse(files().text(statePath(root, code)) ?? "null") as unknown };
    } catch (error) {
        const fix = `correct it by hand, or delete it for the ${packageLabel(code)} to start its state again`;
        return { problem: { path: `${extensionsFolderName}/${code.name}/state.yaml`, message: `${firstLine(error)}.`, fix } };
    }
}

/** The folder of the campaign where a package keeps its own files, its state among them (D-433, D-436): an extension's, or its game system's. */
const extensionsFolderName = "extensions";
