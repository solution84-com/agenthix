import type { HostFigures, HqRelay, ScheduledChangeNotice } from '@agenthix/core'
import type { HqFacts } from '../../api/session'

/** `project` and `person` are null when HQ did not say. */
export type UnsavedComputer = { id: string; project: string | null; person: string | null; why: string; silent: boolean }

/** What `GET /api/fleet` answers (console/src/http/routes/fleet.ts). */
export type FleetHost = {
  fingerprint: string
  fingerprintShort: string
  hostId: string
  machineName: string
  siteName: string
  hqMachine: boolean
  siteRegistered: boolean
  /** One of a site's further machines: the fingerprint of the site's first one, whose page is the site's. */
  memberOf?: string | null
  /** The id of this time that it is in the site; a machine let in again has another. */
  membershipId?: string | null
  /** It is being let into a site now, and is none of its machines before that has ended. */
  joining?: boolean
  /** Its name in the site's cluster, on one of a site's further machines. */
  node?: string | null
  /** It leaves its site once what is left on it has moved. */
  leaving?: {
    projects: number; runs: number; computers?: number; hqAway?: boolean
    /** What moves off it now; `project` is null when HQ did not name it. */
    moving?: { id?: string; project: string | null; waitsFor?: 'run' | 'workflow' | 'preview' | 'branch'; locked?: { at: string; for: 'backup' | 'copy' } } | null
    /** Each project that was on it when it was asked to leave; empty while the site does not say which. */
    its?: { id: string; name: string | null; moved: boolean; to?: string }[]
    /** Projects that moved, and whose old copy is still there. */
    oldCopies?: number
    /** Its site is backed up before it goes. */
    backingUp?: boolean
    /** Whether its site has said how far it is, and when it last did; until it has, when it was asked to leave. */
    answered?: boolean; heardAt?: string
    /** Why the site could not do it the last time. */
    problem?: string | null
    /** It never became one of the site's: its joining failed, and is taken back. */
    neverJoined?: boolean
  } | null
  /** It is to stay after all, asked at `heardAt`, which its site has not confirmed yet. */
  staying?: { heardAt: string; problem?: string | null } | null
  /** Why it did not leave its site when it was last asked to. */
  couldNotLeave?: string | null
  /** The Computers it did not leave for, since their work could not be saved. */
  unsaved?: UnsavedComputer[]
  /** It is out of its site, but has not cleared what that put on it, and why where it said so. */
  leftBehind?: { problem: string | null } | null
  connectedAt: string
  online: boolean
  since: string | null
  leftByItself: boolean
  leftAt: string | null
  /** Whether the fleet admins are told when it stops answering; absent is yes, and always yes for HQ's machine. */
  notifyIfSilent?: boolean
  /** It said it stops on purpose, and has not answered since. */
  stoppedAt?: string | null
  figures: HostFigures | null
  figuresAt: string | null
  /** The runs of the site it carries, as HQ last heard them; null when HQ has not said. */
  agents: { running: number; maxAtOnce: number; reportedAt: string; copiesBytes?: number | null } | null
  scheduled: ScheduledChangeNotice[]
  move: { moveId: string; role: 'sending' | 'receiving'; siteName: string; state: string; at: string | null } | null
  /** The last move to this machine ended without happening: it carries no site, and can take the next move. */
  endedMove?: { moveId: string; siteName: string; state: string } | null
}

/** A machine a fleet admin disconnected here, listed until removed from the list (console/src/state/disconnected.ts). */
export type DisconnectedMachine = {
  id: string
  fingerprint: string
  machineName: string
  siteName: string
  by: { userId: string; name: string }
  at: string
  /** Its site was restored onto this machine, which replaced it (adr-0119); nobody disconnected it. */
  replacedBy?: { machineName: string }
}

export type FleetResponse = {
  console: {
    machineName: string
    version: string
    fingerprintShort: string
    hq: 'connecting' | 'connected' | 'disconnected' | 'refused' | 'versionMismatch'
  }
  /** What HQ says of itself, for the words on the screen; null when it has not said. */
  hq: HqFacts | null
  /** HQ's own relay as it last reported; null when HQ has none or has not said. */
  hqRelay?: HqRelay | null
  hosts: FleetHost[]
  disconnected: DisconnectedMachine[]
}
