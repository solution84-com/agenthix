/**
 * The conversation header's places (screens C3; agent knowledge spec, part 4), deprecated: there is no list to add to
 * (adr-0207). Adding and removing are refused, and the list reads the places a person added before as they stand
 * (placesUsed.ts), with nothing addable. Kept answering so an older client is refused in words, not by a missing
 * operation.
 */
import { HttpError } from 'wasp/server'
import { canAccessPlace } from './members/reading'
import { personPlace, projectPlace } from './sourcePlaces'
import { z } from 'zod'
import { peopleByIds } from '../server/identity/people'
import { requireConversationReader } from './readingRule'
import type { ConversationHomeRef } from './contract'
import { addedPlaces, ownPlace, placeKey, summaries, type PlacesConversation } from './places'
import type { ConversationPlaceArgs, ConversationPlaces, GetConversationPlacesArgs } from './placesProtocol'

type Ctx = { user?: { id: string } | null }

export const PLACES_ARE_ASKED_FOR =
  "Places are no longer added to a conversation: ask for work in a place, and it starts there for you, shown only to people who can access it. Nothing was changed."

const placeRef = z.union([
  z.object({ kind: z.literal('project'), projectId: z.string().min(1).max(100) }).strict(),
  z.object({ kind: z.literal('user') }).strict(),
])
const changeArgs = z.object({ conversationId: z.string().min(1).max(100), place: placeRef })

const asConversation = (ref: ConversationHomeRef): PlacesConversation =>
  ({ id: ref.id, home: ref.home, projectId: ref.projectId, openedById: ref.openedById })

// A conversation keeps no places (adr-0207).
/** @deprecated since 0.2; stops working in 2.0. Nothing replaces it. */
export const getConversationPlaces = async (args: GetConversationPlacesArgs, context: Ctx): Promise<ConversationPlaces> => {
  if (!context.user) throw new HttpError(401)
  const userId = context.user.id
  const conversation = asConversation(await requireConversationReader(args?.conversationId, userId))
  const own = await ownPlace(conversation)
  if (!own) throw new HttpError(404, "This conversation's place no longer exists")
  // A reader is told only of added places they can access themselves: a place's name is not theirs to learn from a
  // conversation.
  const everyAdded = await addedPlaces(conversation)
  const added: typeof everyAdded = []
  for (const a of everyAdded) {
    if ((await canAccessPlace(a.place.type === 'user' ? personPlace(a.place.id) : projectPlace(a.place.id), userId))) added.push(a)
  }
  const held = [own, ...added.map(a => a.place)]
  const [named, people] = await Promise.all([summaries(held), peopleByIds(added.map(a => a.addedById))])
  return {
    own: named.get(placeKey(own))!,
    added: added.flatMap(a => {
      const summary = named.get(placeKey(a.place))
      if (!summary) return []
      return [{ ...summary, addedBy: { id: a.addedById, name: people.get(a.addedById)?.name ?? '' }, addedAt: a.addedAt.toISOString() }]
    }),
    addable: [],
  }
}

/** Adding and removing are refused: places are asked for, never added (adr-0207). The arguments are still checked. */
function refuseChange(raw: unknown): never {
  if (!changeArgs.safeParse(raw).success) throw new HttpError(400, 'Say which conversation and which place. Nothing was changed.')
  throw new HttpError(409, PLACES_ARE_ASKED_FOR)
}

// Work is asked for in a place instead (adr-0207).
/** @deprecated since 0.2; stops working in 2.0. Nothing replaces it. */
export const addConversationPlace = async (args: ConversationPlaceArgs, context: Ctx): Promise<void> => {
  if (!context.user) throw new HttpError(401)
  refuseChange(args)
}

// Work is asked for in a place instead (adr-0207).
/** @deprecated since 0.2; stops working in 2.0. Nothing replaces it. */
export const removeConversationPlace = async (args: ConversationPlaceArgs, context: Ctx): Promise<void> => {
  if (!context.user) throw new HttpError(401)
  refuseChange(args)
}
