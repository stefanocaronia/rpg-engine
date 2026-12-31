// The places of a campaign in play, and the only door to them for the commands and the other topics. Four layers, each importing only from those in brackets,
// as test/places-boundaries.test.ts checks: world, the map of the world; real, a real city's data (world); town (world, real); grid (world).

// The map of the world: where places are, roads, journeys, the story's measures.
export { builtRegionOf, realOf, roadToTown, sharedTown } from "./world/built.ts";
export { type Journey, journeyPoint, journeyStart, journeyText, moversMap, moversNamed, moversPosition, type OnRoad, readJourney, ridersOf, sameMovers, saveJourney, travelledSinceRest } from "./world/journey.ts";
export { levelMapNotes, levelMapProblems, outsidePlace, passageBetween, passageOf, standsOn, stepWithin } from "./world/levels.ts";
export { hoursText, lengthText, type Measures, measuresOf } from "./world/measures.ts";
export { paintedOf, paintedRegions } from "./world/painted.ts";
export { chainOnMap, edgeOfTown, isBuilt, measuredStops, placedPosition, type Region, regionsOf } from "./world/placed.ts";
export { checkLeftOutLengths, isWide, mapLookNotes, nearPlaces, pointOf, pointText, positionFromWrite, positionOf, regionAt, relationText, shortRoadNotes, shortRoadProblems, unmeasuredProblems } from "./world/positions.ts";
export {
    dayHours,
    durationText,
    gateStarts,
    type Going,
    goingText,
    isVehicleOnly,
    kindOf,
    moversOf,
    noWayText,
    paceOf,
    partyLead,
    passageProblems,
    playersApart,
    type RoadEnd,
    roadEndOf,
    roadProblems,
    type Roads,
    roadsJoin,
    roadsOf,
    sameSpot,
    speedOf,
    stepEnd,
    terrainFactor,
    travellingParty,
    unknownOnRoad,
    wayFor,
    wayText,
} from "./world/roads.ts";

// A real city's data: its file in osm/, its lines, what it asks of the web.
export { moveRegionFile, readRegionFile, savedSearch, writeRegionFile } from "./real/file.ts";
export { type LaidReal, mapPointOf, realCitiesOf, realCityProblem, realLaid, realStreetOf, realTownOf, realWaysNamed, streetOrder } from "./real/lines.ts";
export { fetchExtract, networkSignal, reasonOf, searchOffText, searchPlaces, sourcesOf } from "./real/network.ts";

// A town laid out, invented or real: its cells and ways, what OpenStreetMap found in it, the walk along its streets, who arrives in it.
export { arrivalTown, placeArrivals } from "./town/arrivals.ts";
export { foundInTown, foundText, realSpot, searchInTown, searchLimit } from "./town/found.ts";
export {
    aroundText,
    type BeenAt,
    groundOf,
    heldQuarters,
    type LaidWay,
    minutesText,
    type NamedWay,
    onOwnGround,
    passesBeside,
    quarterCell,
    quarterOf,
    realRoadLine,
    shoreHint,
    sistersOf,
    townPoints,
    townWays,
    walkingMinutes,
    waterNotes,
    wayPoint,
    waysBesidePlaces,
    whereText,
} from "./town/town.ts";
export { mainStreets, realWalk, walkLegs, walkText } from "./town/walk.ts";

// The map of a place in play: its grid, who stands where, what a move on it tells.
export { isTurnOf, movedThisTurn, moveFacts, sideOf, walkingSpeed } from "./grid/grid-moves.ts";
export {
    atEntries,
    atEntry,
    clearCopies,
    defaultSquare,
    doorInto,
    drawnKinds,
    gameKinds,
    gridNotes,
    gridProblems,
    howToDrawMap,
    mapPlaceOf,
    moveOnMapNote,
    noMapNote,
    offMapNote,
    placeGrid,
    placeLook,
    squareKindProblems,
    type Standing,
    standing,
    standingIn,
    withSquares,
} from "./grid/grids.ts";

// What holds around a page: the environment of the places it is in.
export { type Surrounding, surroundings, surroundingsChange, surroundingsText } from "./environment.ts";
