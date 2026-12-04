// The types of page the core knows, each with its folder in the world: shared by the pages and by a system's page-lists (SYS-14).

/** The types of page the core knows, each with its folder in the world. Systems will add their own. */
export const pageTypes = {
    character: "characters",
    place: "places",
    faction: "factions",
    quest: "quests",
    item: "items",
    event: "events",
    topic: "topics",
    creature: "creatures",
} as const;

export type PageType = keyof typeof pageTypes;

export const pageTypeNames = Object.keys(pageTypes) as [PageType, ...PageType[]];
