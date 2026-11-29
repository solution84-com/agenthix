/**
 * What a conversation's home decides (adr-0208; the unit's collaboration spec, section 3): where agents work by
 * default and who pays for talk. It never decides who may join.
 */
import { homePlace, personPlace, type HomeFacts, type PlaceValue } from '../sourcePlaces'
import { actsInHome } from './reading'

/**
 * Where work with no place named runs for this asker: the home, if they can access it; otherwise their own space,
 * where its results are theirs alone.
 */
export function defaultWorkPlace(home: HomeFacts, askerId: string, askerCanAccessHome: boolean): PlaceValue {
  return askerCanAccessHome ? homePlace(home) : personPlace(askerId)
}

/** Whose billing profile pays for the lead's and the agents' reply turns: the home's, each attributed to its asker. */
export function talkBilledTo(home: HomeFacts, askerId: string | null): { place: PlaceValue; attributedTo: string | null } {
  return { place: homePlace(home), attributedTo: askerId }
}

/**
 * The one place a conversation's work runs when none is named, for this asker as things stand now: every path that
 * picks it asks here (the turn's own place, `tools/mintTurnCapability.ts`; the label of work admitted in no place,
 * `store/operations.ts`), so the authority work runs with and the place its records carry are always the same one.
 * A task's conversation, and work for no one, run in the home.
 */
export async function workPlaceFor(home: HomeFacts, askerId: string | null, actsIn: (home: HomeFacts, askerId: string) => Promise<boolean> = actsInHome): Promise<PlaceValue> {
  if (home.home === 'TASK' || askerId === null) return homePlace(home)
  return defaultWorkPlace(home, askerId, await actsIn(home, askerId))
}

