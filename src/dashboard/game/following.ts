// How the page follows the server's notices: one reading at a time. A reading overtaken by a newer one is left out, so on a slow computer notices that each
// started their own would leave them all out, and the page would stay as it was until the notices stopped.

// How long a reading may keep the next one waiting: one whose answer never comes must not stop the page for good.
const longestReading = 15_000;

/**
 * What a notice calls: it reads, or, while a reading it started is under way, has one more follow it, however many notices come meanwhile; whether it read now.
 * A reading that lasts past `longest` milliseconds is waited for no more.
 */
export function oneAtATime(read: () => Promise<void>, longest = longestReading): () => boolean
{
    let isReading = false;
    let isAskedAgain = false;

    const follow = (): boolean => {
        if (isReading) {
            isAskedAgain = true;
            return false;
        }

        isReading = true;
        isAskedAgain = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const tooLong = new Promise<void>((done) => (timer = setTimeout(done, longest)));
        void Promise.race([read().catch(() => undefined), tooLong]).then(() => {
            clearTimeout(timer);
            isReading = false;

            if (isAskedAgain) {
                follow();
            }
        });
        return true;
    };

    return follow;
}
