/**
 * A conversation's members, for its people (adr-0209; the unit's collaboration members, and section 8 of
 * collaboration for joining): who is in it, adding a person or an agent with what the adder is told first, roles,
 * removing and leaving.
 * Everything here is data for the screens, which choose the words.
 */
import { HttpError, prisma } from 'wasp/server'
import { peopleByIds } from '../../server/identity/people'
import { leaveRoomsNoLongerAllowed } from '../../server/roomAccess'
import { requireConversationReader } from '../readingRule'
import { parsePlace, projectPlace, unionPlaces } from '../sourcePlaces'
import { accessibleAmong } from './placeAccess'
import { filterFrom, placesUsedIn } from './reading'
import { afterDepartures } from './departure'
import { isLastPerson, leaveAsLastPerson } from './lastLeave'
import { afterPeopleJoined } from '../memory/heldMemory'
import { voicePeopleJoined } from '../voice/peopleJoined'
import { tellNewcomer } from './newcomer'
import { addAgent, addPerson, leave, memberFact, removeMember, setRole, type MembershipChange } from './membership'
import { departureOf, memberOf, peopleOf, type MemberFact } from './roles'
import type {
  AddConversationMemberArgs, AddPersonFacts, ConversationMembersView, GetAddPersonFactsArgs, GetConversationMembersArgs,
  LeaveConversationArgs, RemoveConversationMemberArgs, SetConversationMemberRoleArgs,
} from '@agenthix/core'

type Ctx = { user?: { id: string } | null }


function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

export type { AddPersonFacts, ConversationMemberView, ConversationMembersView } from '@agenthix/core'

async function membersOf(conversationId: string) {
  const rows = await prisma.conversationMember.findMany({
    where: { conversationId },
    select: { id: true, personId: true, agentId: true, role: true, joinedAt: true, addedById: true, person: { select: { deactivatedAt: true } } },
    orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
  })
  return rows.map(({ addedById, ...row }) => ({ ...memberFact(row), addedById }))
}

export const getConversationMembers = async (args: GetConversationMembersArgs, context: Ctx): Promise<ConversationMembersView> => {
  const userId = userOf(context)
  const ref = await requireConversationReader(args?.conversationId, userId)
  const rows = await membersOf(ref.id)
  const mine = memberOf(rows, userId)
  // A task's conversation derives its people from its project and has no rows to list.
  if (!mine) throw new HttpError(404, 'This conversation has no members of its own.')
  const [people, agents] = await Promise.all([
    peopleByIds(rows.flatMap(r => (r.personId ? [r.personId] : []))),
    prisma.agent.findMany({ where: { id: { in: rows.flatMap(r => (r.agentId ? [r.agentId] : [])) } }, select: { id: true, name: true } }),
  ])
  const agentName = new Map(agents.map(a => [a.id, a.name]))
  const departure = departureOf(rows, userId, { spaceOf: ref.home === 'PERSON' ? ref.openedById : null })
  return {
    members: rows.map(r => ({
      id: r.id,
      kind: r.personId ? 'person' : 'agent',
      whoId: (r.personId ?? r.agentId)!,
      name: r.personId ? people.get(r.personId)!.name : agentName.get(r.agentId!) ?? '',
      avatarUrl: r.personId ? people.get(r.personId)!.avatarUrl : null,
      role: r.role,
      joinedAt: r.joinedAt.toISOString(),
      addedById: r.addedById,
    })),
    role: mine.role,
    leavingDeletes: departure?.lastPerson ?? false,
    leavingMakesAdmin: departure?.promote?.personId ?? null,
    leavingPassesHomeTo: departure?.homePassesTo ?? null,
  }
}

const MEMORY_IN_AN_ANSWER = ['INCLUDED', 'RECALLED', 'USED'] as const

async function answersUsedMemory(conversationId: string): Promise<boolean> {
  const turns = await prisma.inferenceTurn.findMany({ where: { conversationId }, select: { id: true } })
  if (turns.length === 0) return false
  return (await prisma.memoryOutcome.findFirst({
    where: { turnId: { in: turns.map(t => t.id) }, kind: { in: [...MEMORY_IN_AN_ANSWER] } }, select: { id: true },
  })) !== null
}

