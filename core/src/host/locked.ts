import type { HostTarget } from './figures.js'

/**
 * An upgrade or a restore that has stopped what runs on a machine and has not ended, as the machine tells it. Until it
 * ends, only it uses, starts, backs up or changes what is there.
 */
export type MachineLock = {
  /** `hq`: HQ and its site. */
  target: HostTarget
  why: 'upgrade' | 'restore'
  /** When it was locked (ISO). */
  since: string
  /** What is upgraded to: a version, or how images built on the machine are called. Null for a restore. */
  to: string | null
  /** When the backup taken before it was taken: what is there goes back to it if the change doesn't work. */
  backupAt: string | null
  /** Why the change was undone, or is being undone; absent while it isn't. */
  undone?: string
  /** Why the last try to end it failed, and when it is tried again. While this is there, a person may restore a backup. */
  stuck?: { why: string; againAt: string }
}
