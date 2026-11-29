import type { NotificationItem } from '../../../notifications/notificationKinds'

/**
 * The join request's line 2, saying who asked (`actor`, since 1.9, named by hq when read): hq's words name no one, so
 * their "Someone" is that person's name, or "Former member" once they were erased. From an older hq, its own words.
 */
export function joinRequestDetail(n: Pick<NotificationItem, 'detail' | 'actor'>): string {
  if (n.actor === undefined) return n.detail
  const who = n.actor?.name ?? 'Former member'
  // hq's words begin "Someone …"; if they ever do not, who asked is said after them, never lost.
  return /^Someone /.test(n.detail) ? n.detail.replace(/^Someone(?= )/, who) : `${n.detail} Asked by ${who}.`
}
