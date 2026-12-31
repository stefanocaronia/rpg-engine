// npm's registry, asked for a package's newest version: only its name is sent.
const registry = "https://registry.npmjs.org";
const answerWait = 20_000;

/** The version a package has under a tag on npm, `latest` unless another is asked, or why it is not known. */
export async function latestOnNpm(packageName: string, tag = "latest"): Promise<{ version: string; failed?: undefined; } | { failed: string; version?: undefined; }>
{
    try {
        const answer = await fetch(`${registry}/${packageName}/${tag}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(answerWait) });
        const read = answer.ok ? (await answer.json() as { version?: unknown; }) : undefined;
        return typeof read?.version === "string" ? { version: read.version } : { failed: `npm's registry answered ${answer.status} ${answer.statusText}` };
    } catch (error) {
        return { failed: `npm's registry could not be reached: ${error instanceof Error ? error.message : String(error)}` };
    }
}
