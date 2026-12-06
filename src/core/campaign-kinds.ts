/** What a campaign is for (D-627): a game to play, or an adventure to write with an AI co-author for others to play. Chosen when it is made, never changed. */
export const campaignKinds = ["game", "writing"] as const;

export type CampaignKind = (typeof campaignKinds)[number];
