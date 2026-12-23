// What was read from a file, a message or a program, before anything is known of it.

/** Whether a value is an object of keys: a map of YAML or JSON, never a list. */
export function isObject(value: unknown): value is Record<string, unknown>
{
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A value as an object of keys; an empty one for anything else. */
export function objectOf(value: unknown): Record<string, unknown>
{
    return isObject(value) ? value : {};
}
