import { encryptSecret } from '../../src/server/crypto/secretCrypto'
import { database, projectByKey, seedArtefact, pageFiles } from './conversationRecords'

/**
 * Work in a project not every member can access, made present with no model and no site (collaboration spec,
 * section 5): a conversation in the e2e administrator's own space that the e2e operator is in too, a request of the
 * administrator's in the main conversation, the project's channel with the agent's answer in it (and, when asked, an
 * artefact made there), and hq's line in place of that answer in the main conversation. Each row is what hq's store
 * writes for it (store/messages.ts, store/lineInPlace.ts), sealed as hq seals a body; timestamps one apart, so the
 * timeline (ordered by time) reads request, answer, line.
 */
export type SharedWork = {
  conversationId: string
  title: string
  request: string
  answer: string
  /** hq's line in place of the answer, as the main conversation holds it. */
  line: string
  projectName: string
  agentName: string
  channelId: string
  artefactTitle: string | null
}

type Id = { id: string }
type Db = {
  authIdentity: { findUnique(args: object): Promise<{ auth: { userId: string } } | null> }
  agent: { findFirst(args?: object): Promise<{ id: string; name: string } | null> }
  conversation: { create(args: object): Promise<Id>; update(args: object): Promise<unknown> }
  conversationChannel: { create(args: object): Promise<Id> }
  conversationMessage: { create(args: object): Promise<unknown> }
  conversationArtefact: { update(args: object): Promise<unknown> }
}

async function userId(db: Db, username: string): Promise<string> {
  const identity = await db.authIdentity.findUnique({
    where: { providerName_providerUserId: { providerName: 'username', providerUserId: username } }, include: { auth: true },
  })
  if (!identity) throw new Error(`partRecords: ${username} is not seeded (run fixtures/seed-e2e-users.mjs)`)
  return identity.auth.userId
}

const seal = (body: object) => encryptSecret(JSON.stringify(body))

/** `operator: false` leaves the e2e operator out, for a spec that adds them. */
export async function seedSharedWork(projectKey: string, { artefact = false, operator = true } = {}): Promise<SharedWork> {
  const db = database() as unknown as Db
  const project = await projectByKey(projectKey)
  const [adminId, operatorId] = [await userId(db, 'e2e-admin'), await userId(db, 'e2e-operator')]
  const agent = await db.agent.findFirst({ orderBy: { createdAt: 'asc' } })
  if (!agent) throw new Error('partRecords: no agent in the organisation')
  const stamp = Date.now()
  const title = `Shared work ${stamp}`
  const request = `${title}: check last week's refunds.`
  const answer = `${title}: twelve refunds last week, two of them twice.`
  const place = `project:${project.id}`
  const at = (n: number) => new Date(stamp - 60_000 + n * 1000)

  const c = await db.conversation.create({
    data: {
      home: 'PERSON', openedById: adminId, agentId: agent.id, title, lastSeq: 2, lastMessageAt: at(3),
      members: {
        create: [
          { personId: adminId, role: 'ADMIN', addedById: adminId, joinedAt: at(0) },
          ...(operator ? [{ personId: operatorId, role: 'MEMBER', addedById: adminId, joinedAt: at(0) }] : []),
        ],
      },
    },
  })
  const channel = await db.conversationChannel.create({ data: { conversationId: c.id, place, lastSeq: artefact ? 2 : 1, openedAt: at(1) } })
  await db.conversationMessage.create({
    data: { conversationId: c.id, seq: 1, role: 'PERSON', authorId: adminId, kind: 'TEXT', body: seal({ text: request }), queueState: 'TAKEN', createdAt: at(1) },
  })
  await db.conversationMessage.create({
    data: { conversationId: c.id, channelId: channel.id, seq: 1, role: 'AGENT', agentId: agent.id, kind: 'TEXT', body: seal({ text: answer }), sourcePlaces: [place], createdAt: at(2) },
  })
  const line = `${agent.name} answered in ${project.name}. Only people who can access ${project.name} see it.`
  await db.conversationMessage.create({
    data: { conversationId: c.id, seq: 2, role: 'PLATFORM', kind: 'NOTICE', body: seal({ text: line, answeredInProject: project.id }), createdAt: at(3) },
  })

  let artefactTitle: string | null = null
  if (artefact) {
    artefactTitle = `Refunds page ${stamp}`
    // A record made in the project, shown in its channel by the reply after the answer (seq 2 there): a channel's
    // card is drawn under a turn of its own part with a message written after it was first shown (cardPlacement.ts).
    await db.conversationMessage.create({
      data: { conversationId: c.id, channelId: channel.id, seq: 2, role: 'AGENT', agentId: agent.id, kind: 'TEXT', body: seal({ text: `${title}: the page is ready.` }), sourcePlaces: [place], createdAt: at(4) },
    })
    const id = await seedArtefact(c.id, { title: artefactTitle, kind: 'page', entry: 'index.html', files: pageFiles(artefactTitle), sourcePlaces: [place], shownAfterSeq: 2 })
    await db.conversationArtefact.update({ where: { id }, data: { channelId: channel.id, madeInPlace: place, madeByAgentId: agent.id, firstShownAt: new Date(at(4).getTime() - 500) } })
    await db.conversation.update({ where: { id: c.id }, data: { lastMessageAt: at(4) } })
  }
  return { conversationId: c.id, title, request, answer, line, projectName: project.name, agentName: agent.name, channelId: channel.id, artefactTitle }
}

export type SeededNote = { conversationId: string; title: string; request: string; note: string }

/**
 * A memory note in the e2e administrator's Only you part of a conversation the operator is in too (collaboration
 * spec, section 9), as hq's probe writes it (memory/privateNote.ts): a NOTICE of the administrator's own Private
 * channel, carrying the remembered item's title and words, offered.
 */
export async function seedMemoryNote(): Promise<SeededNote> {
  const db = database() as unknown as Db
  const [adminId, operatorId] = [await userId(db, 'e2e-admin'), await userId(db, 'e2e-operator')]
  const agent = await db.agent.findFirst({ orderBy: { createdAt: 'asc' } })
  const stamp = Date.now()
  const title = `Memory note ${stamp}`
  const request = `${title}: which plan are we on?`
  const note = `${title}: the team plan costs forty a month.`
  const place = `person:${adminId}`
  const at = (n: number) => new Date(stamp - 60_000 + n * 1000)
  const c = await db.conversation.create({
    data: {
      home: 'PERSON', openedById: adminId, agentId: agent?.id ?? null, title, lastSeq: 1, lastMessageAt: at(2),
      members: { create: [{ personId: adminId, role: 'ADMIN', addedById: adminId, joinedAt: at(0) }, { personId: operatorId, role: 'MEMBER', addedById: adminId, joinedAt: at(0) }] },
    },
  })
  const channel = await db.conversationChannel.create({ data: { conversationId: c.id, place, lastSeq: 1, openedAt: at(1) } })
  await db.conversationMessage.create({
    data: { conversationId: c.id, seq: 1, role: 'PERSON', authorId: adminId, kind: 'TEXT', body: seal({ text: request }), queueState: 'TAKEN', createdAt: at(1) },
  })
  await db.conversationMessage.create({
    data: {
      conversationId: c.id, channelId: channel.id, seq: 1, role: 'PLATFORM', kind: 'NOTICE', sourcePlaces: [place], createdAt: at(2),
      body: seal({ text: note, memoryNote: { state: 'offered', title: 'Team plan', text: note, itemId: `e2e-memory-${stamp}` } }),
    },
  })
  return { conversationId: c.id, title, request, note }
}
