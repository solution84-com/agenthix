/**
 * The place a person's turn acts in, as person-facing pickers need it (the files finder, the skill list): the one
 * `members/home.ts` `workPlaceFor` decides, which the turn's mint uses too. The home for someone who can act there;
 * their own space for a member who cannot, so a picker never offers what their turn could not reach.
 */
import { workPlaceFor } from './members/home'
import { homePlace } from './sourcePlaces'
import { ownPlace, type Place, type PlacesConversation } from './places'
import { asConversationPlace } from './placesUsed'

export async function actingPlaceOf(
  conversation: PlacesConversation, userId: string, workPlace: typeof workPlaceFor = workPlaceFor,
): Promise<Place | null> {
  const place = await workPlace(conversation, userId)
  // The home as a place: a project, or the opener's space (a personal project reads as its person's own space).
  if (place === homePlace(conversation)) return ownPlace(conversation)
  return asConversationPlace(place)
}
