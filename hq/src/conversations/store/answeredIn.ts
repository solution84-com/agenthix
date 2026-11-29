/**
 * The project a line in place of an answer names, as data (lineInPlace.ts; core's `PlaceAnswerLineBody`). It is stored
 * in the line's body, and the line itself is shown to everyone who reads the request it stands beside, whatever they
 * can access. So the id is dropped from every view built without knowing its viewer (`toMessageView`), and given back
 * only where the viewer is known and can access that project now: a page of their timeline (timeline.ts) and a message
 * event, per receiver (timelineEvents.ts). Anyone else reads the line's words alone.
 */
import type { PlaceAnswerLineBody } from '@agenthix/core'
import type { ConversationMessageView } from '../../shared/conversations/protocol'

export const ANSWERED_IN_PROJECT = 'answeredInProject' satisfies keyof PlaceAnswerLineBody

/** The project id a stored body carries, or null. */
export function storedAnsweredIn(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const id = (body as Record<string, unknown>)[ANSWERED_IN_PROJECT]
  return typeof id === 'string' && id !== '' ? id : null
}

/** A body as a view carries it: without the project. */
export function withoutAnsweredIn<T>(body: T): T {
  if (!body || typeof body !== 'object' || !(ANSWERED_IN_PROJECT in body)) return body
  const { [ANSWERED_IN_PROJECT]: _kept, ...rest } = body as Record<string, unknown>
  return rest as T
}

/** The view, for a viewer who can access the project. */
export function withAnsweredIn(view: ConversationMessageView, projectId: string): ConversationMessageView {
  if (view.kind !== 'NOTICE') return view
  const body: PlaceAnswerLineBody = { ...view.body, answeredInProject: projectId }
  return { ...view, body }
}

/** Only hq's own lines carry it. */
export const mayCarryAnsweredIn = (row: { role: string; kind: string }): boolean => row.role === 'PLATFORM' && row.kind === 'NOTICE'
