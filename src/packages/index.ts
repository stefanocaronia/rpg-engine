// npm for every package, game systems and rpg-engine itself included (D-436, D-452, D-515): installed, updated, a .tgz read. Depends on nothing else in rpg-engine.
export { keepLatestEngine, keptLatestEngine, npmEngine } from "./engine.ts";
export { isLocalSpec, isPackageName, issuesPage, isVerified, npmPackages, verifiedScope } from "./npm.ts";
export { type PackageCame, type PackageFrom, type PackageOrigin, packageOrigin } from "./origin.ts";
export { isTarball } from "./tarball.ts";
