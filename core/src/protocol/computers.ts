import type { ComputerMemoryGb } from '../cluster/computers.js'

/**
 * What hq asks a Site about its Computers (ADR-0243). hq keeps the record of each, decides whose turn it is and tells
 * people; the Site says what there is room for, and what runs. A Site with no cluster answers that no machine can.
 */
export const COMPUTER_METHODS = {
  /** Starts one now, or says there is no room; the Site keeps no line of its own. */
  start: 'computer.start',
  /** Whether it could start one now, before anyone asks for one. */
  room: 'computer.room',
  /** Every Computer the Site has, whatever hq holds. */
  list: 'computer.list',
  /** Has one push what it holds and Agenthix does not have yet. Takes as long as the pushes do. */
  save: 'computer.save',
  /** Ends one and its disk. One that is not there has ended. */
  end: 'computer.end',
  /** Lets one person into an app that runs in one: the Site's own single-use ticket, for hq to sign into the relay's. */
  openApp: 'computer.openApp',
} as const

/** `computerId` is hq's row id: lower-case letters, digits and hyphens, 36 at most, since it names what the cluster holds. */
export type ComputerParams = { computerId: string }
/** `ticket`: what the Computer enters with, once. Whoever can look at the cluster can read it, so it is worth nothing after. */
export type ComputerStartParams = ComputerParams & { ticket: string; of: ComputerOf } & ComputerRoomParams
/** Whose it is. The Site keeps it with the Computer and says it back, for an hq restored from a backup older than that. */
export type ComputerOf = { projectId: string; projectName: string; forUserId: string; environment: string | null }
export type ComputerRoomParams = { memoryGb: ComputerMemoryGb }

/**
 * Why none was started. `none`: no machine of the Site's can or may run one. `small`: those that may could hold none
 * even with nothing else on them. `memory`: one could, once enough of its memory is free. `full`: one could, once
 * something else gives way.
 */
export const COMPUTER_NO_ROOM = ['none', 'small', 'memory', 'full'] as const
export type ComputerNoRoom = (typeof COMPUTER_NO_ROOM)[number]

/** `machine` is its name in the cluster. */
export type ComputerStartResult = { started: true; machine: string } | { started: false; why: ComputerNoRoom }

export type ComputerRoomResult = { room: true } | { room: false; why: ComputerNoRoom }

/** `ended`: its virtual machine is there no more, whatever ended it, and what is left of it has yet to be cleared. */
export type ComputerOnSite = { computerId: string; state: 'starting' | 'running' | 'ended'; machine: string | null; of?: ComputerKept }
/** `secretHash`: null until it has entered. */
export type ComputerKept = ComputerOf & { secretHash: string | null; startedAt: string }
export type ComputerListResult = { computers: ComputerOnSite[] }
/** `branches`: where the work is now, as Agenthix has it. `why`: in Git's words and the Computer's, for people to read. */
export type ComputerSaveResult = { branches: { folder: string; branch: string }[] } & ({ saved: true } | { saved: false; why: string })
export type ComputerEndResult = { ended: true }
export type ComputerOpenAppParams = ComputerParams & { appId: string; port: number; personId: string }
export type ComputerOpenAppResult = { ticket: string } | { refused: 'not-answering' }

/**
 * An app in a Computer is opened with the ticket every live app is (relay/appTickets.ts), whose live preview it names
 * this way and whose workspace is its project: a relay needs to know nothing of Computers.
 */
const HOLDER = 'computer:'
export const appHolder = (computerId: string): string => `${HOLDER}${computerId}`
export const computerOfHolder = (livePreviewId: string): string | null => (livePreviewId.startsWith(HOLDER) ? livePreviewId.slice(HOLDER.length) : null)

export const isAppPort = (port: unknown): port is number => Number.isInteger(port) && (port as number) > 0 && (port as number) <= 65_535
/** What a Computer asks to be let through as, to carry one connection of an app to its Site: `GET <this>/<id>`, upgraded. */
export const COMPUTER_CARRY_PATH = '/carry'
export const COMPUTER_CARRY_PROTOCOL = 'agenthix-carry'

/**
 * What a Site asks hq for one of its Computers, over HTTPS with the Site's own credential: `POST`, a `ComputerAsk`. hq
 * decides each anew, so a Computer that is released has nothing from that moment. A refusal is 403 with `{ error }`,
 * which the Computer is told as it is.
 */
export const HQ_COMPUTER_PATH = '/api/v1/sites/computer'
export type ComputerAsk = { computerId: string } & (
  /** Its first call: the ticket, for a secret it made itself. Only the secret's SHA-256 (hex) leaves it. */
  | { ask: 'enter'; ticket: string; secretHash: string }
  /** A clone or a fetch, or a push, of one workspace's repository. */
  | { ask: 'fetch' | 'push'; secretHash: string; workspaceId: string }
  /** Whether it is still wanted, as it asks what it is to do. */
  | { ask: 'work'; secretHash: string }
)
/**
 * What a project admin let its Computers have, in plain: for the Computer alone, never logged or kept on the way.
 * `file`: kept as a file there, whose path its variable holds.
 */
export type ComputerEnvironment = { name: string; variables: Record<string, string>; secrets: { name: string; base64: string; file: boolean }[] }
export type ComputerEntered = { projectId: string; projectName: string; environment: ComputerEnvironment | null }
/** `kept`: the branches of tasks and conversations, which no push may move. Whether the workspace is the project's, the Site knows. */
export type ComputerAllowed = { projectId: string; kept: string[] }
