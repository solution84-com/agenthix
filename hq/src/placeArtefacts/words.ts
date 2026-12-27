/** How often an open list or page asks again: an agent publishes while a person looks, and nothing tells the page. */
export const PLACE_REFRESH_MS = 30_000

/** Who last wrote it, inside a sentence: "by you", "by Claude Code, for Avery". */
export const byWords = (writtenBy: string) => `by ${writtenBy === 'You' ? 'you' : writtenBy}`

/** A status update has no list of deleted ones: it is restored where it was. */
export const STATUS_DELETED_WORDS = 'Deleted. It can be restored here for 30 days from when it was deleted.'
export const STATUS_DELETE_HINT = 'It can be restored here for 30 days'
