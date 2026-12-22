// What the master has cost so far, over every chat of a session: Claude Code says a chat's whole cost at each turn's end, and a new chat, as after a save
// loaded or a chat renewed, begins again from nothing.

/** Counts a session's costs: given the results of Claude Code's turns, in their order, it gives the cost of the whole session up to them. */
export function costMeter()
{
    const meter = { chat: undefined, chatCost: 0, before: 0 };

    return (results) => {
        for (const { session_id: chat, total_cost_usd: cost } of results.filter((result) => typeof result.total_cost_usd === "number")) {
            // The same chat with a lower cost was started again, and counts from nothing too.
            if (chat !== meter.chat || cost < meter.chatCost) {
                meter.before += meter.chatCost;
            }

            Object.assign(meter, { chat, chatCost: cost });
        }

        return meter.before + meter.chatCost;
    };
}
