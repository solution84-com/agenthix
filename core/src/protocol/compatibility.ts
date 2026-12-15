/**
 * The one rule every versioned connection follows: two sides talk while they are on the same major. Every connection
 * — hq and a site, hq and a host service or the Fleet Console — asks this, never compares majors itself, so they
 * cannot disagree.
 *
 * Once the platform is declared stable, two sides one major apart talk again, the newer speaking the older's major
 * (adr-0136); until then no code is kept for a previous major, so they are refused (adr-0235).
 */
import { parseProtocolVersion, type ProtocolVersion } from './connection.js'

/** Which side must upgrade: this one (`own`) or the other (`peer`). Always the one behind. */
export type UpgradeSide = 'own' | 'peer'

export type ProtocolCompatibility =
  /**
   * The connection works. `speak` is what this side may use: the lower of the two minors. `peer` is always `same`
   * while no previous major is spoken.
   */
  | { ok: true; peer: 'same' | 'behind' | 'ahead'; speak: ProtocolVersion }
  /** On different majors. */
  | { ok: false; reason: 'too_far_apart'; own: ProtocolVersion; peer: ProtocolVersion; upgrade: UpgradeSide }
  /** The peer stated no version. Whether that is accepted is the caller's choice. */
  | { ok: false; reason: 'absent'; own: ProtocolVersion }
  /** The peer stated something that is not a `major.minor` version. */
  | { ok: false; reason: 'malformed'; own: ProtocolVersion; presented: string }

export type ProtocolRefusal = Extract<ProtocolCompatibility, { ok: false }>

/** The most of a version that cannot be read that a refusal repeats; it travels in a message and a log line. */
const PRESENTED_MAX = 32

/**
 * `own` is this side's constant, so a malformed one is a programming error and throws; `peer` comes off the wire, so
 * it may be anything a frame can hold, and anything that is not text is refused as malformed.
 */
export function checkProtocolCompatibility(own: string, peer: unknown): ProtocolCompatibility {
  const o = parseProtocolVersion(own)
  if (!o) throw new Error(`A protocol version must be "major.minor"; this side's is ${JSON.stringify(own)}.`)
  if (peer == null) return { ok: false, reason: 'absent', own: o }
  if (typeof peer !== 'string') return { ok: false, reason: 'malformed', own: o, presented: shownValue(peer) }
  if (peer.trim() === '') return { ok: false, reason: 'absent', own: o }
  const p = parseProtocolVersion(peer)
  if (!p) return { ok: false, reason: 'malformed', own: o, presented: peer.length > PRESENTED_MAX ? `${peer.slice(0, PRESENTED_MAX)}…` : peer }

  if (p.major === o.major) return { ok: true, peer: 'same', speak: { major: o.major, minor: Math.min(o.minor, p.minor) } }
  return { ok: false, reason: 'too_far_apart', own: o, peer: p, upgrade: p.major < o.major ? 'peer' : 'own' }
}

/** A refusal in words, naming both sides as the caller does (`{ own: 'this site', peer: 'HQ' }`). */
export function protocolRefusalMessage(refusal: ProtocolRefusal, names: { own: string; peer: string }): string {
  if (refusal.reason === 'too_far_apart') {
    return `${names.peer} speaks protocol ${show(refusal.peer)} and ${names.own} speaks ${show(refusal.own)}, ` +
      `too far apart to work together: upgrade ${refusal.upgrade === 'own' ? names.own : names.peer}.`
  }
  const tail = `; ${names.own} speaks ${show(refusal.own)}.`
  return refusal.reason === 'absent'
    ? `${names.peer} stated no protocol version${tail}`
    : `${names.peer} stated the protocol version ${JSON.stringify(refusal.presented)}, which is not one${tail}`
}

/** Never `String()` on an object: one off the wire may carry a `toString` that is not a function. */
function shownValue(v: unknown): string {
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') return String(v)
  return Array.isArray(v) ? '(a list)' : `(${typeof v === 'object' ? 'an object' : typeof v})`
}

function show(v: ProtocolVersion): string {
  return `${v.major}.${v.minor}`
}

/**
 * What a 426 from the peer means, in words. The peer states its own version with the refusal, and this side applies
 * the same rule to say which of the two must upgrade.
 */
export function peerRefusalMessage(own: string, stated: string | null | undefined, names: { own: string; peer: string }): string {
  const c = checkProtocolCompatibility(own, stated)
  if (!c.ok && c.reason === 'too_far_apart') return protocolRefusalMessage(c, names)
  return c.ok
    ? `${names.peer} speaks protocol ${stated!.trim()} and refused ${names.own}'s ${own}.`
    : `${names.peer} refused ${names.own}'s protocol ${own} and stated no version of its own that ${names.own} can read.`
}
