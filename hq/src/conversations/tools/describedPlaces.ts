/**
 * What a tool's description may list of a place, for the part the turn answers in (adr-0206; the unit's collaboration
 * spec, section 6). A description is built with the asker's authority and given to the model on every turn, so its
 * reply, which every reader of the part reads, can repeat it.
 *
 * A place's key and name stay: a main-conversation turn hands work off to a place not everyone can access, so it must
 * be able to name it, and the line hq writes in place of the answer names it too. What is inside the place does not:
 * its workspaces are listed only for places every reader of the part can access now.
 */
import type { TurnCapability } from '../contract'
import { partFilterOf, type PartFilter } from '../members/parts'
import { boundaryPlace } from '../sourcePlaces'

/** The part the turn answers in, as access stands now. */
export const partOfTurn = (capability: Pick<TurnCapability, 'conversationId' | 'channelId'>): Promise<PartFilter> =>
  partFilterOf(capability.conversationId, capability.channelId ?? null)

/** Of these places, those every reader of the part can access: the ones a description may say more of than a name. */
export async function placesOfPart<T extends { type: 'project' | 'user'; id: string }>(places: readonly T[], part: PartFilter): Promise<T[]> {
  if (part.all) return [...places]
  const kept = await Promise.all(places.map(async p => {
    const place = boundaryPlace(p.type, p.id)
    return place !== null && (await part.seesPlaces([place]))
  }))
  return places.filter((_, i) => kept[i])
}

/** The same, for the turn's own part. */
export async function placesOfTurnPart<T extends { type: 'project' | 'user'; id: string }>(capability: Pick<TurnCapability, 'conversationId' | 'channelId'>, places: readonly T[]): Promise<T[]> {
  return placesOfPart(places, await partOfTurn(capability))
}
