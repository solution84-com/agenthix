/**
 * Who sees an attachment (attachments spec sections 2 and 5, security rules 2, 5 and 7). Decided from its record
 * alone, never from where its file is kept:
 *
 * - a reader of the conversation sees the attachments of its main conversation (no source place);
 * - one added in a place's channel only someone who may also read that place;
 * - one whose message is not sent yet only its adder.
 *
 * The caller has already checked the person reads the conversation. One that is not seen is answered exactly as one
 * that does not exist.
 */
import { parsePlace } from '../sourcePlaces'

export type AttachmentFacts = { sourcePlace: string | null; messageId: string | null; addedById: string | null }

export interface VisibilityDeps {
  /** Whether the person may read the place, `project:<id>` or `person:<id>`. */
  mayReadPlace(place: string, userId: string): Promise<boolean>
}

export async function seesAttachment(row: AttachmentFacts, userId: string, deps: VisibilityDeps): Promise<boolean> {
  if (row.messageId === null && row.addedById !== userId) return false
  if (row.sourcePlace === null) return true
  if (!parsePlace(row.sourcePlace)) return false
  return deps.mayReadPlace(row.sourcePlace, userId)
}

/** The rows the person sees, in order; each place asked about once. */
export async function visibleAttachments<T extends AttachmentFacts>(rows: readonly T[], userId: string, deps: VisibilityDeps): Promise<T[]> {
  const asked = new Map<string, Promise<boolean>>()
  const cached: VisibilityDeps = {
    mayReadPlace: (place, user) => {
      let answer = asked.get(place)
      if (!answer) asked.set(place, (answer = deps.mayReadPlace(place, user)))
      return answer
    },
  }
  const seen = await Promise.all(rows.map(r => seesAttachment(r, userId, cached)))
  return rows.filter((_, i) => seen[i])
}
