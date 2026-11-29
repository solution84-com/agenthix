/**
 * Where a turn's tool calls may reach, for the part it answers in (the unit's collaboration spec, section 6;
 * security rules 4 and 15). A turn in a part reaches only the places every reader of that part can access now, so a
 * call is held to them where it runs (placesRead.ts `withinPlaces`), and refused before it reads or changes anything
 * outside: what it gives back is then also withheld after, as before (coordinator/partTools.ts), in case access
 * changed meanwhile.
 *
 * Handing work off is the exception: a main-conversation turn may start work for its asker in a place not every
 * reader can access (adr-0207), whose result hq routes to that place's channel. Those tools are admitted against the
 * asker alone, as they always were.
 */
import { accessiblePlacesOf } from '../members/reading'
import type { PartFilter } from '../members/parts'

/** The tools that start work in a place for the asker, never reading it into the turn. */
export const HANDOFF_TOOLS: ReadonlySet<string> = new Set(['start_work', 'create_task', 'run_task'])

/** The places every one of these people can access now. Nobody accesses none. */
export async function placesEveryoneAccesses(
  people: readonly string[],
  accessible: (personId: string) => Promise<readonly string[]> = accessiblePlacesOf,
): Promise<ReadonlySet<string>> {
  if (people.length === 0) return new Set()
  const [first, ...rest] = await Promise.all(people.map(person => accessible(person)))
  const others = rest.map(places => new Set(places))
  return new Set(first!.filter(place => others.every(set => set.has(place))))
}

/** Where a call of this tool from a turn in the part may reach: null where nothing is cut, or for a handoff. */
export async function reachOfCall(tool: string, part: PartFilter): Promise<ReadonlySet<string> | null> {
  if (part.all || HANDOFF_TOOLS.has(tool)) return null
  return part.reach ? part.reach() : new Set()
}
