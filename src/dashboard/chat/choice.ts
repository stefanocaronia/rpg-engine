// The app, the model and the level of thinking a chat opens with (D-582): how each app stands for the player, its models in the order its list shows them, and
// the choice the page proposes.
import type { ChatChoice, ChatHost, ChatModel, MasterShown } from "../data.ts";
import { t } from "../text.ts";

/**
 * How an app stands for the player (T-290): ready to play; to sign in to, or waiting for the browser where the player signs in; to install, or being
 * installed; being updated, when its program may not be there for a moment; or one the page cannot drive yet. An account not known counts as signed in: if it is not, opening the chat says so.
 */
export type HostState = "ready" | "signIn" | "signingIn" | "install" | "installing" | "updating" | "later";

export function hostState(host: ChatHost): HostState
{
    if (!host.ready) {
        return "later";
    }

    if (host.updating === true) {
        return "updating";
    }

    if (!host.found) {
        return host.installing === true ? "installing" : "install";
    }

    if (host.account === "out" && host.signIn !== undefined) {
        return host.signingIn === true ? "signingIn" : "signIn";
    }

    return "ready";
}

/** Whether the player can play with an app now. */
export function hostReady(host: ChatHost): boolean
{
    return hostState(host) === "ready";
}

/** Whether an app is there to play with: ready, or being updated, which makes it wait a minute and never gives its place to another. */
function hostUsable(host: ChatHost): boolean
{
    return ["ready", "updating"].includes(hostState(host));
}

/** Whether an app's update that just ended was done: nothing went wrong, and no newer version is left, as where another app's work kept it from starting. */
export function updateDone(host: ChatHost): boolean
{
    return host.updateWhy === undefined && host.newer === undefined;
}

/** An app's state in two words after its name, for the eye and a screen reader alike; none for one that is ready. */
export function hostStateWords(state: HostState): string | undefined
{
    const words: Record<HostState, string | undefined> = {
        ready: undefined,
        signIn: t("to set up"),
        signingIn: t("signing in…"),
        install: t("to install"),
        installing: t("installing…"),
        updating: t("updating…"),
        later: t("not yet"),
    };

    return words[state];
}

/**
 * What the page says of an app it knows, by its id, in its own words and never the app's: who makes it, what it needs, written to stay true, the page of
 * its plans and prices, and the terms its maker sets.
 */
export interface HostFacts
{
    maker: string;
    needs: string;
    plans: string;
    terms?: string;
    /** An app still on trial at the table: why, and what to play with instead; the page marks it wherever it is chosen. */
    trial?: string;
}

/** The facts of an app, by its id; none for an app the page does not know, which has no line. */
export function hostFacts(id: string): HostFacts | undefined
{
    const facts: Record<string, () => HostFacts> = {
        claudeCode: () => ({
            maker: "Anthropic",
            needs: t("Needs a paid Claude plan (Pro or higher)."),
            plans: "https://claude.com/pricing",
            terms: "https://code.claude.com/docs/en/legal-and-compliance",
        }),
        codex: () => ({
            maker: "OpenAI",
            needs: t("With a ChatGPT account, free or paid; limits depend on the plan."),
            plans: "https://learn.chatgpt.com/docs/pricing",
            terms: "https://openai.com/policies/",
        }),
        antigravity: () => ({
            maker: "Google",
            needs: t("With a Google account; free use has weekly limits."),
            plans: "https://antigravity.google/docs/plans.md",
            terms: "https://antigravity.google/terms",
            trial: t("On trial: it can step out of the game and ask questions its own way. To play, Claude Code, Codex or OpenCode are better."),
        }),
        openCode: () => ({
            maker: t("the OpenCode team"),
            needs: t("Some free models for a limited time, or your own provider's."),
            plans: "https://opencode.ai/docs/zen/",
            terms: "https://github.com/anomalyco/opencode",
        }),
    };

    return Object.hasOwn(facts, id) ? facts[id]() : undefined;
}

/** What opens where the engine cannot install an app, said before the click: its maker's site, where the page knows the maker. */
export function installSiteWords(host: Pick<ChatHost, "id" | "name">): string
{
    const maker = hostFacts(host.id)?.maker;
    return maker === undefined
        ? t("{name}'s site opens: install it from there, then come back here.", { name: host.name })
        : t("{maker}'s site opens, in English: install {name} from there, then come back here.", { maker, name: host.name });
}

/** Whether any app is there to play with, one being updated too: until one is, the launcher puts the apps first. */
export function anyHostUsable(hosts: ChatHost[]): boolean
{
    return hosts.some(hostUsable);
}

/** A model of an app's list, by its id; none for a name the list does not have, or while the app has not answered. */
export function modelOf(host: ChatHost, id: string): ChatModel | undefined
{
    return host.models.find((model) => model.id === id);
}

/**
 * The model chosen before the player chooses: the one wanted, as the campaign's last, when the app lists it; else the one the app advises; else the one it
 * proposes; else its first. Never one paid apart for each answer while the list has another. While the app has not answered there is no list: the one
 * wanted, else the one it proposes.
 */
export function listedModel(host: ChatHost, wanted: string | undefined): string
{
    if (host.models.length === 0) {
        return wanted ?? host.model;
    }

    if (wanted !== undefined && modelOf(host, wanted) !== undefined) {
        return wanted;
    }

    const free = host.models.filter((model) => model.metered !== true);
    const pool = free.length > 0 ? free : host.models;
    return (pool.find((model) => model.advised === true) ?? pool.find((model) => model.id === host.model) ?? pool[0]).id;
}

