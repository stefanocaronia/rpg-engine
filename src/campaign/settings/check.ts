import { join } from "node:path";
import type { Problem } from "../../core/problem.ts";
import { readYamlValues } from "../../core/yaml-file.ts";
import { campaignFileName } from "../find-campaign.ts";
import { settingsHold } from "./read.ts";
import { type CampaignSettings, listSettingNames, optionalSettingNames, premiseSettingNames, type SettingName, settingNames, settingsSchema, setupSettingNames } from "./schema.ts";

/** What is wrong in campaign.yaml, one problem for each setting, with how to fix it. */
export function checkSettings(root: string): Problem[]
{
    const fix = "fix campaign.yaml by hand (a list is written as [item, item]), or set a single value with the config command";
    let values: unknown;

    try {
        values = readYamlValues(join(root, campaignFileName), settingsHold);
    } catch (error) {
        return [{ path: campaignFileName, message: error instanceof Error ? error.message : String(error) }];
    }

    const parsed = settingsSchema.safeParse(values);
    return parsed.success ? [] : parsed.error.issues.map((issue) => ({ path: campaignFileName, message: `${issue.path.join(".") || "the settings"}: ${issue.message}.`, fix }));
}

/** The settings that are still missing: the AI asks the player for them. */
export function missingSettings(settings: CampaignSettings): SettingName[]
{
    return settingNames.filter((name) => !listSettingNames.includes(name) && !optionalSettingNames.includes(name) && settings[name] === undefined);
}

/**
 * The settings the setup still has to ask, in order (MOD-3): those every campaign needs, how the companions come, the lines and veils until answered, even
 * with none, how the character comes until one exists, and, for a campaign without a written world, its premise, preparation and length.
 */
export function unansweredSettings(settings: CampaignSettings, writtenWorld: boolean, characterMade = false): SettingName[]
{
    const asked = [...setupSettingNames.filter((name) => !characterMade || name !== "character"), ...(writtenWorld ? [] : premiseSettingNames)];
    return settingNames.filter((name) => missingSettings(settings).includes(name) || (asked.includes(name) && (settings[name] === undefined || settings[name] === null)));
}

export function checkSettingName(name: string): SettingName
{
    if (!(settingNames as string[]).includes(name)) {
        throw new Error(`There is no setting "${name}". The settings are: ${settingNames.join(", ")}.`);
    }

    return name as SettingName;
}
