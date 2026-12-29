/**
 * What the Site's own process and one for another machine say to each other, on one WebSocket the latter opens. A text
 * message is one of ours, or the stream multiplexer's (core's contentMux.ts), by its first character; a binary one is a
 * stream's bytes.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { LogLine } from '@agenthix/core'
import type { Homes } from './homes'

export type LinkState = 'disconnected' | 'connecting' | 'connected'

export type FromHome =
  /** Whether the machine's files answer, and the space free there. */
  | { t: 'beat'; files: boolean; freeBytes: number | null }
  | { t: 'answer'; id: number; result: unknown }
  | { t: 'failed'; id: number; message: string }
  | { t: 'event'; event: string; data: unknown }
  | { t: 'log'; line: LogLine }
  /** Something only the Site's own process can do (homeLinks.ts `asks`). */
  | { t: 'ask'; id: number; what: string; params: unknown }

export type ToHome =
  | { t: 'welcome'; siteId: string; homes: Homes; hq: LinkState }
  | { t: 'homes'; homes: Homes }
  /** `opened`: hq's line has just opened, which some work waits for. */
  | { t: 'hq'; state: LinkState; opened?: true }
  | { t: 'request'; id: number; method: string; params: unknown; features: unknown }
  | { t: 'told'; id: number; result: unknown }
  | { t: 'refused'; id: number; message: string }

export const LINK_PATH = '/home'
export const MACHINE_HEADER = 'x-agenthix-machine'
export const VERSION_HEADER = 'x-agenthix-version'

const OURS = 'J'
const STREAMS = 'S'
export const frameOf = (message: FromHome | ToHome): string => OURS + JSON.stringify(message)
export const streamFrameOf = (text: string): string => STREAMS + text

/** Both ends are this Site's own, of one version, so a message is not checked further than that it is one. */
export function readFrame<T extends FromHome | ToHome>(text: string): { ours: T } | { streams: string } | null {
  if (text[0] === STREAMS) return { streams: text.slice(1) }
  if (text[0] !== OURS) return null
  try {
    return { ours: JSON.parse(text.slice(1)) as T }
  } catch {
    return null
  }
}

/** What a machine's process shows for being one: only the Site's own pods hold the key it is made with. */
export function linkToken(machine: string, key = process.env.SECRETS_MASTER_KEY ?? ''): string {
  if (!key) throw new Error('SECRETS_MASTER_KEY is not set, which a Site of several machines needs.')
  return createHmac('sha256', key).update(`site-home:${machine}`).digest('base64url')
}

export function isLinkToken(machine: string, given: string): boolean {
  const [a, b] = [Buffer.from(linkToken(machine)), Buffer.from(given)]
  return a.length === b.length && timingSafeEqual(a, b)
}

/** The release, so an old process never answers for a new one while the Site is upgraded. */
export const linkVersion = (): string => process.env.APP_VERSION || 'dev'
