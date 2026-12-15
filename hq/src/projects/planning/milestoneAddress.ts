/**
 * Where a milestone is opened by someone who can't see its project (roadmap.md RD10a, access.md A3): an address made from
 * its id, which is random, by a hash that doesn't go back. So it names no project and no key, it isn't the id either, and
 * nobody can work out from one milestone's address another's. It is the same for everyone, so it can be passed on. It opens
 * nothing by itself: the read looks for it only among the milestones the reader is told of already (`milestoneElsewhere.ts`).
 */
import { createHash } from 'node:crypto'

export const milestoneAddress = (milestoneId: string): string => createHash('sha256').update(`milestone-address:${milestoneId}`).digest('hex').slice(0, 32)
