import { z } from "zod";
import { type Examples, withExamples } from "../../core/examples.ts";
import type { AnyCommand } from "./types.ts";

export function shownSchema(command: AnyCommand, examples: Examples)
{
    return z.looseObject({}).meta(shownInput(command, examples));
}

// The JSON schema of each command's input, as the SDK would write it from the strict schema.
const shownInputs = new WeakMap<AnyCommand, ShownInput>();

type ShownInput = z.core.JSONSchema.BaseSchema & { properties?: Record<string, { description?: string; }>; required?: string[]; };

export function shownInput(command: AnyCommand, examples: Examples): ShownInput
{
    let shown = shownInputs.get(command);

    if (shown === undefined) {
        shown = z.toJSONSchema(command.input.strict(), { target: "draft-7", io: "input", override: ({ jsonSchema }) => withoutSafeLimits(jsonSchema) }) as ShownInput;
        shownInputs.set(command, shown);
    }

    const fields: Record<string, { description?: string; }> = shown.properties ?? {};
    const properties = Object.entries(fields).map(([name, field]) => [name, field.description === undefined ? field : { ...field, description: withExamples(field.description, examples) }]);
    return shown.properties === undefined ? shown : { ...shown, properties: Object.fromEntries(properties) as ShownInput["properties"] };
}

/** Leaves out the largest and smallest whole numbers a computer counts exactly, which zod writes on each and which tell an AI nothing. */
function withoutSafeLimits(schema: z.core.JSONSchema.BaseSchema): void
{
    if (schema.maximum === Number.MAX_SAFE_INTEGER) {
        delete schema.maximum;
    }

    if (schema.minimum === Number.MIN_SAFE_INTEGER) {
        delete schema.minimum;
    }
}

/** The command's input, checked as its schema says; what is wrong comes with every parameter the tool takes, for a call made without the schema. */
export function checkedInput(command: AnyCommand, input: unknown, examples: Examples): unknown
{
    const parsed = (command.input as z.ZodObject).strict().safeParse(input ?? {});

    if (parsed.success) {
        return parsed.data;
    }

    const given = typeof input === "object" && input !== null ? input as Record<string, unknown> : {};
    const wrong = parsed.error.issues.map((issue) => inputIssue(command.name, issue, given));
    const shown = shownInput(command, examples);
    const required = shown.required ?? [];
    const parameters = Object.entries(shown.properties ?? {}).map(([name, field]) => `- ${name}${required.includes(name) ? "" : " (optional)"}${field.description === undefined ? "" : `: ${field.description}`}`);
    const takes = parameters.length === 0 ? `${command.name} takes no parameters.` : `${command.name} takes:\n${parameters.join("\n")}`;
    throw new Error(`${wrong.join(" ")} Nothing changed: call it again with its parameters.\n${takes}`);
}

function inputIssue(tool: string, issue: z.core.$ZodIssue, given: Record<string, unknown>): string
{
    const path = issue.path.map(String).join(".");

    if (issue.code === "unrecognized_keys") {
        const keys = issue.keys.join(", ");
        return path === "" ? `${tool} has no parameter ${keys}.` : `${path} takes no key ${keys}.`;
    }

    // A parameter left out, whatever zod calls it: a missing word of a list is an invalid option to it.
    if (issue.path.length === 1 && given[path] === undefined) {
        return `${tool} needs ${path}.`;
    }

    return path === "" ? `${issue.message}.` : `${path}: ${issue.message}.`;
}