/** How many models a list shows whole: with more it scrolls, and offers a search. */
export const modelSearchAt = 8;

/** A part of the list of models: those of one provider, or the rest. `metered`, every model of the provider is paid apart. */
export interface ModelSection
{
    title?: string;
    metered: boolean;
    models: ChatModel[];
}

/**
 * The list of models in its parts, as the player looks for one: those matching what they wrote, by name, id or provider; each provider's under its title,
 * in the order the app lists them, then the rest, titled only after a provider's. Every model the app lists is there, and none is marked as advised.
 */
export function modelSections(models: ChatModel[], query = ""): ModelSection[]
{
    const wanted = query.trim().toLocaleLowerCase();
    const matching = wanted === "" ? models : models.filter((model) => [model.name, model.id, model.group ?? ""].some((word) => word.toLocaleLowerCase().includes(wanted)));
    const groups = [...new Set(matching.flatMap((model) => (model.group === undefined ? [] : [model.group])))];
    const others = matching.filter((model) => model.group === undefined);
    // Said once on a provider's title, whatever the search leaves of it: all it offers is paid apart.
    const paid = (group: string): boolean => models.filter((model) => model.group === group).every((model) => model.metered === true);
    const parts: ModelSection[] = [
        ...groups.map((group) => ({ title: group, metered: paid(group), models: matching.filter((model) => model.group === group) })),
        { ...(groups.length > 0 ? { title: t("Other models") } : {}), metered: false, models: others },
    ];
    return parts.filter((part) => part.models.length > 0);
}

// The level of thinking proposed where the player chose none a model takes.
const usualEffort = "medium";

/**
 * The level of thinking a model is played with before the player chooses: the one wanted, as the last they chose, where the model takes it; else medium
 * where it lists it; else the middle one of its list, the lower of two. None for a model that lists no level: none is shown, and none is sent.
 */
export function proposedEffort(efforts: string[], wanted: string | undefined): string | undefined
{
    if (wanted !== undefined && efforts.includes(wanted)) {
        return wanted;
    }

    return efforts.includes(usualEffort) ? usualEffort : efforts[Math.floor((efforts.length - 1) / 2)];
}

/**
 * The campaign's last chat, to go back to as it was, with its app, model and effort: where it can be taken up, its app is ready, and what is chosen now
 * is not the same, as then the button that takes the chat up goes back to it.
 */
export function chatBefore(shown: Pick<MasterShown, "hosts" | "last">, choice: ChatChoice | undefined): ChatChoice | undefined
{
    const last = shown.last;
    const host = shown.hosts.find((one) => one.id === last?.host);

    if (last === undefined || !last.resumable || host === undefined || !hostReady(host)) {
        return undefined;
    }

    const same = choice !== undefined && choice.host === last.host && choice.model === last.model && choice.effort === last.effort;
    return same ? undefined : { host: last.host, model: last.model, ...(last.effort === undefined ? {} : { effort: last.effort }) };
}

/** The efforts a model takes: its own, none for one that takes none; the app's for a model its list does not have, as a name written by hand. */
export function effortsOf(host: ChatHost, model: string): string[]
{
    return modelOf(host, model)?.efforts ?? host.efforts;
}

/** A choice with another model of the same app: the level of thinking stays while that model takes it, else the one proposed for it; never none where it lists some. */
export function withModel(host: ChatHost, choice: ChatChoice, model: string): ChatChoice
{
    const effort = proposedEffort(effortsOf(host, model), choice.effort);
    return { host: choice.host, model, ...(effort === undefined ? {} : { effort }) };
}

/**
 * The choice as the app's list of models arrives, or changes, after the form: a model the list has stays, and so does a name the player wrote by hand
 * (`written`); any other gives way to the one the list chooses. The effort stays only while the model takes it.
 */
export function settledChoice(host: ChatHost, choice: ChatChoice, written: boolean): ChatChoice
{
    const stays = host.models.length === 0 || written || modelOf(host, choice.model) !== undefined;
    return withModel(host, choice, stays ? choice.model : listedModel(host, choice.model));
}

/**
 * The choice a chat opens with before the player changes it: the campaign's last app, when it is ready or being updated; else the first so; else the first
 * to sign in to. None while every app is still to install: the page lists them to install.
 */
export function firstChoice(shown: Pick<MasterShown, "hosts" | "last">): ChatChoice | undefined
{
    const usable = shown.hosts.filter(hostUsable);
    const host = usable.find((one) => one.id === shown.last?.host) ?? usable[0] ?? shown.hosts.find((one) => ["signIn", "signingIn"].includes(hostState(one)));
    return host === undefined ? undefined : choiceOf(shown, host.id);
}

/**
 * The choice as an app is picked: the model the campaign last played with in it, when the app still lists it, else the one it proposes, else its first; and
 * the effort it last played with, while that model takes it.
 */
export function choiceOf(shown: Pick<MasterShown, "hosts" | "last">, id: string): ChatChoice
{
    const host = shown.hosts.find((one) => one.id === id);
    const last = shown.last?.host === id ? shown.last : undefined;

    if (host === undefined) {
        return { host: id, model: last?.model ?? "" };
    }

    return withModel(host, { host: id, model: "", ...(last?.effort === undefined ? {} : { effort: last.effort }) }, listedModel(host, last?.model));
}

/** Whether a chat in this app takes up the campaign's last one. */
export function resumes(shown: MasterShown, host: string): boolean
{
    return shown.last?.resumable === true && shown.last.host === host;
}
