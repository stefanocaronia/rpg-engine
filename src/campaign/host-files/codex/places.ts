/** Where Codex keeps its settings, and the engine's data folder, where rpg notes when it trusted Codex's fence and the chats of Codex without it (T-256). */
export interface CodexPlaces
{
    codexHome: string;
    home: string;
}

/** Codex's places as a context has them; none where it lacks either, as in the tests. */
export function codexPlaces(where: { codexHome?: string; home?: string; }): CodexPlaces | undefined
{
    return where.codexHome === undefined || where.home === undefined ? undefined : { codexHome: where.codexHome, home: where.home };
}
