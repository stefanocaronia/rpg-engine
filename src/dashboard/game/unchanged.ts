/**
 * What was read again, as a state takes it: the one it holds stays where the two say the same, as at most changes of the game, and nothing is drawn anew.
 */
export function unlessSame<Read>(read: Read): (held: Read) => Read
{
    return (held) => (JSON.stringify(held) === JSON.stringify(read) ? held : read);
}
