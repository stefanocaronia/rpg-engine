// A real city's map from OpenStreetMap (CIT-9–CIT-13), as data alone: the projection; a PMTiles archive read by ranges and its vector tiles decoded; the
// extract and its file; the search's address and answer; the questions asked of its lines; the shores of its water. No network, no pages, no files: the commands fetch, read and write.
export { type Asked, type Detail, detailZooms, type Extract, extractCover, extractMargin, kindOfFeature, osmCredit, readExtract, type RealKind, realKinds, type RealLine, type Source } from "./extract.ts";
export { readRealFile, type RealFile, realFileText } from "./file.ts";
export { readTile, type TileAt, type TileFeature, tilePointToLatLon, tilesCovering } from "./mvt.ts";
export { cleanName } from "./names.ts";
export { type Archive, type ArchiveHeader, openArchive, type RangeReader, readDirectory, readHeader, readVarint, tileId } from "./pmtiles.ts";
export { type Bounds, boundsAround, type LatLon, toLatLon, toMetres } from "./projection.ts";
export { clipArea, clipLines, clipOpen, cutOpen, insideArea, joinLines, lineGrid, linesNamed, linesNear } from "./queries.ts";
export { type Build, centreOf, type Found, isInhabited, isStreetKind, kindText, latestBuild, levelText, readSearch, searchAddress } from "./requests.ts";
export { type Seams, shoreLines, tileSeams } from "./shores.ts";
export { joinedLegs, type StreetGraph, streetGraph, turnBetween, type Walk, walkBetween, type WalkLeg, type WalkLine, walkReach } from "./walk.ts";
