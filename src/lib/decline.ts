/**
 * Is their reply a clear no? Deliberately narrow: "unfortunately I'm busy this week, but next week works" is a yes, so
 * anything with a positive signal isn't counted. Pure (the server's Smart reply uses it too); the owner confirms each one.
 */
const DECLINE = /\b(not able to help|unable to help|can'?t help|cannot help|won'?t be able to (help|chat|connect|take)|not in a position to|no longer (recruiting|involved|with)|not (involved|part of) (in )?recruiting|reach out to (our |the )?(recruiting|campus|hr)|not the right person|don'?t have the (time|bandwidth|capacity)|not taking (calls|coffee chats|meetings)|have to (pass|decline)|going to (pass|decline)|respectfully decline|i'?ll pass|not able to (chat|connect|take (a )?calls?))\b/i;
const POSITIVE = /\b(happy to|glad to|would love to|let'?s (find|chat|set|connect)|free (on|at|this|next)|works for me|available (on|at|this|next)|send (me )?(some )?times|feel free to (grab|book|schedule))\b/i;
export const looksLikeDecline = (text: string) => DECLINE.test(text) && !POSITIVE.test(text);
