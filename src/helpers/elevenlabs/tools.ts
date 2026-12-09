// What the engine gives ElevenLabs' picture tools and reads back from them, as their schemas and answers were on 9 December 2026: creative_generate_image
// starts one picture with the model the engine chose and gives its flow and sessions; creative_get_flow_run_status says when it is done, with its picture's
// address; creative_get_generations gives the address where the status had none.

/** A tool as the server lists it: its name and the schema of its arguments. */
export interface ToolShape
{
    name: string;
    inputSchema: { properties?: Record<string, unknown>; required?: string[]; };
}

/** A tool's answer: its words, and the JSON of its structured content, else of its words. */
export interface ToolAnswer
{
    text: string;
    values: unknown;
}

/** A run started: its flow and its sessions, which the status asks about. */
export interface Run
{
    flow: string;
    sessions: string[];
}

/** How a run stands: going on, with how long to wait; done, with its picture's address or its generation's id; or failed, with why. */
export type RunState = { going: true; wait?: number; } | { done: true; address?: string; generation?: string; } | { failed: string; };

/**
 * The models the engine makes pictures with, the first ElevenLabs offers: recraft-v4.1-flash, a painted illustration of a place in about 10 seconds for
 * about a cent (tried on 9 December 2026), then two dearer ones, for a server that dropped it.
 */
export const pictureModels = ["recraft-v4.1-flash", "krea-3", "bytedance-seedream-4"];

/** The arguments of one picture from the brief, with the first of the engine's models the tool offers; what is missing where it offers none. */
export function imageArguments(tool: ToolShape, brief: string): { args: Record<string, unknown>; } | { missing: string; }
{
    const offered = enumOf(tool.inputSchema.properties?.model_id);
    const model = offered === undefined ? pictureModels[0] : pictureModels.find((one) => offered.includes(one));
    return model === undefined ? { missing: `one of the models ${pictureModels.join(", ")}` } : { args: { prompt: brief, model_id: model, generations_count: 1 } };
}

/** The run a generation started; undefined where its answer has no flow or no session. */
export function runOf(values: unknown): Run | undefined
{
    const record = isRecord(values) ? values : {};
    const sessions = Array.isArray(record.session_ids) ? record.session_ids.filter((one): one is string => typeof one === "string") : [];
    return typeof record.flow_id === "string" && sessions.length > 0 ? { flow: record.flow_id, sessions } : undefined;
}

/** How the run stands, from the status's answer: its first generation's address once all are completed, or why one failed. */
export function runState(values: unknown): RunState
{
    const record = isRecord(values) ? values : {};
    const generations = Array.isArray(record.generations) ? record.generations.filter(isRecord) : [];

    if (record.has_failures === true) {
        const failed = generations.find((one) => typeof one.status === "string" && one.status !== "completed");
        return { failed: String(failed?.error ?? failed?.failure_reason ?? failed?.status ?? "a generation failed") };
    }

    if (record.all_completed !== true) {
        return { going: true, ...(typeof record.poll_after_seconds === "number" ? { wait: record.poll_after_seconds * 1000 } : {}) };
    }

    const first = generations[0];
    const address = typeof first?.content_url === "string" ? first.content_url : undefined;
    const generation = typeof first?.id === "string" ? first.id : undefined;
    return { done: true, ...(address === undefined ? {} : { address }), ...(generation === undefined ? {} : { generation }) };
}

/** The full picture's address in the generations' answer. */
export function fullAddress(values: unknown): string | undefined
{
    const record = isRecord(values) ? values : {};
    const first = (Array.isArray(record.generations) ? record.generations : []).find(isRecord);
    return typeof first?.full_res_url === "string" ? first.full_res_url : undefined;
}

/** A tool's answer as words and JSON: its structured content, else the JSON of its text. */
export function readResult(result: { content?: unknown; structuredContent?: unknown; }): ToolAnswer
{
    const text = (Array.isArray(result.content) ? result.content : []).flatMap((item: unknown) => (isRecord(item) && typeof item.text === "string" ? [item.text] : [])).join("\n");
    return { text: text.trim() === "" ? "no words" : text.trim(), values: result.structuredContent ?? parsed(text) };
}

function enumOf(property: unknown): unknown[] | undefined
{
    return isRecord(property) && Array.isArray(property.enum) ? property.enum : undefined;
}

function parsed(text: string): unknown
{
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

function isRecord(value: unknown): value is Record<string, unknown>
{
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
