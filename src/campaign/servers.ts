// Where a real city's map comes from by default (CIT-13), and the file on the project's site that names the geocoder in its place. Kept apart and with no
// imports, as the site's build writes the file from it (test/site/build.ts).

/**
 * Where a real city's map comes from by default (CIT-13, D-623): its streets from the latest build of Protomaps Basemap, whose list is first, its files
 * beside, else from the copy on Source Cooperative, the same schema, older; its places from OpenStreetMap's geocoder.
 */
export const realServers = {
    streets: ["https://build-metadata.protomaps.dev/builds.json", "https://data.source.coop/protomaps/openstreetmap/v4.pmtiles"],
    builds: "https://build.protomaps.com/",
    places: "https://nominatim.openstreetmap.org/search",
} as const;

/** The file on the project's site that names the geocoder asked by default (CIT-13): it changes without an update of the engine, as Nominatim's policy asks. */
export const placeServerAddress = "https://stefanocaronia.github.io/rpg-engine/place-server.json";

/** What the site publishes there: the address of the geocoder's search. */
export const placeServerDocument = { server: realServers.places };
