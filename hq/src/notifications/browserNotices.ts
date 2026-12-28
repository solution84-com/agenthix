/**
 * Browser notices of new questions (Home and Questions spec, N4): this browser's own choice, and which were told, so that several open
 * tabs tell of one once. They come from an open page of HQ: with none open, there are none. Nothing goes to anyone else.
 */
import { QUESTION_NOTIFICATION, needsYou, type NotificationItem } from './notificationKinds'

const CHOICE_KEY = 'agenthix:question-notices'
const TOLD_KEY = 'agenthix:question-notices-told'
const TOLD_KEPT = 200
/** Told to this page when the choice changes, since `storage` tells only the other tabs. */
export const CHOICE_CHANGED = 'agenthix:question-notices-changed'

/** What the browser and the person say together. `unasked`: neither *Turn on* nor *Not now* was pressed here. */
export type NoticesState = 'unsupported' | 'blocked' | 'unasked' | 'on' | 'off'

const read = (key: string): string | null => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* This browser keeps nothing: it is asked again. */ } }

export function noticesState(): NoticesState {
  if (typeof window === 'undefined' || !('Notification' in window) || !window.isSecureContext) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const choice = read(CHOICE_KEY)
  if (choice === 'on') return Notification.permission === 'granted' ? 'on' : 'off'
  return choice === 'off' ? 'off' : 'unasked'
}

function choose(choice: 'on' | 'off') {
  write(CHOICE_KEY, choice)
  window.dispatchEvent(new Event(CHOICE_CHANGED))
}

/** Asks the browser, which asks the person. Closing its question without an answer leaves them off, to turn on later. */
export async function turnNoticesOn(): Promise<NoticesState> {
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
  choose(permission === 'granted' ? 'on' : 'off')
  return noticesState()
}
export const turnNoticesOff = () => choose('off')

/** The questions among the notifications that still wait for the person: the ones a notice may be about. */
export const askingNow = (list: readonly NotificationItem[]): NotificationItem[] => list.filter(n => n.type === QUESTION_NOTIFICATION && needsYou(n))

const told = (): string[] => { try { const list: unknown = JSON.parse(read(TOLD_KEY) ?? '[]'); return Array.isArray(list) ? list.filter(x => typeof x === 'string') : [] } catch { return [] } }

/** True for the first page in this browser to tell of it. */
export function firstToTell(id: string): boolean {
  const before = told()
  if (before.includes(id)) return false
  write(TOLD_KEY, JSON.stringify([...before, id].slice(-TOLD_KEPT)))
  return true
}

/** Shows one; false where this browser can't from a page, as on Android. */
export function tell(n: Pick<NotificationItem, 'id' | 'title' | 'detail'>, onOpen: () => void): boolean {
  try {
    const shown = new Notification(n.title, { body: n.detail || undefined, tag: n.id })
    shown.onclick = () => { window.focus(); shown.close(); onOpen() }
    return true
  } catch {
    return false
  }
}
