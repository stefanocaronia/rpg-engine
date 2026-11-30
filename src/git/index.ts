export { commitFolder, GitError, type GitFailureKind, giveIdentity, hasGit, isRepository, keepCredential, keepsCredentials, makeRepository, pull, push, remotes, repositoryRoot, setRemote } from "./git.ts";
export { askDeviceCode, askToken, type DeviceCode, gitHub, type GitHubAccount, gitHubAccount, type MadeRepository, makeGitHubRepository, repositoryName, type TokenAnswer } from "./github.ts";
export { withIgnoreBlock } from "./ignore.ts";
