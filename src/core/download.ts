// A file from the web, as an adventure's link gives it (ADV-1): https only, cut off past a size, and stopped after a while.
const longestWait = 2 * 60 * 1000;

/** The most bytes one range of a map's archive is read in, from the web or a file (CIT-10): a tile or a directory weighs far less. */
export const largestRange = 8 * 1024 * 1024;

/** An address that answered with an error; `again`, when the site asked to wait, as GitHub does past its limit, is when it answers again, in ms since 1970. */
export class DownloadRefused extends Error
{
    readonly status: number;
    readonly again: number | undefined;

    constructor(message: string, status: number, again?: number)
    {
        super(message);
        this.status = status;
        this.again = again;
    }
}

/** An address that did not answer, or stopped half way: the site or this computer's network is away. */
export class DownloadAway extends Error
{}

/**
 * The bytes at an https address, at most `most`, asked with the headers given, as a User-Agent and a Range for a map's archive (CIT-10, CIT-13); it throws,
 * saying why, when the address is not https, does not answer, gives more, or gives the whole file where a Range asked for a part.
 */
export async function downloadBytes(url: string, most: number, signal?: AbortSignal, headers?: Record<string, string>): Promise<Uint8Array>
{
    if (!/^https:\/\//i.test(url)) {
        throw new Error(`${url} is not an https address: only those are downloaded.`);
    }

    const response = await fetch(url, { signal: signal === undefined ? AbortSignal.timeout(longestWait) : AbortSignal.any([signal, AbortSignal.timeout(longestWait)]), redirect: "follow", ...(headers === undefined ? {} : { headers }) })
        .catch((error: unknown) => {
            throw new DownloadAway(`${url} did not answer (${error instanceof Error ? error.message : String(error)}): check the address, or download it and give the file.`);
        });

    if (response.redirected && !/^https:\/\//i.test(response.url)) {
        throw new Error(`${url} led to ${response.url}, which is not https: only https addresses are downloaded.`);
    }

    if (!response.ok || response.body === null) {
        throw new DownloadRefused(`${url} answered ${response.status}: check the address, or download it and give the file.`, response.status, againAt(response));
    }

    // A server that does not know ranges answers 200 with the file from its start: right only for a part from the start of a file no longer than it.
    const wanted = /^bytes=(\d+)-/.exec(headers?.Range ?? "")?.[1];
    const whole = wanted !== undefined && response.status !== 206;

    if (whole && Number(wanted) > 0) {
        await response.body.cancel();
        throw rangeIgnored(url);
    }

    const chunks: Uint8Array[] = [];
    let size = 0;

    try {
        for await (const chunk of response.body) {
            size += chunk.length;

            if (size > most) {
                break;
            }

            chunks.push(chunk);
        }
    } catch (error) {
        throw new DownloadAway(`${url} stopped half way (${error instanceof Error ? error.message : String(error)}): check the address, or download it and give the file.`);
    }

    if (size > most) {
        throw whole ? rangeIgnored(url) : new Error(`${url} is more than ${most / 1024 / 1024} MB, more than may be taken from it.`);
    }

    const bytes = new Uint8Array(size);
    let at = 0;

    for (const chunk of chunks) {
        bytes.set(chunk, at);
        at += chunk.length;
    }

    return bytes;
}

function rangeIgnored(url: string): Error
{
    return new Error(`${url} gives only the whole file, never a part of it (its server ignores byte ranges): use a server that answers them, or download the file and give its full path.`);
}

// When a site that refused for too many requests answers again: Retry-After in seconds, or GitHub's reset of a spent limit, in seconds since 1970.
function againAt(response: Response): number | undefined
{
    if (response.status !== 403 && response.status !== 429) {
        return undefined;
    }

    const after = Number(response.headers.get("retry-after"));

    if (response.headers.get("retry-after") !== null && Number.isFinite(after)) {
        return Date.now() + after * 1000;
    }

    const reset = Number(response.headers.get("x-ratelimit-reset"));
    return response.headers.get("x-ratelimit-remaining") === "0" && Number.isFinite(reset) && reset > 0 ? reset * 1000 : undefined;
}
