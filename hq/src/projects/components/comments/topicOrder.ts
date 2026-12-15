/**
 * The order of a task's topics (tasks.md T12). It is set once, when the comments are first read, and then kept: what is
 * written meanwhile shows in its topic, a topic started meanwhile goes on top, and nothing else moves.
 */
interface Ordered {
  comment: { id: string; createdAt: Date | string; resolvedAt?: Date | string | null }
  replies: readonly { createdAt: Date | string }[]
}

const at = (d: Date | string) => +new Date(d)

/**
 * Open topics by their latest activity, resolved ones after them, the last resolved first. Activity is a topic's start and
 * its replies: an edit isn't any, and a topic reopened with no reply has no time of its own to count, since hq keeps only
 * when a topic was resolved, not when it was reopened.
 */
export function openingOrder(topics: readonly Ordered[]): string[] {
  const activity = (t: Ordered) => Math.max(at(t.comment.createdAt), ...t.replies.map(r => at(r.createdAt)))
  const open = topics.filter(t => !t.comment.resolvedAt).sort((a, b) => activity(b) - activity(a))
  const resolved = topics.filter(t => t.comment.resolvedAt).sort((a, b) => at(b.comment.resolvedAt!) - at(a.comment.resolvedAt!))
  return [...open, ...resolved].map(t => t.comment.id)
}

/** The topics as `order` had them; any it didn't know come first, the newest started on top. */
export function keepOrder<T extends Ordered>(topics: readonly T[], order: readonly string[]): T[] {
  const place = new Map(order.map((id, n) => [id, n]))
  const fresh = topics.filter(t => !place.has(t.comment.id)).sort((a, b) => at(b.comment.createdAt) - at(a.comment.createdAt))
  return [...fresh, ...topics.filter(t => place.has(t.comment.id)).sort((a, b) => place.get(a.comment.id)! - place.get(b.comment.id)!)]
}
