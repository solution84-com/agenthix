/**
 * Who a new conversation starts with besides its starter (the unit's collaboration spec, section 3, *Starting a
 * conversation*; members spec): the people in *With*, each added as a member, and whether it has no agent at all.
 * A conversation of people only is homed in its starter's own space, where it matters only once an agent joins, and
 * its lead never runs (leadTurns.ts).
 */
import { HttpError, prisma } from 'wasp/server'
import type { StartConversationArgs } from '@agenthix/core'
import { MEMBER_REFUSALS } from './roles'

/** The most people a conversation is started with at once; more are added from Members. */
export const START_PEOPLE_MAX = 50

export type StartWith = { people: string[]; peopleOnly: boolean }

export const START_REFUSALS = {
  peopleOnlyAtHome: 'A conversation of people only starts in your own space. Nothing was started.',
  peopleOnlyNoAgent: 'A conversation of people only has no agent. Nothing was started.',
  needsSomeone: 'Say who the conversation is with. Nothing was started.',
  tooMany: `A conversation starts with at most ${START_PEOPLE_MAX} people; add more from Members. Nothing was started.`,
} as const

/** What the arguments ask for, checked; nothing asked for (as before shared conversations) reads nothing. */
export async function startWithOf(args: StartConversationArgs, starterId: string): Promise<StartWith> {
  const given = args?.people
  const peopleOnly = args?.peopleOnly === true
  if ((given === undefined || given === null) && !peopleOnly) return { people: [], peopleOnly: false }
  if (given !== undefined && given !== null && (!Array.isArray(given) || given.some(p => typeof p !== 'string' || p === ''))) {
    throw new HttpError(400, START_REFUSALS.needsSomeone)
  }
  const people = [...new Set((given ?? []) as string[])].filter(p => p !== starterId)
  if (people.length > START_PEOPLE_MAX) throw new HttpError(400, START_REFUSALS.tooMany)
  if (peopleOnly) {
    if (args.home !== 'PERSON' || args.projectId) throw new HttpError(400, START_REFUSALS.peopleOnlyAtHome)
    if (args.agentId !== undefined || args.model !== undefined) throw new HttpError(400, START_REFUSALS.peopleOnlyNoAgent)
    if (people.length === 0) throw new HttpError(400, START_REFUSALS.needsSomeone)
  }
  if (people.length > 0) {
    const active = await prisma.user.count({ where: { id: { in: people }, deactivatedAt: null } })
    if (active !== people.length) throw new HttpError(409, MEMBER_REFUSALS.leftOrganisation.replace('Nothing was changed.', 'Nothing was started.'))
  }
  return { people, peopleOnly }
}

/**
 * The member rows a conversation starts with: its starter as its first admin (adr-0209), then the people in *With*.
 * A model the starter picked before the first message is their own pick (collaboration, *Which model answers*).
 */
export function startingMembers(starterId: string, start: StartWith, pick?: { model: string; providerId: string } | null) {
  return [
    { personId: starterId, role: 'ADMIN' as const, addedById: starterId, ...(pick && { modelPick: pick.model, modelPickProviderId: pick.providerId }) },
    ...start.people.map(personId => ({ personId, role: 'MEMBER' as const, addedById: starterId })),
  ]
}