/** What the adder is told before they confirm adding this person (collaboration, section 8). */
export const getAddPersonFacts = async (args: GetAddPersonFactsArgs, context: Ctx): Promise<AddPersonFacts> => {
  const userId = userOf(context)
  const ref = await requireConversationReader(args?.conversationId, userId)
  if (typeof args.personId !== 'string' || args.personId === '') throw new HttpError(400, 'Say who would be added.')
  const [rows, person, used] = await Promise.all([
    membersOf(ref.id),
    prisma.user.findUnique({ where: { id: args.personId }, select: { deactivatedAt: true } }),
    placesUsedIn(ref.id),
  ])
  // A project home counts before any work was done in it: new work there will be hidden from a newcomer who cannot
  // access it (design review 1, finding 7). Named only where the adder can access it, as every other place.
  const asked = ref.home === 'PROJECT' && ref.projectId ? unionPlaces(used.places, [projectPlace(ref.projectId)]) : used.places
  const [mine, theirs] = await Promise.all([accessibleAmong(asked, userId), accessibleAmong(asked, args.personId)])
  const adderSees = filterFrom(used.places, mine, used.channels)
  const places = [...mine].filter(place => !theirs.has(place)).sort()
  const wontSee: AddPersonFacts['wontSee'] = []
  for (const place of places) {
    const parsed = parsePlace(place)!
    // Told once for a project: what came from its tasks alone is listed only where nothing of its work is.
    if (parsed.kind === 'tasks' && places.includes(projectPlace(parsed.id))) continue
    const messages = await prisma.conversationMessage.findMany({
      where: { conversationId: ref.id, sourcePlaces: { has: place } }, select: { sourcePlaces: true, channelId: true },
    })
    const project = parsed.kind !== 'person' ? await prisma.project.findUnique({ where: { id: parsed.id }, select: { name: true } }) : null
    wontSee.push({ place, kind: parsed.kind === 'person' ? 'person' : 'project', name: project?.name ?? null, earlierMessages: messages.filter(m => adderSees.sees(m)).length })
  }
  const people = peopleOf(rows as MemberFact[])
  const adderRow = memberOf(rows, userId)
  const onlyYouRead = people.length === 1 && people[0]!.personId === userId
  return {
    alreadyIn: memberOf(rows, args.personId) !== null,
    leftOrganisation: !person || person.deactivatedAt !== null,
    wontSee,
    onlyYouRead,
    answersUsedYourMemory: onlyYouRead ? await answersUsedMemory(ref.id) : false,
    homeIsAPersonsSpace: ref.home === 'PERSON',
    // The offer to move it to a project, made to an admin, who alone may change the home.
    offerHomeChange: ref.home === 'PERSON' && adderRow?.role === 'ADMIN',
  }
}

/** Sockets follow the change at once: someone taken out leaves the conversation's room. */
function settled(change: MembershipChange): MembershipChange {
  if (change.affected.length > 0) void leaveRoomsNoLongerAllowed(change.affected)
  return change
}

/**
 * Someone went: their sockets leave the room and its running turn at once, and their work in it stops (collaboration
 * security rule 22), recorded under `byUserId`. Awaited, so the answer comes once their work has been asked to stop.
 */
async function departed(change: MembershipChange, byUserId: string): Promise<MembershipChange> {
  await afterDepartures([change], byUserId)
  return change
}

export const addConversationMember = async (args: AddConversationMemberArgs, context: Ctx): Promise<MembershipChange> => {
  const userId = userOf(context)
  const ref = await requireConversationReader(args?.conversationId, userId)
  if ((args.personId === undefined) === (args.agentId === undefined)) throw new HttpError(400, 'Add one person or one agent. Nothing was changed.')
  if (args.personId === undefined) return settled(await addAgent(ref.id, userId, args.agentId))
  const change = settled(await addPerson(ref.id, userId, args.personId))
  // A worker given its person's memory that the one memory rule now refuses stops (memory/heldMemory.ts).
  if (change.affected.length > 0) {
    // Live voice is for one person (voice/peopleJoined.ts): ended first, before work that may wait on a site.
    await voicePeopleJoined(ref.id)
    await afterPeopleJoined(ref.id)
    // To them alone: earlier messages hidden from them, by place where they may know its name (newcomer.ts).
    await tellNewcomer(ref.id, change.affected[0]!)
  }
  return change
}

export const setConversationMemberRole = async (args: SetConversationMemberRoleArgs, context: Ctx): Promise<MembershipChange> => {
  const userId = userOf(context)
  const ref = await requireConversationReader(args?.conversationId, userId)
  return settled(await setRole(ref.id, userId, args.memberId, args.role))
}

export const removeConversationMember = async (args: RemoveConversationMemberArgs, context: Ctx): Promise<MembershipChange> => {
  const userId = userOf(context)
  const ref = await requireConversationReader(args?.conversationId, userId)
  return departed(await removeMember(ref.id, userId, args.memberId), userId)
}

export const leaveConversation = async (args: LeaveConversationArgs, context: Ctx): Promise<MembershipChange> => {
  const userId = userOf(context)
  const ref = await requireConversationReader(args?.conversationId, userId)
  // The last person's leave deletes the conversation, only once they confirmed it; unconfirmed it is refused, as before.
  if (args.deleteIfLast === true && (await isLastPerson(ref.id, userId))) return settled(await leaveAsLastPerson(ref.id, userId))
  return departed(await leave(ref.id, userId), userId)
}

