// The world map for any game: roads as stretches between stops, the quickest way across them, and points with their directions and distances. Depends on
// nothing else in rpg-engine.
export { cellOf, cellOwner, type Circle, circlePolygon, insidePolygon, isAlike, polygonArea } from "./cells.ts";
export { crossingAlong, directionHelp, directionName, directionTo, distanceBetween, meanPoint, type Point, pointAlong, pointFrom, readDirection } from "./geometry.ts";
export { crossesLine, crossingOfLines, crossingsAlong, distanceToLine, lineLength, nearestOnLine, type OnLine, pointAtLength } from "./lines.ts";
export { biomes, fabrics, placeKinds, squareKinds, streetKinds, townKinds } from "./looks.ts";
export {
    acrossCandidates,
    alongCandidates,
    besideCandidates,
    cornerCandidates,
    firstFree,
    type Ground,
    isFree,
    nearCandidates,
    overlapArea,
    type QuarterGround,
    quarterPoint,
    quarterRings,
    roadsideOf,
    spacingOf,
    spiralCandidates,
    type TownWay,
    waterWidths,
} from "./placing.ts";
export { quickestAmong, quickestWay, type Speed, type Start, type Step, type Stretch, stretchesOf, type Way } from "./ways.ts";
